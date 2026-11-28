import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";

// OCR output is Markdown with HTML tables. rehype-raw parses the HTML, rehype-sanitize
// strips anything dangerous (scripts, event handlers), keeping table structure.
const schema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), "u", "sup", "sub", "caption", "colgroup", "col"],
  attributes: {
    ...defaultSchema.attributes,
    td: [...(defaultSchema.attributes?.td ?? []), "colSpan", "rowSpan", "colspan", "rowspan", "align"],
    th: [...(defaultSchema.attributes?.th ?? []), "colSpan", "rowSpan", "colspan", "rowspan", "align", "scope"],
    col: ["span"],
  },
};

export default function Markdown({ children }: { children: string }) {
  return (
    <div className="prose-ocr">
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeRaw, [rehypeSanitize, schema]]}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
