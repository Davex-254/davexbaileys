import type { proto } from 'protococktail';
export type MarkdownTableOptions = {
    title?: string;
};
/**
 * Converts Markdown pipe tables and surrounding prose into WhatsApp native
 * AI rich-response submessages. Multiple tables in one response are supported.
 */
export declare const parseMarkdownTables: (markdown: string, options?: MarkdownTableOptions) => proto.IAIRichResponseSubMessage[];
/** Build the native rich-response payload used by WhatsApp's table renderer. */
export declare const markdownToAIRichResponse: (markdown: string, options?: MarkdownTableOptions) => proto.IAIRichResponseMessage;
/**
 * Build a rich-response text payload whose Markdown links
 * (`[ProwlPay](https://prowlpay.co.ke)`) WhatsApp's AI renderer shows as
 * blue clickable text. ExtendedTextMessage has no inline-link entity, so a
 * normal text message can only auto-link a visible URL; this reuses the
 * bot-forwarded rich-response envelope the table renderer already sends.
 * Rendering from a normal number is client-gated and must be phone-tested.
 */
export declare const linkedTextToAIRichResponse: (text: string) => proto.IAIRichResponseMessage;
