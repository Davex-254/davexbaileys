import { proto } from '../../WAProto/index.js';
import type { MediaType } from '../Defaults/index.js';
import type { ILogger } from './logger.js';
/**
 * Chat themes (colour scheme + wallpaper) for a group or a DM.
 *
 * A theme is a CHAT_THEME_SETTING protocol message
 * (`proto.Message.ProtocolMessage.Type.CHAT_THEME_SETTING` carrying a
 * `ChatThemeSetting`: settingTimestampMs, colourSchemeId and one wallpaper
 * from the oneof). WhatsApp added shared themes in late 2026: picking a
 * theme asks whether to apply it for everyone or just for you, and a
 * change for everyone shows a system message in the chat naming who
 * changed it. This API only sends the for-everyone form — a 'me'-only
 * change is a client-local appearance setting with no verified
 * protocol operation, so it is refused rather than silently sent as
 * something else.
 *
 * Custom wallpapers are uploaded first as encrypted media with the
 * 'chat-wallpaper-image' media type, then referenced by directPath +
 * mediaKey + hashes in the theme setting, exactly as the phone client
 * does. A resolved promise only confirms the stanza was written to the
 * socket; it does not confirm server acceptance or that other clients
 * applied it.
 *
 * Sources: the ChatThemeSetting proto shape and the relay/upload flow
 * follow the plogme fork's chat-theme implementation
 * (`setGroupWallpaper` / `setGroupColorScheme` and the `chatTheme`
 * branch of `generateWAMessageContent`); the DM helpers mirror its
 * direct-chat variants. the proto previously had none of
 * these definitions — they were added to WAProto.proto and regenerated
 * with `npm run gen:protobuf`.
 */
export type ChatThemeScope = 'everyone' | 'me';
export type ChatThemeOptions = {
    /** 'everyone' applies the theme for the whole chat; 'me' is rejected (no verified protocol operation). */
    scope?: ChatThemeScope;
    /** wallpaper dim level 0-1 */
    dimLevel?: number;
    /** upload timeout for a custom wallpaper image */
    mediaUploadTimeoutMs?: number;
    /** protocol setting timestamp, defaults to now */
    settingTimestampMs?: number;
    /** message id override */
    messageId?: string;
};
export type ChatThemeResult = {
    key: {
        remoteJid: string;
        fromMe: boolean;
        id: string;
    };
    message: {
        protocolMessage: {
            type: number;
            chatThemeSetting: proto.Message.IChatThemeSetting;
        };
    };
    /** the stanza was written to the socket; server acceptance is unconfirmed */
    submissionStatus: 'written';
    serverOutcome: 'unconfirmed';
};
type ChatThemeSocket = {
    relayMessage: (jid: string, message: proto.IMessage, options: {
        messageId?: string;
        additionalAttributes?: {
            [_: string]: string;
        };
    }) => Promise<unknown>;
    waUploadToServer: (filePath: string, opts: {
        fileEncSha256B64: string;
        mediaType: MediaType;
        timeoutMs?: number;
    }) => Promise<{
        directPath?: string;
    } | undefined>;
    logger?: ILogger;
    user?: {
        id?: string;
    };
};
/**
 * Upload and apply a custom wallpaper for everyone in a group chat.
 * Pass `null` as the image to restore WhatsApp's default wallpaper.
 */
export declare const setGroupWallpaper: (sock: ChatThemeSocket, jid: string, image: Buffer | {
    url: string;
} | string | null, options?: ChatThemeOptions) => Promise<ChatThemeResult>;
/** Restore a group's wallpaper to WhatsApp's default design. */
export declare const resetGroupWallpaper: (sock: ChatThemeSocket, jid: string, options?: ChatThemeOptions & {
    isDoodleEnabled?: boolean;
}) => Promise<ChatThemeResult>;
/**
 * Apply only a chat colour scheme for everyone in a group.
 * The wallpaper field is omitted, so whether the existing wallpaper is
 * preserved is unverified — pass `allowUnverifiedPartialUpdate: true`
 * to acknowledge that.
 */
export declare const setGroupColorScheme: (sock: ChatThemeSocket, jid: string, colorSchemeId: string, options?: ChatThemeOptions & {
    allowUnverifiedPartialUpdate?: boolean;
}) => Promise<ChatThemeResult>;
/**
 * Upload and apply a custom wallpaper for everyone in a one-to-one chat.
 * Pass `null` as the image to restore WhatsApp's default wallpaper.
 */
export declare const setDirectChatWallpaper: (sock: ChatThemeSocket, jid: string, image: Buffer | {
    url: string;
} | string | null, options?: ChatThemeOptions) => Promise<ChatThemeResult>;
/** Restore a one-to-one chat's wallpaper to WhatsApp's default design. */
export declare const resetDirectChatWallpaper: (sock: ChatThemeSocket, jid: string, options?: ChatThemeOptions & {
    isDoodleEnabled?: boolean;
}) => Promise<ChatThemeResult>;
/**
 * Apply only a chat colour scheme for everyone in a one-to-one chat.
 * Same unverified-partial-update caveat as `setGroupColorScheme`.
 */
export declare const setDirectChatColorScheme: (sock: ChatThemeSocket, jid: string, colorSchemeId: string, options?: ChatThemeOptions & {
    allowUnverifiedPartialUpdate?: boolean;
}) => Promise<ChatThemeResult>;
/** Remove a chat's theme entirely. */
export declare const clearChatTheme: (sock: ChatThemeSocket, jid: string, options?: ChatThemeOptions) => Promise<ChatThemeResult>;
export {};
//# sourceMappingURL=chat-theme.d.ts.map