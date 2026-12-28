import type { proto } from '../../WAProto/index.js';
export type MarkdownTableOptions = {
    title?: string;
};
export declare const parseMarkdownTables: (markdown: string, options?: MarkdownTableOptions) => proto.IAIRichResponseSubMessage[];
export declare const markdownToAIRichResponse: (markdown: string, options?: MarkdownTableOptions) => proto.IAIRichResponseMessage;
/**
 * Build a rich-response text payload whose Markdown links
 * (`[Dave](https://example.com)`) WhatsApp's AI renderer shows as blue
 * clickable text. Rendering from a normal number is client-gated and
 * must be phone-tested.
 */
export declare const linkedTextToAIRichResponse: (text: string) => proto.IAIRichResponseMessage;
//# sourceMappingURL=rich-response.d.ts.map