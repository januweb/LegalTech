const INLINE_PATTERN = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*]+\*|_[^_]+_)/g;

export function parseInlineAnswer(text) {
  const tokens = [];
  let lastIndex = 0;

  for (const match of text.matchAll(INLINE_PATTERN)) {
    if (match.index > lastIndex) {
      tokens.push({ type: "text", text: text.slice(lastIndex, match.index) });
    }

    const token = match[0];
    if (token.startsWith("**") || token.startsWith("__")) {
      tokens.push({ type: "strong", text: token.slice(2, -2) });
    } else if (token.startsWith("`")) {
      tokens.push({ type: "code", text: token.slice(1, -1) });
    } else {
      tokens.push({ type: "emphasis", text: token.slice(1, -1) });
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: "text", text: text.slice(lastIndex) });
  }
  return tokens;
}

export function parseAnswerMarkdown(markdown) {
  const blocks = [];
  let paragraph = [];
  let list = null;

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ type: "paragraph", lines: paragraph });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list) {
      blocks.push(list);
      list = null;
    }
  };

  for (const rawLine of String(markdown || "").replace(/\r\n?/g, "\n").split("\n")) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }
    if (/^(?:---+|___+|\*\*\*+)$/.test(line)) {
      flushParagraph();
      flushList();
      continue;
    }

    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      flushParagraph();
      flushList();
      blocks.push({
        type: "heading",
        level: Math.min(heading[1].length, 4),
        text: heading[2].trim(),
      });
      continue;
    }

    const unorderedItem = /^\s*[-*+]\s+(.+)$/.exec(rawLine);
    const orderedItem = /^\s*\d+[.)]\s+(.+)$/.exec(rawLine);
    if (unorderedItem || orderedItem) {
      flushParagraph();
      const type = orderedItem ? "ordered-list" : "unordered-list";
      if (list?.type !== type) {
        flushList();
        list = { type, items: [] };
      }
      list.items.push((unorderedItem || orderedItem)[1].trim());
      continue;
    }

    flushList();
    paragraph.push(line);
  }

  flushParagraph();
  flushList();
  return blocks;
}
