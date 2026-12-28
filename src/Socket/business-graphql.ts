import { Boom } from '@hapi/boom'
import type { EventEmitter } from 'node:events'
import { DEFAULT_ORIGIN } from '../Defaults'
import type { CatalogCollection, Product, ProductCreate, ProductUpdate, SocketConfig } from '../Types'
import type { ILogger } from '../Utils/logger'
import { type BinaryNode, getBinaryNodeChild, jidDecode, S_WHATSAPP_NET } from '../WABinary'

/** WAWebGraphQLConstants.generateFacebookGraphqlEndpoint */
export const FACEBOOK_GRAPHQL_ENDPOINT = 'https://graph.facebook.com/graphql'

/** How long to wait for the `wa_ad_account_nonce` push after the silent nonce request */
const NONCE_TIMEOUT_MS = 30_000

/** WAWebGraphQLServerError.GraphQLErrorCode.INVALID_ACCESS_TOKEN */
const INVALID_ACCESS_TOKEN = 190
/** WAWebFailureErrorCodes.FAILURE_REASON.REASON_GENERIC_FAILURE, also an auth failure in WAWebFetchAdAccountToken */
const GENERIC_FAILURE = 400

export type BusinessAccessToken = {
	token: string
	/** `business_person` id, sent as the mutation's `actor_id` */
	actorId: string
}

export type FacebookGraphQLError = { code?: number; message?: string }

type GraphQLEnvelope = {
	data?: unknown
	errors?: FacebookGraphQLError[]
	error?: FacebookGraphQLError
}

/** WAWebFetchAdAccountToken.hasGraphQLAuthError, plus HTTP 401/403 */
export const isFacebookGraphQLAuthError = (error: unknown) => {
	if (!(error instanceof Boom) || !error.data) {
		return false
	}

	const { httpStatus, errors } = error.data as { httpStatus?: number; errors?: FacebookGraphQLError[] }
	if (httpStatus === 401 || httpStatus === 403) {
		return true
	}

	return !!errors?.some(err => err.code === INVALID_ACCESS_TOKEN || err.code === GENERIC_FAILURE)
}

/** WASmaxBizAccessTokenRequestSilentNonceRPC */
export const makeSilentNonceRequest = (): BinaryNode => ({
	tag: 'iq',
	attrs: { to: S_WHATSAPP_NET, type: 'get', xmlns: 'fb:thrift_iq', smax_id: '118' }
})

/** WASmaxBizCtwaAdAccountGetAccessTokenAndSessionCookiesRPC */
export const makeAccessTokenRequest = (nonce: string): BinaryNode => ({
	tag: 'iq',
	attrs: { to: S_WHATSAPP_NET, type: 'get', xmlns: 'fb:thrift_iq', smax_id: '104' },
	content: [{ tag: 'parameters', attrs: {}, content: [{ tag: 'code', attrs: {}, content: nonce }] }]
})

const nodeText = (node: BinaryNode | undefined) => {
	const content = node?.content
	if (typeof content === 'string') {
		return content
	}

	return content instanceof Uint8Array ? Buffer.from(content).toString('utf-8') : undefined
}

export const parseAccessTokenResponse = (node: BinaryNode): BusinessAccessToken => {
	const token = nodeText(getBinaryNodeChild(node, 'access_token'))
	const actorId = getBinaryNodeChild(node, 'business_person')?.attrs.id
	if (!token || !actorId) {
		// the node may hold the token, so it stays out of the error
		throw new Boom('Business access token response is missing access_token or business_person', { statusCode: 500 })
	}

	return { token, actorId }
}

export type BusinessGraphQLDeps = {
	query: (node: BinaryNode, timeoutMs?: number) => Promise<BinaryNode>
	ws: EventEmitter
	getMeId: () => string | undefined
	logger: ILogger
	config: Pick<SocketConfig, 'options' | 'fetchAgent'>
}

