import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { parseAnswerMarkdown, parseInlineAnswer } from "./answer_markdown.js";

test("legal answer Markdown preserves headings, paragraphs, lists and line breaks", () => {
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

test("repeated numbered list markers render as one sequential ordered list", () => {
  assert.deepEqual(
    parseAnswerMarkdown("1. First point.\n\n1. Second point.\n\n1) Third point."),
    [{
      type: "ordered-list",
      items: ["First point.", "Second point.", "Third point."],
    }],
  );
});

test("inline Markdown tokens are rendered as text, emphasis, code and strong text", () => {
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
  assert.match(source, /text=\{analysis\.legal_review\}[\s\S]{0,140}streaming=\{streaming\}/);
  assert.match(source, /text=\{message\.content\}[\s\S]{0,140}streaming=\{message\.streaming\}/);
  assert.match(source, /<MarkdownAnswer[\s\S]{0,220}text=\{aiResult\.answer\}[\s\S]{0,140}streaming=\{aiBusy\}/);
  assert.match(source, /text=\{message\.content\}[\s\S]{0,140}streamKey=\{message\.id/);
  assert.match(source, /streaming \|\| animate \? "" : text/);
  assert.match(source, /displayedTextRef\.current\.length \+ 1/);
  assert.match(source, /setTimeout\(revealNext, 14\)/);
  assert.match(source, /autoFollowRef\.current/);
  assert.match(source, /handleWheel/);
  assert.match(source, /handleTouchMove/);
  assert.match(source, /import \{\s*Fragment,/);
  assert.doesNotMatch(source, /<React\.Fragment/);
});

test("the application root reports render errors instead of mounting a blank page", async () => {
  const source = await readFile(new URL("./main.jsx", import.meta.url), "utf8");
  assert.match(source, /class AppErrorBoundary extends React\.Component/);
  assert.match(source, /Unhandled application render error/);
  assert.match(source, /Reload application/);
  assert.match(source, /<AppErrorBoundary>/);
});
