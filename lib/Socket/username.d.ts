import type { BinaryNode } from '../WABinary/index.js';
export declare const USERNAME_QUERY_IDS: {
    CHECK_MULTI: string;
    GET_RECOMMENDATIONS: string;
};
export type UsernameQueryIds = typeof USERNAME_QUERY_IDS;
export declare const USERNAME_CHECK_RESULT: {
    readonly SUCCESS: "SUCCESS";
    readonly INVALID: "INVALID";
};
export declare const USERNAME_SOURCE: {
    readonly FB: "FB";
    readonly IG: "IG";
    readonly USER_INPUT: "USER_INPUT";
    readonly SUGGESTION: "SUGGESTION";
};
export type UsernameSource = 'FB' | 'IG' | 'USER_INPUT' | 'SUGGESTION';
/** legacy davexbaileys shape returned by the checkUsername alias */
export type UsernameCheckResult = {
    available: boolean;
    username: string;
    session_id: string;
    suggestions?: string[];
    rejectionReasons?: string[];
    suggestionsEligible?: boolean;
};
export type SetUsernameOptions = {
    source?: UsernameSource;
    sessionId?: string;
    pin?: string;
};
export type UsernameUser = {
    jid: string;
    contact: boolean;
};
export type UsernameDeps = {
    query: (node: BinaryNode) => Promise<BinaryNode>;
    generateMessageTag: () => string;
};
/** Replace one or more username query IDs at runtime (they rotate server-side). */
export declare const setUsernameQueryIds: (ids: Partial<UsernameQueryIds>) => {
    CHECK_MULTI: string;
    GET_RECOMMENDATIONS: string;
};
/** Check several usernames at once. Returns the raw MEX payload. */
export declare const checkUsernameMulti: (usernames: string[], deps: UsernameDeps) => Promise<unknown>;
/** Username suggestions for this account. */
export declare const getUsernameRecommendations: (deps: UsernameDeps, source?: UsernameSource | null) => Promise<unknown>;
