import { Boom } from '@hapi/boom';
import { unlink } from 'node:fs/promises';
import { proto } from '../../WAProto/index.js';
import { generateMessageIDV2 } from './generics.js';
import { encryptedStream } from './messages-media.js';
const assertScope = (scope = 'everyone') => {
    if (scope === 'me') {
        throw new Boom('Client-only chat theme changes are not supported by this API. No message was sent.', {
            statusCode: 400
        });
    }
    if (scope !== 'everyone') {
        throw new Boom("Chat theme scope must be 'everyone' or 'me'.", { statusCode: 400 });
    }
};
const relayThemeSetting = async (sock, jid, setting, options = {}) => {
    if (!sock || typeof sock.relayMessage !== 'function') {
        throw new Boom('Chat theme changes require a connected socket', { statusCode: 400 });
    }
    if (typeof jid !== 'string' || !jid) {
        throw new Boom('Chat theme changes require a destination JID', { statusCode: 400 });
    }
    assertScope(options.scope);
    const message = {
        protocolMessage: {
            type: proto.Message.ProtocolMessage.Type.CHAT_THEME_SETTING,
            chatThemeSetting: setting
        }
    };
    const messageId = options.messageId || generateMessageIDV2(sock.user?.id);
    await sock.relayMessage(jid, message, {
        messageId,
        additionalAttributes: { type: 'media' }
    });
    return {
        key: { remoteJid: jid, fromMe: true, id: messageId },
        message,
        submissionStatus: 'written',
        serverOutcome: 'unconfirmed'
    };
};
const uploadWallpaper = async (sock, image, options = {}) => {
    if (!sock || typeof sock.waUploadToServer !== 'function' || typeof sock.relayMessage !== 'function') {
        throw new Boom('Custom wallpapers require a connected socket', { statusCode: 400 });
    }
    if (!Buffer.isBuffer(image) && typeof image !== 'string' && !(image && typeof image.url === 'string')) {
        throw new Boom('Wallpaper image must be a Buffer, URL, or local file path', { statusCode: 400 });
    }
    const media = Buffer.isBuffer(image) ? image : typeof image === 'string' ? { url: image } : image;
    const upload = await encryptedStream(media, 'chat-wallpaper-image', { logger: sock.logger });
    let directPath;
    try {
        const uploaded = await sock.waUploadToServer(upload.encFilePath, {
            mediaType: 'chat-wallpaper-image',
            fileEncSha256B64: upload.fileEncSha256.toString('base64'),
            timeoutMs: options.mediaUploadTimeoutMs
        });
        directPath = uploaded?.directPath;
    }
    finally {
        await unlink(upload.encFilePath).catch(() => undefined);
    }
    if (!directPath) {
        throw new Boom('Wallpaper upload returned no directPath', { statusCode: 502 });
    }
    return { upload, directPath };
};
const wallpaperSetting = (upload, directPath, options = {}) => ({
    settingTimestampMs: options.settingTimestampMs ?? Date.now(),
    customImage: {
        directPath,
        mediaKey: upload.mediaKey,
        fileEncSha256: upload.fileEncSha256,
        fileSha256: upload.fileSha256,
        dimLevel: options.dimLevel ?? 0
    }
});
/**
 * Upload and apply a custom wallpaper for everyone in a group chat.
 * Pass `null` as the image to restore WhatsApp's default wallpaper.
 */
export const setGroupWallpaper = async (sock, jid, image, options = {}) => {
    assertScope(options.scope);
    if (image === null) {
        return resetGroupWallpaper(sock, jid, options);
    }
    if (typeof jid !== 'string' || !jid) {
        throw new Boom('Group wallpaper changes require a destination JID', { statusCode: 400 });
    }
    const { upload, directPath } = await uploadWallpaper(sock, image, options);
    return relayThemeSetting(sock, jid, wallpaperSetting(upload, directPath, options), options);
};
/** Restore a group's wallpaper to WhatsApp's default design. */
export const resetGroupWallpaper = async (sock, jid, options = {}) => {
    assertScope(options.scope);
    return relayThemeSetting(sock, jid, {
        settingTimestampMs: options.settingTimestampMs ?? Date.now(),
        defaultWallpaper: { isDoodleEnabled: options.isDoodleEnabled ?? true }
    }, options);
};
/**
 * Apply only a chat colour scheme for everyone in a group.
 * The wallpaper field is omitted, so whether the existing wallpaper is
 * preserved is unverified — pass `allowUnverifiedPartialUpdate: true`
 * to acknowledge that.
 */
