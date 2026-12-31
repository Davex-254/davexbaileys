/**
 * Baileys is a TypeScript library for the WhatsApp Web API.
 *
 * - Documentation: https://baileys.wiki
 * - Self-hosting checklist: https://baileys.wiki/production
 * - Project status and maintainers: https://baileys.wiki/status
 * - WhatsApp Web protobuf and MEX browser: https://sentinel.polymorfa.com
 *
 * @packageDocumentation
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
export declare const CHAT_THEMES: string[];
export declare const DEFAULT_NEWSLETTER_JID: string;
export type WASocket = ReturnType<typeof makeWASocket>;
export { makeWASocket };
export default makeWASocket;
