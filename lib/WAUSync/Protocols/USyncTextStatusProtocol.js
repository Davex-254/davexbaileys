import { assertNodeErrorFree } from '../../WABinary/index.js';
/**
 * Reads the MEX text-status store (`xwa2_update_text_status` writes it) over
 * USync. This is a different store from the legacy About that
 * {@link USyncStatusProtocol} reads: live checks (2026-12-22) confirmed a
 * MEX-only update lands here while the legacy store — the one phones show as
 * About — stays untouched, which is why `updateProfileStatus` writes both.
 */
export class USyncTextStatusProtocol {
    constructor() {
        this.name = 'text_status';
    }
    getQueryElement() {
        return {
            tag: 'text_status',
            attrs: {}
        };
    }
    getUserElement() {
        return null;
    }
    parser(node) {
        if (node.tag !== 'text_status') {
            return undefined;
        }
        assertNodeErrorFree(node);
        // live shape (2026-12-22): the text rides in attrs.text with
        // last_update_time / ephemeral_duration_sec alongside and empty
        // content — not in the node body like the legacy status protocol.
        // Keep the body as a fallback in case a server variant sends it there.
        const raw = node.attrs.text ??
            (node.content instanceof Uint8Array
                ? Buffer.from(node.content).toString('utf-8')
                : typeof node.content === 'string'
                    ? node.content
                    : '');
        const data = { text: raw || null };
        const setAtSec = node.attrs.last_update_time ?? node.attrs.t;
        if (setAtSec) {
            data.setAt = new Date(+setAtSec * 1000);
        }
        if (node.attrs.emoji) {
            data.emoji = node.attrs.emoji;
        }
        const expiry = node.attrs.expiry ?? node.attrs.expires_at ?? node.attrs.ephemeral_expiry;
        if (expiry) {
            data.expiresAt = new Date(+expiry * 1000);
        }
        else if (setAtSec && node.attrs.ephemeral_duration_sec) {
            // duration is relative to last_update_time; -1 means no expiry
            const durationSec = +node.attrs.ephemeral_duration_sec;
            if (durationSec > 0) {
                data.expiresAt = new Date((+setAtSec + durationSec) * 1000);
            }
        }
        return data;
    }
}
