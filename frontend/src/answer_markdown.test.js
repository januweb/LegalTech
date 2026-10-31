import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { parseAnswerMarkdown, parseInlineAnswer } from "./answer_markdown.js";

test("legal answer Markdown preserves headings, paragraphs, lists, and line breaks", () => {
  const blocks = parseAnswerMarkdown(
    "## Summary\nA clear summary.\n\n## Recommended Actions\n- Preserve the agreement.\n- Send written notice.\n\n1. Keep a copy.\n2. Record the date.",
  );

  assert.deepEqual(blocks, [
    { type: "heading", level: 2, text: "Summary" },
    { type: "paragraph", lines: ["A clear summary."] },
    { type: "heading", level: 2, text: "Recommended Actions" },
    { type: "unordered-list", items: ["Preserve the agreement.", "Send written notice."] },
    { type: "ordered-list", items: ["Keep a copy.", "Record the date."] },
  ]);
});

test("inline Markdown tokens are rendered as text, emphasis, code, and strong text", () => {
  assert.deepEqual(
    parseInlineAnswer("A **relevant provision**, *if applicable*, is `Section 12`."),
    [
      { type: "text", text: "A " },
      { type: "strong", text: "relevant provision" },
      { type: "text", text: ", " },
      { type: "emphasis", text: "if applicable" },
      { type: "text", text: ", is " },
      { type: "code", text: "Section 12" },
      { type: "text", text: "." },
    ],
  );
});

test("markdown answer output is rendered by the assistant and legal research surfaces", async () => {
  const source = await readFile(new URL("./App.jsx", import.meta.url), "utf8");
  assert.match(source, /function MarkdownAnswer\(/);
  assert.match(source, /<MarkdownAnswer text=\{analysis\.legal_review\}/);
  assert.match(source, /<MarkdownAnswer text=\{message\.content/);
  assert.match(source, /<MarkdownAnswer text=\{aiResult\.answer\}/);
});
