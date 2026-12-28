import type { WAMediaUpload, WAMessageContent } from '../Types/index.js';
import type { ILogger } from './logger.js';
/** WA Web never attaches a sound in channels, statuses or bot chats (WAWebSoundStickerUtils.canCarryStickerAudio) */
export declare const canCarryStickerSound: (jid: string | undefined) => boolean;
/** Reads a sticker's sound and checks the limits past which WhatsApp Web would drop it */
export declare const readStickerSound: (sound: WAMediaUpload, opts?: RequestInit, logger?: ILogger) => Promise<{
    waveform?: Uint8Array<ArrayBuffer> | undefined;
    audio: Buffer<ArrayBuffer>;
    mimetype: string;
    seconds: number;
}>;
/**
 * Canvas size from a WebP header (VP8X, VP8L or lossy VP8), when parseable.
 * Receivers lay the sticker out from `width`/`height` before downloading, so
 * sending the real size beats leaving them to guess a square.
 */
export declare const webpDimensions: (buffer: Buffer) => {
    width: number;
    height: number;
} | undefined;
/**
 * Reads the sticker half of a sticker-with-sound and checks it really is WebP.
 *
 * WhatsApp renders stickers as WebP only: a PNG/JPEG buffer labelled
 * `image/webp` uploads fine but arrives as a broken sticker with no sound
 * badge (live-checked 2026-12-22 — the same sound on a proper WebP, static or
 * animated, plays). Rejecting here turns that silent failure into a fixable
 * error. Buffer, stream and URL inputs are all read and checked.
 */
export declare const readSoundSticker: (sticker: WAMediaUpload, opts?: RequestInit) => Promise<{
    width?: number | undefined;
    height?: number | undefined;
    sticker: Buffer<ArrayBuffer>;
}>;
/** Wraps a sticker that has a sound in `audioStickerMessage`, as WAWebE2EProtoGenerator does */
export declare const wrapSoundSticker: (content: WAMessageContent) => WAMessageContent;
