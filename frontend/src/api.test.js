import test from "node:test";
import assert from "node:assert/strict";
import { apiPostStream } from "./api.js";

test("apiPostStream parses events split across transport chunks", async () => {
  const previousWindow = globalThis.window;
  const previousFetch = globalThis.fetch;
  globalThis.window = { sessionStorage: { getItem: () => null } };
  const bytes = new TextEncoder().encode(
    'event: delta\ndata: {"text":"Grounded "}\n\n' +
    'event: done\ndata: {"grounded":true}\n\n',
  );
  globalThis.fetch = async () => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.slice(0, 19));
      controller.enqueue(bytes.slice(19));
      controller.close();
    },
  }), { headers: { "content-type": "text/event-stream" } });
  const events = [];

  try {
    await apiPostStream("/api/llm/ask/stream", { prompt: "Question" }, (name, data) => {
      events.push([name, data]);
    });
    assert.deepEqual(events, [
      ["delta", { text: "Grounded " }],
      ["done", { grounded: true }],
    ]);
  } finally {
    globalThis.window = previousWindow;
    globalThis.fetch = previousFetch;
  }
});
