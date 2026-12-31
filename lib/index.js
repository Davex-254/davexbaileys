/**
 * davexbaileys 2.7.0 — official Baileys 7.3.1 base with Davex features added on top.
 * Official send/receive/decrypt/crypto/session code is untouched; Davex layers
 * (WABuilder buttons/carousel/AIRich, newsletter schedule/directory, channel/group
 * status, AI groups/Meta AI, sticker packs, username/LID, pairing, view-once
 * recovery, quiz/poll, article cards, app-state helpers) are additive only.
 */
import makeWASocket from './Socket/index.js';
export { proto } from 'protococktail';
export * from './Utils/index.js';
export * from './Types/index.js';
export * from './Defaults/index.js';
export * from './WABinary/index.js';
export * from './WAM/index.js';
export * from './WAUSync/index.js';
export { ExtendedMessageHandler } from './Socket/groupStatus.js';
export { Button, ButtonV2, Carousel, AIRich, Toolkit } from './WABuilder/index.js';
export { AIRich as RichMessage, AIRich as Rich, AIRich as RichMsg, AIRich as RichAI, Button as Buttons, Button as Btns, ButtonV2 as ButtonsV2, ButtonV2 as BtnsV2, ButtonV2 as NewButtons } from './WABuilder/index.js';
export * from './Utils/pairing.js';
export * from './Utils/view-once.js';
export * from './Utils/rich-response.js';
export * from './Utils/meta-ai.js';
export * from './Utils/sticker-reaction.js';
export * from './Utils/app-state-keys.js';
export * from './Utils/chat-theme.js';
export const CHAT_THEMES = [
    'Default-Blue@Minimal',
    'Default-Blue@Tonal@Minimal',
    'Emerald@Minimal',
    'Emerald@Tonal@Minimal',
    'Pink@Minimal',
    'Red@Minimal',
    'Royal-Blue@Minimal',
    'Tyrian-Purple@Minimal',
    'WhatsApp-Green@Minimal'
];
export const DEFAULT_NEWSLETTER_JID = '120363426943699042@newsletter';
export { useSqliteAuthState as useSQLiteAuthState } from './Utils/use-sqlite-auth-state.js';
export { makeWASocket };
export default makeWASocket;
