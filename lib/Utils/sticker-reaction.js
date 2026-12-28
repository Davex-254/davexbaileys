import { Boom } from '@hapi/boom';
import { proto } from '../../WAProto/index.js';
/** The `STICKER_ANNOTATION` association pointing at the reacted-to message */
export const buildStickerReactionAssociation = (key) => {
    if (!key?.id) {
        throw new Boom('stickerReact needs the key of the message being reacted to', { statusCode: 400 });
    }
    return {
        associationType: proto.MessageAssociation.AssociationType.STICKER_ANNOTATION,
        parentMessageKey: key
    };
};
/**
 * Attach the sticker-reaction association to a prepared sticker message:
 * there is no dedicated proto slot, it lives in
 * `messageContextInfo.messageAssociation`. Returns the same message.
 */
export const applyStickerReactionAssociation = (message, key) => {
    message.messageContextInfo = {
        ...message.messageContextInfo,
        messageAssociation: buildStickerReactionAssociation(key)
    };
    return message;
};
/** True when the message carries a `STICKER_ANNOTATION` association */
export const isStickerReactionMessage = (message) => message?.messageContextInfo?.messageAssociation?.associationType ===
    proto.MessageAssociation.AssociationType.STICKER_ANNOTATION;
/**
 * The `<meta message_association_type="sticker_annotation">` stanza child a
 * sticker reaction needs: with only the protobuf association the child is
 * accepted but never attaches to the parent on phones. Undefined for any
 * other message.
 */
export const getStickerReactionMetaNode = (message) => isStickerReactionMessage(message)
    ? { tag: 'meta', attrs: { message_association_type: 'sticker_annotation' } }
    : undefined;
//# sourceMappingURL=sticker-reaction.js.map