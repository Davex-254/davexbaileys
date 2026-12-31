import { Boom } from '@hapi/boom';
import { uploadingNecessaryImagesOfProduct } from '../Utils/business.js';
import { getBinaryNodeChild, jidNormalizedUser } from '../WABinary/index.js';
import { BIZ_CATALOG_GRAPHQL_DATA_PATHS, BIZ_CATALOG_GRAPHQL_QUERY_IDS, makeBusinessGraphQLClient, parseCatalogGraphQL, parseCollectionsGraphQL, parseProductGraphQL, toProductGraphQLInput } from './business-graphql.js';
import { newsletterSendPollVote as sendNewsletterPollVote } from './channelPollVote.js';
import { cancelChannelPost, fetchChannelScheduledPosts, rescheduleChannelPost, scheduleChannelPost, sendChannelPostNow } from './channelSchedule.js';
import { makeInteropSocket } from './interop.js';
import { executeWMexQuery } from './mex.js';
import { newsletterDirectoryList as listNewsletterDirectory, newsletterDirectorySearch as searchNewsletterDirectory } from './newsletterDirectory.js';
import { fetchNewsletterMessageUpdates, fetchNewsletterMessages, parseNewsletterMessageRecords } from './newsletterMessages.js';
/**
 * Additive top layer: channel scheduling, channel poll votes, the channel
 * directory, channel message fetch/live updates and biz catalog GraphQL.
 * Nothing here replaces an existing socket method — where a name already
 * exists with different behaviour (newsletterFetchMessages, getCatalog,
 * productCreate, ...), the addition carries a distinct name.
 */
