import { randomBytes, randomUUID } from 'crypto';
import { unlink } from 'fs/promises';
import { Boom } from '@hapi/boom';
import { proto } from '../../WAProto/index.js';
import { QueryIds, XWAPaths } from '../Types/Mex.js';
import { SPAM_FLOWS, SPAM_REPORT_REASONS } from '../Types/Report.js';
import { ALL_WA_PATCH_NAMES } from '../Types/Chat.js';
import { assertMeId } from '../Utils/auth-utils.js';
import { parseOrderDetailsNode } from '../Utils/business.js';
import { clearChatTheme as clearChatThemeUtil, resetDirectChatWallpaper, resetGroupWallpaper, setDirectChatColorScheme, setDirectChatWallpaper, setGroupColorScheme, setGroupWallpaper } from '../Utils/chat-theme.js';
import { aesEncryptGCM, hmacSign, sha256 } from '../Utils/crypto.js';
import { generateMessageIDV2, getKeyAuthor } from '../Utils/generics.js';
import { getUrlInfo } from '../Utils/link-preview.js';
import { generateWAMessage, generateWAMessageFromContent } from '../Utils/messages.js';
import { encryptedStream } from '../Utils/messages-media.js';
import { linkedTextToAIRichResponse, markdownToAIRichResponse } from '../Utils/rich-response.js';
import { applyStickerReactionAssociation, getStickerReactionMetaNode } from '../Utils/sticker-reaction.js';
import { downloadViewOnceMessage, getViewOnceMedia, handleViewOnce } from '../Utils/view-once.js';
import { isJidGroup, jidDecode, jidNormalizedUser, S_WHATSAPP_NET } from '../WABinary/index.js';
import { USyncQuery, USyncUser } from '../WAUSync/index.js';
import { USyncTextStatusProtocol } from '../WAUSync/Protocols/USyncTextStatusProtocol.js';
import { sendChannelStatus as sendChannelStatusImpl } from './channelStatus.js';
import { ExtendedMessageHandler, deleteGroupStatus as deleteGroupStatusImpl, sendGroupStatus as sendGroupStatusImpl } from './groupStatus.js';
import { executeWMexQuery } from './mex.js';
import { cancelPaymentRequest as cancelPaymentRequestImpl, declinePaymentRequest as declinePaymentRequestImpl, requestPayment as requestPaymentImpl, sendPayment as sendPaymentImpl, sendPaymentInvite as sendPaymentInviteImpl } from './payment.js';
import { reportAndBlock as reportAndBlockImpl, reportChannelStatus as reportChannelStatusImpl, reportContact as reportContactImpl, reportEvent as reportEventImpl, reportGroup as reportGroupImpl, reportNewsletter as reportNewsletterImpl, reportSpam as reportSpamImpl, reportStatus as reportStatusImpl, reportTarget as reportTargetImpl } from './report.js';
import { sendStickerPack as sendStickerPackImpl } from './stickerPack.js';

const META_AI_BOT_JID = '867051314767696@bot';
const META_AI_FBID = '867051314767696';

/**
 * Additive Davex fork methods that official Baileys 7.3.1 does not expose
 * on the socket, extracted from the fork's shared socket files
 * (messages-send, groups, business, chats, messages-recv) and adapted to
 * run purely on official socket primitives.
 *
 * Every primitive (`relayMessage`, `sendMessage`, `query`, `chatModify`,
 * `waUploadToServer`, ...) is read off `sock` at call time, never captured
 * at apply time, so this can be applied at any layer of the socket chain
 * and still sees the finished socket once the caller merges the result in:
 *
 *   Object.assign(sock, applyDavexMethods(sock, config))
 *
 * Nothing here alters send/receive/decrypt/retry behaviour; each method is
 * a self-contained addition. Methods official already ships
 * (`getOrderDetails`, `groupMemberShareHistoryMode`,
 * `sendPeerDataOperationMessage`, `rejectCall`, `updateBussinesProfile`)
 * are included with identical wire behaviour so callers have one surface.
 */
