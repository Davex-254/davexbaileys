import { proto } from '../../WAProto/index.js';
import type { BinaryNode } from '../WABinary/index.js';
export type NewsletterUpdate = {
    name?: string;
    description?: string;
    picture?: string;
};
export interface NewsletterCreateResponse {
    id: string;
    state: {
        type: string;
    };
    thread_metadata: {
        creation_time: string;
        description: {
            id: string;
            text: string;
            update_time: string;
        };
        handle: string | null;
        invite: string;
        name: {
            id: string;
            text: string;
            update_time: string;
        };
        picture: {
            direct_path: string;
            id: string;
            type: string;
        };
        preview: {
            direct_path: string;
            id: string;
            type: string;
        };
        subscribers_count: string;
        verification: 'VERIFIED' | 'UNVERIFIED';
    };
    viewer_metadata: {
        mute: 'ON' | 'OFF';
        role: NewsletterViewRole;
    };
}
export interface NewsletterCreateResponse {
    id: string;
    state: {
        type: string;
    };
    thread_metadata: {
        creation_time: string;
        description: {
            id: string;
            text: string;
            update_time: string;
        };
        handle: string | null;
        invite: string;
        name: {
            id: string;
            text: string;
            update_time: string;
        };
        picture: {
            direct_path: string;
            id: string;
            type: string;
        };
        preview: {
            direct_path: string;
            id: string;
            type: string;
        };
        subscribers_count: string;
        verification: 'VERIFIED' | 'UNVERIFIED';
    };
    viewer_metadata: {
        mute: 'ON' | 'OFF';
        role: NewsletterViewRole;
    };
}
export type NewsletterViewRole = 'ADMIN' | 'GUEST' | 'OWNER' | 'SUBSCRIBER';
export interface NewsletterMetadata {
    id: string;
    owner?: string;
    name: string;
    description?: string;
    invite?: string;
    creation_time?: number;
    subscribers?: number;
    picture?: {
        url?: string;
        directPath?: string;
        mediaKey?: string;
        id?: string;
    };
    verification?: 'VERIFIED' | 'UNVERIFIED';
    reaction_codes?: {
        code: string;
        count: number;
    }[];
    mute_state?: 'ON' | 'OFF';
    thread_metadata?: {
        creation_time?: number;
        name?: string;
        description?: string;
    };
}
/**
 * One channel post record, as returned by newsletterFetchChannelMessages,
 * newsletterFetchMessageUpdates and the 'newsletter.live-update' event.
 *
 * Wire shape:
 *
 *   <message server_id="104" id="3EB0..." type="text" t="1797948757">
 *     <views_count count="12"/>
 *     <reactions><reaction code="..." count="3"/></reactions>
 *     <plaintext>proto.Message bytes</plaintext>
 *   </message>
 *
 * `serverId` is the small per-channel integer newsletterReactMessage
 * expects — not the client message `id`.
 */
export type NewsletterMessageRecord = {
    /** client message id, when the record carries one */
    id?: string;
    /** server-assigned id (`server_id` attr) — use this for reactions/deletes */
    serverId?: string;
    /** stanza type, e.g. 'text' */
    type?: string;
    /** unix timestamp (seconds) from the `t` attr */
    messageTimestamp?: number;
    /** view count, when the record carries <views_count> */
    views?: number;
    /** reaction tallies, when the record carries <reactions> */
    reactions: {
        code: string;
        count: number;
    }[];
    /** decoded proto.Message from <plaintext>, when present and decodable */
    message?: proto.IMessage;
    /** the raw record node, for fields this parser does not surface */
    raw: BinaryNode;
};
/** What newsletterFetchChannelMessages / newsletterFetchMessageUpdates return. */
export type NewsletterFetchResult = {
    messages: NewsletterMessageRecord[];
    raw: BinaryNode;
};
/** Payload of the 'newsletter.live-update' event. */
export type NewsletterLiveUpdate = {
    /** channel JID the update came from */
    id: string;
    messages: NewsletterMessageRecord[];
};
//# sourceMappingURL=Newsletter.d.ts.map