/**
 * Catalog writes go to Facebook's GraphQL API with the business's ad account token, as
 * WA Web does (WAWebBizCatalogManagementAddProduct and friends). The token comes from two
 * IQs with a server push in between (WAWebFetchAdAccountToken):
 * a silent nonce request (smax 118), a `wa_ad_account_nonce` business notification, and the
 * nonce exchange (smax 104) that returns `access_token` and `business_person`.
 */
export const makeBusinessGraphQLClient = ({ query, ws, getMeId, logger, config }: BusinessGraphQLDeps) => {
	let cachedToken: BusinessAccessToken | undefined
	let pendingToken: Promise<BusinessAccessToken> | undefined
	let nonceWaiter: ((nonce: string) => void) | undefined

	ws.on('CB:notification,type:business,wa_ad_account_nonce', (node: BinaryNode) => {
		const nonce = nodeText(getBinaryNodeChild(node, 'wa_ad_account_nonce'))
		if (!nonce) {
			return
		}

		if (!nonceWaiter) {
			logger.debug('received a business token nonce without asking for it')
			return
		}

		nonceWaiter(nonce)
		nonceWaiter = undefined
	})

	const fetchNonce = async () => {
		let timer: NodeJS.Timeout | undefined
		// registered before the request: the push can arrive before the IQ result
		const pushed = new Promise<string>((resolve, reject) => {
			nonceWaiter = resolve
			timer = setTimeout(
				() => reject(new Boom('Timed out waiting for the business token nonce', { statusCode: 408 })),
				NONCE_TIMEOUT_MS
			)
		})
		pushed.catch(() => {})

		try {
			const result = await query(makeSilentNonceRequest())
			const status = getBinaryNodeChild(result, 'result')?.attrs.status
			if (status === 'RecoveryRequired') {
				throw new Boom('Business access token recovery is required on the primary device', {
					statusCode: 403,
					data: { email: getBinaryNodeChild(result, 'result')?.attrs.email }
				})
			}

			if (status !== 'Success') {
				throw new Boom('Unexpected business nonce response', { statusCode: 500, data: result })
			}

			return await pushed
		} finally {
			clearTimeout(timer)
			nonceWaiter = undefined
		}
	}

	const acquireToken = async (): Promise<BusinessAccessToken> => {
		// WAWebFetchAdAccountToken retries once with a fresh nonce on INCORRECT_NONCE (432)
		for (let attempt = 0; ; attempt++) {
			const nonce = await fetchNonce()
			try {
				return parseAccessTokenResponse(await query(makeAccessTokenRequest(nonce)))
			} catch (error) {
				if (attempt === 0 && error instanceof Boom && error.data === 432) {
					logger.debug('business token nonce rejected, requesting a new one')
					continue
				}

				throw error
			}
		}
	}

	const getAccessToken = async () => {
		if (cachedToken) {
			return cachedToken
		}

		pendingToken ??= acquireToken()
			.then(token => {
				cachedToken = token
				return token
			})
			.finally(() => {
				pendingToken = undefined
			})
		return pendingToken
	}

	/** WAWebFetchAdAccountToken.markTokenAsInvalid, only if no newer token replaced it */
	const invalidateAccessToken = (token: BusinessAccessToken) => {
		if (cachedToken?.token === token.token) {
			cachedToken = undefined
		}
	}

	/** WAWebRelayEnvironment's `facebook` network: JSON POST of access_token, doc_id, variables and locale */
	const sendGraphQL = async <T>(docId: string, accessToken: string, variables: Record<string, unknown>) => {
		const headers: Record<string, string> = {
			Accept: 'application/json',
			'Content-Type': 'application/json',
			Origin: DEFAULT_ORIGIN,
			Referer: `${DEFAULT_ORIGIN}/`
		}
		const device = jidDecode(getMeId())?.device
		if (device) {
			headers['X-WA-Device-ID'] = String(device)
		}

		const dispatcher =
			config.options?.dispatcher ?? config.fetchAgent ?? (config.options as { agent?: unknown } | undefined)?.agent
		const response = await fetch(FACEBOOK_GRAPHQL_ENDPOINT, {
			method: 'POST',
			headers,
			body: JSON.stringify({ access_token: accessToken, doc_id: docId, variables, locale: 'en_US' }),
			...(dispatcher ? { dispatcher } : {}),
			signal: AbortSignal.timeout(60_000)
		})

		let body: GraphQLEnvelope | undefined
		try {
			body = (await response.json()) as GraphQLEnvelope
		} catch {
			body = undefined
		}

		const errors = [...(body?.errors ?? []), ...(body?.error ? [body.error] : [])]
		if (!response.ok || errors.length) {
			const message = errors.map(err => err.message || `code ${err.code}`).join(', ') || response.statusText
			throw new Boom(`GraphQL server error: ${message}`, {
				statusCode: response.status >= 400 ? response.status : 400,
				data: { httpStatus: response.status, errors }
			})
		}

		if (body?.data === undefined || body.data === null) {
			throw new Boom('GraphQL response is missing data', { statusCode: 500, data: body })
		}

		return body.data as T
	}

	/** Runs a catalog mutation, refreshing the token once on an auth failure like WA Web */
	const executeCatalogMutation = async <T>(docId: string, input: Record<string, unknown>) => {
		for (let attempt = 0; ; attempt++) {
			const token = await getAccessToken()
			try {
				return await sendGraphQL<T>(docId, token.token, { input: { ...input, actor_id: token.actorId } })
			} catch (error) {
				if (isFacebookGraphQLAuthError(error)) {
					invalidateAccessToken(token)
					if (attempt === 0) {
						logger.debug({ docId }, 'business access token rejected, fetching a new one')
						continue
					}
				}

				throw error
			}
		}
	}

	return { getAccessToken, invalidateAccessToken, executeCatalogMutation }
}

