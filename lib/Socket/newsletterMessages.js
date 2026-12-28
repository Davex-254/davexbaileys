import { proto } from '../../WAProto/index.js';
import { getBinaryNodeChild, getBinaryNodeChildren, S_WHATSAPP_NET } from '../WABinary/index.js';
/**
 * Parse one channel post record node. Shared by the fetch IQ results and
 * the <live_updates> notification, which carry the same record shape.
 * Tolerant by design: counters/plaintext are optional and a record that
 * fails proto decode still surfaces its ids and tallies.
 */
export const parseNewsletterMessageRecord = (node) => {
    const viewsNode = getBinaryNodeChild(node, 'views_count');
    const reactionsNode = getBinaryNodeChild(node, 'reactions');
    const reactions = reactionsNode
        ? getBinaryNodeChildren(reactionsNode, 'reaction')
            .filter(reaction => reaction.attrs.code)
            .map(reaction => ({
            code: reaction.attrs.code,
            count: parseInt(reaction.attrs.count || '0', 10) || 0
        }))
        : [];
    let message;
    const plaintextNode = getBinaryNodeChild(node, 'plaintext');
    if (plaintextNode?.content) {
        try {
            const contentBuf = typeof plaintextNode.content === 'string'
                ? Buffer.from(plaintextNode.content, 'binary')
                : Buffer.from(plaintextNode.content);
            message = proto.Message.decode(contentBuf);
        }
        catch {
            message = undefined;
        }
    }
    return {
        id: node.attrs.id || undefined,
        serverId: node.attrs.server_id || undefined,
        type: node.attrs.type || undefined,
        messageTimestamp: node.attrs.t ? +node.attrs.t : undefined,
        views: viewsNode?.attrs.count ? parseInt(viewsNode.attrs.count, 10) : undefined,
        reactions,
        message,
        raw: node
    };
};
/** Parse every <message> record under a container node (or the node itself). */
export const parseNewsletterMessageRecords = (container) => getBinaryNodeChildren(container, 'message').map(parseNewsletterMessageRecord);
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
export const fetchNewsletterMessages = async (jid, count, before, deps) => {
    const attrs = {
        type: 'jid',
        jid,
        count: count.toString()
    };
    if (before !== undefined && before !== '' && before !== 0) {
        attrs.before = before.toString();
    }
    const raw = await deps.query({
        tag: 'iq',
        attrs: {
            id: deps.generateMessageTag(),
            type: 'get',
            xmlns: 'newsletter',
            to: S_WHATSAPP_NET
        },
        content: [{ tag: 'messages', attrs }]
    });
    const container = getBinaryNodeChild(raw, 'messages') ?? raw;
    return { messages: parseNewsletterMessageRecords(container), raw };
};
/**
 * Fetch view/reaction counter updates for a channel's posts.
 *
 * This is the counters query the existing newsletterFetchMessages sends,
 * an IQ get to the channel with a `<message_updates count since?
 * after?>` child. `since` is a unix timestamp cursor and `after` a
 * server id cursor; zero/undefined cursors are omitted (sending
 * since="0" made the server leave the query unanswered live).
 */
export const fetchNewsletterMessageUpdates = async (jid, count, since, after, deps) => {
    const attrs = { count: count.toString() };
    if (since) {
        attrs.since = since.toString();
    }
    if (after) {
        attrs.after = after.toString();
    }
    const raw = await deps.query({
        tag: 'iq',
        attrs: {
            id: deps.generateMessageTag(),
            type: 'get',
            xmlns: 'newsletter',
            to: jid
        },
        content: [{ tag: 'message_updates', attrs }]
    });
    const container = getBinaryNodeChild(raw, 'message_updates') ?? raw;
    return { messages: parseNewsletterMessageRecords(container), raw };
};
//# sourceMappingURL=newsletterMessages.js.map