export const applyDavexMethods = (sock, config = {}) => {
    const logger = config.logger || sock.logger;
    const meId = () => sock.authState?.creds?.me?.id;
    const relay = (jid, message, options = {}) => {
        if (typeof sock.relayMessage !== 'function') {
            throw new Boom('relayMessage is not available on this socket yet', { statusCode: 503 });
        }
        return sock.relayMessage(jid, message, options);
    };
    const emitOwn = (fullMsg) => {
        if (config.emitOwnEvents && typeof sock.upsertMessage === 'function') {
            process.nextTick(async () => {
                if (sock.messageMutex?.mutex) {
                    await sock.messageMutex.mutex(() => sock.upsertMessage(fullMsg, 'append'));
                }
                else {
                    await sock.upsertMessage(fullMsg, 'append');
                }
            });
        }
    };
    const extendedMessageHandler = new ExtendedMessageHandler((...args) => sock.waUploadToServer(...args), (...args) => relay(...args), config, sock);

    // ------------------------------------------------------------------
    // messages-send.js: chat theme / wallpaper
    // ------------------------------------------------------------------
    const themeRelay = (jid, chatThemeSetting, options = {}) => relay(jid, {
        protocolMessage: {
            type: proto.Message.ProtocolMessage.Type.CHAT_THEME_SETTING,
            chatThemeSetting: { settingTimestampMs: Date.now(), ...chatThemeSetting }
        }
    }, {
        ...options,
        additionalAttributes: { type: 'media', ...(options.additionalAttributes || {}) }
    });
    const setChatTheme = (jid, theme, options = {}) => {
        const themeSetting = typeof theme === 'string' ? { colorSchemeId: theme } : theme;
        return themeRelay(jid, themeSetting, options);
    };
    const setChatThemeColor = (jid, colorOptions = {}, options = {}) => {
        const toArgb = (value) => {
            if (value === undefined) {
                return undefined;
            }
            if (typeof value === 'number') {
                return value >>> 0;
            }
            const cleaned = String(value).trim().replace(/^#/, '');
            const parsed = parseInt(cleaned, 16);
            if (Number.isNaN(parsed)) {
                return undefined;
            }
            return (cleaned.length <= 6 ? 0xff000000 | parsed : parsed) >>> 0;
        };
        const backgroundLightArgb = toArgb(colorOptions.backgroundLightArgb ?? colorOptions.colorLight) ?? 0xffff0000;
        const backgroundDarkArgb = toArgb(colorOptions.backgroundDarkArgb ?? colorOptions.colorDark) ?? backgroundLightArgb;
        return themeRelay(jid, {
            solidColor: {
                backgroundLightArgb,
                backgroundDarkArgb,
                isDoodleEnabled: colorOptions.isDoodleEnabled ?? false
            }
        }, options);
    };
    const clearChatTheme = (jid, options = {}) => themeRelay(jid, { clearTheme: true }, options);
    const setChatWallpaper = async (jid, image, options = {}) => {
        let customImage;
        if (Buffer.isBuffer(image) || (typeof image === 'object' && image !== null && 'url' in image)) {
            const { mediaKey, encFilePath, fileSha256, fileEncSha256 } = await encryptedStream(image, 'chat-wallpaper-image', { logger });
            let directPath;
            try {
                const uploaded = await sock.waUploadToServer(encFilePath, {
                    mediaType: 'chat-wallpaper-image',
                    fileEncSha256B64: fileEncSha256.toString('base64'),
                    timeoutMs: options.mediaUploadTimeoutMs
                });
                directPath = uploaded.directPath;
            }
            finally {
                await unlink(encFilePath).catch(() => { });
            }
            if (!directPath) {
                throw new Boom('wallpaper upload returned no directPath', { statusCode: 502 });
            }
            customImage = { directPath, mediaKey, fileEncSha256, fileSha256, dimLevel: options.dimLevel ?? 0 };
        }
        else {
            customImage = { dimLevel: 0, ...image };
        }
        return themeRelay(jid, {
            settingTimestampMs: options.settingTimestampMs ?? Date.now(),
            customImage
        }, options);
    };
    /**
     * No wallpaper-catalogue protocol exists in the fork (only applying a
     * custom wallpaper does), so there is nothing to fetch from the server.
     * Returns any catalogue the caller configured (`config.wallpapers`),
     * otherwise an empty list, rather than inventing a stanza.
     */
    const fetchWallpapers = async () => config.wallpapers ?? [];

    // ------------------------------------------------------------------
    // messages-send.js: peer messages / app-state sync keys
    // ------------------------------------------------------------------
    const sendPeerMessage = async (protocolMessage) => {
        if (!meId()) {
            throw new Boom('Not authenticated', { statusCode: 401 });
        }
        return relay(jidNormalizedUser(meId()), { protocolMessage }, {
            additionalAttributes: { category: 'peer', push_priority: 'high_force' },
            additionalNodes: [{ tag: 'meta', attrs: { appdata: 'default' } }]
        });
    };
    const sendPeerDataOperationMessage = async (pdoMessage) => sendPeerMessage({
        peerDataOperationRequestMessage: pdoMessage,
        type: proto.Message.ProtocolMessage.Type.PEER_DATA_OPERATION_REQUEST_MESSAGE
    });
    const requestAppStateSyncKey = async (keyIds) => {
        if (!keyIds?.length) {
            throw new Boom('At least one app state sync key ID is required', { statusCode: 400 });
        }
        const msgId = await sendPeerMessage({
            type: proto.Message.ProtocolMessage.Type.APP_STATE_SYNC_KEY_REQUEST,
            appStateSyncKeyRequest: {
                keyIds: keyIds.map(keyId => ({ keyId: Buffer.isBuffer(keyId) ? keyId : Buffer.from(keyId, 'base64') }))
            }
        });
        logger?.info?.({ keyIds, msgId }, 'requested app state sync keys from phone');
        return msgId;
    };
    /**
     * Bootstrap (initial) app-state sync for the given collections, all of
     * them by default. Thin wrapper over official `resyncAppState`.
     */
    const requestAppStateBootstrap = async (collections = ALL_WA_PATCH_NAMES) => {
        if (typeof sock.resyncAppState !== 'function') {
            throw new Boom('resyncAppState is not available on this socket yet', { statusCode: 503 });
        }
        return sock.resyncAppState(collections, true);
    };

    // ------------------------------------------------------------------
    // messages-send.js: interactive / rich / Meta AI sends
    // ------------------------------------------------------------------
    const isIOSDevice = () => ['ios', 'smbi'].includes((sock.authState?.creds?.platform || '').toLowerCase());
    const sendInteractive = async (jid, text, options = {}) => {
        if (isIOSDevice()) {
            return relay(jid, { conversation: text }, { messageId: generateMessageIDV2(sock.user?.id), quoted: options.quoted });
        }
        const { title = 'Bot', subtitle = '', footer = 'In-app signup', buttonName = 'inapp_signup', quoted } = options;
        const interactiveContent = await extendedMessageHandler.handleInteractiveButtons({
            text,
            title,
            subtitle,
            footer,
            interactiveButtons: [{ name: buttonName, buttonParamsJson: JSON.stringify({}) }]
        }, jid, quoted);
        const interactiveMsg = await generateWAMessageFromContent(jid, interactiveContent, { quoted, userJid: meId() });
        return relay(jid, interactiveMsg.message, { messageId: interactiveMsg.key.id });
    };
    const richMenu = async (target, content = {}) => {
        const header = content?.header;
        const body = content?.body;
        const footer = content?.footer;
        let contextExtra = {};
        const sections = [];
        const randomToolId = () => randomBytes(8).toString('hex');
        if (header) {
            const { disclaimer = false, disclaimerText = ' ', image = { inline: false }, title = '' } = header ?? {};
            if (disclaimer) {
                contextExtra = { messageContextInfo: { botMetadata: { messageDisclaimerText: disclaimerText } } };
            }
            if (title) {
                sections.push({
                    __typename: 'GenAIUnifiedResponseSection',
                    view_model: {
                        __typename: 'GenAISingleLayoutViewModel',
                        primitive: { __typename: 'FOATextPrimitive', text: '# ' + title }
                    }
                });
            }
            if (image?.url) {
                if (image?.inline) {
                    sections.push({
                        __typename: 'GenAIUnifiedResponseSection',
                        view_model: {
                            __typename: 'GenAISingleLayoutViewModel',
                            primitive: {
                                __typename: 'GenAIMarkdownTextUXPrimitive',
                                text: '{{header}}.{{/header}}',
                                inline_entities: [{
                                    __typename: 'GenAITextInlineEntity',
                                    key: 'header',
                                    metadata: {
                                        __typename: 'GenAILatexItem',
                                        latex_expression: '.',
                                        font_height: 24,
                                        padding: 4,
                                        latex_image: {
                                            __typename: 'GenAIMediaItem',
                                            mime_type: image.mime_type || 'image/png',
                                            url: image.url,
                                            url_fallback: image.url,
                                            width: image.width || 500,
                                            height: image.height || 500,
                                            expiration_timestamp_ms: Date.now() + 86400000
                                        }
                                    }
                                }]
                            }
                        }
                    });
                }
                else {
                    sections.push({
                        __typename: 'GenAIUnifiedResponseSection',
                        view_model: {
                            __typename: 'GenAISingleLayoutViewModel',
                            primitive: {
                                __typename: 'GenAIImagePrimitive',
                                preview_image: { __typename: 'GenAIMediaItem', mime_type: image.mime_type || 'image/png', url: image.url },
                                full_image: { __typename: 'GenAIMediaItem', mime_type: image.mime_type || 'image/png', url: image.url }
                            }
                        }
                    });
                }
            }
        }
        if (body) {
            const { cards = null, buttons = null, title = '', toast = '', carousel = false, row = false } = body ?? {};
            const ctas = (labels, cardToast) => (labels || []).map(text => ({
                label: text,
                state: 'PENDING',
                kind: 'OTHER',
                tool_call_id: randomToolId(),
                toast: { label: cardToast || '', __typename: 'GenAI3PExtWidgetToast' },
                __typename: 'GenAI3PExtWidgetCTA'
            }));
            if (carousel || row) {
                if (cards && cards.length >= 1) {
                    sections.push({
                        __typename: 'GenAIUnifiedResponseSection',
                        view_model: {
                            primitives: cards.map(card => ({
                                __typename: 'GenAI3PExtWidgetPrimitive',
                                header: { __typename: 'GenAI3PExtWidgetStandardHeader', title: card?.title || '' },
                                body: {
                                    __typename: 'GenAI3PExtCalendarEventList',
                                    ctas: ctas(card?.buttons, card?.toast),
                                    sections: []
                                }
                            })),
                            __typename: carousel ? 'GenAIHScrollLayoutViewModel' : 'GenAIActionRowLayoutViewModel'
                        }
                    });
                }
            }
            else if (buttons?.length) {
                sections.push({
                    __typename: 'GenAIUnifiedResponseSection',
                    view_model: {
                        primitive: {
                            __typename: 'GenAI3PExtWidgetPrimitive',
                            header: { __typename: 'GenAI3PExtWidgetStandardHeader', title: title || '' },
                            body: {
                                __typename: 'GenAI3PExtCalendarEventList',
                                ctas: ctas(buttons, toast),
                                sections: []
                            }
                        },
                        __typename: 'GenAISingleLayoutViewModel'
                    }
                });
            }
        }
        if (footer) {
            const { text = '', url = '', image = {} } = footer ?? {};
            const img = [];
            if (image?.url) {
                img.push({
                    __typename: 'GenAIMarkdownTextUXPrimitive',
                    text: '{{header}}.{{/header}}',
                    inline_entities: [{
                        __typename: 'GenAITextInlineEntity',
                        key: 'header',
                        metadata: {
                            __typename: 'GenAILatexItem',
                            latex_expression: '.',
                            font_height: 24,
                            padding: -5,
                            latex_image: {
                                __typename: 'GenAIMediaItem',
                                mime_type: image.mime_type || 'image/png',
                                url: image.url,
                                url_fallback: image.url,
                                width: image.width || 100,
                                height: image.height || 100,
                                expiration_timestamp_ms: Date.now() + 86400000
                            }
                        }
                    }]
                });
            }
            sections.push({
                view_model: {
                    primitives: [{
                        cta_text: text || 'Open',
                        cta_type: 'OPEN_URL',
                        cta_url: url || '',
                        __typename: 'GenAIFooterActionPrimitive'
                    }, ...img],
                    __typename: 'GenAIActionRowLayoutViewModel'
                }
            });
        }
        const waMsg = generateWAMessageFromContent(target, {
            ...contextExtra,
            botForwardedMessage: {
                message: {
                    richResponseMessage: {
                        unifiedResponse: { data: Buffer.from(JSON.stringify({ sections })).toString('base64') },
                        contextInfo: { isForwarded: true, forwardOrigin: 4, ...(content?.contextInfo ?? {}) }
                    }
                }
            }
        }, {});
        await relay(target, waMsg.message, { messageId: waMsg.key.id });
        return waMsg;
    };
    const sendHtml = async (jid, html = '') => {
        const waMsg = generateWAMessageFromContent(jid, {
            botForwardedMessage: {
                message: {
                    richResponseMessage: {
                        messageType: 1,
                        unifiedResponse: {
                            data: Buffer.from(JSON.stringify({
                                __typename: 'GenAIUnifiedResponse',
                                response_id: randomUUID(),
                                sections: [{
                                    __typename: 'GenAIUnifiedResponseSection',
                                    view_model: {
                                        __typename: 'GenAISingleLayoutViewModel',
                                        primitive: {
                                            __typename: 'FOAHtmlPrimitiveDemoDONOTUSE',
                                            trusted_sources: [],
                                            payload: String(html).trim()
                                        }
                                    }
                                }]
                            })).toString('base64')
                        },
                        contextInfo: { isForwarded: true, forwardOrigin: 4 }
                    }
                }
            }
        }, {});
        await relay(jid, waMsg.message, { messageId: waMsg.key.id });
        return waMsg;
    };
    // Fork Utils/messages.js generateBotHtmlResponse, inlined because
    // official Utils/messages.js does not carry it.
    const normalizeTrustedSources = (value) => Array.isArray(value)
        ? value.filter(source => typeof source === 'string' && !!source.trim()).map(source => source.trim())
        : [];
    const buildRichHtmlSection = (html, trustedSources) => ({
        __typename: 'GenAIUnifiedResponseSection',
        view_model: {
            __typename: 'GenAISingleLayoutViewModel',
            primitive: {
                __typename: 'FOAHtmlPrimitiveDemoDONOTUSE',
                trusted_sources: normalizeTrustedSources(trustedSources),
                payload: String(html).trim()
            }
        }
    });
    const buildRichHtmlTabSection = (html, trustedSources, url) => ({
        __typename: 'GenAIUnifiedResponseSection',
        view_model: {
            __typename: 'GenAISingleLayoutViewModel',
            primitive: {
                __typename: 'GenAIaeacdsnwHtmlPrimitive',
                payload: String(html).trim(),
                url: url || '',
                trusted_sources: normalizeTrustedSources(trustedSources)
            }
        }
    });
    const buildRichHtmlScreen = (html, tabs, title, tabHeader, trustedSources, url) => {
        const validTabs = (Array.isArray(tabs) ? tabs : []).filter(tab => String(tab?.html ?? tab?.payload ?? '').trim());
        const tabItems = validTabs.length ? validTabs : [{ id: 'tab_0', tab_header: tabHeader, html }];
        const embeddedTabs = tabItems.map((tab, index) => {
            const tabHtml = String(tab?.html ?? tab?.payload ?? html ?? '').trim();
            return {
                id: tab?.id || `tab_${index}`,
                tab_header: tab?.tab_header || tab?.title || `HTML ${index + 1}`,
                sections: [buildRichHtmlTabSection(tabHtml, tab?.trustedSources || trustedSources, tab?.url || url)],
                step_entries: []
            };
        }).filter(tab => tab.sections[0].view_model.primitive.payload);
        return {
            title,
            embeddedScreen: {
                title,
                content: [{ __typename: 'FOAIDNixelButtonSheets', tabs: embeddedTabs }]
            }
        };
    };
    const generateBotHtmlResponse = (content, options = {}) => {
        const input = typeof content === 'object' && content !== null && !Array.isArray(content)
            ? { ...options, ...content }
            : { ...options, html: content };
        const htmlPayload = typeof input.html === 'string' ? input.html.trim() : '';
        const hasTabs = Array.isArray(input.tabs) && input.tabs.some(tab => String(tab?.html ?? tab?.payload ?? '').trim());
        if (!htmlPayload && !hasTabs) {
            throw new Boom('bot HTML responses require non-empty HTML content', { statusCode: 400 });
        }
        const responseId = input.responseId || randomUUID();
        const title = String(input.title || 'Preview');
        const rich = hasTabs || input.rich === true || input.richHtml === true;
        let payload;
        let submessages = [];
        if (rich) {
            const { embeddedScreen } = buildRichHtmlScreen(htmlPayload, input.tabs, title, input.tabHeader, input.trustedSources, input.url);
            payload = {
                __typename: 'GenAIUnifiedResponse',
                response_id: responseId,
                sections: [{
                    __typename: 'GenAIUnifiedResponseSection',
                    view_model: {
                        __typename: 'GenAISingleLayoutViewModel',
                        primitive: { __typename: 'GenAIMarkdownTextUXPrimitive', text: `> ${title}` }
                    }
                }],
                embedded_screens: [embeddedScreen]
            };
            submessages = [{ messageType: 1, messageText: `> ${title}` }];
        }
        else {
            payload = {
                __typename: 'GenAIUnifiedResponse',
                response_id: responseId,
                sections: [buildRichHtmlSection(htmlPayload, input.trustedSources)]
            };
        }
        const existingBotMetadata = input.messageContextInfo?.botMetadata || {};
        return {
            messageContextInfo: {
                ...input.messageContextInfo,
                botMetadata: {
                    pluginMetadata: {},
                    ...existingBotMetadata,
                    botRenderingConfigMetadata: input.botRenderingConfigMetadata || existingBotMetadata.botRenderingConfigMetadata || {
                        bloksVersioningId: '0903aa5f7f47de66789d5f4c86d3bd6e05e4bc3ff85e454a9f907d5ed7fef97c',
                        pixelDensity: 2.75
                    }
                }
            },
            botForwardedMessage: {
                message: {
                    richResponseMessage: {
                        submessages,
                        messageType: 1,
                        unifiedResponse: { data: Buffer.from(JSON.stringify(payload)).toString('base64') }
                    }
                }
            }
        };
    };
    const relayRichMessage = async (jid, fullMsg, options = {}) => {
        const relayOptions = {
            ...options,
            messageId: fullMsg.key.id,
            useCachedGroupMetadata: options.useCachedGroupMetadata,
            statusJidList: options.statusJidList,
            ...options.relayOptions
        };
        await relay(jid, fullMsg.message, relayOptions);
        const richEnvelope = fullMsg.message?.botForwardedMessage?.message?.richResponseMessage;
        if (options.renderRichResponse !== false && richEnvelope) {
            const editContent = proto.Message.fromObject({
                botForwardedMessage: {
                    message: {
                        protocolMessage: {
                            key: { remoteJid: jid, fromMe: true, id: fullMsg.key.id },
                            type: proto.Message.ProtocolMessage.Type.MESSAGE_EDIT,
                            editedMessage: fullMsg.message
                        }
                    }
                }
            });
            const editMessage = generateWAMessageFromContent(jid, editContent, {
                logger,
                userJid: meId(),
                messageId: generateMessageIDV2(meId() || jid)
            });
            await relay(jid, editMessage.message, { ...relayOptions, messageId: editMessage.key.id });
        }
        return fullMsg;
    };
    const sendRichHtml = async (jid, content, options = {}) => {
        const richContent = typeof content === 'string' ? { html: content } : content;
        if (!richContent || typeof richContent !== 'object') {
            throw new Boom('sendRichHtml requires HTML content or tabs', { statusCode: 400 });
        }
        const generated = generateBotHtmlResponse({ ...richContent, rich: true }, options);
        const waMsg = generateWAMessageFromContent(jid, generated, options);
        await relayRichMessage(jid, waMsg, options);
        return waMsg;
    };
    // Utils/rich-response.js envelopes, relayed the same way as richMenu.
    const sendRichResponse = async (jid, richResponseMessage, options = {}) => {
        // Quote must ride inside richResponseMessage.contextInfo: the
        // botForwardedMessage wrapper has no contextInfo field, so a
        // quoted stub passed only via options was dropped by proto
        // encoding and rich/linkedText messages lost their fake quote.
        const quoted = options.quoted;
        if (quoted?.key && quoted?.message) {
            const participant = quoted.participant || quoted.key.participant || quoted.key.remoteJid;
            richResponseMessage = {
                ...richResponseMessage,
                contextInfo: {
                    ...(richResponseMessage.contextInfo || {}),
                    participant: participant ? jidNormalizedUser(participant) : undefined,
                    stanzaId: quoted.key.id,
                    quotedMessage: quoted.message,
                    ...(quoted.key.remoteJid && jidNormalizedUser(quoted.key.remoteJid) !== jidNormalizedUser(jid)
                        ? { remoteJid: quoted.key.remoteJid }
                        : {})
                }
            };
        }
        const waMsg = generateWAMessageFromContent(jid, {
            botForwardedMessage: { message: { richResponseMessage } }
        }, options);
        await relayRichMessage(jid, waMsg, options);
        return waMsg;
    };
    const sendLinkedText = async (jid, text, options = {}) => sendRichResponse(jid, linkedTextToAIRichResponse(text), options);
    const sendMarkdownTable = async (jid, markdown, options = {}) => sendRichResponse(jid, markdownToAIRichResponse(markdown, options), options);
    const sendMetaAI = async (text, opts = {}) => {
        const jid = opts.jid || META_AI_BOT_JID;
        const isGroup = jid.endsWith('@g.us');
        const invokerJid = opts.invokerJid || meId();
        const RENDERING = {
            bloksVersioningId: 'd7c89519fd412464e4a4ddd60b2e5fa57c5000766a697d60835246ef0952daba',
            pixelDensity: 2.625
        };
        const botMetadata = isGroup
            ? {
                botGroupMetadata: { participantsMetadata: [{ botFbid: opts.botFbid || META_AI_FBID }] },
                botRenderingConfigMetadata: RENDERING
            }
            : {
                personaId: jid,
                invokerJid,
                sessionMetadata: { sessionId: opts.sessionId || randomUUID(), sessionSource: 3 },
                capabilityMetadata: { capabilities: opts.capabilities || Array.from({ length: 72 }, (_, i) => i + 1) },
                botMetricsMetadata: { destinationId: jid, destinationEntryPoint: 2 }
            };
        let content;
        if (isGroup) {
            if (opts.mention) {
                const fbid = opts.botFbid || META_AI_FBID;
                content = {
                    extendedTextMessage: {
                        text: `@${fbid} ${text}`,
                        contextInfo: {
                            mentionedJid: [META_AI_BOT_JID],
                            botMessageSharingInfo: { botEntryPointOrigin: 'GROUP_MEMBER', forwardScore: 0 }
                        }
                    }
                };
            }
            else {
                content = { conversation: text };
            }
        }
        else {
            content = { extendedTextMessage: { text } };
        }
        const message = {
            ...content,
            messageContextInfo: { messageSecret: opts.messageSecret || randomBytes(32), botMetadata }
        };
        const msgId = generateMessageIDV2(invokerJid);
        await relay(jid, message, {
            messageId: msgId,
            quoted: opts.quoted,
            links: opts.links,
            additionalNodes: [{
                tag: 'bot',
                attrs: {
                    persona_type: opts.personaType || 'default',
                    agent_engagement_type: opts.agentEngagementType || (isGroup ? 'invoked' : 'direct_chat'),
                    mode_selected: opts.modeSelected || '0'
                }
            }]
        });
        return msgId;
    };

    // ------------------------------------------------------------------
    // messages-send.js: delete / pin / poll vote / sticker reaction
    // ------------------------------------------------------------------
    const generateAndRelay = async (jid, content, relayOptions = {}) => {
        const fullMsg = await generateWAMessage(jid, content, {
            logger,
            userJid: meId(),
            upload: (...args) => sock.waUploadToServer(...args),
            messageId: generateMessageIDV2(sock.user?.id)
        });
        await relay(jid, fullMsg.message, { messageId: fullMsg.key.id, ...relayOptions });
        emitOwn(fullMsg);
        return fullMsg;
    };
    const deleteMessage = async (jid, key) => generateAndRelay(jid, { delete: key }, {
        additionalAttributes: { edit: isJidGroup(key.remoteJid) && !key.fromMe ? '8' : '7' }
    });
    const pinMessage = async (jid, key, duration = 86400, options = {}) => {
        if (key.remoteJid && key.remoteJid !== jid) {
            throw new Boom(`refusing to pin message ${key.id}: it belongs to ${key.remoteJid}, not ${jid}`, { statusCode: 400 });
        }
        // Fork guard: only pin a message known to be in this chat. Skipped
        // when no getMessage is configured (nothing to check against).
        if (!options.skipExistenceCheck && typeof config.getMessage === 'function') {
            const found = await config.getMessage({ ...key, remoteJid: jid });
            if (!found) {
                throw new Boom(`refusing to pin message ${key.id} in ${jid}: message not found in this chat`, { statusCode: 404 });
            }
        }
        return generateAndRelay(jid, { pin: key, type: proto.PinInChat.Type.PIN_FOR_ALL, time: duration });
    };
    const unpinMessage = async (jid, key) => generateAndRelay(jid, { pin: key, type: proto.PinInChat.Type.UNPIN_FOR_ALL });
    // Fork Utils/process-message.js encryptPollVote (official only ships
    // the decrypt side), inlined on official crypto primitives.
    const encryptPollVote = ({ selectedOptions }, { pollCreatorJid, pollMsgId, pollEncKey, voterJid }) => {
        const sign = Buffer.concat([
            Buffer.from(pollMsgId),
            Buffer.from(pollCreatorJid),
            Buffer.from(voterJid),
            Buffer.from('Poll Vote'),
            new Uint8Array([1])
        ]);
        const key0 = hmacSign(pollEncKey, new Uint8Array(32), 'sha256');
        const encKey = hmacSign(sign, key0, 'sha256');
        const aad = Buffer.from(`${pollMsgId}\u0000${voterJid}`);
        const plaintext = proto.Message.PollVoteMessage.encode({ selectedOptions }).finish();
        const encIv = randomBytes(12);
        const encPayload = aesEncryptGCM(plaintext, encKey, encIv, aad);
        return { encPayload, encIv };
    };
    const sendPollVote = async (jid, pollCreationMessageKey, options, pollInfo = {}) => {
        const meIdNormalised = jidNormalizedUser(assertMeId(sock.authState.creds));
        const meLidNormalised = sock.authState.creds.me?.lid ? jidNormalizedUser(sock.authState.creds.me.lid) : null;
        const pollMsgId = pollCreationMessageKey.id;
        if (!pollMsgId) {
            throw new Boom('pollCreationMessageKey needs an id', { statusCode: 400 });
        }
        const optionNames = Array.isArray(options) ? options : [options];
        if (!optionNames.length || optionNames.some(name => typeof name !== 'string' || !name)) {
            throw new Boom('sendPollVote needs at least one option', { statusCode: 400 });
        }
        if (!pollInfo.messageSecret) {
            // Official sendMessage resolves the secret from its store.
            if (typeof sock.sendMessage === 'function') {
                return sock.sendMessage(jid, {
                    pollVote: { key: { ...pollCreationMessageKey, remoteJid: pollCreationMessageKey.remoteJid || jid }, selectedOptions: optionNames }
                });
            }
            throw new Boom('sendPollVote needs pollInfo.messageSecret', { statusCode: 400 });
        }
        const creatorJid = pollInfo.creatorJid || getKeyAuthor(pollCreationMessageKey, meIdNormalised);
        const voterJid = (creatorJid.endsWith('@lid') || pollCreationMessageKey.participant?.endsWith('@lid') || pollCreationMessageKey.addressingMode === 'lid') && meLidNormalised
            ? meLidNormalised
            : meIdNormalised;
        const vote = encryptPollVote({ selectedOptions: optionNames.map(name => sha256(Buffer.from(name))) }, {
            pollCreatorJid: creatorJid,
            pollMsgId,
            pollEncKey: pollInfo.messageSecret,
            voterJid
        });
        return generateAndRelay(jid, {
            pollUpdateMessage: { pollCreationMessageKey, vote, senderTimestampMs: Date.now() }
        }, {
            additionalNodes: [{ tag: 'meta', attrs: { polltype: 'vote', content_type: 'add_on' } }]
        });
    };
    /**
     * Quiz / timed polls have no fork socket method; these are thin
     * wrappers over official poll content (single-select for a quiz).
     * `durationMs`/`endsAt` are reported back to the caller — WhatsApp
     * has no poll-close stanza in either codebase, so nothing is
     * scheduled here.
     */
    const sendQuiz = async (jid, quiz = {}, options = {}) => {
        const values = quiz.values || quiz.options;
        if (!quiz.name && !quiz.question) {
            throw new Boom('sendQuiz needs a question', { statusCode: 400 });
        }
        if (!Array.isArray(values) || values.length < 2) {
            throw new Boom('sendQuiz needs at least two options', { statusCode: 400 });
        }
        return sock.sendMessage(jid, {
            poll: { name: quiz.name || quiz.question, values, selectableCount: 1, messageSecret: quiz.messageSecret }
        }, options);
    };
    const sendTimedPoll = async (jid, poll = {}, options = {}) => {
        const values = poll.values || poll.options;
        if (!poll.name && !poll.question) {
            throw new Boom('sendTimedPoll needs a name', { statusCode: 400 });
        }
        if (!Array.isArray(values) || values.length < 2) {
            throw new Boom('sendTimedPoll needs at least two options', { statusCode: 400 });
        }
        const message = await sock.sendMessage(jid, {
            poll: {
                name: poll.name || poll.question,
                values,
                selectableCount: poll.selectableCount ?? 1,
                messageSecret: poll.messageSecret
            }
        }, options);
        const durationMs = poll.durationMs ?? (poll.durationSec ? poll.durationSec * 1000 : undefined);
        return { message, endsAt: durationMs ? Date.now() + durationMs : undefined };
    };
    /**
     * Sticker reaction: a sticker message carrying the STICKER_ANNOTATION
     * association (Utils/sticker-reaction.js) plus its meta stanza child.
     * `sticker` is a Buffer, { url }, { sticker: ... } content, or a
     * prebuilt message object with a stickerMessage.
     */
    const sendStickerReaction = async (jid, sticker, key, options = {}) => {
        let message;
        let messageId;
        if (sticker && typeof sticker === 'object' && sticker.stickerMessage) {
            message = sticker;
            messageId = options.messageId || generateMessageIDV2(sock.user?.id);
        }
        else {
            const content = sticker && typeof sticker === 'object' && 'sticker' in sticker ? sticker : { sticker };
            const fullMsg = await generateWAMessage(jid, content, {
                logger,
                userJid: meId(),
                upload: (...args) => sock.waUploadToServer(...args),
                messageId: options.messageId || generateMessageIDV2(sock.user?.id),
                quoted: options.quoted
            });
            message = fullMsg.message;
            messageId = fullMsg.key.id;
            applyStickerReactionAssociation(message, key);
            const metaNode = getStickerReactionMetaNode(message);
            await relay(jid, message, {
                messageId,
                additionalNodes: metaNode ? [metaNode] : [],
                ...(options.relayOptions || {})
            });
            emitOwn(fullMsg);
            return fullMsg;
        }
        applyStickerReactionAssociation(message, key);
        const metaNode = getStickerReactionMetaNode(message);
        await relay(jid, message, {
            messageId,
            additionalNodes: metaNode ? [metaNode] : [],
            ...(options.relayOptions || {})
        });
        return { key: { remoteJid: jid, fromMe: true, id: messageId }, message };
    };

    // ------------------------------------------------------------------
    // messages-send.js: fork-only module wrappers (status/payment/report)
    // ------------------------------------------------------------------
    const statusDeps = () => ({
        relayMessage: (...args) => relay(...args),
        waUploadToServer: (...args) => sock.waUploadToServer(...args),
        userJid: meId(),
        userLid: sock.authState?.creds?.me?.lid,
        getUrlInfo: text => getUrlInfo(text, {
            thumbnailWidth: config.linkPreviewImageThumbnailWidth,
            fetchOpts: { timeout: 3000, ...(config.options || {}) },
            logger,
            uploadImage: config.generateHighQualityLinkPreview ? (...args) => sock.waUploadToServer(...args) : undefined
        })
    });
    const paymentDeps = () => ({ relayMessage: (...args) => relay(...args), userJid: meId(), meJid: meId() });
    const reportDeps = () => ({ query: (...args) => sock.query(...args), meJid: meId(), updateBlockStatus: sock.updateBlockStatus });
    const lidMapping = () => sock.signalRepository?.lidMapping;

    // ------------------------------------------------------------------
    // groups.js: Meta AI membership + share-history mode
    // ------------------------------------------------------------------
    const assertGroupJid = (jid) => {
        if (!isJidGroup(jid)) {
            throw new Boom(`Meta AI group helpers need a group jid (@g.us), got: ${jid}`, { statusCode: 400 });
        }
    };
    const addMetaAIToGroup = async (jid) => {
        assertGroupJid(jid);
        const [result] = await sock.groupParticipantsUpdate(jid, [META_AI_BOT_JID], 'add');
        const status = result?.status ?? '';
        return { status, added: status === '200', alreadyMember: status === '409' };
    };
    const removeMetaAIFromGroup = async (jid) => {
        assertGroupJid(jid);
        const [result] = await sock.groupParticipantsUpdate(jid, [META_AI_BOT_JID], 'remove');
        const status = result?.status ?? '';
        return { status, removed: status === '200' };
    };
    const isMetaAIInGroup = async (jid) => {
        assertGroupJid(jid);
        const metadata = await sock.groupMetadata(jid);
        const botUser = jidDecode(META_AI_BOT_JID)?.user;
        const listed = metadata.participants.some(p => p.id === META_AI_BOT_JID || (botUser !== undefined && jidDecode(p.phoneNumber)?.user === botUser));
        if (listed) {
            return true;
        }
        return metadata.size !== undefined && metadata.size > metadata.participants.length;
    };
    const groupMemberShareHistoryMode = async (jid, mode) => {
        const result = await executeWMexQuery({
            group_id: jid,
            update: { member_share_group_history_mode: mode === 'all_member_share' ? 'ALL_MEMBER_SHARE' : 'ADMIN_SHARE' }
        }, QueryIds.GROUP_UPDATE_PROPERTY, XWAPaths.xwa2_group_update_property, (...args) => sock.query(...args), (...args) => sock.generateMessageTag(...args));
        if (result?.state && result.state !== 'ACTIVE') {
            throw new Boom(`group property update failed, group is in ${result.state} state`, { statusCode: 405, data: result });
        }
        return result;
    };

    // ------------------------------------------------------------------
    // business.js: profile update + order details
    // ------------------------------------------------------------------
    const updateBusinessProfile = async (args = {}) => {
        const node = [];
        node.push(...['address', 'email', 'description']
            .filter(key => args[key] !== undefined && args[key] !== null)
            .map(key => ({ tag: key, attrs: {}, content: args[key] })));
        if (args.websites !== undefined) {
            node.push(...args.websites.map(website => ({ tag: 'website', attrs: {}, content: website })));
        }
        if (args.hours !== undefined) {
            node.push({
                tag: 'business_hours',
                attrs: { timezone: args.hours.timezone },
                content: args.hours.days.map(dayConfig => {
                    const base = {
                        tag: 'business_hours_config',
                        attrs: { day_of_week: dayConfig.day, mode: dayConfig.mode }
                    };
                    if (dayConfig.mode === 'specific_hours') {
                        return {
                            ...base,
                            attrs: {
                                ...base.attrs,
                                open_time: dayConfig.openTimeInMinutes,
                                close_time: dayConfig.closeTimeInMinutes
                            }
                        };
                    }
                    return base;
                })
            });
        }
        return sock.query({
            tag: 'iq',
            attrs: { to: S_WHATSAPP_NET, type: 'set', xmlns: 'w:biz' },
            content: [{ tag: 'business_profile', attrs: { v: '3', mutation_type: 'delta' }, content: node }]
        });
    };
    const getOrderDetails = async (orderId, tokenBase64) => {
        const result = await sock.query({
            tag: 'iq',
            attrs: { to: S_WHATSAPP_NET, type: 'get', xmlns: 'fb:thrift_iq', smax_id: '5' },
            content: [{
                tag: 'order',
                attrs: { op: 'get', id: orderId },
                content: [
                    {
                        tag: 'image_dimensions',
                        attrs: {},
                        content: [
                            { tag: 'width', attrs: {}, content: Buffer.from('100') },
                            { tag: 'height', attrs: {}, content: Buffer.from('100') }
                        ]
                    },
                    { tag: 'token', attrs: {}, content: Buffer.from(tokenBase64) }
                ]
            }]
        });
        return parseOrderDetailsNode(result);
    };

    // ------------------------------------------------------------------
    // chats.js: privacy, text status, chatModify conveniences
    // ------------------------------------------------------------------
    const privacyQuery = async (name, value) => {
        await sock.query({
            tag: 'iq',
            attrs: { xmlns: 'privacy', to: S_WHATSAPP_NET, type: 'set' },
            content: [{ tag: 'privacy', attrs: {}, content: [{ tag: 'category', attrs: { name, value } }] }]
        });
    };
    const updatePrivacySettings = async (settings = {}) => {
        const categories = [];
        const map = { call: 'calladd', status: 'status', last: 'last', online: 'online', profile: 'profile', groupadd: 'groupadd', readreceipts: 'readreceipts', messages: 'messages' };
        for (const [key, name] of Object.entries(map)) {
            if (settings[key] !== undefined) {
                categories.push({ name, value: settings[key] });
            }
        }
        for (const { name, value } of categories) {
            await privacyQuery(name, value);
        }
    };
    const updateStatusDistributionMode = async (mode, userJids) => {
        if (typeof sock.appPatch !== 'function') {
            throw new Boom('appPatch is not available on this socket yet', { statusCode: 503 });
        }
        return sock.appPatch({
            syncAction: { statusPrivacy: { mode, userJid: userJids } },
            index: ['status_privacy'],
            type: 'critical_block',
            apiVersion: 1,
            operation: proto.SyncdMutation.SyncdOperation.SET
        });
    };
    const fetchTextStatus = async (...jids) => {
        const flat = jids.flat();
        const usyncQuery = new USyncQuery();
        // Official USyncQuery has no withTextStatusProtocol(); attach the
        // fork protocol directly, which is all that helper did.
        usyncQuery.protocols.push(new USyncTextStatusProtocol());
        for (const jid of flat) {
            usyncQuery.withUser(new USyncUser().withId(jid));
        }
        const result = await sock.executeUSyncQuery(usyncQuery);
        if (result) {
            return result.list;
        }
        return undefined;
    };
    const reportInteropSpam = async (jid, spamFlow = 'account_info_block') => {
        await sock.query({
            tag: 'iq',
            attrs: { type: 'set', xmlns: 'spam', to: S_WHATSAPP_NET },
            content: [{ tag: 'spam_list', attrs: { jid, spam_flow: spamFlow } }]
        });
    };
    const chatModify = (mod, jid) => {
        if (typeof sock.chatModify !== 'function') {
            throw new Boom('chatModify is not available on this socket yet', { statusCode: 503 });
        }
        return sock.chatModify(mod, jid);
    };
    const archiveChat = (jid, archive, lastMessages) => chatModify({ archive, lastMessages }, jid);
    const clearChat = (jid, lastMessages, options) => chatModify({ clear: true, lastMessages, deleteStarred: options?.deleteStarred }, jid);
    const deleteMessageForMe = (jid, key, timestamp, deleteMedia = false) => chatModify({ deleteForMe: { deleteMedia, key, timestamp } }, jid);
    const deleteChat = (jid, lastMessages) => chatModify({ delete: true, lastMessages }, jid);
    const pinChat = (jid, pin) => chatModify({ pin }, jid);
    const muteChat = (jid, mute) => chatModify({ mute }, jid);
    const markChatRead = (jid, markRead, lastMessages) => chatModify({ markRead, lastMessages }, jid);

    // ------------------------------------------------------------------
    // messages-recv.js: article card + call accept/terminate/reject
    // ------------------------------------------------------------------
    const sendArticleCard = (jid, card = {}) => sock.sendMessage(jid, {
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
    }, card.options || {});
    const callStanza = async (action, callId, callFrom, extraAttrs = {}) => sock.query({
        tag: 'call',
        attrs: { from: meId(), to: callFrom },
        content: [{
            tag: action,
            attrs: { 'call-id': callId, 'call-creator': callFrom, ...extraAttrs, count: '0' },
            content: undefined
        }]
    });
    const rejectCall = async (callId, callFrom) => callStanza('reject', callId, callFrom);
    const acceptCall = async (callId, callFrom) => callStanza('accept', callId, callFrom);
    const terminateCall = async (callId, callFrom) => callStanza('terminate', callId, callFrom, { reason: 'user-terminated' });

    // ------------------------------------------------------------------
    // Pairing / newsletter / view-once helpers
    // ------------------------------------------------------------------
    /**
     * Extract an 8-character pairing code from free text, a creds-like
     * object, or (with no argument) this socket's own creds. Returns the
     * code as `XXXX-XXXX`, or null when none is present. No fork socket
     * method of this name exists; this is the additive helper only.
     */
    const extractPairingCode = (input) => {
        const raw = input === undefined
            ? sock.authState?.creds?.pairingCode
            : typeof input === 'string'
                ? input
                : input?.pairingCode || input?.code;
        if (!raw || typeof raw !== 'string') {
            return null;
        }
        const dashed = raw.match(/\b([A-Za-z0-9]{4})-([A-Za-z0-9]{4})\b/);
        const compact = dashed ? dashed[1] + dashed[2] : raw.replace(/[^A-Za-z0-9]/g, '');
        if (compact.length !== 8) {
            return null;
        }
        const upper = compact.toUpperCase();
        return `${upper.slice(0, 4)}-${upper.slice(4)}`;
    };
    const autoFollowNewsletter = async (jidOrList) => {
        const jids = Array.isArray(jidOrList) ? jidOrList : [jidOrList];
        const results = [];
        for (const jid of jids.filter(Boolean)) {
            try {
                await sock.newsletterFollow(jid);
                results.push({ jid, followed: true });
            }
            catch (err) {
                results.push({ jid, followed: false, error: err });
            }
        }
        return results;
    };

    return {
        // messages-send.js
        setChatTheme,
        setChatThemeColor,
        clearChatTheme,
        setChatWallpaper,
        fetchWallpapers,
        sendPeerMessage,
        sendPeerDataOperationMessage,
        requestAppStateSyncKey,
        requestAppStateBootstrap,
        sendInteractive,
        inappsignup: sendInteractive,
        inapp_signup: sendInteractive,
        richMenu,
        sendHtml,
        sendRichHtml,
        sendRichHtmlMessage: sendRichHtml,
        sendRichResponse,
        sendLinkedText,
        linkedText: sendLinkedText,
        sendMarkdownTable,
        sendMarkdownTables: sendMarkdownTable,
        sendMetaAI,
        deleteMessage,
        pinMessage,
        unpinMessage,
        sendPollVote,
        sendQuiz,
        sendQuizPoll: sendQuiz,
        sendTimedPoll,
        sendStickerReaction,
        stickerReact: sendStickerReaction,
        extendedMessageHandler,
        sendStatusMention: async (content, jids = []) => extendedMessageHandler.sendStatusWhatsApp(content, jids),
        sendGroupStatus: (jid, content, options = {}) => sendGroupStatusImpl(jid, content, statusDeps(), options),
        deleteGroupStatus: (jid, key) => deleteGroupStatusImpl(jid, key, {
            sendNode: (...args) => sock.sendNode(...args),
            signalRepository: sock.signalRepository,
            groupMetadata: (...args) => sock.groupMetadata(...args),
            userJid: meId(),
            userLid: sock.authState?.creds?.me?.lid
        }),
        sendChannelStatus: (jid, content, options = {}) => sendChannelStatusImpl(jid, content, {
            sendNode: (...args) => sock.sendNode(...args),
            waUploadToServer: (...args) => sock.waUploadToServer(...args),
            userJid: meId()
        }, options),
        sendStickerPack: (jid, pack) => sendStickerPackImpl(jid, pack, {
            relayMessage: (...args) => relay(...args),
            upload: (...args) => sock.waUploadToServer(...args),
            userJid: meId(),
            logger
        }),
        requestPayment: (jid, options) => requestPaymentImpl(jid, options, paymentDeps()),
        sendPayment: (jid, options) => sendPaymentImpl(jid, options, paymentDeps()),
        declinePaymentRequest: (jid, key) => declinePaymentRequestImpl(jid, key, paymentDeps()),
        cancelPaymentRequest: (jid, key) => cancelPaymentRequestImpl(jid, key, paymentDeps()),
        sendPaymentInvite: (jid, options = {}) => sendPaymentInviteImpl(jid, options, paymentDeps()),
        reportSpam: (targetOrMessages, options = {}) => typeof targetOrMessages === 'string'
            ? reportTargetImpl(targetOrMessages, reportDeps(), options)
            : reportSpamImpl(targetOrMessages, reportDeps(), options),
        reportTarget: (jid, options = {}) => reportTargetImpl(jid, reportDeps(), options),
        reportContact: (jid, messages, options = {}) => reportContactImpl(jid, messages, reportDeps(), options),
        reportGroup: (jid, messages, options = {}) => reportGroupImpl(jid, messages, reportDeps(), options),
        reportStatus: (jid, messages, options = {}) => reportStatusImpl(jid, messages, reportDeps(), options),
        reportNewsletter: (jid, messages, options = {}) => reportNewsletterImpl(jid, messages, reportDeps(), options),
        reportChannelStatus: (jid, messages, options = {}) => reportChannelStatusImpl(jid, messages, reportDeps(), options),
        reportEvent: (jid, messages, options = {}) => reportEventImpl(jid, messages, reportDeps(), options),
        reportAndBlock: (jid, messages, options = {}) => reportAndBlockImpl(jid, messages, reportDeps(), options),
        SPAM_FLOWS,
        SPAM_REPORT_REASONS,
        getPNForLID: (lid) => lidMapping().getPNForLID(lid),
        getPNsForLIDs: (lids) => lidMapping().getPNsForLIDs(lids),
        getLIDForPN: (pn) => lidMapping().getLIDForPN(pn),
        getLIDsForPNs: (pns) => lidMapping().getLIDsForPNs(pns),
        // Utils/chat-theme.js wrappers
        setGroupWallpaper: (jid, image, options) => setGroupWallpaper(sock, jid, image, options),
        resetGroupWallpaper: (jid, options) => resetGroupWallpaper(sock, jid, options),
        setDirectChatWallpaper: (jid, image, options) => setDirectChatWallpaper(sock, jid, image, options),
        resetDirectChatWallpaper: (jid, options) => resetDirectChatWallpaper(sock, jid, options),
        setGroupColorScheme: (jid, colorSchemeId, options) => setGroupColorScheme(sock, jid, colorSchemeId, options),
        setDirectChatColorScheme: (jid, colorSchemeId, options) => setDirectChatColorScheme(sock, jid, colorSchemeId, options),
        clearChatThemeUtil: (jid, options) => clearChatThemeUtil(sock, jid, options),
        // groups.js
        addMetaAIToGroup,
        removeMetaAIFromGroup,
        isMetaAIInGroup,
        groupMemberShareHistoryMode,
        // business.js
        updateBusinessProfile,
        updateBussinesProfile: updateBusinessProfile,
        getOrderDetails,
        // chats.js
        updatePrivacySettings,
        updateStatusDistributionMode,
        fetchTextStatus,
        reportInteropSpam,
        archiveChat,
        clearChat,
        deleteMessageForMe,
        deleteChat,
        pinChat,
        muteChat,
        markChatRead,
        // messages-recv.js
        sendArticleCard,
        rejectCall,
        acceptCall,
        terminateCall,
        // helpers
        extractPairingCode,
        autoFollowNewsletter,
        followNewsletter: autoFollowNewsletter,
        handleViewOnce: (options) => handleViewOnce(sock, options),
        downloadViewOnceMessage: (message) => downloadViewOnceMessage(sock, message),
        recoverViewOnce: (message) => downloadViewOnceMessage(sock, message),
        getViewOnceMedia
    };
};
export default applyDavexMethods;
