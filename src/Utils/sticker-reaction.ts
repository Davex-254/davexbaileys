import { Boom } from '@hapi/boom'
import { proto } from '../../WAProto/index.js'
import type { WAMediaUpload, WAMessageContent, WAMessageKey } from '../Types'
import type { BinaryNode } from '../WABinary'

/**
 * React to a message with a sticker. Sent as a `stickerMessage` carrying a
 * `STICKER_ANNOTATION` (11) message association whose `parentMessageKey` is
 * `key`, the shape WhatsApp itself uses for sticker reactions. The sticker is
 * a regular WebP upload, same as sticker content.
 */
export type StickerReactOptions = {
	/** key of the message being reacted to */
	key: WAMessageKey
	sticker: WAMediaUpload
	isAnimated?: boolean
	isAiSticker?: boolean
	isAvatar?: boolean
	isLottie?: boolean
	accessibilityLabel?: string
	width?: number
	height?: number
}

/** The `STICKER_ANNOTATION` association pointing at the reacted-to message */
export const buildStickerReactionAssociation = (key: WAMessageKey): proto.IMessageAssociation => {
	if (!key?.id) {
		throw new Boom('stickerReact needs the key of the message being reacted to', { statusCode: 400 })
	}

	return {
		associationType: proto.MessageAssociation.AssociationType.STICKER_ANNOTATION,
		parentMessageKey: key
	}
}

/**
 * Attach the sticker-reaction association to a prepared sticker message:
 * there is no dedicated proto slot, it lives in
 * `messageContextInfo.messageAssociation`. Returns the same message.
 */
export const applyStickerReactionAssociation = (message: WAMessageContent, key: WAMessageKey): WAMessageContent => {
	message.messageContextInfo = {
		...message.messageContextInfo,
		messageAssociation: buildStickerReactionAssociation(key)
	}
	return message
}

/** True when the message carries a `STICKER_ANNOTATION` association */
export const isStickerReactionMessage = (message: WAMessageContent | null | undefined) =>
	message?.messageContextInfo?.messageAssociation?.associationType ===
	proto.MessageAssociation.AssociationType.STICKER_ANNOTATION

/**
 * The `<meta message_association_type="sticker_annotation">` stanza child a
 * sticker reaction needs: with only the protobuf association the child is
 * accepted but never attaches to the parent on phones. Undefined for any
 * other message.
 */
export const getStickerReactionMetaNode = (message: WAMessageContent | null | undefined): BinaryNode | undefined =>
	isStickerReactionMessage(message)
		? { tag: 'meta', attrs: { message_association_type: 'sticker_annotation' } }
		: undefined