export const makeSocketAdditionsSocket = (config, sockOverride) => {
    const sock = sockOverride || makeInteropSocket(config);
    const { authState, ev, generateMessageTag, query, sendNode, waUploadToServer, ws } = sock;
    const queryDeps = { query, generateMessageTag };
    const sendDeps = { sendNode, waUploadToServer, userJid: authState.creds.me?.id };
    const editDeps = { ...sendDeps, ...queryDeps };
    // Counter updates pushed after subscribeNewsletterUpdates. The existing
    // notification handler does not surface <live_updates>, so listen here
    // additively instead of editing it.
    ws.on('CB:notification', (node) => {
        const from = node.attrs.from;
        if (!from?.endsWith('@newsletter')) {
            return;
        }
        const liveUpdates = getBinaryNodeChild(node, 'live_updates');
        if (!liveUpdates) {
            return;
        }
        ev.emit('newsletter.live-update', {
            id: from,
            messages: parseNewsletterMessageRecords(liveUpdates)
        });
    });
    const businessGraphQL = makeBusinessGraphQLClient({
        query,
        ws,
        getMeId: () => authState.creds.me?.id,
        logger: config.logger,
        config
    });
    /** The catalog owner as WA Web addresses it: the LID when known */
    const catalogJid = (jid) => jidNormalizedUser(jid || authState.creds.me?.lid || authState.creds.me?.id);
    /** Image size WA Web asks the product mutations to return (as getCatalog does) */
    const productImageDimensions = { width: 100, height: 100 };
    const parseProductMutation = (product, root) => {
        if (!product?.id) {
            throw new Boom(`Unexpected ${root} response, product is missing`, { statusCode: 500 });
        }
        return parseProductGraphQL(product);
    };
    /** Fetches a business's products with the GraphQL query WA Web uses (WAWebQueryCatalogQuery) */
    const getCatalogGraphQL = async ({ jid, limit, cursor }) => {
        const response = await executeWMexQuery({
            request: {
                product_catalog: {
                    jid: catalogJid(jid),
                    allow_shop_source: 'ALLOWSHOPSOURCE_TRUE',
                    width: '100',
                    height: '100',
                    limit: String(limit || 10),
                    ...(cursor ? { after: cursor } : {})
                }
            }
        }, BIZ_CATALOG_GRAPHQL_QUERY_IDS.CATALOG, BIZ_CATALOG_GRAPHQL_DATA_PATHS.CATALOG, query, generateMessageTag);
        return parseCatalogGraphQL(response);
    };
    /** Fetches a business's collections with WA Web's GraphQL query (WAWebQueryProductCollectionsQuery) */
    const getCollectionsGraphQL = async (jid, limit = 51) => {
        const response = await executeWMexQuery({
            request: {
                collections: {
                    biz_jid: catalogJid(jid),
                    collection_limit: String(limit),
                    item_limit: String(limit),
                    width: '100',
                    height: '100'
                }
            }
        }, BIZ_CATALOG_GRAPHQL_QUERY_IDS.CATALOG_COLLECTIONS, BIZ_CATALOG_GRAPHQL_DATA_PATHS.CATALOG_COLLECTIONS, query, generateMessageTag);
        return parseCollectionsGraphQL(response);
    };
    /** Edits a product with WAWebBizCatalogManagementEditProductMutation over Facebook's GraphQL API */
    const productUpdateGraphQL = async (productId, update) => {
        update = await uploadingNecessaryImagesOfProduct(update, waUploadToServer);
        const response = await businessGraphQL.executeCatalogMutation(BIZ_CATALOG_GRAPHQL_QUERY_IDS.CATALOG_EDIT_PRODUCT, {
            product: {
                biz_jid: catalogJid(),
                product_id: productId,
                ...productImageDimensions,
                product_info: toProductGraphQLInput(update)
            }
        });
        return parseProductMutation(response.xfb_whatsapp_catalog_edit_product?.product, 'xfb_whatsapp_catalog_edit_product');
    };
    /** Adds a product with WAWebBizCatalogManagementAddProductMutation over Facebook's GraphQL API */
    const productCreateGraphQL = async (create) => {
        // ensure isHidden is defined
        create.isHidden = !!create.isHidden;
        create = await uploadingNecessaryImagesOfProduct(create, waUploadToServer);
        const response = await businessGraphQL.executeCatalogMutation(BIZ_CATALOG_GRAPHQL_QUERY_IDS.CATALOG_ADD_PRODUCT, {
            product: {
                biz_jid: catalogJid(),
                ...productImageDimensions,
                product_info: toProductGraphQLInput(create)
            }
        });
        return parseProductMutation(response.xfb_whatsapp_catalog_add_product?.product, 'xfb_whatsapp_catalog_add_product');
    };
    /** Deletes products with WAWebBizCatalogManagementDeleteProductMutation over Facebook's GraphQL API */
    const productDeleteGraphQL = async (productIds) => {
        const response = await businessGraphQL.executeCatalogMutation(BIZ_CATALOG_GRAPHQL_QUERY_IDS.CATALOG_DELETE_PRODUCT, { biz_jid: catalogJid(), product_ids: productIds });
        const deleted = response.xfb_whatsapp_catalog_delete_product?.deleted_count;
        if (typeof deleted !== 'number') {
            throw new Boom('Unexpected xfb_whatsapp_catalog_delete_product response, deleted_count is missing', {
                statusCode: 500
            });
        }
        return { deleted };
    };
    return {
        ...sock,
        newsletterScheduleChannelPost: (jid, content, publishAtMs, options = {}) => scheduleChannelPost(jid, content, publishAtMs, { ...sendDeps, userJid: authState.creds.me?.id }, options),
        newsletterRescheduleChannelPost: (jid, clientId, content, publishAtMs, options = {}) => rescheduleChannelPost(jid, clientId, content, publishAtMs, { ...editDeps, userJid: authState.creds.me?.id }, options),
        newsletterSendChannelPostNow: (jid, clientId, content, options = {}) => sendChannelPostNow(jid, clientId, content, { ...editDeps, userJid: authState.creds.me?.id }, options),
        newsletterCancelChannelPost: (jid, clientId) => cancelChannelPost(jid, clientId, queryDeps),
        newsletterFetchChannelScheduledPosts: (jid, options) => fetchChannelScheduledPosts(jid, options, queryDeps),
        newsletterDirectorySearch: (searchText, options = {}) => searchNewsletterDirectory(searchText, options, queryDeps),
        newsletterDirectoryList: (options = {}) => listNewsletterDirectory(options, queryDeps),
        newsletterSendPollVote: (jid, parentServerId, options) => sendNewsletterPollVote(jid, parentServerId, options, queryDeps),
        /**
         * Fetch a channel's posts (newest first), paginated by server id:
         * `before` fetches posts older than that server id. Returns parsed
         * records whose `serverId` feeds newsletterReactMessage. Additive
         * alongside newsletterFetchMessages, which keeps its original
         * <message_updates> counters behaviour.
         */
        newsletterFetchChannelMessages: (jid, count, before) => fetchNewsletterMessages(jid, count, before, queryDeps),
        /**
         * Fetch view/reaction counter updates for a channel's posts, parsed.
         * `since` is a unix timestamp cursor, `after` a server id cursor.
         */
        newsletterFetchMessageUpdates: (jid, count, since, after) => fetchNewsletterMessageUpdates(jid, count, since, after, queryDeps),
        getCatalogGraphQL,
        getCollectionsGraphQL,
        productCreateGraphQL,
        productUpdateGraphQL,
        productDeleteGraphQL,
        /** Runs a biz catalog GraphQL mutation with the business access token, refreshing it once on auth failure */
        executeBizCatalogGraphQLMutation: businessGraphQL.executeCatalogMutation
    };
};
//# sourceMappingURL=socketAdditions.js.map