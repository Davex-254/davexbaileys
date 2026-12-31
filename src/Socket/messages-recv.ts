import NodeCache from '@cacheable/node-cache'
import { Boom } from '@hapi/boom'
import { randomBytes } from 'crypto'
import Long from 'long'
import { proto } from '../../WAProto/index.js'
import {
        DEFAULT_CACHE_TTLS,
        DEFAULT_CONNECTION_CONFIG,
        KEY_BUNDLE_TYPE,
        PLACEHOLDER_MAX_AGE_SECONDS,
        STATUS_EXPIRY_SECONDS
} from '../Defaults'
import type {
        CacheStore,
        GroupParticipant,
        MessageReceiptType,
        ArticleCardOptions,
        MessageRelayOptions,
        MessageUserReceipt,
        NewChatMessageCapInfo,
        SocketConfig,
        WACallEvent,
        WAMessage,
        WAMessageKey,
        WAPatchName
} from '../Types'
import { ReachoutTimelockEnforcementType, WAMessageStatus, WAMessageStubType } from '../Types'
import {
        ACCOUNT_RESTRICTED_TEXT,
        aesDecryptCTR,
        aesEncryptGCM,
        cleanMessage,
        Curve,
        decodeMediaRetryNode,
        decodeMessageNode,
        decryptMessageNode,
        delay,
        derivePairingCodeKey,
        encodeBigEndian,
        encodeSignedDeviceIdentity,
        extractAddressingContext,
        extractE2ESessionFromRetryReceipt,
        getCallStatusFromNode,
        getHistoryMsg,
        getNextPreKeys,
        getStatusFromReceiptType,
        handleIdentityChange,
        handleServerEncryptNotification,
        hkdf,
        MISSING_KEYS_ERROR_TEXT,
        NACK_REASONS,
        NO_MESSAGE_FOUND_ERROR_TEXT,
        SERVER_ERROR_CODES,
        toNumber,
        unixTimestampSeconds,
        xmppPreKey,
        xmppSignedPreKey
} from '../Utils'
import { makeMutex } from '../Utils/make-mutex'
import { makeOfflineNodeProcessor, type MessageType } from '../Utils/offline-node-processor'
import { buildAckStanza } from '../Utils/stanza-ack'
import {
        buildMergedTcTokenIndexWrite,
        isTcTokenExpired,
        readTcTokenIndex,
        resolveIssuanceJid,
        resolveTcTokenJid,
        storeTcTokensFromIqResult,
        TC_TOKEN_INDEX_KEY
} from '../Utils/tc-token-utils'
import {
        areJidsSameUser,
        type BinaryNode,
        binaryNodeToString,
        getAllBinaryNodeChildren,
        getBinaryNodeChild,
        getBinaryNodeChildBuffer,
        getBinaryNodeChildren,
        getBinaryNodeChildString,
        getBinaryNodeChildUInt,
        isHostedLidUser,
        isHostedPnUser,
        isJidGroup,
        isJidNewsletter,
        isJidStatusBroadcast,
        isLidUser,
        isPnUser,
        jidDecode,
        jidEncode,
        jidNormalizedUser,
        type JidWithDevice,
        S_WHATSAPP_NET
} from '../WABinary'
import { decodeChannelStatus } from './channelStatus'
import { extractGroupMetadata } from './groups'
import { makeMessagesSocket } from './messages-send'

/**
 * Official #3651: chat JID for retry lookups without a device suffix, mapping
 * hosted user domains to the plain user chat.
 */
const normalizeRetryChatJid = (jid: string): string => {
        if (isHostedLidUser(jid)) {
                const user = jidDecode(jid)?.user
                return user ? jidEncode(user, 'lid') : jid
        }

        if (isHostedPnUser(jid)) {
                const user = jidDecode(jid)?.user
                return user ? jidEncode(user, 's.whatsapp.net') : jid
        }

        if (isPnUser(jid) || isLidUser(jid)) {
                return jidNormalizedUser(jid)
        }

        return jid
}