/**
 * Biz catalog GraphQL operations (additive: the existing w:biz:catalog IQ
 * getCatalog/getCollections/productCreate/productUpdate/productDelete keep
 * their original behaviour; these back the *GraphQL socket methods).
 * Persisted query ids rotate server-side, like the MEX ids in Types/Mex.ts.
 */
export const BIZ_CATALOG_GRAPHQL_QUERY_IDS = {
	/** WAWebQueryCatalogQuery (w:mex) */
	CATALOG: '29516483177936279',
	/** WAWebQueryProductCollectionsQuery (w:mex) */
	CATALOG_COLLECTIONS: '29398139243143451',
	/** WAWebBizCatalogManagementAddProductMutation (Facebook GraphQL) */
	CATALOG_ADD_PRODUCT: '24249359867999500',
	/** WAWebBizCatalogManagementEditProductMutation (Facebook GraphQL) */
	CATALOG_EDIT_PRODUCT: '9889773371084956',
	/** WAWebBizCatalogManagementDeleteProductMutation (Facebook GraphQL) */
	CATALOG_DELETE_PRODUCT: '9376108569185474'
}

export const BIZ_CATALOG_GRAPHQL_DATA_PATHS = {
	CATALOG: 'xwa_product_catalog_get_product_catalog',
	CATALOG_COLLECTIONS: 'xwa_product_catalog_get_collections'
} as const

/** A product as the catalog GraphQL queries return it (WAWebBizParseProductGraphql) */
export type GraphQLCatalogProduct = {
	id: string
	retailer_id?: string | null
	is_hidden?: boolean | string | null
	name?: string | null
	description?: string | null
	url?: string | null
	currency?: string | null
	price?: string | number | null
	status_info?: { status?: string | null; can_appeal?: boolean | string | null } | null
	media?: { images?: { original_image_url?: string | null; request_image_url?: string | null }[] | null } | null
}

/** Response of WAWebQueryCatalogQuery (`xwa_product_catalog_get_product_catalog`) */
export type GraphQLCatalogResponse = {
	product_catalog?: {
		products?: GraphQLCatalogProduct[] | null
		paging?: { before?: string | null; after?: string | null } | null
	} | null
} | null

