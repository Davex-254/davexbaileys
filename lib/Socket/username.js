import { executeWMexQuery } from './mex.js';
// davexbaileys extras on top of upstream's username suite (chats layer).
// Core get/set/check/resolve now come from upstream; only the multi-check
// and recommendations MEX calls below have no upstream equivalent.
// WhatsApp rotates these GraphQL query_ids server-side, so they can go stale.
// Patch them at runtime with setUsernameQueryIds instead of waiting for a release.
export const USERNAME_QUERY_IDS = {
    CHECK_MULTI: '27134626522840286',
    GET_RECOMMENDATIONS: '26077456248616957'
};
export const USERNAME_CHECK_RESULT = {
    SUCCESS: 'SUCCESS',
    INVALID: 'INVALID'
};
export const USERNAME_SOURCE = {
    FB: 'FB',
    IG: 'IG',
    USER_INPUT: 'USER_INPUT',
    SUGGESTION: 'SUGGESTION'
};
const mexQuery = (variables, queryId, dataPath, deps) => executeWMexQuery(variables, queryId, dataPath, deps.query, deps.generateMessageTag);
/** Replace one or more username query IDs at runtime (they rotate server-side). */
export const setUsernameQueryIds = (ids) => {
    Object.assign(USERNAME_QUERY_IDS, ids);
    return USERNAME_QUERY_IDS;
};
/** Check several usernames at once. Returns the raw MEX payload. */
export const checkUsernameMulti = async (usernames, deps) => mexQuery({ usernames }, USERNAME_QUERY_IDS.CHECK_MULTI, 'xwa2_username_check_multi', deps);
/** Username suggestions for this account. */
export const getUsernameRecommendations = async (deps, source = null) => {
    const variables = {};
    if (source) {
        variables.source = source;
    }
    return mexQuery(variables, USERNAME_QUERY_IDS.GET_RECOMMENDATIONS, 'xwa2_username_get_recommendations', deps);
};
