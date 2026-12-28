import type { EventEmitter } from 'node:events';
import type { CatalogCollection, Product, ProductCreate, ProductUpdate, SocketConfig } from '../Types/index.js';
import type { ILogger } from '../Utils/logger.js';
import { type BinaryNode } from '../WABinary/index.js';
/** WAWebGraphQLConstants.generateFacebookGraphqlEndpoint */
export declare const FACEBOOK_GRAPHQL_ENDPOINT = "https://graph.facebook.com/graphql";
export type BusinessAccessToken = {
    token: string;
    /** `business_person` id, sent as the mutation's `actor_id` */
    actorId: string;
};
export type FacebookGraphQLError = {
    code?: number;
    message?: string;
};
/** WAWebFetchAdAccountToken.hasGraphQLAuthError, plus HTTP 401/403 */
export declare const isFacebookGraphQLAuthError: (error: unknown) => boolean;
/** WASmaxBizAccessTokenRequestSilentNonceRPC */
export declare const makeSilentNonceRequest: () => BinaryNode;
/** WASmaxBizCtwaAdAccountGetAccessTokenAndSessionCookiesRPC */
export declare const makeAccessTokenRequest: (nonce: string) => BinaryNode;
export declare const parseAccessTokenResponse: (node: BinaryNode) => BusinessAccessToken;
export type BusinessGraphQLDeps = {
    query: (node: BinaryNode, timeoutMs?: number) => Promise<BinaryNode>;
    ws: EventEmitter;
    getMeId: () => string | undefined;
    logger: ILogger;
    config: Pick<SocketConfig, 'options' | 'fetchAgent'>;
};
/**
 * Catalog writes go to Facebook's GraphQL API with the business's ad account token, as
 * WA Web does (WAWebBizCatalogManagementAddProduct and friends). The token comes from two
 * IQs with a server push in between (WAWebFetchAdAccountToken):
 * a silent nonce request (smax 118), a `wa_ad_account_nonce` business notification, and the
 * nonce exchange (smax 104) that returns `access_token` and `business_person`.
 */
export declare const makeBusinessGraphQLClient: ({ query, ws, getMeId, logger, config }: BusinessGraphQLDeps) => {
    getAccessToken: () => Promise<BusinessAccessToken>;
    invalidateAccessToken: (token: BusinessAccessToken) => void;
    executeCatalogMutation: <T>(docId: string, input: Record<string, unknown>) => Promise<T>;
};
/**
 * Biz catalog GraphQL operations (additive: the existing w:biz:catalog IQ
 * getCatalog/getCollections/productCreate/productUpdate/productDelete keep
 * their original behaviour; these back the *GraphQL socket methods).
 * Persisted query ids rotate server-side, like the MEX ids in Types/Mex.ts.
 */
export declare const BIZ_CATALOG_GRAPHQL_QUERY_IDS: {
    /** WAWebQueryCatalogQuery (w:mex) */
    CATALOG: string;
    /** WAWebQueryProductCollectionsQuery (w:mex) */
    CATALOG_COLLECTIONS: string;
    /** WAWebBizCatalogManagementAddProductMutation (Facebook GraphQL) */
    CATALOG_ADD_PRODUCT: string;
    /** WAWebBizCatalogManagementEditProductMutation (Facebook GraphQL) */
    CATALOG_EDIT_PRODUCT: string;
    /** WAWebBizCatalogManagementDeleteProductMutation (Facebook GraphQL) */
    CATALOG_DELETE_PRODUCT: string;
};
export declare const BIZ_CATALOG_GRAPHQL_DATA_PATHS: {
    readonly CATALOG: "xwa_product_catalog_get_product_catalog";
    readonly CATALOG_COLLECTIONS: "xwa_product_catalog_get_collections";
};
/** A product as the catalog GraphQL queries return it (WAWebBizParseProductGraphql) */
export type GraphQLCatalogProduct = {
    id: string;
    retailer_id?: string | null;
    is_hidden?: boolean | string | null;
    name?: string | null;
    description?: string | null;
    url?: string | null;
    currency?: string | null;
    price?: string | number | null;
    status_info?: {
        status?: string | null;
        can_appeal?: boolean | string | null;
    } | null;
    media?: {
        images?: {
            original_image_url?: string | null;
            request_image_url?: string | null;
        }[] | null;
    } | null;
};
/** Response of WAWebQueryCatalogQuery (`xwa_product_catalog_get_product_catalog`) */
export type GraphQLCatalogResponse = {
    product_catalog?: {
        products?: GraphQLCatalogProduct[] | null;
        paging?: {
            before?: string | null;
            after?: string | null;
        } | null;
    } | null;
} | null;
/** Response of WAWebQueryProductCollectionsQuery (`xwa_product_catalog_get_collections`) */
export type GraphQLCollectionsResponse = {
    collections?: {
        id: string;
        name?: string | null;
        status_info?: {
            status?: string | null;
            can_appeal?: boolean | string | null;
        } | null;
        products?: GraphQLCatalogProduct[] | null;
    }[] | null;
} | null;
export declare const parseProductGraphQL: (product: GraphQLCatalogProduct) => Product;
/** `product_info` of the catalog add/edit mutations (WAWebBizCatalogManagementParseProductGraphql.productModelToGraphQLInput) */
export type GraphQLProductInfo = {
    name: string;
    media: {
        image: {
            url: string;
        }[];
    };
    is_hidden?: boolean;
    description?: string;
    url?: string;
    retailer_id?: string;
    currency?: string;
    price?: string;
    compliance_info?: {
        country_code_origin: string;
    };
    compliance_category?: 'COUNTRY_ORIGIN_EXEMPT';
};
/** Response of WAWebBizCatalogManagementAddProductMutation / EditProductMutation */
export type GraphQLProductMutationResponse = {
    xfb_whatsapp_catalog_add_product?: {
        product?: GraphQLCatalogProduct | null;
    } | null;
    xfb_whatsapp_catalog_edit_product?: {
        product?: GraphQLCatalogProduct | null;
    } | null;
};
/** Response of WAWebBizCatalogManagementDeleteProductMutation */
export type GraphQLProductDeleteResponse = {
    xfb_whatsapp_catalog_delete_product?: {
        deleted_count?: number | null;
    } | null;
};
/** Builds `product_info` from a product whose images were already uploaded */
export declare const toProductGraphQLInput: (product: ProductCreate | ProductUpdate) => GraphQLProductInfo;
export declare const parseCatalogGraphQL: (response: GraphQLCatalogResponse) => {
    products: Product[];
    nextPageCursor: string | undefined;
};
export declare const parseCollectionsGraphQL: (response: GraphQLCollectionsResponse) => {
    collections: CatalogCollection[];
};
//# sourceMappingURL=business-graphql.d.ts.map