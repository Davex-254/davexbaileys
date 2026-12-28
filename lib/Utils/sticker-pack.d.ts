import type { proto } from '../../WAProto/index.js';
import type { MessageContentGenerationOptions, StickerPackSticker, WAMediaUpload } from '../Types/index.js';
export type StickerPackOptions = {
    name: string;
    publisher: string;
    /** tray icon of the pack; needs `sharp` or `jimp` unless it is already a PNG */
    cover: WAMediaUpload;
    /** 1 to 60 stickers */
    stickers: StickerPackSticker[];
    description?: string;
    /** letters, digits, `.`, `_` and `-`; a random ID is used when not set */
    packId?: string;
};
/**
 * Same check as WA Web's WAWebWebp.isAnimatedWebp: a RIFF/WEBP file whose first
 * chunk is VP8X, with the animation bit (0x02) set in the VP8X flags byte.
 */
export declare const isAnimatedWebp: (buffer: Buffer) => boolean;
/** WA Web: WAWebStickerPackLimits.MAX_STICKERS_PER_PACK */
export declare const MAX_STICKERS_PER_PACK = 60;
/** WA Web drops a pack with more emojis than this (WAWebParseStickerPackMessageProto: 3 per sticker) */
export declare const MAX_STICKER_PACK_EMOJIS: number;
/** largest file WA Web unpacks from the pack's ZIP (WAWebMediaBoundedUnzip.STICKER_PACK_ZIP_LIMITS.maxEntryBytes) */
export declare const MAX_STICKER_PACK_ENTRY_BYTES: number;
/** largest non-WebP image Baileys reads to convert into a sticker or the tray icon */
export declare const MAX_STICKER_PACK_SOURCE_BYTES: number;
/**
 * Builds a ZIP with every entry stored (not deflated): WebP and PNG files are already compressed.
 * Stays inside what WA Web's WAWebMediaBoundedUnzip accepts: no ZIP64, no data descriptors,
 * no encryption flag and unique entry names.
 */
export declare const buildStoredZip: (entries: {
    name: string;
    data: Buffer;
}[]) => Buffer<ArrayBuffer>;
/** Zips, encrypts and uploads a sticker pack, and returns the `stickerPackMessage` that points at it */
export declare const prepareStickerPackMessage: (pack: StickerPackOptions, options: MessageContentGenerationOptions) => Promise<proto.Message.IStickerPackMessage>;
//# sourceMappingURL=sticker-pack.d.ts.map