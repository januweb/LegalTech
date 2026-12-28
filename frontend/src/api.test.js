import test from "node:test";
import assert from "node:assert/strict";
import { apiPostStream } from "./api.js";

test("apiPostStream parses events split across transport chunks", async () => {
  const previousWindow = globalThis.window;
  const previousFetch = globalThis.fetch;
  globalThis.window = { sessionStorage: { getItem: () => null } };
  const bytes = new TextEncoder().encode(
    'event: delta\ndata: {"text":"Grounded "}\n\n' +
    'event: complete\ndata: {"analysis":{"legal_ai_status":"available","legal_review":"Grounded answer.","legal_citations":[{"id":"S1"}]}}\n\n' +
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
      ["complete", {
        analysis: {
          legal_ai_status: "available",
          legal_review: "Grounded answer.",
          legal_citations: [{ id: "S1" }],
        },
      }],
      ["done", { grounded: true }],
    ]);
  } finally {
    globalThis.window = previousWindow;
    globalThis.fetch = previousFetch;
  }
});

test("apiPostStream accepts a final SSE frame without a trailing separator", async () => {
  const previousWindow = globalThis.window;
  const previousFetch = globalThis.fetch;
  globalThis.window = { sessionStorage: { getItem: () => null } };
  globalThis.fetch = async () => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(
        'event: done\ndata: {"status":"success"}',
      ));
      controller.close();
    },
  }), { headers: { "content-type": "text/event-stream" } });
  const events = [];

  try {
    await apiPostStream("/api/assistant/stream", { prompt: "Question" }, (name, data) => {
      events.push([name, data]);
    });
    assert.deepEqual(events, [["done", { status: "success" }]]);
  } finally {
    globalThis.window = previousWindow;
    globalThis.fetch = previousFetch;
  }
});

test("apiPostStream parses CRLF-delimited frames split across chunks", async () => {
  const previousWindow = globalThis.window;
  const previousFetch = globalThis.fetch;
  globalThis.window = { sessionStorage: { getItem: () => null } };
  const chunks = [
    'event: delta\r\ndata: {"text":"Complete "}\r\n\r',
    '\nevent: done\r\ndata: {"status":"success"}\r\n\r\n',
  ];
  globalThis.fetch = async () => new Response(new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(new TextEncoder().encode(chunk));
      }
      controller.close();
    },
  }), { headers: { "content-type": "text/event-stream" } });
  const events = [];

  try {
    await apiPostStream("/api/assistant/stream", { prompt: "Question" }, (name, data) => {
      events.push([name, data]);
    });
    assert.deepEqual(events, [
      ["delta", { text: "Complete " }],
      ["done", { status: "success" }],
    ]);
  } finally {
    globalThis.window = previousWindow;
    globalThis.fetch = previousFetch;
  }
});
