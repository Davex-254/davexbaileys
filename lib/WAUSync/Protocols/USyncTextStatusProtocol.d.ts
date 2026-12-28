import type { USyncQueryProtocol } from '../../Types/USync.js';
import { type BinaryNode } from '../../WABinary/index.js';
export type TextStatusData = {
    /** the MEX text-status text, or null when none is set */
    text: string | null;
    /** when the text status was set, when the server reports it */
    setAt?: Date;
    /** emoji attached to the text status, when the server reports one */
    emoji?: string;
    /** when the text status expires, when the server reports an expiry */
    expiresAt?: Date;
};
/**
 * Reads the MEX text-status store (`xwa2_update_text_status` writes it) over
 * USync. This is a different store from the legacy About that
 * {@link USyncStatusProtocol} reads: live checks (2026-12-22) confirmed a
 * MEX-only update lands here while the legacy store — the one phones show as
 * About — stays untouched, which is why `updateProfileStatus` writes both.
 */
export declare class USyncTextStatusProtocol implements USyncQueryProtocol {
    name: string;
    getQueryElement(): BinaryNode;
    getUserElement(): null;
    parser(node: BinaryNode): TextStatusData | undefined;
}
