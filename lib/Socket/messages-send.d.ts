import NodeCache from '@cacheable/node-cache';
import { Boom } from '@hapi/boom';
import type { LRUCache } from 'lru-cache';
import { proto } from 'protococktail';
import type { AnyMessageContent, CacheStore, MessageReceiptType, MessageRelayOptions, MiscMessageGenerationOptions, SendGroupHistoryOptions, SendGroupHistoryResult, SocketConfig, StickerReactOptions, WAMessage, WAMessageKey } from '../Types/index.js';
import { type MediaDownloadOptions, MessageRetryManager } from '../Utils/index.js';
import { type BinaryNode, type FullJid, type JidWithDevice } from '../WABinary/index.js';
import { USyncQuery } from '../WAUSync/index.js';
import type { PaymentInviteOptions, RequestPaymentOptions, SendPaymentOptions } from '../Types/Payment.js';
import type { SpamReportOptions, SpamReportResult, SpamReportTargetResult } from '../Types/Report.js';
import type { StickerPack } from '../Types/StickerPack.js';
import type { ChatThemeOptions } from '../Utils/chat-theme.js';
import { type ChannelStatusContent, type ChannelStatusFetchOptions, type ChannelStatusOptions, type ChannelStatusResponsesOptions, type ChannelStatusResponsesResult, type NewsletterStatusSent } from './channelStatus.js';
import { type ChannelScheduleFetchOptions, type ChannelScheduleOptions } from './channelSchedule.js';
import { type NewsletterDirectoryListOptions, type NewsletterDirectorySearchOptions } from './newsletterDirectory.js';
import { type UsernameCheckResult, type UsernameQueryIds, type UsernameSource, type UsernameUser } from './username.js';
/** davexbaileys: mark status content as close-friends audience */
export declare const closeFriendsStatusContent: (content: AnyMessageContent) => AnyMessageContent;
/** davexbaileys: receipt key used to mark a status as viewed */
export declare const buildStatusViewKey: (key: WAMessageKey, participant: string | undefined) => WAMessageKey;
export type PendingNewsletterAck = {
    mutation: boolean;
    result: Promise<BinaryNode | Boom>;
    finish: (ack?: BinaryNode | Boom) => void;
    cancelExpiry?: () => void;
    /** Callers currently waiting for this ACK. Retention does not end the entry while one is waiting. */
    waiters?: number;
    /** Retention ran out while someone was waiting; the last waiter to leave ends the entry. */
    expired?: boolean;
};
export declare const newsletterAckKey: (jid: string, id: string) => string;
export declare const messageAckKey: (jid: string, id: string) => string;
export declare const makeMessagesSocket: (config: SocketConfig, pendingMessageAcks?: Map<string, PendingNewsletterAck>, newsletterServerIds?: LRUCache<string, string>) => {
    sendPeerMessage: (protocolMessage: proto.IMessage["protocolMessage"]) => Promise<string>;
    requestAppStateSyncKey: (keyIds: string[]) => Promise<string>;
    deleteMessage: (jid: string, key: WAMessageKey) => Promise<WAMessage>;
    pinMessage: (jid: string, key: WAMessageKey, duration?: 86400 | 604800 | 2592000) => Promise<WAMessage | undefined>;
    unpinMessage: (jid: string, key: WAMessageKey) => Promise<WAMessage | undefined>;
    sendPersonalStatus: (content: AnyMessageContent, options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
    sendCloseFriendsStatus: (content: AnyMessageContent, closeFriendJids: string[], options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
    markStatusViewed: (key: WAMessageKey, participant?: string) => Promise<void>;
    reactToStatus: (jid: string, key: WAMessageKey, emoji: string, statusJidList?: string[]) => Promise<WAMessage | undefined>;
    sendPollVote: (jid: string, pollCreationMessageKey: WAMessageKey, options: string | string[], pollInfo: {
        messageSecret: Uint8Array;
        creatorJid?: string;
    }) => Promise<WAMessage | undefined>;
    sendStickerReaction: (jid: string, key: WAMessageKey, sticker: StickerReactOptions["sticker"], options?: Omit<StickerReactOptions, "key" | "sticker">) => Promise<WAMessage | undefined>;
    /** davexbaileys alias over upstream groupStatus send option */
    sendGroupStatus: (jid: string, content: AnyMessageContent, options?: {
        backgroundColor?: string | number;
        font?: number;
    }) => Promise<WAMessage | undefined>;
    sendChannelStatus: (jid: string, content: AnyMessageContent, options?: ChannelStatusOptions) => Promise<import("./channelStatus.js").ChannelStatusSent>;
    newsletterSendStatus: (jid: string, content: ChannelStatusContent, options?: ChannelStatusOptions) => Promise<NewsletterStatusSent>;
    newsletterReactStatus: (jid: string, serverId: string, reaction: string | null) => Promise<void>;
    newsletterRevokeStatus: (jid: string, statusId: string) => Promise<BinaryNode>;
    newsletterFetchStatus: (jid: string, options: ChannelStatusFetchOptions) => Promise<import("./channelStatus.js").ChannelStatusFetchResult>;
    newsletterFetchStatusResponses: (jid: string, serverId: string, options: ChannelStatusResponsesOptions) => Promise<ChannelStatusResponsesResult>;
    newsletterSendStatusViewReceipt: (jid: string, receiptStanzaId: string, sortId: number) => Promise<void>;
    newsletterScheduleChannelPost: (jid: string, content: AnyMessageContent, publishAtMs: number, options?: ChannelScheduleOptions) => Promise<import("./channelSchedule.js").ChannelScheduledPost>;
    newsletterRescheduleChannelPost: (jid: string, clientId: string, content: AnyMessageContent, publishAtMs: number, options?: ChannelScheduleOptions) => Promise<import("./channelSchedule.js").ChannelScheduledPost>;
    newsletterSendChannelPostNow: (jid: string, clientId: string, content: AnyMessageContent, options?: ChannelScheduleOptions) => Promise<import("./channelSchedule.js").ChannelScheduledPost>;
    newsletterCancelChannelPost: (jid: string, clientId: string) => Promise<BinaryNode>;
    newsletterFetchChannelScheduledPosts: (jid: string, options: ChannelScheduleFetchOptions) => Promise<import("./channelSchedule.js").ChannelScheduleFetchResult>;
    newsletterDirectorySearch: (searchText: string, options?: NewsletterDirectorySearchOptions) => Promise<import("./newsletterDirectory.js").NewsletterDirectoryResult>;
    newsletterDirectoryList: (options?: NewsletterDirectoryListOptions) => Promise<import("./newsletterDirectory.js").NewsletterDirectoryResult>;
    newsletterSendPollVote: (jid: string, parentServerId: string | number, options: string | string[]) => Promise<{
        id: string;
    }>;
    checkUsername: (username: string, includeSuggestions?: boolean, sessionId?: string) => Promise<UsernameCheckResult>;
    checkUsernameMulti: (usernames: string[]) => Promise<unknown>;
    deleteUsername: () => Promise<void>;
    getMyUsername: () => Promise<string | null>;
    getUsernameRecommendations: (source?: UsernameSource | null) => Promise<unknown>;
    setUsernamePin: (pin: string | null) => Promise<void>;
    findUserByUsername: (username: string, pin?: string) => Promise<UsernameUser | null>;
    fetchContactUsernames: (...jids: string[]) => Promise<{
        id: string;
        username: string | null;
    }[]>;
    setUsernameQueryIds: (ids: Partial<UsernameQueryIds>) => {
        CHECK_MULTI: string;
        GET_RECOMMENDATIONS: string;
    };
    USERNAME_QUERY_IDS: {
        CHECK_MULTI: string;
        GET_RECOMMENDATIONS: string;
    };
    USERNAME_CHECK_RESULT: {
        readonly SUCCESS: "SUCCESS";
        readonly INVALID: "INVALID";
    };
    USERNAME_SOURCE: {
        readonly FB: "FB";
        readonly IG: "IG";
        readonly USER_INPUT: "USER_INPUT";
        readonly SUGGESTION: "SUGGESTION";
    };
    reportSpam: {
        (messages: WAMessage[], options?: SpamReportOptions): Promise<SpamReportResult[]>;
        (jid: string, options?: SpamReportOptions): Promise<SpamReportTargetResult>;
    };
    reportContact: (jid: string, messages: WAMessage[], options?: SpamReportOptions) => Promise<SpamReportResult[]>;
    reportGroup: (jid: string, messages: WAMessage[], options?: SpamReportOptions) => Promise<SpamReportResult[]>;
    reportStatus: (jid: string, messages: WAMessage[], options?: SpamReportOptions) => Promise<SpamReportResult[]>;
    reportNewsletter: (jid: string, messages: WAMessage[], options?: SpamReportOptions) => Promise<SpamReportResult[]>;
    reportChannelStatus: (jid: string, messages: WAMessage[], options?: SpamReportOptions) => Promise<SpamReportResult[]>;
    reportEvent: (jid: string, messages: WAMessage[], options?: SpamReportOptions) => Promise<SpamReportResult[]>;
    reportAndBlock: (jid: string, messages: WAMessage[], options?: SpamReportOptions) => Promise<SpamReportResult[]>;
    SPAM_FLOWS: {
        readonly CHAT: "chat";
        readonly MESSAGE_MENU: "message_menu";
        readonly OVERFLOW_MENU: "overflow_menu_report";
        readonly ACCOUNT_INFO: "account_info_report";
        readonly ONE_TO_ONE_SPAM_BANNER: "1_1_spam_banner_report";
        readonly GROUP_INFO: "group_info_report";
        readonly GROUP_SPAM_BANNER: "group_spam_banner_report";
        readonly STATUS_POST: "status_post_report";
        readonly NEWSLETTER_INFO: "newsletter_info_report";
        readonly WAMO_CHANNEL: "wamo_channel_report";
        readonly CHANNEL_STATUS: "channel_status_report";
        readonly EVENT_INFO: "event_info_report";
        readonly EVENT_HOME: "event_home_report";
        readonly ACCOUNT_INFO_REPORT_AS_GUEST_USER: "account_info_report_as_guest_user";
        readonly ALBUM_MEDIA_MENU_REPORT: "album_media_menu_report";
        readonly CALL_DETAIL_OVERFLOW_REPORT: "call_detail_overflow_report";
        readonly CALL_DETAIL_SAFETY_TOOLS_REPORT: "call_detail_safety_tools_report";
        readonly CALL_SPAM_DIALOG_REPORT: "call_spam_dialog_report";
        readonly CHAT_FMX_CARD_REPORT_AS_GUEST_USER: "chat_fmx_card_report_as_guest_user";
        readonly CHAT_FMX_CARD_SAFETY_TOOLS_REPORT: "chat_fmx_card_safety_tools_report";
        readonly CHAT_FMX_CARD_SAFETY_TOOLS_REPORT_SUSPICIOUS: "chat_fmx_card_safety_tools_report_suspicious";
        readonly CHAT_LIST_SWIPE_DELETE_REPORT_UPSELL: "chat_list_swipe_delete_report_upsell";
        readonly CHAT_THEME_SCREEN_OVERFLOW_MENU_REPORT: "chat_theme_screen_overflow_menu_report";
        readonly DEPENDANT_CHAT_REQUEST_BANNER_DECLINE_REPORT_UPSELL: "dependant_chat_request_banner_decline_report_upsell";
        readonly EXTENSION_MENU_REPORT: "extension_menu_report";
        readonly GROUP_CHATLIST_LEAVE_REPORT_UPSELL: "group_chatlist_leave_report_upsell";
        readonly GROUP_CHATLIST_SWIPE_LEAVE_REPORT_UPSELL: "group_chatlist_swipe_leave_report_upsell";
        readonly GROUP_INFO_LEAVE_REPORT_UPSELL: "group_info_leave_report_upsell";
        readonly GROUP_OVERFLOW_MENU_LEAVE_REPORT_UPSELL: "group_overflow_menu_leave_report_upsell";
        readonly GUEST_CALL_PARTICIPANT_REPORT: "guest_call_participant_report";
        readonly GUEST_CALL_REPORT: "guest_call_report";
        readonly IAB_MENU_REPORT: "iab_menu_report";
        readonly LEFT_GROUP_SPAM_BANNER_REPORT: "left_group_spam_banner_report";
        readonly NEWSLETTER_QUESTION_RESPONSE_REPORT: "newsletter_question_response_report";
        readonly OVERFLOW_MENU_COMMUNITY_REPORT: "overflow_menu_community_report";
        readonly PAYMENT_TRANSACTION_REPORT: "payment_transaction_report";
        readonly USER_INITIATED_CHAT_FMX_CARD_SAFETY_TOOLS_REPORT: "user_initiated_chat_fmx_card_safety_tools_report";
        readonly USER_INITIATED_CHAT_SUSPICIOUS_BANNER_SAFETY_TOOLS_REPORT: "user_initiated_chat_suspicious_banner_safety_tools_report";
        readonly ACCOUNT_INFO_SCREEN: "account_info";
        readonly GROUP_INFO_SCREEN: "group_info";
        readonly OVERFLOW_MENU_SCREEN: "overflow_menu";
        readonly CALL_LOG: "call_log";
        readonly MEDIA_VIEWER: "media_viewer";
        readonly COMMUNITY_HOME: "community_home";
        readonly ENT_CLIENT: "ent_client";
        readonly FRX: "frx";
        readonly STATUS_QUESTION_ANSWER: "status_question_answer";
        readonly VIEW_ONCE_VIEWER: "view_once_viewer";
        readonly COMMENT_ACTIONS_BOTTOM_SHEET: "comment_actions_bottom_sheet";
        readonly Chat: "chat";
        readonly MessageMenu: "message_menu";
        readonly OverflowMenuReport: "overflow_menu_report";
        readonly AccountInfoReport: "account_info_report";
        readonly ContactInfo: "account_info_report";
        readonly ChatInfoReport: "account_info_report";
        readonly OneToOneSpamBannerReport: "1_1_spam_banner_report";
        readonly GroupInfoReport: "group_info_report";
        readonly GroupSpamBannerReport: "group_spam_banner_report";
        readonly StatusPostReport: "status_post_report";
        readonly StatusReport: "status_post_report";
        readonly NewsletterInfoReport: "newsletter_info_report";
        readonly WamoChannelReport: "wamo_channel_report";
        readonly ChannelStatusReport: "channel_status_report";
        readonly EventInfoReport: "event_info_report";
        readonly EventHomeReport: "event_home_report";
    };
    SPAM_REPORT_REASONS: {
        readonly NO_LONGER_INTERESTED: 1;
        readonly NO_SIGN_UP: 2;
        readonly SPAM: 3;
        readonly OFFENSIVE_MESSAGES: 4;
        readonly OTP_DID_NOT_REQUEST: 5;
        readonly SCAM_OR_FRAUD: 6;
    };
    getPNForLID: (lid: string) => Promise<string | null>;
    getPNsForLIDs: (lids: string[]) => Promise<import("../index.js").LIDMapping[] | null>;
    getLIDForPN: (pn: string) => Promise<string | null>;
    getLIDsForPNs: (pns: string[]) => Promise<import("../index.js").LIDMapping[] | null>;
    /** davexbaileys alias over upstream stickerPack content */
    sendStickerPack: (jid: string, pack: StickerPack) => Promise<{
        message: WAMessage | undefined;
        stickerPackId: string | null | undefined;
    }>;
    setGroupWallpaper: (jid: string, image: Buffer | {
        url: string;
    } | string | null, options?: ChatThemeOptions) => Promise<import("../index.js").ChatThemeResult>;
    resetGroupWallpaper: (jid: string, options?: ChatThemeOptions & {
        isDoodleEnabled?: boolean;
    }) => Promise<import("../index.js").ChatThemeResult>;
    setGroupColorScheme: (jid: string, colorSchemeId: string, options?: ChatThemeOptions & {
        allowUnverifiedPartialUpdate?: boolean;
    }) => Promise<import("../index.js").ChatThemeResult>;
    setDirectChatWallpaper: (jid: string, image: Buffer | {
        url: string;
    } | string | null, options?: ChatThemeOptions) => Promise<import("../index.js").ChatThemeResult>;
    resetDirectChatWallpaper: (jid: string, options?: ChatThemeOptions & {
        isDoodleEnabled?: boolean;
    }) => Promise<import("../index.js").ChatThemeResult>;
    setDirectChatColorScheme: (jid: string, colorSchemeId: string, options?: ChatThemeOptions & {
        allowUnverifiedPartialUpdate?: boolean;
    }) => Promise<import("../index.js").ChatThemeResult>;
    clearChatTheme: (jid: string, options?: ChatThemeOptions) => Promise<import("../index.js").ChatThemeResult>;
    /** davexbaileys: article card via externalAdReply context */
    sendArticleCard: (jid: string, card: import("../Types/index.js").ArticleCardOptions) => Promise<WAMessage | undefined>;
    requestPayment: (jid: string, options: RequestPaymentOptions) => Promise<import("../index.js").PaymentResult>;
    sendPayment: (jid: string, options: SendPaymentOptions) => Promise<import("../index.js").PaymentResult>;
    declinePaymentRequest: (jid: string, key: WAMessageKey) => Promise<import("../index.js").PaymentResult>;
    cancelPaymentRequest: (jid: string, key: WAMessageKey) => Promise<import("../index.js").PaymentResult>;
    sendPaymentInvite: (jid: string, options?: PaymentInviteOptions) => Promise<import("../index.js").PaymentResult>;
    userDevicesCache: import("../index.js").PossiblyExtendedCacheStore | NodeCache<FullJid[]>;
    devicesMutex: {
        mutex<T>(code: () => Promise<T> | T): Promise<T>;
    };
    scheduledMessageCache: CacheStore;
    unscheduleMessage: (jid: string, key: WAMessageKey) => Promise<void>;
    issuePrivacyTokens: (jids: string[], timestamp?: number) => Promise<any>;
    assertSessions: (jids: string[], force?: boolean) => Promise<boolean>;
    relayMessage: (jid: string, message: proto.IMessage, options: MessageRelayOptions) => Promise<string>;
    sendGroupHistory: (groupJid: string, receivers: string[], messages: WAMessage[], options?: SendGroupHistoryOptions) => Promise<SendGroupHistoryResult>;
    resetGroupSenderKeyMemory: (jid: string) => Promise<void>;
    forgetGroupSenderKey: (groupJid: string, deviceJid: string) => Promise<void>;
    sendReceipt: (jid: string, participant: string | undefined, messageIds: string[], type: MessageReceiptType, receiptClass?: "status") => Promise<void>;
    sendReceipts: (keys: WAMessageKey[], type: MessageReceiptType) => Promise<void>;
    readMessages: (keys: WAMessageKey[]) => Promise<void>;
    refreshMediaConn: (forceGet?: boolean) => Promise<import("../index.js").MediaConnInfo>;
    getMediaHost: () => string;
    /** Build a media URL using the socket's current `media_conn` host. */
    getMediaUrl: (directPath: string) => string;
    /**
     * Download a media message via the per-socket `media_conn` host. Same
     * signature as the standalone utility; pass `options.host` to
     * override the auto-injected default.
     */
    downloadMediaMessage: <Type extends "buffer" | "stream">(message: WAMessage, type: Type, options: MediaDownloadOptions, ctx?: {
        reuploadRequest: (msg: WAMessage) => Promise<WAMessage>;
        logger: import("../Utils/logger.js").ILogger;
    } | undefined) => Promise<Type extends "buffer" ? Buffer<ArrayBufferLike> : import("stream").Transform>;
    /**
     * Lower-level helper if you already have a `DownloadableMessage`
     * (e.g. extracted from a quoted message). Auto-injects the
     * socket's `mediaHost`.
     */
    downloadContentFromMessage: ({ mediaKey, directPath, url }: import("../index.js").DownloadableMessage, type: import("../index.js").MediaType, opts?: MediaDownloadOptions) => Promise<import("stream").Transform>;
    waUploadToServer: import("../index.js").WAMediaUploadFunction;
    fetchPrivacySettings: (force?: boolean) => Promise<{
        [_: string]: string;
    }>;
    sendPeerDataOperationMessage: (pdoMessage: proto.Message.IPeerDataOperationRequestMessage) => Promise<string>;
    createParticipantNodes: (recipientJids: string[], message: proto.IMessage, extraAttrs?: BinaryNode["attrs"], dsmMessage?: proto.IMessage, optional?: boolean, patchInteractive?: boolean) => Promise<{
        nodes: BinaryNode[];
        shouldIncludeDeviceIdentity: boolean;
        failures?: undefined;
    } | {
        nodes: BinaryNode[];
        shouldIncludeDeviceIdentity: boolean;
        failures: {
            jid: string;
            cause: unknown;
        }[];
    }>;
    getUSyncDevices: (jids: string[], useCache: boolean, ignoreZeroDevices: boolean) => Promise<(JidWithDevice & {
        jid: string;
    })[]>;
    messageRetryManager: MessageRetryManager | null;
    updateMemberLabel: (jid: string, memberLabel: string) => Promise<string>;
    updateMediaMessage: (message: WAMessage) => Promise<WAMessage>;
    sendMessage: (jid: string, content: AnyMessageContent, options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
    newsletterCreate: (name: string, description?: string) => Promise<import("../index.js").NewsletterMetadata>;
    newsletterUpdate: (jid: string, updates: import("../index.js").NewsletterUpdate) => Promise<unknown>;
    newsletterSubscribers: (jid: string) => Promise<{
        subscribers: number;
    }>;
    newsletterMetadata: (type: "invite" | "jid", key: string) => Promise<import("../index.js").NewsletterMetadata | null>;
    newsletterFollow: (jid: string) => Promise<unknown>;
    newsletterUnfollow: (jid: string) => Promise<unknown>;
    newsletterMute: (jid: string) => Promise<unknown>;
    newsletterUnmute: (jid: string) => Promise<unknown>;
    newsletterUpdateName: (jid: string, name: string) => Promise<unknown>;
    newsletterUpdateDescription: (jid: string, description: string) => Promise<unknown>;
    newsletterUpdatePicture: (jid: string, content: import("../index.js").WAMediaUpload) => Promise<unknown>;
    newsletterRemovePicture: (jid: string) => Promise<unknown>;
    newsletterReactMessage: (jid: string, serverId: string, reaction?: string) => Promise<void>;
    newsletterFetchMessages: (jid: string, count: number, before?: string | number) => Promise<import("../index.js").NewsletterFetchResult>;
    newsletterFetchMessageUpdates: (jid: string, count: number, since?: number, after?: number) => Promise<import("../index.js").NewsletterFetchResult>;
    subscribeNewsletterUpdates: (jid: string) => Promise<{
        duration: string;
    } | null>;
    newsletterAdminCount: (jid: string) => Promise<number>;
    newsletterChangeOwner: (jid: string, newOwnerJid: string) => Promise<void>;
    newsletterDemote: (jid: string, userJid: string) => Promise<void>;
    newsletterDelete: (jid: string) => Promise<void>;
    groupMetadata: (jid: string) => Promise<import("../index.js").GroupMetadata>;
    groupCreate: (subject: string, participants: string[], options?: import("../index.js").GroupCreateOptions) => Promise<import("../index.js").GroupMetadata>;
    groupLeave: (id: string) => Promise<void>;
    groupUpdateSubject: (jid: string, subject: string) => Promise<void>;
    groupRequestParticipantsList: (jid: string) => Promise<{
        [key: string]: string;
    }[]>;
    groupRequestParticipantsUpdate: (jid: string, participants: string[], action: "approve" | "reject") => Promise<{
        status: string;
        jid: string | undefined;
    }[]>;
    groupParticipantsUpdate: (jid: string, participants: string[], action: import("../index.js").ParticipantAction) => Promise<{
        content: BinaryNode;
        phoneNumber?: string | undefined;
        status: string;
        jid: string | undefined;
    }[]>;
    addMetaAIToGroup: (jid: string) => Promise<import("../index.js").MetaAIGroupAddResult>;
    removeMetaAIFromGroup: (jid: string) => Promise<import("../index.js").MetaAIGroupRemoveResult>;
    isMetaAIInGroup: (jid: string) => Promise<boolean>;
    groupUpdateDescription: (jid: string, description?: string) => Promise<void>;
    groupInviteCode: (jid: string) => Promise<string | undefined>;
    groupRevokeInvite: (jid: string) => Promise<string | undefined>;
    groupAcceptInvite: (code: string) => Promise<string | undefined>;
    groupRevokeInviteV4: (groupJid: string, invitedJid: string) => Promise<boolean>;
    groupAcceptInviteV4: (key: string | WAMessageKey, inviteMessage: proto.Message.IGroupInviteMessage) => Promise<any>;
    groupGetInviteInfo: (code: string) => Promise<import("../index.js").GroupMetadata>;
    groupToggleEphemeral: (jid: string, ephemeralExpiration: number) => Promise<void>;
    groupSettingUpdate: (jid: string, setting: "announcement" | "not_announcement" | "locked" | "unlocked") => Promise<void>;
    groupMemberAddMode: (jid: string, mode: "admin_add" | "all_member_add") => Promise<void>;
    groupAllowAdminReports: (jid: string, allow: boolean) => Promise<void>;
    groupFetchAdminReports: (jid: string) => Promise<import("../index.js").GroupAdminReport[]>;
    groupReportMessageToAdmins: (jid: string, messageId: string) => Promise<void>;
    groupMemberShareHistoryMode: (jid: string, mode: "admin_share" | "all_member_share") => Promise<void>;
    groupJoinApprovalMode: (jid: string, mode: "on" | "off") => Promise<void>;
    groupFetchAllParticipating: () => Promise<{
        [_: string]: import("../index.js").GroupMetadata;
    }>;
    serverProps: {
        privacyTokenOn1to1: boolean;
        profilePicPrivacyToken: boolean;
        lidTrustedTokenIssueToLid: boolean;
    };
    messageSecretStore: import("../index.js").MessageSecretStore;
    createCallLink: (type: "audio" | "video", event?: {
        startTime: number;
    }, timeoutMs?: number) => Promise<string | undefined>;
    getBotListV2: () => Promise<import("../index.js").BotListInfo[]>;
    messageMutex: import("../Utils/make-mutex.js").KeyedMutex;
    receiptMutex: import("../Utils/make-mutex.js").KeyedMutex;
    appStatePatchMutex: import("../Utils/make-mutex.js").KeyedMutex;
    notificationMutex: {
        mutex<T>(code: () => Promise<T> | T): Promise<T>;
    };
    upsertMessage: (msg: WAMessage, type: import("../index.js").MessageUpsertType) => Promise<void>;
    appPatch: (patchCreate: import("../index.js").WAPatchCreate) => Promise<void>;
    sendPresenceUpdate: (type: import("../index.js").WAPresence, toJid?: string) => Promise<void>;
    presenceSubscribe: (toJid: string) => Promise<void>;
    profilePictureUrl: (jid: string, type?: "preview" | "image", timeoutMs?: number) => Promise<string | undefined>;
    fetchBlocklist: () => Promise<(string | undefined)[]>;
    fetchStatus: (...jids: string[]) => Promise<import("../index.js").USyncQueryResultList[] | undefined>;
    fetchTextStatus: (...jids: string[]) => Promise<import("../index.js").USyncQueryResultList[] | undefined>;
    fetchDisappearingDuration: (...jids: string[]) => Promise<import("../index.js").USyncQueryResultList[] | undefined>;
    updateProfilePicture: (jid: string, content: import("../index.js").WAMediaUpload, dimensions?: {
        width: number;
        height: number;
    }) => Promise<void>;
    removeProfilePicture: (jid: string) => Promise<void>;
    updateProfileStatus: (status: string) => Promise<void>;
    updateProfileName: (name: string) => Promise<void>;
    getUsername: () => Promise<import("../index.js").UsernameInfo>;
    setUsername: (username: string) => Promise<void>;
    removeUsername: () => Promise<void>;
    checkUsernameAvailability: (username: string) => Promise<import("../index.js").UsernameAvailability>;
    setUsernameKey: (key: string) => Promise<void>;
    removeUsernameKey: () => Promise<void>;
    resolveUsername: (username: string, { key }?: {
        key?: string;
    }) => Promise<import("../index.js").ResolvedUsername>;
    fetchUsernames: (...jids: string[]) => Promise<{
        id: string;
        username: string | null;
    }[]>;
    learnUsernames: (updates: import("../index.js").UsernameUpdate[]) => void;
    applySyncedOwnUsername: (username: string | null) => Promise<void>;
    updateBlockStatus: (jid: string, action: "block" | "unblock") => Promise<void>;
    updateDisableLinkPreviewsPrivacy: (isPreviewsDisabled: boolean) => Promise<void>;
    updateCallPrivacy: (value: import("../index.js").WAPrivacyCallValue) => Promise<void>;
    updateMessagesPrivacy: (value: import("../index.js").WAPrivacyMessagesValue) => Promise<void>;
    updateLastSeenPrivacy: (value: import("../index.js").WAPrivacyValue) => Promise<void>;
    updateOnlinePrivacy: (value: import("../index.js").WAPrivacyOnlineValue) => Promise<void>;
    updateProfilePicturePrivacy: (value: import("../index.js").WAPrivacyValue) => Promise<void>;
    updateStatusPrivacy: (value: import("../index.js").WAPrivacyValue) => Promise<void>;
    updateReadReceiptsPrivacy: (value: import("../index.js").WAReadReceiptsValue) => Promise<void>;
    updateGroupsAddPrivacy: (value: import("../index.js").WAPrivacyGroupAddValue) => Promise<void>;
    updatePrivacySettings: (settings: import("../index.js").PrivacySettingsUpdate) => Promise<void>;
    updateStatusDistributionMode: (mode: proto.SyncActionValue.StatusPrivacyAction.StatusDistributionMode, userJids?: string[]) => Promise<void>;
    updateDefaultDisappearingMode: (duration: number) => Promise<void>;
    getBusinessProfile: (jid: string) => Promise<import("../index.js").WABusinessProfile | void>;
    resyncAppState: (collections: readonly ("critical_unblock_low" | "regular_high" | "regular_low" | "critical_block" | "regular")[], isInitialSync: boolean) => Promise<void>;
    chatModify: (mod: import("../index.js").ChatModification, jid: string) => Promise<void>;
    pinChat: (jid: string, pin?: boolean) => Promise<void>;
    archiveChat: (jid: string, archive: boolean, lastMessages: import("../index.js").LastMessageList) => Promise<void>;
    clearChat: (jid: string, lastMessages: import("../index.js").LastMessageList, options?: {
        deleteStarred?: boolean;
    }) => Promise<void>;
    deleteChat: (jid: string, lastMessages: import("../index.js").LastMessageList) => Promise<void>;
    deleteMessageForMe: (jid: string, key: WAMessageKey, timestamp: number, deleteMedia?: boolean) => Promise<void>;
    cleanDirtyBits: (type: "account_sync" | "groups", fromTimestamp?: number | string) => Promise<void>;
    addOrEditContact: (jid: string, contact: proto.SyncActionValue.IContactAction) => Promise<void>;
    removeContact: (jid: string) => Promise<void>;
    placeholderResendCache: CacheStore;
    getAgents: () => Promise<import("../index.js").BusinessAgent[]>;
    getChatAssignment: (jid: string) => Promise<import("../index.js").BusinessAgent | undefined>;
    getAssignedChats: (agent: string | import("../index.js").BusinessAgent) => Promise<string[]>;
    assignChat: (jid: string, agent: string | import("../index.js").BusinessAgent) => Promise<void>;
    unassignChat: (jid: string) => Promise<void>;
    addLabel: (jid: string, labels: import("../index.js").LabelActionBody) => Promise<void>;
    addChatLabel: (jid: string, labelId: string) => Promise<void>;
    removeChatLabel: (jid: string, labelId: string) => Promise<void>;
    addMessageLabel: (jid: string, messageId: string, labelId: string) => Promise<void>;
    removeMessageLabel: (jid: string, messageId: string, labelId: string) => Promise<void>;
    star: (jid: string, messages: {
        id: string;
        fromMe?: boolean;
    }[], star: boolean) => Promise<void>;
    addOrEditQuickReply: (quickReply: import("../Types/Bussines.js").QuickReplyAction) => Promise<void>;
    removeQuickReply: (timestamp: string) => Promise<void>;
    type: "md";
    ws: import("./Client/index.js").WebSocketClient;
    ev: import("../index.js").BaileysEventEmitter<import("../index.js").BaileysEventMap> & {
        process(handler: (events: Partial<import("../index.js").BaileysEventMap>) => void | Promise<void>): () => void;
        buffer(): void;
        createBufferedFunction<A extends any[], T>(work: (...args: A) => Promise<T>): (...args: A) => Promise<T>;
        flush(): boolean;
        isBuffering(): boolean;
        destroy(): void;
    };
    authState: {
        creds: import("../index.js").AuthenticationCreds;
        keys: import("../index.js").SignalKeyStoreWithRecordTransaction;
    };
    signalRepository: import("../index.js").SignalRepositoryWithLIDStore;
    user: import("../index.js").Contact | undefined;
    generateMessageTag: () => string;
    query: (node: BinaryNode, timeoutMs?: number) => Promise<any>;
    waitForMessage: <T>(msgId: string, timeoutMs?: number | undefined) => Promise<T>;
    waitForSocketOpen: () => Promise<void>;
    sendRawMessage: (data: Uint8Array | Buffer) => Promise<void>;
    sendNode: (frame: BinaryNode) => Promise<void>;
    logout: (msg?: string) => Promise<void>;
    end: (error: Error | undefined) => Promise<void>;
    connect: () => Promise<void>;
    disconnect: (error?: Error) => Promise<void>;
    destroy: (error?: Error) => Promise<void>;
    getStatus: () => import("../index.js").SocketStatus;
    registerSocketEndHandler: (handler: (error: Error | undefined) => void | Promise<void>) => void;
    registerConnectionEndHandler: (handler: (error: Error | undefined) => void | Promise<void>) => void;
    onUnexpectedError: (err: Error | Boom, msg: string) => void;
    uploadPreKeys: (count?: number) => Promise<void>;
    uploadPreKeysToServerIfRequired: () => Promise<void>;
    digestKeyBundle: () => Promise<void>;
    rotateSignedPreKey: () => Promise<void>;
    requestPairingCode: (phoneNumber: string, customPairingCode?: string) => Promise<string>;
    updateServerTimeOffset: ({ attrs }: BinaryNode) => void;
    sendUnifiedSession: () => Promise<void>;
    wamBuffer: import("../index.js").BinaryInfo;
    waitForConnectionUpdate: (check: (update: Partial<import("../index.js").ConnectionState>) => Promise<boolean | undefined>, timeoutMs?: number) => Promise<void>;
    sendWAMBuffer: (wamBuffer: Buffer) => Promise<any>;
    executeUSyncQuery: (usyncQuery: USyncQuery) => Promise<import("../index.js").USyncQueryResult | undefined>;
    onWhatsApp: (...phoneNumber: string[]) => Promise<{
        jid: string;
        exists: boolean;
    }[] | undefined>;
    fetchAccountReachoutTimelock: () => Promise<import("../index.js").ReachoutTimelockState>;
    fetchNewChatMessageCap: () => Promise<import("../index.js").NewChatMessageCapInfo>;
};