/** Response of WAWebQueryProductCollectionsQuery (`xwa_product_catalog_get_collections`) */
export type GraphQLCollectionsResponse = {
	collections?:
		| {
				id: string
				name?: string | null
				status_info?: { status?: string | null; can_appeal?: boolean | string | null } | null
				products?: GraphQLCatalogProduct[] | null
		  }[]
		| null
} | null

const isTrueValue = (value: boolean | string | null | undefined) => value === true || value === 'true'

export const parseProductGraphQL = (product: GraphQLCatalogProduct): Product => {
	const image = product.media?.images?.[0]
	return {
		id: product.id,
		imageUrls: {
			requested: image?.request_image_url ?? '',
			original: image?.original_image_url ?? ''
		},
		reviewStatus: { whatsapp: product.status_info?.status ?? '' },
		availability: 'in stock',
		name: product.name ?? '',
		retailerId: product.retailer_id ?? undefined,
		url: product.url ?? undefined,
		description: product.description ?? '',
		price: Number(product.price ?? 0),
		currency: product.currency ?? '',
		isHidden: isTrueValue(product.is_hidden)
	}
}

/** `product_info` of the catalog add/edit mutations (WAWebBizCatalogManagementParseProductGraphql.productModelToGraphQLInput) */
export type GraphQLProductInfo = {
	name: string
	media: { image: { url: string }[] }
	is_hidden?: boolean
	description?: string
	url?: string
	retailer_id?: string
	currency?: string
	price?: string
	compliance_info?: { country_code_origin: string }
	compliance_category?: 'COUNTRY_ORIGIN_EXEMPT'
}

/** Response of WAWebBizCatalogManagementAddProductMutation / EditProductMutation */
export type GraphQLProductMutationResponse = {
	xfb_whatsapp_catalog_add_product?: { product?: GraphQLCatalogProduct | null } | null
	xfb_whatsapp_catalog_edit_product?: { product?: GraphQLCatalogProduct | null } | null
}

/** Response of WAWebBizCatalogManagementDeleteProductMutation */
export type GraphQLProductDeleteResponse = {
	xfb_whatsapp_catalog_delete_product?: { deleted_count?: number | null } | null
}

/** Builds `product_info` from a product whose images were already uploaded */
export const toProductGraphQLInput = (product: ProductCreate | ProductUpdate): GraphQLProductInfo => {
	const image = product.images.map(img => {
		if (!('url' in img)) {
			throw new Boom('Expected img for product to already be uploaded', { statusCode: 400 })
		}

		return { url: img.url.toString() }
	})
	const info: GraphQLProductInfo = { name: product.name, media: { image } }
	if (typeof product.isHidden !== 'undefined') {
		info.is_hidden = product.isHidden
	}

	if (product.description) {
		info.description = product.description
	}

	if (product.url) {
		info.url = product.url
	}

	if (product.retailerId) {
		info.retailer_id = product.retailerId
	}

	if (typeof product.price !== 'undefined' && product.price !== null) {
		info.currency = product.currency
		info.price = product.price.toString()
	}

	if ('originCountryCode' in product) {
		if (typeof product.originCountryCode === 'undefined') {
			info.compliance_category = 'COUNTRY_ORIGIN_EXEMPT'
		} else {
			info.compliance_info = { country_code_origin: product.originCountryCode }
		}
	}

	return info
}

export const parseCatalogGraphQL = (response: GraphQLCatalogResponse) => {
	const catalog = response?.product_catalog
	return {
		products: (catalog?.products ?? []).map(parseProductGraphQL),
		nextPageCursor: catalog?.paging?.after || undefined
	}
}

export const parseCollectionsGraphQL = (response: GraphQLCollectionsResponse) => ({
	collections: (response?.collections ?? []).map<CatalogCollection>(collection => ({
		id: collection.id,
		name: collection.name ?? '',
		products: (collection.products ?? []).map(parseProductGraphQL),
		status: {
			status: collection.status_info?.status ?? '',
			canAppeal: isTrueValue(collection.status_info?.can_appeal)
		}
	}))
})