export const setGroupColorScheme = async (sock, jid, colorSchemeId, options = {}) => {
    if (options.scope === 'me') {
        assertScope('me');
    }
    if (options.scope !== 'everyone') {
        throw new Boom("setGroupColorScheme requires an explicit scope of 'everyone'.", { statusCode: 400 });
    }
    if (options.allowUnverifiedPartialUpdate !== true) {
        throw new Boom('A color-scheme-only update has unverified wallpaper-preservation semantics. Set allowUnverifiedPartialUpdate: true to send it.', { statusCode: 400 });
    }
    if (typeof colorSchemeId !== 'string' || !colorSchemeId.trim()) {
        throw new Boom('setGroupColorScheme requires a non-empty colorSchemeId', { statusCode: 400 });
    }
    return relayThemeSetting(sock, jid, {
        settingTimestampMs: options.settingTimestampMs ?? Date.now(),
        colorSchemeId: colorSchemeId.trim()
    }, options);
};
/**
 * Upload and apply a custom wallpaper for everyone in a one-to-one chat.
 * Pass `null` as the image to restore WhatsApp's default wallpaper.
 */
export const setDirectChatWallpaper = async (sock, jid, image, options = {}) => {
    assertScope(options.scope);
    if (image === null) {
        return resetDirectChatWallpaper(sock, jid, options);
    }
    if (typeof jid !== 'string' || !jid) {
        throw new Boom('Direct-chat wallpaper changes require a destination JID', { statusCode: 400 });
    }
    const { upload, directPath } = await uploadWallpaper(sock, image, options);
    return relayThemeSetting(sock, jid, wallpaperSetting(upload, directPath, options), options);
};
/** Restore a one-to-one chat's wallpaper to WhatsApp's default design. */
export const resetDirectChatWallpaper = async (sock, jid, options = {}) => {
    assertScope(options.scope);
    return relayThemeSetting(sock, jid, {
        settingTimestampMs: options.settingTimestampMs ?? Date.now(),
        defaultWallpaper: { isDoodleEnabled: options.isDoodleEnabled ?? true }
    }, options);
};
/**
 * Apply only a chat colour scheme for everyone in a one-to-one chat.
 * Same unverified-partial-update caveat as `setGroupColorScheme`.
 */
export const setDirectChatColorScheme = async (sock, jid, colorSchemeId, options = {}) => {
    if (options.scope === 'me') {
        assertScope('me');
    }
    if (options.scope !== 'everyone') {
        throw new Boom("setDirectChatColorScheme requires an explicit scope of 'everyone'.", { statusCode: 400 });
    }
    if (options.allowUnverifiedPartialUpdate !== true) {
        throw new Boom('A color-scheme-only update has unverified wallpaper-preservation semantics. Set allowUnverifiedPartialUpdate: true to send it.', { statusCode: 400 });
    }
    if (typeof colorSchemeId !== 'string' || !colorSchemeId.trim()) {
        throw new Boom('setDirectChatColorScheme requires a non-empty colorSchemeId', { statusCode: 400 });
    }
    return relayThemeSetting(sock, jid, {
        settingTimestampMs: options.settingTimestampMs ?? Date.now(),
        colorSchemeId: colorSchemeId.trim()
    }, options);
};
/** Remove a chat's theme entirely. */
export const clearChatTheme = async (sock, jid, options = {}) => {
    assertScope(options.scope);
    return relayThemeSetting(sock, jid, {
        settingTimestampMs: options.settingTimestampMs ?? Date.now(),
        clearTheme: true
    }, options);
};
//# sourceMappingURL=chat-theme.js.map