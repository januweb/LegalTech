import assert from "node:assert/strict";
import test from "node:test";
import { assistantVoicePrompt, complaintVoiceForm } from "./voice_workflows.js";

const SAMPLE_TRANSCRIPTIONS = {
  en: {
    detected_language: "en",
    transcript: "The purchased appliance stopped working after two weeks.",
    english_translation: "The purchased appliance stopped working after two weeks.",
  },
  ta: {
    detected_language: "ta",
    transcript: "வாங்கப்பட்ட சாதனம் இரண்டு வாரங்களுக்குப் பிறகு வேலை செய்யவில்லை.",
    english_translation: "The purchased device stopped working after two weeks.",
  },
  te: {
    detected_language: "te",
    transcript: "కొనుగోలు చేసిన పరికరం రెండు వారాల తర్వాత పనిచేయడం ఆగిపోయింది.",
    english_translation: "The purchased device stopped working after two weeks.",
  },
  kn: {
    detected_language: "kn",
    transcript: "ಖರೀದಿಸಿದ ಉಪಕರಣವು ಎರಡು ವಾರಗಳ ನಂತರ ಕೆಲಸ ಮಾಡುವುದನ್ನು ನಿಲ್ಲಿಸಿತು.",
    english_translation: "The purchased appliance stopped working after two weeks.",
  },
  hi: {
    detected_language: "hi",
    transcript: "खरीदा गया उपकरण दो सप्ताह बाद काम करना बंद कर दिया।",
    english_translation: "The purchased appliance stopped working after two weeks.",
  },
};

test("complaint voice transcription fills editable English text and retains original review text", () => {
  const form = {
    title: "Existing matter",
    description: "",
    category: "consumer",
  };

  const updated = complaintVoiceForm(form, SAMPLE_TRANSCRIPTIONS.te, true);

  assert.equal(updated.title, "Existing matter");
  assert.equal(updated.category, "consumer");
  assert.equal(updated.description, "The purchased device stopped working after two weeks.");
  assert.equal(updated.voice_detected_language, "te");
  assert.equal(updated.voice_original_transcript, "కొనుగోలు చేసిన పరికరం రెండు వారాల తర్వాత పనిచేయడం ఆగిపోయింది.");
  assert.equal(updated.voice_english_translation, "The purchased device stopped working after two weeks.");
  assert.equal(updated.voice_transcription_confirmed, true);
});

test("complaint voice transcription supports English, Tamil, Telugu, Kannada, and Hindi", () => {
  for (const [lang, transcription] of Object.entries(SAMPLE_TRANSCRIPTIONS)) {
    const initialForm = { title: "Matter", description: "", category: "consumer" };
    const result = complaintVoiceForm(initialForm, transcription, true);
    assert.equal(result.description, transcription.english_translation, `${lang} description set`);
    assert.equal(result.voice_detected_language, lang, `${lang} detected language`);
    assert.equal(result.voice_original_transcript, transcription.transcript, `${lang} original transcript`);
    assert.equal(result.voice_english_translation, transcription.english_translation, `${lang} english translation`);
  }
});

test("complaint voice text cannot be applied before explicit review confirmation", () => {
  assert.throws(
    () => complaintVoiceForm(
      { description: "Existing complaint text" },
      SAMPLE_TRANSCRIPTIONS.kn,
    ),
    /Review and confirm the voice transcription/,
  );
});

test("assistant voice transcription appends English while preserving a typed question", () => {
  assert.equal(
    assistantVoicePrompt("Typed question", SAMPLE_TRANSCRIPTIONS.te),
    "Typed question\nThe purchased device stopped working after two weeks.",
  );
  assert.equal(
    assistantVoicePrompt("", SAMPLE_TRANSCRIPTIONS.te),
    "The purchased device stopped working after two weeks.",
  );
  assert.throws(
    () => assistantVoicePrompt("x".repeat(4000), SAMPLE_TRANSCRIPTIONS.te),
    /exceeds 4,000 characters/,
  );
});

test("complaint voice transcription handles empty english_translation with present transcript", () => {
  const form = { title: "Matter", description: "", category: "consumer" };
  const transcription = {
    detected_language: "te",
    transcript: "కొనుగోలు చేసిన పరికరం",
    english_translation: "",
  };
  const result = complaintVoiceForm(form, transcription, true);
  assert.equal(result.description, "");
  assert.equal(result.voice_detected_language, "te");
  assert.equal(result.voice_original_transcript, "కొనుగోలు చేసిన పరికరం");
  assert.equal(result.voice_english_translation, "");
});

test("assistant voice transcription supports all five languages", () => {
  for (const [lang, transcription] of Object.entries(SAMPLE_TRANSCRIPTIONS)) {
    const appended = assistantVoicePrompt("Previous question.", transcription);
    assert.equal(
      appended,
      `Previous question.\n${transcription.english_translation}`,
      `${lang} appended correctly`,
    );
    const solo = assistantVoicePrompt("", transcription);
    assert.equal(solo, transcription.english_translation, `${lang} solo prompt`);
  }
});