export const makeMessagesRecvSocket = (config: SocketConfig) => {
        const { logger, retryRequestDelayMs, maxMsgRetryCount, getMessage, shouldIgnoreJid, enableAutoSessionRecreation } =
                config
        const hasMessagePatch = config.patchMessageBeforeSending !== DEFAULT_CONNECTION_CONFIG.patchMessageBeforeSending
        /** goes up with each PN->LID session move that found a session (official #3647) */
        let sessionMoveCount = 0
        const migrateSenderSession = async (pn: string, lid: string) => {
                const res = await signalRepository.migrateSession(pn, lid)
                if (res?.migrated) {
                        sessionMoveCount++
                }

                return res
        }
        const sock = makeMessagesSocket(config)
        const {
                ev,
                authState,
                ws,
                messageMutex,
                notificationMutex,
                receiptMutex,
                signalRepository,
                query,
                upsertMessage,
                resyncAppState,
                onUnexpectedError,
                assertSessions,
                sendNode,
                relayMessage,
                sendReceipt,
                uploadPreKeys,
                sendPeerDataOperationMessage,
                messageRetryManager,
                registerSocketEndHandler,
                issuePrivacyTokens,
                fetchAccountReachoutTimelock,
                placeholderResendCache,
                userDevicesCache,
                devicesMutex,
                offlineResume
        } = sock as typeof sock & { placeholderResendCache: CacheStore }

        const getLIDForPN = signalRepository.lidMapping.getLIDForPN.bind(signalRepository.lidMapping)

        const retryMutex = makeMutex()

        const msgRetryCache =
                config.msgRetryCounterCache ||
                new NodeCache<number>({
                        stdTTL: DEFAULT_CACHE_TTLS.MSG_RETRY,
                        useClones: false
                })

        const getRetryCount = async (key: string, defaultValue: number) => {
                const retryCount = await msgRetryCache.get<number>(key)

                if (retryCount === undefined || retryCount === null) {
                        return defaultValue
                }

                return Number.isFinite(retryCount) ? retryCount : maxMsgRetryCount
        }

        const callOfferCache =
                config.callOfferCache ||
                new NodeCache<WACallEvent>({
                        stdTTL: DEFAULT_CACHE_TTLS.CALL_OFFER,
                        useClones: false
                })

        const identityAssertDebounce = new NodeCache<boolean>({ stdTTL: 5, useClones: false })
        const inFlight463Recoveries = new Set<string>()

        let sendActiveReceipts = false

        const fetchMessageHistory = async (
                count: number,
                oldestMsgKey: WAMessageKey,
                oldestMsgTimestamp: number | Long
        ): Promise<string> => {
                if (!authState.creds.me?.id) {
                        throw new Boom('Not authenticated')
                }

                const pdoMessage: proto.Message.IPeerDataOperationRequestMessage = {
                        historySyncOnDemandRequest: {
                                chatJid: oldestMsgKey.remoteJid,
                                oldestMsgFromMe: oldestMsgKey.fromMe,
                                oldestMsgId: oldestMsgKey.id,
                                oldestMsgTimestampMs: oldestMsgTimestamp,
                                onDemandMsgCount: count
                        },
                        peerDataOperationRequestType: proto.Message.PeerDataOperationRequestType.HISTORY_SYNC_ON_DEMAND
                }

                return sendPeerDataOperationMessage(pdoMessage)
        }

        const EXCLUDED_PLACEHOLDER_UNAVAILABLE_TYPES = new Set([
                'sender_drop',
                'bot_unavailable_fanout',
                'hosted_unavailable_fanout',
                'view_once_unavailable_fanout',
                'view_once'
        ])

        // Placeholder resend is never answered for these unavailable types
        // (or for hosted accounts), so do not ask the phone for them.
        const isExcludedPlaceholderNode = (node: BinaryNode): boolean => {
                const unavailableNode = getBinaryNodeChild(node, 'unavailable')
                if (!unavailableNode) return false
                const unavailableType = unavailableNode.attrs?.type
                return (
                        (!!unavailableType && EXCLUDED_PLACEHOLDER_UNAVAILABLE_TYPES.has(unavailableType)) ||
                        unavailableNode.attrs?.hosted === 'true'
                )
        }

        const isPlaceholderTooOld = (timestamp: WAMessage['messageTimestamp']): boolean => {
                const ts = toNumber(timestamp)
                return ts > 0 && unixTimestampSeconds() - ts > PLACEHOLDER_MAX_AGE_SECONDS
        }

        // In a LID-addressed group the stub's participant is the owner's LID,
        // but the phone may hold its own message under the phone-number JID
        // (or the reverse after LID migration): a placeholder resend naming
        // only one participant form can go unanswered forever and the
        // owner's group command stays a stub while other numbers reply.
        // Ask with the PN form first, then — if the phone does not answer —
        // ask again naming the original stanza participant (see
        // requestPlaceholderResend). Both forms get asked; neither is
        // assumed to be the one the phone matches on.
        const placeholderParticipant = (msg: WAMessage): string | undefined => {
                if (!msg.key.fromMe || !msg.key.remoteJid?.endsWith('@g.us')) {
                        return msg.key.participant
                }

                const pn = [msg.key.participantAlt, authState.creds.me?.id].find(
                        jid => typeof jid === 'string' && jid.endsWith('@s.whatsapp.net')
                )
                return pn ? pn.split(':')[0].split('@')[0] + '@s.whatsapp.net' : msg.key.participant
        }

        // The other participant form for an own group stub: the original
        // stanza participant when the ask was rewritten to PN, else the
        // own LID/PN counterpart. Undefined when there is no second form.
        const alternatePlaceholderParticipant = (
                messageKey: WAMessageKey,
                msgData?: Partial<WAMessage>
        ): string | undefined => {
                if (!messageKey.fromMe || !messageKey.remoteJid?.endsWith('@g.us')) {
                        return undefined
                }

                const asked = String(messageKey.participant || '').split(':')[0]
                const original = String(msgData?.key?.participant || '').split(':')[0]
                if (original && original !== asked) {
                        return original
                }

                const me = authState.creds.me
                if (asked.endsWith('@s.whatsapp.net') && me?.lid) {
                        const lid = String(me.lid).split(':')[0]
                        return lid.endsWith('@lid') ? lid : lid.replace(/\D/g, '') + '@lid'
                }

                if (asked.endsWith('@lid') && me?.id) {
                        return String(me.id).split(':')[0].split('@')[0] + '@s.whatsapp.net'
                }

                return undefined
        }

        const requestPlaceholderResend = async (
                messageKey: WAMessageKey,
                msgData?: Partial<WAMessage>
        ): Promise<string | undefined> => {
                if (!authState.creds.me?.id) {
                        throw new Boom('Not authenticated')
                }

                if (await placeholderResendCache.get(messageKey?.id!)) {
                        logger.debug({ messageKey }, 'already requested resend')
                        return
                } else {
                        await placeholderResendCache.set(messageKey?.id!, msgData || true)
                }

                await delay(2000)

                if (!(await placeholderResendCache.get(messageKey?.id!))) {
                        logger.debug({ messageKey }, 'message received while resend requested')
                        return 'RESOLVED'
                }

                const sendAsk = (key: WAMessageKey) =>
                        sendPeerDataOperationMessage({
                                placeholderMessageResendRequest: [{ messageKey: key }],
                                peerDataOperationRequestType:
                                        proto.Message.PeerDataOperationRequestType.PLACEHOLDER_MESSAGE_RESEND
                        })

                // No phone response in 8s: for an own group stub, re-ask
                // naming the alternate participant form before giving up —
                // the phone matches the request against its stored message
                // key, and PN-vs-LID participant is exactly where that
                // match silently fails. The cache entry stays until the
                // alternate ask also times out, so a late response to
                // either ask still resolves the stub.
                const alternate = alternatePlaceholderParticipant(messageKey, msgData)
                const scheduleTimeout = (alternateTried: boolean) => {
                        const timer = setTimeout(async () => {
                                if (!(await placeholderResendCache.get(messageKey?.id!))) {
                                        return
                                }

                                if (alternate && !alternateTried) {
                                        logger.info(
                                                { msgId: messageKey.id },
                                                'placeholder resend unanswered — re-asking with alternate participant form'
                                        )
                                        try {
                                                await sendAsk({ ...messageKey, participant: alternate })
                                        } catch (err) {
                                                logger.warn({ err, msgId: messageKey.id }, 'alternate placeholder resend failed')
                                        }

                                        scheduleTimeout(true)
                                        return
                                }

                                logger.info(
                                        { msgId: messageKey.id },
                                        'PDO message without response after 8 seconds. Phone possibly offline'
                                )
                                await placeholderResendCache.del(messageKey?.id!)
                        }, 8_000)
                        ;(timer as { unref?: () => void }).unref?.()
                }

                scheduleTimeout(false)
                return sendAsk(messageKey)
        }

        type MexGqlData = Record<string, unknown>

        type MexGqlResponse = {
                data?: MexGqlData
                errors?: unknown[]
        }

        type ReachoutTimelockNotificationPayload = {
                is_active?: boolean
                enforcement_type?: string
                time_enforcement_ends?: string
        }

        const ENFORCEMENT_TYPE_VALUES = new Set(Object.values(ReachoutTimelockEnforcementType))

        function isValidEnforcementType(value: string | undefined): value is string {
                return typeof value === 'string' && ENFORCEMENT_TYPE_VALUES.has(value)
        }

        const handleMexNotification = async (node: BinaryNode) => {
                const updateNode = getBinaryNodeChild(node, 'update')

                if (updateNode) {
                        const opName = updateNode.attrs?.op_name
                        if (!opName) {
                                logger.warn({ node: binaryNodeToString(node) }, 'mex notification missing op_name, fallback to legacy')
                                await handleLegacyMexNewsletterNotification(node)
                                return
                        }

                        let mexResponse: MexGqlResponse
                        try {
                                mexResponse = JSON.parse(updateNode.content!.toString())
                        } catch (error) {
                                logger.error({ err: error, opName }, 'failed to parse mex notification JSON')
                                return
                        }

                        if (mexResponse.errors?.length) {
                                logger.warn({ errors: mexResponse.errors, opName }, 'mex notification has GQL errors')
                                return
                        }

                        const data = mexResponse.data
                        if (!data) {
                                logger.warn({ opName }, 'mex notification has null data')
                                return
                        }

                        logger.debug({ opName }, 'processing mex notification')

                        switch (opName) {
                                case 'NotificationUserReachoutTimelockUpdate':
                                        handleReachoutTimelockNotification(data)
                                        break

                                case 'MessageCappingInfoNotification':
                                        handleMessageCappingNotification(data)
                                        break

                                case 'NotificationNewsletterUpdate':
                                case 'NotificationLinkedProfilesUpdates':
                                case 'NotificationNewsletterAdminPromote':
                                case 'NotificationNewsletterAdminDemote':
                                case 'NotificationNewsletterUserSettingChange':
                                case 'NotificationNewsletterJoin':
                                case 'NotificationNewsletterLeave':
                                case 'NotificationNewsletterStateChange':
                                case 'NotificationNewsletterAdminMetadataUpdate':
                                case 'NotificationNewsletterOwnerUpdate':
                                case 'NotificationNewsletterAdminInviteRevoke':
                                case 'NotificationNewsletterWamoSubStatusChange':
                                case 'NotificationNewsletterBlockUser':
                                case 'NotificationNewsletterPaidPartnership':
                                case 'NotificationNewsletterMilestone':
                                case 'NewsletterResponseStateUpdate':
                                        await handleLegacyMexNewsletterNotification(node)
                                        break

                                default:
                                        logger.debug({ opName }, 'unhandled mex notification')
                                        break
                        }

                        return
                }

                await handleLegacyMexNewsletterNotification(node)
        }

        const handleReachoutTimelockNotification = (data: MexGqlData) => {
                const payload = data.xwa2_notify_account_reachout_timelock as ReachoutTimelockNotificationPayload | undefined

                if (!payload) {
                        logger.warn('reachout timelock notification missing payload')
                        return
                }

                if (!payload.is_active) {
                        logger.info('reachout timelock restriction lifted')
                        ev.emit('connection.update', {
                                reachoutTimeLock: {
                                        isActive: false,
                                        enforcementType: ReachoutTimelockEnforcementType.DEFAULT
                                }
                        })
                        return
                }

                const timeEnforcementEnds = payload.time_enforcement_ends
                        ? new Date(parseInt(payload.time_enforcement_ends, 10) * 1000)
                        : new Date(Date.now() + 60_000)

                const enforcementType = isValidEnforcementType(payload.enforcement_type)
                        ? payload.enforcement_type
                        : ReachoutTimelockEnforcementType.DEFAULT

                logger.info({ enforcementType, timeEnforcementEnds }, 'reachout timelock restriction set')

                ev.emit('connection.update', {
                        reachoutTimeLock: {
                                isActive: true,
                                timeEnforcementEnds,
                                enforcementType
                        }
                })
        }

        const handleMessageCappingNotification = (data: MexGqlData) => {
                const payload = data.xwa2_notify_new_chat_messages_capping_info_update as NewChatMessageCapInfo | undefined

                if (!payload) {
                        logger.warn('message capping notification missing payload')
                        return
                }

                logger.info({ payload }, 'received message capping update')
                ev.emit('message-capping.update', payload)
        }

        const handleLegacyMexNewsletterNotification = async (node: BinaryNode) => {
                const mexNode = getBinaryNodeChild(node, 'mex')
                const fallbackUpdateNode = mexNode?.content ? null : getBinaryNodeChild(node, 'update') || getAllBinaryNodeChildren(node)[0]
                const payloadNode = mexNode?.content ? mexNode : fallbackUpdateNode
                if (!payloadNode?.content) {
                        logger.warn({ node: binaryNodeToString(node) }, 'invalid mex newsletter notification')
                        return
                }

                let data: any
                try {
                        const payloadContent = payloadNode.content
                        if (Array.isArray(payloadContent)) {
                                logger.warn({ payloadNode }, 'invalid mex newsletter notification payload format')
                                return
                        }

                        const contentBuf =
                                typeof payloadContent === 'string' ? Buffer.from(payloadContent, 'binary') : Buffer.from(payloadContent)
                        data = JSON.parse(contentBuf.toString())
                } catch (error) {
                        logger.error({ err: error, node: binaryNodeToString(node) }, 'failed to parse mex newsletter notification')
                        return
                }

                const operation = data?.operation ?? payloadNode?.attrs?.op_name
                let updates = data?.updates
                if (!updates) {
                        const linkedProfiles = data?.data?.xwa2_notify_linked_profiles
                        if (linkedProfiles) {
                                updates = [linkedProfiles]
                        }
                }

                if (!updates || !operation) {
                        logger.warn({ data }, 'invalid mex newsletter notification content')
                        return
                }

                logger.info({ operation, updates }, 'got mex newsletter notification')

                switch (operation) {
                        case 'NotificationNewsletterUpdate':
                                for (const update of updates) {
                                        if (update.jid && update.settings && Object.keys(update.settings).length > 0) {
                                                ev.emit('newsletter-settings.update', {
                                                        id: update.jid,
                                                        update: update.settings
                                                })
                                        }
                                }

                                break

                        case 'NotificationNewsletterAdminPromote':
                                for (const update of updates) {
                                        if (update.jid && update.user) {
                                                ev.emit('newsletter-participants.update', {
                                                        id: update.jid,
                                                        author: node.attrs.from!,
                                                        user: update.user,
                                                        new_role: 'ADMIN',
                                                        action: 'promote'
                                                })
                                        }
                                }

                                break

                        case 'NotificationLinkedProfilesUpdates':
                                for (const update of updates) {
                                        const lid = update?.jid
                                        const addedProfiles = Array.isArray(update?.added_profiles) ? update.added_profiles : []
                                        const mappings = []
                                        for (const profile of addedProfiles) {
                                                const pn = typeof profile === 'string' ? profile : (profile?.pn ?? profile?.jid ?? null)
                                                if (lid && pn) {
                                                        const mapping = { lid, pn }
                                                        ev.emit('lid-mapping.update', mapping)
                                                        mappings.push(mapping)
                                                }
                                        }

                                        await signalRepository.lidMapping.storeLIDPNMappings(mappings)
                                }

                                break

                        default:
                                logger.info({ operation, data }, 'unhandled mex newsletter notification')
                                break
                }
        }

        const handleNewsletterNotification = async (node: BinaryNode) => {
                const from = node.attrs.from!
                const child = getAllBinaryNodeChildren(node)[0]!
                const author = node.attrs.participant!

                logger.info({ from, child }, 'got newsletter notification')

                switch (child.tag) {
                        case 'reaction':
                                const reactionUpdate = {
                                        id: from,
                                        server_id: child.attrs.message_id!,
                                        reaction: {
                                                code: getBinaryNodeChildString(child, 'reaction'),
                                                count: 1
                                        }
                                }
                                ev.emit('newsletter.reaction', reactionUpdate)
                                break

                        case 'view':
                                const viewUpdate = {
                                        id: from,
                                        server_id: child.attrs.message_id!,
                                        count: parseInt(child.content?.toString() || '0', 10)
                                }
                                ev.emit('newsletter.view', viewUpdate)
                                break

                        case 'participant':
                                const participantUpdate = {
                                        id: from,
                                        author,
                                        user: child.attrs.jid!,
                                        action: child.attrs.action!,
                                        new_role: child.attrs.role!
                                }
                                ev.emit('newsletter-participants.update', participantUpdate)
                                break

                        case 'update':
                                const settingsNode = getBinaryNodeChild(child, 'settings')
                                if (settingsNode) {
                                        const update: Record<string, any> = {}
                                        const nameNode = getBinaryNodeChild(settingsNode, 'name')
                                        if (nameNode?.content) update.name = nameNode.content.toString()

                                        const descriptionNode = getBinaryNodeChild(settingsNode, 'description')
                                        if (descriptionNode?.content) update.description = descriptionNode.content.toString()

                                        ev.emit('newsletter-settings.update', {
                                                id: from,
                                                update
                                        })
                                }

                                break

                        case 'message':
                                const plaintextNode = getBinaryNodeChild(child, 'plaintext')
                                if (plaintextNode?.content) {
                                        try {
                                                const contentBuf =
                                                        typeof plaintextNode.content === 'string'
                                                                ? Buffer.from(plaintextNode.content, 'binary')
                                                                : Buffer.from(plaintextNode.content as Uint8Array)
                                                const messageProto = proto.Message.decode(contentBuf).toJSON()
                                                const fullMessage = proto.WebMessageInfo.fromObject({
                                                        key: {
                                                                remoteJid: from,
                                                                id: child.attrs.message_id || child.attrs.server_id,
                                                                fromMe: false
                                                        },
                                                        message: messageProto,
                                                        messageTimestamp: +child.attrs.t!
                                                }).toJSON() as WAMessage
                                                await upsertMessage(fullMessage, 'append')
                                                logger.info('Processed plaintext newsletter message')
                                        } catch (error) {
                                                logger.error({ error }, 'Failed to decode plaintext newsletter message')
                                        }
                                }

                                break

                        default:
                                logger.warn({ node }, 'Unknown newsletter notification')
                                break
                }
        }

        const sendMessageAck = async (node: BinaryNode, errorCode?: number) => {
                const stanza = buildAckStanza(node, errorCode, authState.creds.me!.id)
                logger.debug({ recv: { tag: node.tag, attrs: node.attrs }, sent: stanza.attrs }, 'sent ack')
                await sendNode(stanza)
        }

        const rejectCall = async (callId: string, callFrom: string) => {
                const stanza: BinaryNode = {
                        tag: 'call',
                        attrs: {
                                from: authState.creds.me!.id,
                                to: callFrom
                        },
                        content: [
                                {
                                        tag: 'reject',
                                        attrs: {
                                                'call-id': callId,
                                                'call-creator': callFrom,
                                                count: '0'
                                        },
                                        content: undefined
                                }
                        ]
                }
                await query(stanza)
        }

        const acceptCall = async (callId: string, callFrom: string) => {
		const stanza: BinaryNode = {
			tag: 'call',
			attrs: {
				from: authState.creds.me!.id,
				to: callFrom
			},
			content: [
				{
					tag: 'accept',
					attrs: {
						'call-id': callId,
						'call-creator': callFrom,
						count: '0'
					},
					content: undefined
				}
			]
		}
		await query(stanza)
	}

	const terminateCall = async (callId: string, callFrom: string) => {
		const stanza: BinaryNode = {
			tag: 'call',
			attrs: {
				from: authState.creds.me!.id,
				to: callFrom
			},
			content: [
				{
					tag: 'terminate',
					attrs: {
						'call-id': callId,
						'call-creator': callFrom,
						reason: 'user-terminated',
						count: '0'
					},
					content: undefined
				}
			]
		}
		await query(stanza)
	}

	/** Resolves to false when no retry receipt was sent (limit reached, or the message is our own). */
	const sendRetryRequest = async (node: BinaryNode, forceIncludeKeys = false): Promise<boolean> => {
                const { fullMessage } = decodeMessageNode(node, authState.creds.me!.id, authState.creds.me!.lid || '')
                const { key: msgKey } = fullMessage
                const msgId = msgKey.id!

                // Never send a retry receipt for our own message: it is the
                // echo of another of our devices, and a retry receipt to
                // ourselves makes the server tear the stream down.
                const senderJid = node.attrs.participant || node.attrs.from
                if (
                        msgKey.fromMe ||
                        (!!senderJid &&
                                (areJidsSameUser(senderJid, authState.creds.me?.id) ||
                                        (!!authState.creds.me?.lid && areJidsSameUser(senderJid, authState.creds.me.lid))))
                ) {
                        logger.debug({ msgId }, 'skipping retry receipt for own message')
                        return false
                }

                if (messageRetryManager) {
                        const key = `${msgId}:${msgKey?.participant}`

                        const cachedRetryCount = await getRetryCount(key, 0)

                        messageRetryManager.restoreRetryCount(msgId, cachedRetryCount)

                        if (messageRetryManager.hasExceededMaxRetries(msgId)) {
                                logger.debug({ msgId }, 'reached retry limit with new retry manager, clearing')
                                messageRetryManager.markRetryFailed(msgId)
                                return false
                        }

                        const retryCount = messageRetryManager.incrementRetryCount(msgId)

                        await msgRetryCache.set(key, retryCount)
                } else {
                        const key = `${msgId}:${msgKey?.participant}`
                        let retryCount = await getRetryCount(key, 0)
                        if (retryCount >= maxMsgRetryCount) {
                                logger.debug({ retryCount, msgId }, 'reached retry limit, clearing')
                                return false
                        }

                        retryCount += 1
                        await msgRetryCache.set(key, retryCount)
                }

                const key = `${msgId}:${msgKey?.participant}`
                const retryCount = (await msgRetryCache.get<number>(key)) || 1

                const { account, signedPreKey, signedIdentityKey: identityKey } = authState.creds
                const fromJid = node.attrs.from!

                let shouldRecreateSession = false
                let recreateReason = ''

                if (enableAutoSessionRecreation && messageRetryManager && retryCount > 1) {
                        try {
                                const sessionId = signalRepository.jidToSignalProtocolAddress(fromJid)
                                const hasSession = await signalRepository.validateSession(fromJid)
                                const result = messageRetryManager.shouldRecreateSession(fromJid, hasSession.exists)
                                shouldRecreateSession = result.recreate
                                recreateReason = result.reason

                                if (shouldRecreateSession) {
                                        logger.debug({ fromJid, retryCount, reason: recreateReason }, 'recreating session for retry')
                                        await authState.keys.set({ session: { [sessionId]: null } })
                                        forceIncludeKeys = true
                                }
                        } catch (error) {
                                logger.warn({ error, fromJid }, 'failed to check session recreation')
                        }
                }

                if (retryCount === 1 && !isExcludedPlaceholderNode(node) && !isPlaceholderTooOld(fullMessage.messageTimestamp)) {
                        if (messageRetryManager) {
                                messageRetryManager.schedulePhoneRequest(msgId, async () => {
                                        try {
                                                const requestId = await requestPlaceholderResend(msgKey, fullMessage)
                                                logger.debug(
                                                        `sendRetryRequest: requested placeholder resend (${requestId}) for message ${msgId} (scheduled)`
                                                )
                                        } catch (error) {
                                                logger.warn({ error, msgId }, 'failed to send scheduled phone request')
                                        }
                                })
                        } else {
                                const msgId = await requestPlaceholderResend(msgKey, fullMessage)
                                logger.debug(`sendRetryRequest: requested placeholder resend for message ${msgId}`)
                        }
                }

                const deviceIdentity = encodeSignedDeviceIdentity(account!, true)
                let sent = false
                try {
                await authState.keys.transaction(async () => {
                        const receipt: BinaryNode = {
                                tag: 'receipt',
                                attrs: {
                                        id: msgId,
                                        type: 'retry',
                                        to: node.attrs.from!
                                },
                                content: [
                                        {
                                                tag: 'retry',
                                                attrs: {
                                                        count: retryCount.toString(),
                                                        id: node.attrs.id!,
                                                        t: node.attrs.t!,
                                                        v: '1',
                                                        error: '0'
                                                }
                                        },
                                        {
                                                tag: 'registration',
                                                attrs: {},
                                                content: encodeBigEndian(authState.creds.registrationId)
                                        }
                                ]
                        }

                        if (node.attrs.recipient) {
                                receipt.attrs.recipient = node.attrs.recipient
                        }

                        if (node.attrs.participant) {
                                receipt.attrs.participant = node.attrs.participant
                        }

                        if (retryCount >= 1 || forceIncludeKeys || shouldRecreateSession) {
                                const { update, preKeys } = await getNextPreKeys(authState, 1)

                                const [keyId] = Object.keys(preKeys)
                                const key = preKeys[+keyId!]

                                const content = receipt.content! as BinaryNode[]
                                content.push({
                                        tag: 'keys',
                                        attrs: {},
                                        content: [
                                                { tag: 'type', attrs: {}, content: Buffer.from(KEY_BUNDLE_TYPE) },
                                                { tag: 'identity', attrs: {}, content: identityKey.public },
                                                xmppPreKey(key!, +keyId!),
                                                xmppSignedPreKey(signedPreKey),
                                                { tag: 'device-identity', attrs: {}, content: deviceIdentity }
                                        ]
                                })

                                ev.emit('creds.update', update)
                        }

                        await sendNode(receipt)
                        sent = true

                        logger.info({ msgAttrs: node.attrs, retryCount }, 'sent retry receipt')
                }, authState?.creds?.me?.id || 'sendRetryRequest')
                } catch (err) {
                        // the keys are committed after the send, so the receipt can be out already
                        if (!sent) throw err
                        logger.error({ err, msgId }, 'sent retry receipt, but failed to save its keys')
                }

                return true
        }

        const reissueTcTokenAfterIdentityChange = (from: string): void => {
                void (async () => {
                        const normalizedJid = jidNormalizedUser(from)
                        const tcJid = await resolveTcTokenJid(normalizedJid, getLIDForPN)
                        const tcTokenData = await authState.keys.get('tctoken', [tcJid])
                        const senderTs = tcTokenData?.[tcJid]?.senderTimestamp

                        if (senderTs === null || senderTs === undefined || isTcTokenExpired(senderTs)) {
                                return
                        }

                        logger.debug({ jid: normalizedJid, senderTimestamp: senderTs }, 'identity changed, re-issuing tctoken')
                        const getPNForLID = signalRepository.lidMapping.getPNForLID.bind(signalRepository.lidMapping)
                        const issueJid = await resolveIssuanceJid(
                                normalizedJid,
                                sock.serverProps.lidTrustedTokenIssueToLid,
                                getLIDForPN,
                                getPNForLID
                        )
                        const result = await issuePrivacyTokens([issueJid], senderTs)
                        await storeTcTokensFromIqResult({
                                result,
                                fallbackJid: tcJid,
                                keys: authState.keys,
                                getLIDForPN,
                                onNewJidStored: trackTcTokenJid
                        })
                })().catch(err => {
                        logger.debug({ jid: from, err: err?.message }, 'failed to re-issue tctoken after identity change')
                })
        }

        // Mirrors WAWeb/Handle/PreKeyLow.js: skip a re-issued notification with the same stanza id.
        const inFlightPreKeyLow = new Set<string>()

        const handleEncryptNotification = async (node: BinaryNode) => {
                const from = node.attrs.from
                if (from === S_WHATSAPP_NET) {
                        await handleServerEncryptNotification(node, { query, uploadPreKeys, inFlightPreKeyLow, logger })
                } else {
                        const result = await handleIdentityChange(node, {
                                meId: authState.creds.me?.id,
                                meLid: authState.creds.me?.lid,
                                validateSession: signalRepository.validateSession,
                                assertSessions,
                                debounceCache: identityAssertDebounce,
                                logger,
                                onBeforeSessionRefresh: reissueTcTokenAfterIdentityChange
                        })

                        if (result.action === 'no_identity_node') {
                                logger.info({ node }, 'unknown encrypt notification')
                        }
                }
        }

        const handleGroupNotification = (fullNode: BinaryNode, child: BinaryNode, msg: Partial<WAMessage>) => {

                const actingParticipantLid = fullNode.attrs.participant
                const actingParticipantPn = fullNode.attrs.participant_pn
                const actingParticipantUsername = fullNode.attrs.participant_username

                const affectedParticipantLid = getBinaryNodeChild(child, 'participant')?.attrs?.jid || actingParticipantLid!
                const affectedParticipantPn = getBinaryNodeChild(child, 'participant')?.attrs?.phone_number || actingParticipantPn!

                switch (child?.tag) {
                        case 'create':
                                const metadata = extractGroupMetadata(child)

                                msg.messageStubType = WAMessageStubType.GROUP_CREATE
                                msg.messageStubParameters = [metadata.subject]
                                msg.key = { participant: metadata.owner, participantAlt: metadata.ownerPn }

                                ev.emit('chats.upsert', [
                                        {
                                                id: metadata.id,
                                                name: metadata.subject,
                                                conversationTimestamp: metadata.creation
                                        }
                                ])
                                ev.emit('groups.upsert', [
                                        {
                                                ...metadata,
                                                author: actingParticipantLid,
                                                authorPn: actingParticipantPn,
                                                authorUsername: actingParticipantUsername
                                        }
                                ])
                                break
                        case 'ephemeral':
                        case 'not_ephemeral':
                                msg.message = {
                                        protocolMessage: {
                                                type: proto.Message.ProtocolMessage.Type.EPHEMERAL_SETTING,
                                                ephemeralExpiration: +(child.attrs.expiration || 0)
                                        }
                                }
                                break
                        case 'modify':
                                const oldNumber = getBinaryNodeChildren(child, 'participant').map(p => p.attrs.jid!)
                                msg.messageStubParameters = oldNumber || []
                                msg.messageStubType = WAMessageStubType.GROUP_PARTICIPANT_CHANGE_NUMBER
                                break
                        case 'promote':
                        case 'demote':
                        case 'remove':
                        case 'add':
                        case 'leave':
                                const stubType = `GROUP_PARTICIPANT_${child.tag.toUpperCase()}`
                                msg.messageStubType = WAMessageStubType[stubType as keyof typeof WAMessageStubType]

                                const participants = getBinaryNodeChildren(child, 'participant').map(({ attrs }) => {
                                        return {
                                                id: attrs.jid!,
                                                phoneNumber: isLidUser(attrs.jid) && isPnUser(attrs.phone_number) ? attrs.phone_number : undefined,
                                                lid: isPnUser(attrs.jid) && isLidUser(attrs.lid) ? attrs.lid : undefined,
                                                username: attrs.participant_username || attrs.username || undefined,
                                                admin: (attrs.type || null) as GroupParticipant['admin']
                                        }
                                })

                                if (
                                        participants.length === 1 &&
                                        (areJidsSameUser(participants[0]!.id, actingParticipantLid) ||
                                                areJidsSameUser(participants[0]!.id, actingParticipantPn)) &&
                                        child.tag === 'remove'
                                ) {
                                        msg.messageStubType = WAMessageStubType.GROUP_PARTICIPANT_LEAVE
                                }

                                msg.messageStubParameters = participants.map(a => JSON.stringify(a))
                                break
                        case 'subject':
                                msg.messageStubType = WAMessageStubType.GROUP_CHANGE_SUBJECT
                                msg.messageStubParameters = [child.attrs.subject!]
                                break
                        case 'description':
                                const description = getBinaryNodeChild(child, 'body')?.content?.toString()
                                msg.messageStubType = WAMessageStubType.GROUP_CHANGE_DESCRIPTION
                                msg.messageStubParameters = description ? [description] : undefined
                                break
                        case 'announcement':
                        case 'not_announcement':
                                msg.messageStubType = WAMessageStubType.GROUP_CHANGE_ANNOUNCE
                                msg.messageStubParameters = [child.tag === 'announcement' ? 'on' : 'off']
                                break
                        case 'locked':
                        case 'unlocked':
                                msg.messageStubType = WAMessageStubType.GROUP_CHANGE_RESTRICT
                                msg.messageStubParameters = [child.tag === 'locked' ? 'on' : 'off']
                                break
                        case 'invite':
                                msg.messageStubType = WAMessageStubType.GROUP_CHANGE_INVITE_LINK
                                msg.messageStubParameters = [child.attrs.code!]
                                break
                        case 'member_add_mode':
                                const addMode = child.content
                                if (addMode) {
                                        msg.messageStubType = WAMessageStubType.GROUP_MEMBER_ADD_MODE
                                        msg.messageStubParameters = [addMode.toString()]
                                }

                                break
                        case 'membership_approval_mode':
                                const approvalMode = getBinaryNodeChild(child, 'group_join')
                                if (approvalMode) {
                                        msg.messageStubType = WAMessageStubType.GROUP_MEMBERSHIP_JOIN_APPROVAL_MODE
                                        msg.messageStubParameters = [approvalMode.attrs.state!]
                                }

                                break
                        case 'created_membership_requests':
                                msg.messageStubType = WAMessageStubType.GROUP_MEMBERSHIP_JOIN_APPROVAL_REQUEST_NON_ADMIN_ADD
                                msg.messageStubParameters = [
                                        JSON.stringify({ lid: affectedParticipantLid, pn: affectedParticipantPn }),
                                        'created',
                                        child.attrs.request_method!
                                ]
                                break
                        case 'revoked_membership_requests':
                                const isDenied = areJidsSameUser(affectedParticipantLid, actingParticipantLid)
                                msg.messageStubType = WAMessageStubType.GROUP_MEMBERSHIP_JOIN_APPROVAL_REQUEST_NON_ADMIN_ADD
                                msg.messageStubParameters = [
                                        JSON.stringify({ lid: affectedParticipantLid, pn: affectedParticipantPn }),
                                        isDenied ? 'revoked' : 'rejected'
                                ]
                                break
                }
        }

        const handleDevicesNotification = async (node: BinaryNode) => {
                const [child] = getAllBinaryNodeChildren(node)
                const from = jidNormalizedUser(node.attrs.from)

                if (!child) {
                        logger.debug({ from }, 'devices notification missing child, skipping')
                        return
                }

                const tag = child.tag as 'add' | 'remove' | 'update'
                const deviceHash = child.attrs.device_hash
                const devices = getBinaryNodeChildren(child, 'device')

                if (areJidsSameUser(from, authState.creds.me!.id) || areJidsSameUser(from, authState.creds.me!.lid)) {
                        const deviceJids = devices.map(d => d.attrs.jid)
                        logger.info({ deviceJids }, 'got my own devices')
                }

                if (!devices.length) {
                        logger.debug({ from, tag }, 'no devices in notification, skipping')
                        return
                }

                type DecodedDevice = { jid: string; user: string; server: string; device?: number }
                const decoded: DecodedDevice[] = []
                for (const d of devices) {
                        const jid = d.attrs.jid
                        if (!jid) continue
                        const parts = jidDecode(jid)
                        if (!parts) {
                                logger.debug({ jid }, 'failed to decode device jid, skipping')
                                continue
                        }

                        decoded.push({ jid, user: parts.user, server: parts.server, device: parts.device })
                }

                if (!decoded.length) return

                await devicesMutex.mutex(async () => {
                        const byUser = new Map<string, DecodedDevice[]>()
                        for (const d of decoded) {
                                const list = byUser.get(d.user) || []
                                list.push(d)
                                byUser.set(d.user, list)
                        }

                        for (const [user, entries] of byUser) {
                                if (tag === 'update') {
                                        logger.debug({ user }, `${user}'s device list updated, dropping cached devices`)
                                        await userDevicesCache?.del(user)
                                        continue
                                }

                                if (tag === 'remove') {
                                        await signalRepository.deleteSession(entries.map(e => e.jid))
                                }

                                const existingCache: JidWithDevice[] = (await userDevicesCache?.get<JidWithDevice[]>(user)) || []
                                if (!existingCache.length) {
                                        logger.debug({ user, tag }, 'device list not cached, deferring to USync refresh')
                                        continue
                                }

                                const affected = new Set(entries.map(e => e.device))
                                let updatedDevices: JidWithDevice[]
                                switch (tag) {
                                        case 'add':
                                                logger.info({ deviceHash, count: entries.length }, 'devices added')
                                                updatedDevices = [
                                                        ...existingCache.filter(d => !affected.has(d.device)),
                                                        ...entries.map(e => ({ user: e.user, device: e.device }))
                                                ]
                                                break
                                        case 'remove':
                                                logger.info({ deviceHash, count: entries.length }, 'devices removed')
                                                updatedDevices = existingCache.filter(d => !affected.has(d.device))
                                                break
                                        default:
                                                logger.debug({ tag }, 'unknown device list change tag')
                                                continue
                                }

                                if (updatedDevices.length === 0) {
                                        await userDevicesCache?.del(user)
                                } else {
                                        await userDevicesCache?.set(user, updatedDevices)
                                }
                        }
                })
        }

        const processNotification = async (node: BinaryNode) => {
                const result: Partial<WAMessage> = {}
                const [child] = getAllBinaryNodeChildren(node)
                const nodeType = node.attrs.type
                const from = jidNormalizedUser(node.attrs.from)

                switch (nodeType) {
                        case 'newsletter':
                                await handleNewsletterNotification(node)
                                break
                        case 'mex':
                                await handleMexNotification(node)
                                break
                        case 'w:gp2':
                                handleGroupNotification(node, child!, result)
                                break
                        case 'mediaretry':
                                const event = decodeMediaRetryNode(node)
                                ev.emit('messages.media-update', [event])
                                break
                        case 'encrypt':
                                await handleEncryptNotification(node)
                                break
                        case 'devices':
                                try {
                                        await handleDevicesNotification(node)
                                } catch (error) {
                                        logger.error({ error, node }, 'failed to handle devices notification')
                                }

                                break
                        case 'server_sync':
                                const update = getBinaryNodeChild(node, 'collection')
                                if (update) {
                                        const name = update.attrs.name as WAPatchName
                                        await resyncAppState([name], false)
                                }

                                break
                        case 'picture':
                                const setPicture = getBinaryNodeChild(node, 'set')
                                const delPicture = getBinaryNodeChild(node, 'delete')

                                ev.emit('contacts.update', [
                                        {
                                                id: jidNormalizedUser(node?.attrs?.from) || (setPicture || delPicture)?.attrs?.hash || '',
                                                imgUrl: setPicture ? 'changed' : 'removed'
                                        }
                                ])

                                if (isJidGroup(from)) {
                                        const node = setPicture || delPicture
                                        result.messageStubType = WAMessageStubType.GROUP_CHANGE_ICON

                                        if (setPicture) {
                                                result.messageStubParameters = [setPicture.attrs.id!]
                                        }

                                        result.participant = node?.attrs.author
                                        result.key = {
                                                ...(result.key || {}),
                                                participant: setPicture?.attrs.author
                                        }
                                }

                                break
                        case 'account_sync':
                                if (child!.tag === 'disappearing_mode') {
                                        const newDuration = +child!.attrs.duration!
                                        const timestamp = +child!.attrs.t!

                                        logger.info({ newDuration }, 'updated account disappearing mode')

                                        ev.emit('creds.update', {
                                                accountSettings: {
                                                        ...authState.creds.accountSettings,
                                                        defaultDisappearingMode: {
                                                                ephemeralExpiration: newDuration,
                                                                ephemeralSettingTimestamp: timestamp
                                                        }
                                                }
                                        })
                                } else if (child!.tag === 'blocklist') {
                                        const blocklists = getBinaryNodeChildren(child, 'item')

                                        for (const { attrs } of blocklists) {
                                                const blocklist = [attrs.jid!]
                                                const type = attrs.action === 'block' ? 'add' : 'remove'
                                                ev.emit('blocklist.update', { blocklist, type })
                                        }
                                }

                                break
                        case 'link_code_companion_reg':
                                const linkCodeCompanionReg = getBinaryNodeChild(node, 'link_code_companion_reg')
                                const ref = toRequiredBuffer(getBinaryNodeChildBuffer(linkCodeCompanionReg, 'link_code_pairing_ref'))
                                const primaryIdentityPublicKey = toRequiredBuffer(
                                        getBinaryNodeChildBuffer(linkCodeCompanionReg, 'primary_identity_pub')
                                )
                                const primaryEphemeralPublicKeyWrapped = toRequiredBuffer(
                                        getBinaryNodeChildBuffer(linkCodeCompanionReg, 'link_code_pairing_wrapped_primary_ephemeral_pub')
                                )
                                const codePairingPublicKey = await decipherLinkPublicKey(primaryEphemeralPublicKeyWrapped)
                                const companionSharedKey = Curve.sharedKey(
                                        authState.creds.pairingEphemeralKeyPair.private,
                                        codePairingPublicKey
                                )
                                const random = randomBytes(32)
                                const linkCodeSalt = randomBytes(32)
                                const linkCodePairingExpanded = hkdf(companionSharedKey, 32, {
                                        salt: linkCodeSalt,
                                        info: 'link_code_pairing_key_bundle_encryption_key'
                                })
                                const encryptPayload = Buffer.concat([
                                        Buffer.from(authState.creds.signedIdentityKey.public),
                                        primaryIdentityPublicKey,
                                        random
                                ])
                                const encryptIv = randomBytes(12)
                                const encrypted = aesEncryptGCM(encryptPayload, linkCodePairingExpanded, encryptIv, Buffer.alloc(0))
                                const encryptedPayload = Buffer.concat([linkCodeSalt, encryptIv, encrypted])
                                const identitySharedKey = Curve.sharedKey(authState.creds.signedIdentityKey.private, primaryIdentityPublicKey)
                                const identityPayload = Buffer.concat([companionSharedKey, identitySharedKey, random])
                                authState.creds.advSecretKey = Buffer.from(hkdf(identityPayload, 32, { info: 'adv_secret' })).toString('base64')
                                await query({
                                        tag: 'iq',
                                        attrs: {
                                                to: S_WHATSAPP_NET,
                                                type: 'set',
                                                id: sock.generateMessageTag(),
                                                xmlns: 'md'
                                        },
                                        content: [
                                                {
                                                        tag: 'link_code_companion_reg',
                                                        attrs: {
                                                                jid: authState.creds.me!.id,
                                                                stage: 'companion_finish'
                                                        },
                                                        content: [
                                                                {
                                                                        tag: 'link_code_pairing_wrapped_key_bundle',
                                                                        attrs: {},
                                                                        content: encryptedPayload
                                                                },
                                                                {
                                                                        tag: 'companion_identity_public',
                                                                        attrs: {},
                                                                        content: authState.creds.signedIdentityKey.public
                                                                },
                                                                {
                                                                        tag: 'link_code_pairing_ref',
                                                                        attrs: {},
                                                                        content: ref
                                                                }
                                                        ]
                                                }
                                        ]
                                })
                                authState.creds.registered = true
                                ev.emit('creds.update', authState.creds)
                                break
                        case 'privacy_token':
                                await handlePrivacyTokenNotification(node)
                                break
                }

                if (Object.keys(result).length) {
                        return result
                }
        }

        const tcTokenKnownJids = new Set<string>()

        const tcTokenIndexLoaded = (async () => {
                try {
                        const jids = await readTcTokenIndex(authState.keys)
                        for (const jid of jids) tcTokenKnownJids.add(jid)
                        logger.debug({ count: tcTokenKnownJids.size }, 'loaded tctoken index')
                } catch (err: any) {
                        logger.warn({ err: err?.message }, 'failed to load tctoken index')
                }
        })()

        let tcTokenIndexTimer: ReturnType<typeof setTimeout> | undefined

        async function flushTcTokenIndex() {
                if (tcTokenIndexTimer) {
                        clearTimeout(tcTokenIndexTimer)
                        tcTokenIndexTimer = undefined
                }

                const write = await buildMergedTcTokenIndexWrite(authState.keys, tcTokenKnownJids)
                return authState.keys.set({ tctoken: write })
        }

        function scheduleTcTokenIndexSave() {
                if (tcTokenIndexTimer) {
                        clearTimeout(tcTokenIndexTimer)
                }

                tcTokenIndexTimer = setTimeout(() => {
                        tcTokenIndexTimer = undefined
                        flushTcTokenIndex().catch(err => {
                                logger.warn({ err: err?.message }, 'failed to save tctoken index')
                        })
                }, 5000)
        }

        function trackTcTokenJid(jid: string) {
                if (jid && jid !== TC_TOKEN_INDEX_KEY && !tcTokenKnownJids.has(jid)) {
                        tcTokenKnownJids.add(jid)
                        scheduleTcTokenIndexSave()
                }
        }

        const handlePrivacyTokenNotification = async (node: BinaryNode) => {
                const tokensNode = getBinaryNodeChild(node, 'tokens')
                if (!tokensNode) return

                const from = jidNormalizedUser(node.attrs.from)

                const senderLid =
                        node.attrs.sender_lid && isLidUser(jidNormalizedUser(node.attrs.sender_lid))
                                ? jidNormalizedUser(node.attrs.sender_lid)
                                : undefined
                const fallbackJid = senderLid ?? (await resolveTcTokenJid(from, getLIDForPN))

                logger.debug({ from, storageJid: fallbackJid }, 'processing privacy token notification')

                await storeTcTokensFromIqResult({
                        result: node,
                        fallbackJid,
                        keys: authState.keys,
                        getLIDForPN,
                        onNewJidStored: trackTcTokenJid
                })
        }

        async function decipherLinkPublicKey(data: Uint8Array | Buffer) {
                const buffer = toRequiredBuffer(data)
                const salt = buffer.slice(0, 32)
                const secretKey = await derivePairingCodeKey(authState.creds.pairingCode!, salt)
                const iv = buffer.slice(32, 48)
                const payload = buffer.slice(48, 80)
                return aesDecryptCTR(payload, secretKey, iv)
        }

        function toRequiredBuffer(data: Uint8Array | Buffer | undefined) {
                if (data === undefined) {
                        throw new Boom('Invalid buffer', { statusCode: 400 })
                }

                return data instanceof Buffer ? data : Buffer.from(data)
        }

        const willSendMessageAgain = async (id: string, participant: string) => {
                const key = `${id}:${participant}`
                const retryCount = await getRetryCount(key, 0)
                return retryCount < maxMsgRetryCount
        }

        const updateSendMessageAgainCount = async (id: string, participant: string) => {
                const key = `${id}:${participant}`
                const newValue = (await getRetryCount(key, 0)) + 1
                await msgRetryCache.set(key, newValue)
        }

        const sendMessagesAgain = async (
                key: WAMessageKey,
                ids: string[],
                retryNode: BinaryNode,
                receiptNode: BinaryNode
        ) => {
                const remoteJid = key.remoteJid!
                const participant = key.participant || remoteJid

                const retryCount = +retryNode.attrs.count! || 1
                const msgId = ids[0]

                const msgs: (proto.IMessage | undefined)[] = []
                for (const id of ids) {
                        let msg: proto.IMessage | undefined

                        if (messageRetryManager) {
                                const cachedMsg = messageRetryManager.getRecentMessage(remoteJid, id)
                                if (cachedMsg) {
                                        // it stays in the cache for the other devices, so a patch hook must not change that one
                                        msg = hasMessagePatch
                                                ? proto.Message.fromObject(structuredClone(cachedMsg.message))
                                                : cachedMsg.message
                                        logger.debug({ jid: remoteJid, id }, 'found message in retry cache')

                                        messageRetryManager.markRetrySuccess(id, remoteJid, true)
                                }
                        }

                        if (!msg) {
                                msg = await getMessage({ ...key, id })
                                if (msg) {
                                        logger.debug({ jid: remoteJid, id }, 'found message via getMessage')
                                        if (messageRetryManager) {
                                                messageRetryManager.markRetrySuccess(id, remoteJid, true)
                                        }
                                }
                        }

                        msgs.push(msg)
                }

                const sendToAll = !jidDecode(participant)?.device

                const sessionId = signalRepository.jidToSignalProtocolAddress(participant)
                let injectedFromBundle = false

                const bundle = extractE2ESessionFromRetryReceipt(receiptNode)
                if (bundle) {
                        try {
                                await signalRepository.injectE2ESession({ jid: participant, session: bundle })
                                injectedFromBundle = true
                                logger.debug({ participant, retryCount }, 'injected session from retry receipt key bundle')
                        } catch (error) {
                                logger.warn({ error, participant }, 'failed to inject session from retry receipt')
                        }
                }

                if (!injectedFromBundle) {
                        const receivedRegId = getBinaryNodeChildUInt(receiptNode, 'registration', 4)
                        if (typeof receivedRegId === 'number' && Number.isInteger(receivedRegId)) {
                                const info = await signalRepository.getSessionInfo(participant)
                                if (info && info.registrationId !== 0 && info.registrationId !== receivedRegId) {
                                        logger.info(
                                                { participant, stored: info.registrationId, received: receivedRegId },
                                                'reg id mismatch on retry without bundle, deleting session'
                                        )
                                        await authState.keys.set({ session: { [sessionId]: null } })
                                }
                        }
                }

                const BASE_KEY_CHECK_RETRY = 2
                if (msgId && messageRetryManager) {
                        const info = await signalRepository.getSessionInfo(participant)
                        if (info) {
                                if (retryCount === BASE_KEY_CHECK_RETRY) {
                                        messageRetryManager.saveBaseKey(sessionId, msgId, info.baseKey)
                                } else if (retryCount > BASE_KEY_CHECK_RETRY) {
                                        if (messageRetryManager.hasSameBaseKey(sessionId, msgId, info.baseKey)) {
                                                logger.warn({ participant, retryCount }, 'base key collision on retry, forcing fresh session')
                                                await authState.keys.set({ session: { [sessionId]: null } })
                                        }

                                        messageRetryManager.deleteBaseKey(sessionId, msgId)
                                }
                        }
                }

                let shouldRecreateSession = false
                let recreateReason = ''

                if (enableAutoSessionRecreation && messageRetryManager && retryCount > 1 && !injectedFromBundle) {
                        try {

                                const hasSession = await signalRepository.validateSession(participant)
                                const result = messageRetryManager.shouldRecreateSession(participant, hasSession.exists)
                                shouldRecreateSession = result.recreate
                                recreateReason = result.reason

                                if (shouldRecreateSession) {
                                        logger.debug({ participant, retryCount, reason: recreateReason }, 'recreating session for outgoing retry')
                                        await authState.keys.set({ session: { [sessionId]: null } })
                                }
                        } catch (error) {
                                logger.warn({ error, participant }, 'failed to check session recreation for outgoing retry')
                        }
                }

                if (!injectedFromBundle) {
                        await assertSessions([participant], true)
                }

                if (isJidGroup(remoteJid)) {
                        await authState.keys.set({ 'sender-key-memory': { [remoteJid]: null } })
                }

                logger.debug(
                        { participant, sendToAll, shouldRecreateSession, recreateReason, injectedFromBundle },
                        'prepared session for retry resend'
                )

                for (const [i, msg] of msgs.entries()) {
                        if (!ids[i]) continue

                        if (msg && (await willSendMessageAgain(ids[i], participant))) {
                                await updateSendMessageAgainCount(ids[i], participant)
                                const msgRelayOpts: MessageRelayOptions = { messageId: ids[i] }

                                if (sendToAll) {
                                        msgRelayOpts.useUserDevicesCache = false
                                } else {
                                        msgRelayOpts.participant = {
                                                jid: participant,
                                                count: +retryNode.attrs.count!
                                        }
                                }

                                await relayMessage(key.remoteJid!, msg, msgRelayOpts)
                        } else {
                                logger.debug({ jid: key.remoteJid, id: ids[i] }, 'recv retry request, but message not available')
                        }
                }
        }

        const handleReceipt = async (node: BinaryNode) => {
                const { attrs, content } = node
                const isLid = attrs.from!.includes('lid')
                const isNodeFromMe = areJidsSameUser(
                        attrs.participant || attrs.from,
                        isLid ? authState.creds.me?.lid : authState.creds.me?.id
                )
                const remoteJid = !isNodeFromMe || isJidGroup(attrs.from) ? attrs.from : attrs.recipient
                const fromMe = !attrs.recipient || ((attrs.type === 'retry' || attrs.type === 'sender') && isNodeFromMe)

                const key: proto.IMessageKey = {
                        remoteJid,
                        id: '',
                        fromMe,
                        participant: attrs.participant
                }

                const ids = [attrs.id!]
                if (Array.isArray(content)) {
                        const items = getBinaryNodeChildren(content[0], 'item')
                        ids.push(...items.map(i => i.attrs.id!))
                }

                try {
                        await Promise.all([
                                receiptMutex.mutex(async () => {
                                        const status = getStatusFromReceiptType(attrs.type)
                                        if (
                                                typeof status !== 'undefined' &&
                                                (status >= proto.WebMessageInfo.Status.SERVER_ACK || !isNodeFromMe)
                                        ) {
                                                if (isJidGroup(remoteJid) || isJidStatusBroadcast(remoteJid!)) {
                                                        if (attrs.participant) {
                                                                const updateKey: keyof MessageUserReceipt =
                                                                        status === proto.WebMessageInfo.Status.DELIVERY_ACK ? 'receiptTimestamp' : 'readTimestamp'
                                                                ev.emit(
                                                                        'message-receipt.update',
                                                                        ids.map(id => ({
                                                                                key: { ...key, id },
                                                                                receipt: {
                                                                                        userJid: jidNormalizedUser(attrs.participant),
                                                                                        [updateKey]: +attrs.t!
                                                                                }
                                                                        }))
                                                                )
                                                        }
                                                } else {
                                                        ev.emit(
                                                                'messages.update',
                                                                ids.map(id => ({
                                                                        key: { ...key, id },
                                                                        update: { status, messageTimestamp: toNumber(+(attrs.t ?? 0)) }
                                                                }))
                                                        )
                                                }
                                        }

                                        if (attrs.type === 'retry') {
                                                key.participant = key.participant || attrs.from
                                                if (key.remoteJid) key.remoteJid = normalizeRetryChatJid(key.remoteJid)
                                                const retryNode = getBinaryNodeChild(node, 'retry')
                                                if (ids[0] && key.participant && (await willSendMessageAgain(ids[0], key.participant))) {
                                                        if (key.fromMe) {
                                                                try {
                                                                        await updateSendMessageAgainCount(ids[0], key.participant)
                                                                        logger.debug({ attrs, key }, 'recv retry request')
                                                                        await sendMessagesAgain(key, ids, retryNode!, node)
                                                                } catch (error: unknown) {
                                                                        logger.error(
                                                                                { key, ids, trace: error instanceof Error ? error.stack : 'Unknown error' },
                                                                                'error in sending message again'
                                                                        )
                                                                }
                                                        } else {
                                                                logger.info({ attrs, key }, 'recv retry for not fromMe message')
                                                        }
                                                } else {
                                                        logger.info({ attrs, key }, 'will not send message again, as sent too many times')
                                                }
                                        }
                                })
                        ])
                } finally {
                        await sendMessageAck(node).catch(ackErr => logger.error({ ackErr }, 'failed to ack receipt'))
                }
        }

        const handleNotification = async (node: BinaryNode) => {
                const remoteJid = node.attrs.from

                try {
                        await Promise.all([
                                notificationMutex.mutex(async () => {
                                        const msg = await processNotification(node)
                                        if (msg) {
                                                const fromMe = areJidsSameUser(node.attrs.participant || remoteJid, authState.creds.me!.id)
                                                const { senderAlt: participantAlt, addressingMode } = extractAddressingContext(node)
                                                msg.key = {
                                                        remoteJid,
                                                        fromMe,
                                                        participant: node.attrs.participant,
                                                        participantAlt,
                                                        participantUsername: node.attrs.participant_username,
                                                        addressingMode,
                                                        id: node.attrs.id,
                                                        ...(msg.key || {})
                                                }
                                                msg.participant ??= node.attrs.participant
                                                msg.messageTimestamp = +node.attrs.t!

                                                const fullMsg = proto.WebMessageInfo.fromObject(msg) as WAMessage
                                                await upsertMessage(fullMsg, 'append')
                                        }
                                })
                        ])
                } finally {
                        await sendMessageAck(node).catch(ackErr => logger.error({ ackErr }, 'failed to ack notification'))
                }
        }

        const handleMessage = async (node: BinaryNode) => {
                const encNode = getBinaryNodeChild(node, 'enc')
                if (encNode?.attrs.type === 'msmsg') {
                        logger.debug({ key: node.attrs.key }, 'ignored msmsg')
                        await sendMessageAck(node, NACK_REASONS.MissingMessageSecret)
                        return
                }

                let acked = false

                try {
                        const {
                                fullMessage: msg,
                                category,
                                author,
                                decrypt
                        } = decryptMessageNode(node, authState.creds.me!.id, authState.creds.me!.lid || '', signalRepository, logger)

                        if (msg.key.remoteJid?.endsWith('@newsletter') && node.attrs.server_id) {
                                (msg.key as any).server_id = node.attrs.server_id
                        }

                        const alt = msg.key.participantAlt || msg.key.remoteJidAlt
                        let pnLidPair: { pn: string; lid: string } | undefined
                        if (!!alt) {
                                const altServer = jidDecode(alt)?.server
                                const primaryJid = msg.key.participant || msg.key.remoteJid!
                                if (altServer === 'lid') {
                                        pnLidPair = { pn: primaryJid, lid: alt }
                                        if (!(await signalRepository.lidMapping.getPNForLID(alt))) {
                                                await signalRepository.lidMapping.storeLIDPNMappings([{ lid: alt, pn: primaryJid }])
                                                await migrateSenderSession(primaryJid, alt)
                                        }
                                } else if (altServer === 's.whatsapp.net' || altServer === 'hosted') {
                                        pnLidPair = { pn: alt, lid: primaryJid }
                                        await signalRepository.lidMapping.storeLIDPNMappings([{ lid: primaryJid, pn: alt }])
                                        await migrateSenderSession(alt, primaryJid)
                                }
                        }

                        await messageMutex.mutex(async () => {
                                const movesBefore = sessionMoveCount
                                await decrypt()

                                // Official #3647: two messages of one sender in different chats can wait
                                // for the same PN->LID move. If another chat moved the session while this
                                // one decrypted (or a fresh move finds one now), decrypt again instead of
                                // leaving a ciphertext stub / sleeping command.
                                if (
                                        pnLidPair &&
                                        msg.messageStubType === proto.WebMessageInfo.StubType.CIPHERTEXT &&
                                        msg.messageStubParameters?.[0] !== MISSING_KEYS_ERROR_TEXT &&
                                        msg.messageStubParameters?.[0] !== NO_MESSAGE_FOUND_ERROR_TEXT
                                ) {
                                        await signalRepository.lidMapping.storeLIDPNMappings([
                                                { lid: pnLidPair.lid, pn: pnLidPair.pn }
                                        ])
                                        await migrateSenderSession(pnLidPair.pn, pnLidPair.lid)
                                        if (sessionMoveCount !== movesBefore) {
                                                msg.messageStubType = undefined
                                                msg.messageStubParameters = undefined
                                                await decrypt()
                                        }
                                }

                                if (msg.key?.remoteJid && msg.key?.id && msg.message && messageRetryManager) {
                                        messageRetryManager.addRecentMessage(msg.key.remoteJid, msg.key.id, msg.message)
                                }

                                if (msg.messageStubType === proto.WebMessageInfo.StubType.CIPHERTEXT && msg.category !== 'peer') {
                                        if (msg?.messageStubParameters?.[0] === MISSING_KEYS_ERROR_TEXT && !msg.key.fromMe) {
                                                acked = true
                                                return sendMessageAck(node, NACK_REASONS.ParsingError)
                                        }

                                        if (msg.messageStubParameters?.[0] === NO_MESSAGE_FOUND_ERROR_TEXT) {
                                                const unavailableType = getBinaryNodeChild(node, 'unavailable')?.attrs?.type
                                                if (isExcludedPlaceholderNode(node) || isPlaceholderTooOld(msg.messageTimestamp)) {
                                                        logger.debug(
                                                                { msgId: msg.key.id, unavailableType },
                                                                'skipping placeholder resend for excluded or old unavailable message'
                                                        )
                                                        acked = true
                                                        // Own stub still emits below; returning
                                                        // swallowed the owner's message whole.
                                                        if (!msg.key.fromMe) {
                                                                return sendMessageAck(node)
                                                        }

                                                        await sendMessageAck(node)
                                                } else {

                                                const cleanKey: proto.IMessageKey = {
                                                        remoteJid: msg.key.remoteJid,
                                                        fromMe: msg.key.fromMe,
                                                        id: msg.key.id,
                                                        participant: placeholderParticipant(msg)
                                                }
                                                const msgData: Partial<WAMessage> = {
                                                        key: msg.key,
                                                        messageTimestamp: msg.messageTimestamp,
                                                        pushName: msg.pushName,
                                                        participant: msg.participant,
                                                        verifiedBizName: msg.verifiedBizName
                                                }
                                                requestPlaceholderResend(cleanKey, msgData)
                                                        .then(requestId => {
                                                                if (requestId && requestId !== 'RESOLVED') {
                                                                        logger.debug({ msgId: msg.key.id, requestId }, 'requested placeholder resend for unavailable message')
                                                                        ev.emit('messages.update', [
                                                                                {
                                                                                        key: msg.key,
                                                                                        update: { messageStubParameters: [NO_MESSAGE_FOUND_ERROR_TEXT, requestId] }
                                                                                }
                                                                        ])
                                                                }
                                                        })
                                                        .catch(err => {
                                                                logger.warn({ err, msgId: msg.key.id }, 'failed to request placeholder resend for unavailable message')
                                                        })
                                                acked = true
                                                await sendMessageAck(node)
                                                }
                                        } else {
                                                // A retry receipt only makes sense for a message from SOMEONE ELSE.
                                                // An undecryptable `fromMe` message is the echo of our own account
                                                // synced from another of our devices, encrypted under the ORIGINATING
                                                // device's session — not a session this client holds. A retry receipt
                                                // to ourselves makes the server answer with a stream error and tear
                                                // the stream down (surfaces as a 500 "bad session" close), so that
                                                // stays excluded. But acking and dropping it leaves a fresh device
                                                // unable to read its own phone's commands until some other traffic
                                                // happens to create the missing session/sender-key state. Instead ask
                                                // the phone for a placeholder resend — a peer-data-operation request,
                                                // not a retry receipt — so the phone re-sends the content (for group
                                                // messages this is also how the phone's sender key can arrive), then ack.
                                                if (msg.key.fromMe) {
                                                        if (isExcludedPlaceholderNode(node) || isPlaceholderTooOld(msg.messageTimestamp)) {
                                                                logger.debug(
                                                                        { msgId: msg.key.id },
                                                                        'skipping placeholder resend for excluded or old own message'
                                                                )
                                                                // Still emit the stub below: acking and
                                                                // returning here swallowed the owner's
                                                                // message whole — no stub, no execution.
                                                                acked = true
                                                                await sendMessageAck(node)
                                                        } else {

                                                        const cleanKey: proto.IMessageKey = {
                                                                remoteJid: msg.key.remoteJid,
                                                                fromMe: msg.key.fromMe,
                                                                id: msg.key.id,
                                                                participant: placeholderParticipant(msg)
                                                        }
                                                        const msgData: Partial<WAMessage> = {
                                                                key: msg.key,
                                                                messageTimestamp: msg.messageTimestamp,
                                                                pushName: msg.pushName,
                                                                participant: msg.participant,
                                                                verifiedBizName: msg.verifiedBizName
                                                        }
                                                        requestPlaceholderResend(cleanKey, msgData)
                                                                .then(requestId => {
                                                                        if (requestId && requestId !== 'RESOLVED') {
                                                                                logger.debug({ msgId: msg.key.id, requestId }, 'requested placeholder resend for undecryptable fromMe message')
                                                                        }
                                                                })
                                                                .catch(err => {
                                                                        logger.warn({ err, msgId: msg.key.id }, 'failed to request placeholder resend for undecryptable fromMe message')
                                                                })
                                                        }
                                                        // Emit the stub (fall through to upsertMessage):
                                                        // returning here meant the consumer never saw
                                                        // the owner's stub, so it could neither log it
                                                        // nor ask the phone itself, and the resent
                                                        // content had no stub to replace — own group
                                                        // commands neither stubbed nor executed.
                                                        acked = true
                                                        await sendMessageAck(node)
                                                } else {
                                                // Retry receipts are only for someone else's
                                                // message — never for our own (see above).
                                                if (isJidStatusBroadcast(msg.key.remoteJid!)) {
                                                        const messageAge = unixTimestampSeconds() - toNumber(msg.messageTimestamp)
                                                        if (messageAge > STATUS_EXPIRY_SECONDS) {
                                                                logger.debug(
                                                                        { msgId: msg.key.id, messageAge, remoteJid: msg.key.remoteJid },
                                                                        'skipping retry for expired status message'
                                                                )
                                                                acked = true
                                                                return sendMessageAck(node)
                                                        }
                                                }

                                                const errorMessage = msg?.messageStubParameters?.[0] || ''
                                                const isPreKeyError = errorMessage.includes('PreKey')

                                                logger.debug(`[handleMessage] Attempting retry request for failed decryption`)

                                                await retryMutex.mutex(async () => {
                                                        let retrySent = false
                                                        try {
                                                                if (!ws.isOpen) {
                                                                        logger.debug({ node }, 'Connection closed, skipping retry')
                                                                        return
                                                                }

                                                                if (isPreKeyError) {
                                                                        logger.info({ error: errorMessage }, 'PreKey error detected, uploading and retrying')

                                                                        try {
                                                                                logger.debug('Uploading pre-keys for error recovery')
                                                                                await uploadPreKeys(5)
                                                                                logger.debug('Waiting for server to process new pre-keys')
                                                                                await delay(1000)
                                                                        } catch (uploadErr) {
                                                                                logger.error({ uploadErr }, 'Pre-key upload failed, proceeding with retry anyway')
                                                                        }
                                                                }

                                                                const encNode = getBinaryNodeChild(node, 'enc')
                                                                retrySent = await sendRetryRequest(node, !encNode)
                                                                if (retryRequestDelayMs) {
                                                                        await delay(retryRequestDelayMs)
                                                                }
                                                        } catch (err) {
                                                                logger.error({ err, isPreKeyError }, 'Failed to handle retry, attempting basic retry')
                                                                if (!retrySent) {
                                                                        try {
                                                                                const encNode = getBinaryNodeChild(node, 'enc')
                                                                                retrySent = await sendRetryRequest(node, !encNode)
                                                                        } catch (retryErr) {
                                                                                logger.error({ retryErr }, 'Failed to send retry after error handling')
                                                                        }
                                                                }
                                                        }

                                                        acked = true
                                                        if (!retrySent && ws.isOpen) {
                                                                await sendMessageAck(node)
                                                        }
                                                })
                                                }
                                        }
                                } else {
                                        if (messageRetryManager && msg.key.id) {
                                                messageRetryManager.cancelPendingPhoneRequest(msg.key.id)
                                        }

                                        const isNewsletter = isJidNewsletter(msg.key.remoteJid!)
                                        if (!isNewsletter) {
                                                let type: MessageReceiptType = undefined
                                                let participant = msg.key.participant
                                                if (category === 'peer') {
                                                        type = 'peer_msg'
                                                } else if (msg.key.fromMe) {
                                                        type = 'sender'
                                                        if (isLidUser(msg.key.remoteJid!) || isLidUser(msg.key.remoteJidAlt)) {
                                                                participant = author
                                                        }
                                                } else if (!sendActiveReceipts) {
                                                        type = 'inactive'
                                                }

                                                acked = true
                                                await sendReceipt(msg.key.remoteJid!, participant!, [msg.key.id!], type)

                                                const isAnyHistoryMsg = getHistoryMsg(msg.message!)
                                                if (isAnyHistoryMsg) {
                                                        const jid = jidNormalizedUser(msg.key.remoteJid!)
                                                        await sendReceipt(jid, undefined, [msg.key.id!], 'hist_sync')
                                                }
                                        } else {
                                                acked = true
                                                await sendMessageAck(node)
                                                logger.debug({ key: msg.key }, 'processed newsletter message without receipts')
                                        }
                                }

                                cleanMessage(msg, authState.creds.me!.id, authState.creds.me!.lid!)

                                await upsertMessage(msg, node.attrs.offline ? 'append' : 'notify')
                        })
                } catch (error) {
                        logger.error({ error, node: binaryNodeToString(node) }, 'error in handling message')
                        if (!acked && ws.isOpen) {
                                await sendMessageAck(node, NACK_REASONS.UnhandledError).catch(ackErr =>
                                        logger.error({ ackErr }, 'failed to ack message after error')
                                )
                        }
                }
        }

        const handleCall = async (node: BinaryNode) => {
                try {
                        const { attrs } = node
                        const [infoChild] = getAllBinaryNodeChildren(node)

                        if (!infoChild) {
                                throw new Boom('Missing call info in call node')
                        }

                        const status = getCallStatusFromNode(infoChild)

                        const callId = infoChild.attrs['call-id']!
                        const from = infoChild.attrs.from! || infoChild.attrs['call-creator']!

                        const call: WACallEvent = {
                                chatId: attrs.from!,
                                from,
                                callerPn: infoChild.attrs['caller_pn'],
                                id: callId,
                                date: new Date(+attrs.t! * 1000),
                                offline: !!attrs.offline,
                                status
                        }

                        if (status === 'relaylatency') {
                                const latencyValue = infoChild.attrs.latency || infoChild.attrs['latency_ms'] || infoChild.attrs['latency-ms']
                                const latencyMs = latencyValue ? Number(latencyValue) : undefined
                                if (Number.isFinite(latencyMs)) {
                                        call.latencyMs = latencyMs
                                }
                        }

                        if (status === 'offer') {
                                call.isVideo = !!getBinaryNodeChild(infoChild, 'video')
                                call.isGroup = infoChild.attrs.type === 'group' || !!infoChild.attrs['group-jid']
                                call.groupJid = infoChild.attrs['group-jid']
                                await callOfferCache.set(call.id, call)
                        }

                        const existingCall = await callOfferCache.get<WACallEvent>(call.id)

                        if (existingCall) {
                                call.isVideo = existingCall.isVideo
                                call.isGroup = existingCall.isGroup
                                call.callerPn = call.callerPn || existingCall.callerPn
                        }

                        if (status === 'reject' || status === 'accept' || status === 'timeout' || status === 'terminate') {
                                await callOfferCache.del(call.id)
                        }

                        ev.emit('call', [call])
                } catch (error) {
                        logger.error({ error, node: binaryNodeToString(node) }, 'error in handling call')
                } finally {
                        await sendMessageAck(node).catch(ackErr => logger.error({ ackErr }, 'failed to ack call'))
                }
        }

        const handleBadAck = async ({ attrs }: BinaryNode) => {
                const key: WAMessageKey = { remoteJid: attrs.from, fromMe: true, id: attrs.id }

                if (attrs.error) {
                        const isReachoutTimelocked = attrs.error === String(NACK_REASONS.SenderReachoutTimelocked)

                        if (attrs.error === SERVER_ERROR_CODES.MissingTcToken) {
                                logger.warn(
                                        { msgId: attrs.id, from: attrs.from },
                                        'error 463: account restricted or missing tctoken for contact'
                                )

                                const ackFrom = attrs.from
                                if (ackFrom && !inFlight463Recoveries.has(ackFrom)) {
                                        inFlight463Recoveries.add(ackFrom)
                                        void (async () => {
                                                try {
                                                        const getPNForLID = signalRepository.lidMapping.getPNForLID.bind(signalRepository.lidMapping)
                                                        const tcStorageJid = await resolveTcTokenJid(ackFrom, getLIDForPN)
                                                        const issueJid = await resolveIssuanceJid(
                                                                ackFrom,
                                                                sock.serverProps.lidTrustedTokenIssueToLid,
                                                                getLIDForPN,
                                                                getPNForLID
                                                        )
                                                        const result = await issuePrivacyTokens([issueJid], unixTimestampSeconds())
                                                        await storeTcTokensFromIqResult({
                                                                result,
                                                                fallbackJid: tcStorageJid,
                                                                keys: authState.keys,
                                                                getLIDForPN,
                                                                onNewJidStored: trackTcTokenJid
                                                        })
                                                        logger.debug({ from: ackFrom }, 'completed 463 token recovery issuance')
                                                } catch (err: any) {
                                                        logger.debug({ from: ackFrom, err: err?.message }, 'failed 463 token recovery issuance')
                                                } finally {
                                                        inFlight463Recoveries.delete(ackFrom)
                                                }
                                        })()
                                }
                        } else if (attrs.error === SERVER_ERROR_CODES.SmaxInvalid) {
                                logger.warn(
                                        { msgId: attrs.id, from: attrs.from },
                                        'smax-invalid (479): stanza rejected by server — likely stale device session or malformed addressing'
                                )
                        } else if (isReachoutTimelocked) {
                                logger.warn(
                                        { msgId: attrs.id, from: attrs.from },
                                        'message rejected: sender is under an account reachout timelock restriction'
                                )
                                await fetchAccountReachoutTimelock().catch(err => logger.debug({ err }, 'failed to fetch reachout timelock'))
                        } else {
                                logger.warn({ attrs }, 'received error in ack')
                        }

                        ev.emit('messages.update', [
                                {
                                        key,
                                        update: {
                                                status: WAMessageStatus.ERROR,
                                                messageStubParameters: isReachoutTimelocked ? [attrs.error, ACCOUNT_RESTRICTED_TEXT] : [attrs.error]
                                        }
                                }
                        ])
                }
        }

        const processNodeWithBuffer = async <T>(
                node: BinaryNode,
                identifier: string,
                exec: (node: BinaryNode, offline: boolean) => Promise<T>
        ) => {
                ev.buffer()
                await execTask()
                ev.flush()

                function execTask() {
                        return exec(node, false).catch(err => onUnexpectedError(err, identifier))
                }
        }

        const handleChannelStatus = async (node: BinaryNode) => {
                // Every <status> stanza must be acked exactly once, on every
                // path: an unacked stanza stays pending server-side, is
                // redelivered on reconnect, and about 50 minutes later the
                // server ends the stream with
                // <stream:error><ack .../></stream:error> (500 Stream
                // Errored (ack)). The newsletter form used to return before
                // the ack below, which is exactly that periodic disconnect.
                // Ack in finally, like handleReceipt/handleNotification/
                // handleCall.
                try {
                        const status = decodeChannelStatus(node)
                        if (status) {
                                ev.buffer()
                                ev.emit('newsletter.status', status)
                                ev.flush()
                                return
                        }

                        if (isJidGroup(node.attrs.from)) {
                                try {
                                        const { fullMessage: msg, decrypt } = decryptMessageNode(
                                                node,
                                                authState.creds.me!.id,
                                                authState.creds.me!.lid || '',
                                                signalRepository,
                                                logger
                                        )
                                        let decryptFailed = false
                                        await messageMutex.mutex(async () => {
                                                await decrypt()

                                                const hasContent =
                                                        !!msg.message &&
                                                        Object.keys(msg.message).some(
                                                                k => k !== 'senderKeyDistributionMessage' && k !== 'messageContextInfo'
                                                        )
                                                if (!hasContent) {
                                                        decryptFailed =
                                                                msg.messageStubType === proto.WebMessageInfo.StubType.CIPHERTEXT
                                                        return
                                                }

                                                if (!msg.message!.groupStatusMessageV2 && !msg.message!.groupStatusMessage) {
                                                        msg.message = { groupStatusMessageV2: { message: msg.message } }
                                                }

                                                cleanMessage(msg, authState.creds.me!.id, authState.creds.me!.lid!)
                                                await upsertMessage(msg, node.attrs.offline ? 'append' : 'notify')
                                        })
                                        if (decryptFailed) {
                                                try {
                                                        await sendRetryRequest(node)
                                                } catch (error) {
                                                        onUnexpectedError(error as Error, 'sending group status retry receipt')
                                                }
                                        }
                                } catch (error) {
                                        onUnexpectedError(error as Error, 'handling group status')
                                }
                        }
                } finally {
                        try {
                                await sendMessageAck(node)
                        } catch (error) {
                                onUnexpectedError(error as Error, 'acking status stanza')
                        }
                }
        }

        const offlineNodeProcessor = makeOfflineNodeProcessor(
                new Map<MessageType, (node: BinaryNode) => Promise<void>>([
                        ['message', handleMessage],
                        ['call', handleCall],
                        ['receipt', handleReceipt],
                        ['notification', handleNotification],
                        ['status', handleChannelStatus]
                ]),
                {
                        isWsOpen: () => ws.isOpen,
                        onUnexpectedError,
                        yieldToEventLoop: () => new Promise(resolve => setImmediate(resolve))
                }
        )

        offlineResume?.attachQueue(offlineNodeProcessor)
        registerSocketEndHandler(() => offlineNodeProcessor.dispose())

        const processNode = async (
                type: MessageType,
                node: BinaryNode,
                identifier: string,
                exec: (node: BinaryNode) => Promise<void>
        ) => {
                const from = node.attrs.from
                let ignoreJid = from
                if (type === 'receipt' && from) {
                        const attrs = node.attrs
                        const isLid = attrs.from!.includes('lid')
                        const isNodeFromMe = areJidsSameUser(
                                attrs.participant || attrs.from,
                                isLid ? authState.creds.me?.lid : authState.creds.me?.id
                        )
                        ignoreJid = !isNodeFromMe || isJidGroup(attrs.from) ? attrs.from : attrs.recipient
                }
                if (ignoreJid && ignoreJid !== S_WHATSAPP_NET && shouldIgnoreJid(ignoreJid)) {
                        await sendMessageAck(node, type === 'message' ? NACK_REASONS.UnhandledError : undefined)
                        return
                }

                const isOffline = !!node.attrs.offline

                if (isOffline) {
                        offlineNodeProcessor.enqueue(type, node)
                        offlineResume?.noteReceived()
                } else {
                        await processNodeWithBuffer(node, identifier, exec)
                }
        }

        ws.on('CB:message', async (node: BinaryNode) => {
                await processNode('message', node, 'processing message', handleMessage)
        })

        ws.on('CB:call', async (node: BinaryNode) => {
                await processNode('call', node, 'handling call', handleCall)
        })

        ws.on('CB:receipt', async node => {
                await processNode('receipt', node, 'handling receipt', handleReceipt)
        })

        ws.on('CB:notification', async (node: BinaryNode) => {
                await processNode('notification', node, 'handling notification', handleNotification)
        })
        // Some accounts now get contacts' statuses as a top-level <status> stanza
        // instead of <message from="status@broadcast">. It isn't decoded here, but it
        // must be acked: the server ends the stream about 50 minutes later otherwise.
        // Route through processNode like message/call/receipt/notification so
        // offline stanzas queue and ignored JIDs still ack.
        ws.on('CB:status', async (node: BinaryNode) => {
                await processNode('status', node, 'handling channel status', handleChannelStatus)
        })

        ws.on('CB:ack,class:message', (node: BinaryNode) => {
                handleBadAck(node).catch(error => onUnexpectedError(error, 'handling bad ack'))
        })

        ev.on('call', async ([call]) => {
                if (!call) {
                        return
                }

                if (call.status === 'timeout' || (call.status === 'offer' && call.isGroup)) {
                        const msg: WAMessage = {
                                key: {
                                        remoteJid: call.chatId,
                                        id: call.id,
                                        fromMe: false
                                },
                                messageTimestamp: unixTimestampSeconds(call.date)
                        }
                        if (call.status === 'timeout') {
                                if (call.isGroup) {
                                        msg.messageStubType = call.isVideo
                                                ? WAMessageStubType.CALL_MISSED_GROUP_VIDEO
                                                : WAMessageStubType.CALL_MISSED_GROUP_VOICE
                                } else {
                                        msg.messageStubType = call.isVideo ? WAMessageStubType.CALL_MISSED_VIDEO : WAMessageStubType.CALL_MISSED_VOICE
                                }
                        } else {
                                msg.message = { call: { callKey: Buffer.from(call.id) } }
                        }

                        const protoMsg = proto.WebMessageInfo.fromObject(msg) as WAMessage
                        await upsertMessage(protoMsg, call.offline ? 'append' : 'notify')
                }
        })

        let lastTcTokenPruneTs = 0

        ev.on('connection.update', ({ isOnline, connection }) => {
                if (typeof isOnline !== 'undefined') {
                        sendActiveReceipts = isOnline
                        logger.trace(`sendActiveReceipts set to "${sendActiveReceipts}"`)
                }

                if (connection === 'close' && tcTokenIndexTimer) {
                        clearTimeout(tcTokenIndexTimer)
                        tcTokenIndexTimer = undefined
                        try {
                                void Promise.resolve(flushTcTokenIndex()).catch(() => {})
                        } catch {
                        }
                }

                if (isOnline) {
                        const now = Date.now()
                        const DAY_MS = 24 * 60 * 60 * 1000
                        if (now - lastTcTokenPruneTs >= DAY_MS) {
                                lastTcTokenPruneTs = now
                                void pruneExpiredTcTokens()
                        }
                }
        })

        async function pruneExpiredTcTokens() {
                try {
                        await tcTokenIndexLoaded

                        const persisted = await readTcTokenIndex(authState.keys)
                        const allJids = new Set<string>(tcTokenKnownJids)
                        for (const jid of persisted) allJids.add(jid)
                        if (!allJids.size) return

                        const jids = [...allJids]
                        const allTokens = await authState.keys.get('tctoken', jids)

                        type TcTokenWriteValue = null | { token: Buffer; timestamp?: string; senderTimestamp?: number }
                        const writes: { [jid: string]: TcTokenWriteValue } = {}
                        const survivors = new Set<string>()
                        let mutated = 0

                        for (const jid of jids) {
                                const entry = allTokens[jid]
                                if (!entry) {
                                        mutated++
                                        continue
                                }

                                const hasPeerToken = !!entry.token?.length
                                const peerTokenExpired = hasPeerToken && isTcTokenExpired(entry.timestamp)
                                const hasSenderTs = entry.senderTimestamp !== undefined
                                const senderTsExpired = hasSenderTs && isTcTokenExpired(entry.senderTimestamp)
                                const keepPeerToken = hasPeerToken && !peerTokenExpired
                                const keepSenderTs = hasSenderTs && !senderTsExpired

                                if (!keepPeerToken && !keepSenderTs) {
                                        writes[jid] = null
                                        mutated++
                                } else if (peerTokenExpired && keepSenderTs) {
                                        writes[jid] = { token: Buffer.alloc(0), senderTimestamp: entry.senderTimestamp }
                                        survivors.add(jid)
                                        mutated++
                                } else {
                                        survivors.add(jid)
                                }
                        }

                        if (mutated === 0) return

                        await authState.keys.set({
                                tctoken: {
                                        ...writes,
                                        [TC_TOKEN_INDEX_KEY]: {
                                                token: Buffer.from(JSON.stringify([...survivors]))
                                        }
                                }
                        })

                        tcTokenKnownJids.clear()
                        for (const jid of survivors) tcTokenKnownJids.add(jid)

                        logger.debug({ mutated, remaining: survivors.size }, 'pruned expired tctokens')
                } catch (err: any) {
                        logger.warn({ err: err?.message }, 'failed to prune expired tctokens')
                }
        }

        return {
                ...sock,
                sendArticleCard: (jid: string, card: ArticleCardOptions) =>
                        sock.sendMessage(jid, {
                                text: card.text ?? '',
                                contextInfo: {
                                        externalAdReply: {
                                                title: card.title,
                                                body: card.body,
                                                mediaType: card.mediaType ?? proto.ContextInfo.ExternalAdReplyInfo.MediaType.IMAGE,
                                                thumbnailUrl: card.thumbnailUrl,
                                                sourceUrl: card.url,
                                                containsAutoReply: card.containsAutoReply,
                                                renderLargerThumbnail: card.renderLargerThumbnail,
                                                showAdAttribution: card.showAdAttribution
                                        }
                                }
                        }),
                sendMessageAck,
                sendRetryRequest,
                rejectCall,
		acceptCall,
		terminateCall,
                fetchMessageHistory,
                requestPlaceholderResend,
                messageRetryManager
        }
}
