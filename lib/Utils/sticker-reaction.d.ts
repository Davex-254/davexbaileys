import { proto } from '../../WAProto/index.js';
import type { WAMediaUpload, WAMessageContent, WAMessageKey } from '../Types/index.js';
import type { BinaryNode } from '../WABinary/index.js';
/**
 * React to a message with a sticker. Sent as a `stickerMessage` carrying a
 * `STICKER_ANNOTATION` (11) message association whose `parentMessageKey` is
 * `key`, the shape WhatsApp itself uses for sticker reactions. The sticker is
 * a regular WebP upload, same as sticker content.
 */
export type StickerReactOptions = {
    /** key of the message being reacted to */
    key: WAMessageKey;
    sticker: WAMediaUpload;
    isAnimated?: boolean;
    isAiSticker?: boolean;
    isAvatar?: boolean;
    isLottie?: boolean;
    accessibilityLabel?: string;
    width?: number;
    height?: number;
};
/** The `STICKER_ANNOTATION` association pointing at the reacted-to message */
export declare const buildStickerReactionAssociation: (key: WAMessageKey) => proto.IMessageAssociation;
/**
 * Attach the sticker-reaction association to a prepared sticker message:
 * there is no dedicated proto slot, it lives in
 * `messageContextInfo.messageAssociation`. Returns the same message.
 */
export declare const applyStickerReactionAssociation: (message: WAMessageContent, key: WAMessageKey) => WAMessageContent;
/** True when the message carries a `STICKER_ANNOTATION` association */
export declare const isStickerReactionMessage: (message: WAMessageContent | null | undefined) => boolean;
/**
 * The `<meta message_association_type="sticker_annotation">` stanza child a
 * sticker reaction needs: with only the protobuf association the child is
 * accepted but never attaches to the parent on phones. Undefined for any
 * other message.
 */
export declare const getStickerReactionMetaNode: (message: WAMessageContent | null | undefined) => BinaryNode | undefined;
//# sourceMappingURL=sticker-reaction.d.ts.map