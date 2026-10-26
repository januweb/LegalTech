import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_VOICE_UPLOAD_BYTES,
  SUPPORTED_VOICE_LANGUAGES,
  transcribeVoice,
  voiceUploadError,
} from "./voice_input.js";

function audioFile(name = "recording.wav", size = 128) {
  const file = new Blob(["audio".repeat(Math.ceil(size / 5))], {
    type: "audio/wav",
  });
  Object.defineProperty(file, "name", { value: name });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

function mockBrowser(fetchImplementation) {
  const previousWindow = globalThis.window;
  const previousFetch = globalThis.fetch;
  globalThis.window = {
    sessionStorage: {
      getItem: () => JSON.stringify({
        token: "voice-test-token",
        user: { id: 7 },
      }),
    },
    dispatchEvent() {},
  };
  globalThis.fetch = fetchImplementation;
  return () => {
    globalThis.window = previousWindow;
    globalThis.fetch = previousFetch;
  };
}

test("voice uploads validate formats and the configured endpoint size ceiling", () => {
  assert.equal(voiceUploadError(audioFile("voice.webm")), "");
  assert.match(voiceUploadError(audioFile("voice.txt")), /supported format/);
  assert.match(
    voiceUploadError(audioFile("voice.wav", MAX_VOICE_UPLOAD_BYTES + 1)),
    /25 MB or smaller/,
  );
  assert.deepEqual(Object.keys(SUPPORTED_VOICE_LANGUAGES), [
    "en",
    "ta",
    "te",
    "kn",
    "hi",
  ]);
});

test("transcribeVoice sends authenticated multipart audio to the shared endpoint", async () => {
  const result = {
    status: "success",
    detected_language: "ta",
    transcript: "அசல் உரை",
    english_translation: "English translation",
  };
  let requestedUrl;
  let requestOptions;
  const restore = mockBrowser(async (url, options) => {
    requestedUrl = url;
    requestOptions = options;
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });

  try {
    const transcription = await transcribeVoice(audioFile());

    assert.equal(requestedUrl, "/api/voice/transcribe");
    assert.equal(
      requestOptions.headers.get("Authorization"),
      "Bearer voice-test-token",
    );
    assert.equal(requestOptions.body.get("audio").name, "recording.wav");
    assert.equal(transcription.detected_language, "ta");
    assert.equal(transcription.transcript, "அசல் உரை");
    assert.equal(transcription.english_translation, "English translation");
  } finally {
    restore();
  }
});

test("transcribeVoice passes a selected spoken language to the backend", async () => {
  let requestOptions;
  const restore = mockBrowser(async (_url, options) => {
    requestOptions = options;
    return new Response(JSON.stringify({
      status: "success",
      detected_language: "kn",
      transcript: "ಕನ್ನಡದ ಮೂಲ ಪಠ್ಯ",
      english_translation: "Faithful English translation",
    }), { status: 200, headers: { "content-type": "application/json" } });
  });
  try {
    const transcription = await transcribeVoice(audioFile(), "kn");
    assert.equal(requestOptions.body.get("language"), "kn");
    assert.equal(transcription.transcript, "ಕನ್ನಡದ ಮೂಲ ಪಠ್ಯ");
    assert.equal(
      transcription.english_translation,
      "Faithful English translation",
    );
  } finally {
    restore();
  }
});

test("transcribeVoice rejects unsupported language hints", async () => {
  const restore = mockBrowser(async () => {
    throw new Error("The request should not be sent.");
  });
  try {
    await assert.rejects(
      transcribeVoice(audioFile(), "fr"),
      /supported spoken language/,
    );
  } finally {
    restore();
  }
});

test("transcribeVoice surfaces upload limits and unusable transcription responses", async () => {
  const restore = mockBrowser(async () => new Response(
    JSON.stringify({ message: "The uploaded audio exceeds the size limit." }),
    { status: 413, headers: { "content-type": "application/json" } },
  ));
  try {
    await assert.rejects(
      transcribeVoice(audioFile()),
      /exceeds the size limit/,
    );
  } finally {
    restore();
  }

  const restoreEmpty = mockBrowser(async () => new Response(JSON.stringify({
    status: "success",
    detected_language: "hi",
    transcript: "",
    english_translation: null,
  }), { status: 200, headers: { "content-type": "application/json" } }));
  try {
    await assert.rejects(transcribeVoice(audioFile()), /No speech was recognized/);
  } finally {
    restoreEmpty();
  }
});

test("transcribeVoice returns transcript without throwing when english_translation is empty or null", async () => {
  const restore = mockBrowser(async () => new Response(JSON.stringify({
    status: "success",
    detected_language: "te",
    transcript: "కొనుగోలు చేసిన పరికరం",
    english_translation: null,
  }), { status: 200, headers: { "content-type": "application/json" } }));
  try {
    const result = await transcribeVoice(audioFile());
    assert.equal(result.detected_language, "te");
    assert.equal(result.transcript, "కొనుగోలు చేసిన పరికరం");
    assert.equal(result.english_translation, "");
  } finally {
    restore();
  }
});

test("transcribeVoice throws when both transcript and english_translation are empty", async () => {
  const restore = mockBrowser(async () => new Response(JSON.stringify({
    status: "success",
    detected_language: "kn",
    transcript: "",
    english_translation: null,
  }), { status: 200, headers: { "content-type": "application/json" } }));
  try {
    await assert.rejects(
      transcribeVoice(audioFile()),
      /No speech was recognized/,
    );
  } finally {
    restore();
  }
});

test("transcribeVoice explains backend connection failures", async () => {
  const restore = mockBrowser(async () => {
    throw new TypeError("Failed to fetch");
  });
  try {
    await assert.rejects(
      transcribeVoice(audioFile()),
      /Could not connect to the backend.*API proxy is reachable/,
    );
  } finally {
    restore();
  }
});
