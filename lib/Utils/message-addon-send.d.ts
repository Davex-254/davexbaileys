import { proto } from '../../WAProto/index.js';
import type { WAMessageKey } from '../Types/index.js';
export type PollVoteOptions = {
    /** Key of the poll creation message */
    key: WAMessageKey;
    /**
     * Names of the chosen options, exactly as in the poll. This replaces your earlier vote; an empty
     * array removes it. Image poll options go by the `optionHash` bytes from the poll instead.
     */
    selectedOptions: (string | Uint8Array)[];
    /** 32 byte poll message secret; looked up from the stored poll when omitted */
    messageSecret?: Uint8Array;
};
export type EventResponseOptions = {
    /** Key of the event message */
    key: WAMessageKey;
    response: 'going' | 'notGoing' | 'maybe';
    /** People you bring along, for events with `extraGuestsAllowed` */
    extraGuestCount?: number;
    /** 32 byte event message secret; looked up from the stored event when omitted */
    messageSecret?: Uint8Array;
};
import { type BinaryNodeAttributes } from '../WABinary/index.js';
import { type AddonJidPair } from './message-secret-crypto.js';
/**
 * Build an encrypted poll vote. `sendMessage` with `pollVote` does this for you, and
 * finds the poll's secret and the JIDs.
 */
export declare const buildPollVoteMessage: ({ key, selectedOptions }: Pick<PollVoteOptions, "key" | "selectedOptions">, messageSecret: Uint8Array, jids: AddonJidPair) => proto.IMessage;
/**
 * Build an encrypted answer to an event. `sendMessage` with `eventResponse` does this
 * for you, and finds the event's secret and the JIDs.
 */
export declare const buildEventResponseMessage: ({ key, response, extraGuestCount }: Pick<EventResponseOptions, "key" | "response" | "extraGuestCount">, messageSecret: Uint8Array, jids: AddonJidPair) => proto.IMessage;
/**
 * The `<meta>` attributes of a vote or an event answer. Read from the message itself, so
 * a retry that resends the stored message is marked like the first send.
 */
export declare const getAddonMetaAttrs: (message: proto.IMessage | null | undefined) => BinaryNodeAttributes | undefined;
//# sourceMappingURL=message-addon-send.d.ts.map