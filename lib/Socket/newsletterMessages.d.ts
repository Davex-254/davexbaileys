import type { NewsletterFetchResult, NewsletterMessageRecord } from '../Types/Newsletter.js';
import { type BinaryNode } from '../WABinary/index.js';
export type NewsletterMessagesQueryDeps = {
    query: (node: BinaryNode) => Promise<BinaryNode>;
    generateMessageTag: () => string;
};
/**
 * Parse one channel post record node. Shared by the fetch IQ results and
 * the <live_updates> notification, which carry the same record shape.
 * Tolerant by design: counters/plaintext are optional and a record that
 * fails proto decode still surfaces its ids and tallies.
 */
export declare const parseNewsletterMessageRecord: (node: BinaryNode) => NewsletterMessageRecord;
/** Parse every <message> record under a container node (or the node itself). */
export declare const parseNewsletterMessageRecords: (container: BinaryNode) => NewsletterMessageRecord[];
/**
 * Fetch a channel's posts, newest first, paginated by server id:
 * `before` fetches posts older than that server id.
 *
 * Wire shape (whatsmeow GetNewsletterMessages): an IQ get,
 * xmlns="newsletter", addressed to the server (s.whatsapp.net) — not
 * the channel — with a `<messages type="jid" jid="<channel>" count
 * before?>` child. The result holds `<message>` records carrying
 * server_id/id/type/t, view + reaction counters and the plaintext
 * proto.Message.
 *
 * Note: the existing newsletterFetchMessages socket method keeps its
 * original <message_updates> counters behaviour and raw-node return;
 * this fetch is exposed additively as newsletterFetchChannelMessages,
 * and the counters query as newsletterFetchMessageUpdates.
 */
export declare const fetchNewsletterMessages: (jid: string, count: number, before: string | number | undefined, deps: NewsletterMessagesQueryDeps) => Promise<NewsletterFetchResult>;
/**
 * Fetch view/reaction counter updates for a channel's posts.
 *
 * This is the counters query the existing newsletterFetchMessages sends,
 * an IQ get to the channel with a `<message_updates count since?
 * after?>` child. `since` is a unix timestamp cursor and `after` a
 * server id cursor; zero/undefined cursors are omitted (sending
 * since="0" made the server leave the query unanswered live).
 */
export declare const fetchNewsletterMessageUpdates: (jid: string, count: number, since: number | undefined, after: number | undefined, deps: NewsletterMessagesQueryDeps) => Promise<NewsletterFetchResult>;
//# sourceMappingURL=newsletterMessages.d.ts.map