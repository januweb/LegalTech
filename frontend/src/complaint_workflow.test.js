import assert from "node:assert/strict";
import test from "node:test";

import {
  INITIAL_COMPLAINT_FORM,
  getQuestionForLanguage,
  complaintText,
  complaintCategoryLabel,
  evidenceTypeLabel,
  validateEvidenceFiles,
  validateComplaintStep,
} from "./complaint_workflow.js";

function completeForm() {
  return {
    ...INITIAL_COMPLAINT_FORM,
    title: "Refund not received",
    description: "The refund has not arrived.",
    category: "consumer",
    complainant_name: "Asha Rao",
    complainant_phone: "9876543210",
    opposite_party_name: "Example Store",
    witnesses_exist: false,
    supporting_documents_exist: false,
    contacted_opposite_party: false,
  };
}

test("complaint details require title, category, and description", () => {
  const form = completeForm();
  assert.equal(validateComplaintStep(0, { ...form, title: "" }), "Enter a complaint title.");
  assert.equal(validateComplaintStep(0, { ...form, category: "" }), "Select a complaint category.");
  assert.equal(validateComplaintStep(0, { ...form, description: "" }), "Describe what happened.");
  assert.equal(validateComplaintStep(0, form), "");
});

test("voice transcripts in saved complaints require confirmation before continuing or submitting", () => {
  const form = {
    ...completeForm(),
    voice_original_transcript: "Original spoken words",
    voice_english_translation: "Reviewed English wording",
  };
  const reviewMessage = /Review and confirm the voice transcription/;

  assert.match(validateComplaintStep(0, form), reviewMessage);
  assert.match(validateComplaintStep(4, form), reviewMessage);
  assert.equal(validateComplaintStep(0, {
    ...form,
    voice_transcription_confirmed: true,
  }), "");
});

test("witness details are required only when witnesses exist", () => {
  const form = completeForm();
  assert.equal(validateComplaintStep(1, { ...form, witnesses_exist: null }), "Indicate whether witnesses exist.");
  assert.equal(validateComplaintStep(1, { ...form, witnesses_exist: true }), "Enter witness details or change the answer to No.");
  assert.equal(validateComplaintStep(1, { ...form, witnesses_exist: true, witness_details: "Ravi saw the exchange." }), "");
  assert.equal(validateComplaintStep(1, { ...form, witnesses_exist: false }), "");
});

test("evidence uploads and opposite-party response are conditionally validated", () => {
  const form = completeForm();
  const documentsNeeded = {
    ...form,
    supporting_documents_exist: true,
    evidence_types: ["bills_receipts"],
  };
  assert.equal(validateComplaintStep(2, documentsNeeded), "Upload at least one supporting document.");
  assert.equal(validateComplaintStep(2, documentsNeeded, [{ id: "evidence-1" }]), "");
  assert.equal(validateComplaintStep(2, { ...form, contacted_opposite_party: true }), "Enter the response or outcome.");
  assert.equal(validateComplaintStep(2, { ...form, contacted_opposite_party: true, opposite_party_response: "No response." }), "");
});

test("evidence uploads enforce count, size, and extension limits", () => {
  assert.match(validateEvidenceFiles([{ name: "bad.exe", size: 10 }]), /Choose PDF/);
  assert.match(validateEvidenceFiles([{ name: "proof.pdf", size: 16 * 1024 * 1024 }]), /15 MB/);
  assert.match(validateEvidenceFiles([{ name: "proof.pdf", size: 10 }], 10), /10 evidence files/);
  assert.equal(validateEvidenceFiles([{ name: "proof.pdf", size: 10 }]), "");
});

test("speak-question prompts use selected language when a translation is available", () => {
  assert.match(getQuestionForLanguage(0, "hi"), /घटना/);
  assert.match(getQuestionForLanguage(0, "kn"), /ಘಟನೆ/);
  assert.match(getQuestionForLanguage(0, "ta"), /சம்பவம்/);
  assert.match(getQuestionForLanguage(0, "en"), /incident date/);
  assert.match(getQuestionForLanguage(4, "te"), /సమర్పించండి/);
});

test("validation messages are localized for each supported complaint language", () => {
  const empty = { ...INITIAL_COMPLAINT_FORM };
  assert.match(validateComplaintStep(0, empty, [], null, false, "hi"), /शीर्षक/);
  assert.match(validateComplaintStep(0, empty, [], null, false, "kn"), /ಶೀರ್ಷಿಕೆ/);
  assert.match(validateComplaintStep(0, empty, [], null, false, "ta"), /புகார்/);
  assert.match(validateComplaintStep(0, empty, [], null, false, "te"), /శీర్షిక/);
  assert.match(validateComplaintStep(0, { ...empty, title: "ಶೀರ್ಷಿಕೆ" }, [], null, false, "kn"), /ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ/);
  for (const language of ["en", "hi", "kn", "ta", "te"]) {
    for (let step = 0; step < 5; step += 1) {
      const question = getQuestionForLanguage(step, language);
      assert.ok(question, `${language} question for step ${step}`);
      if (language !== "en") {
        assert.notEqual(question, getQuestionForLanguage(step, "en"), `${language} prompt is localized for step ${step}`);
      }
    }
  }
  assert.notEqual(complaintCategoryLabel("kn", "consumer"), "Consumer");
  assert.notEqual(evidenceTypeLabel("ta", "photos"), "Photos");
});

test("review and submission notices are localized for every supported language", () => {
  for (const language of ["en", "hi", "kn", "ta", "te"]) {
    for (const key of [
      "pageTitle",
      "pageDescription",
      "reviewRetryNotice",
      "noVerifiedSources",
      "aiSuggestionsDisclaimer",
      "legalInformationDisclaimer",
      "uploadSuccess",
    ]) {
      assert.notEqual(complaintText(language, key), key, `${language} ${key}`);
    }
  }
  assert.notEqual(complaintText("kn", "reviewRetryNotice"), complaintText("en", "reviewRetryNotice"));
  assert.notEqual(complaintText("ta", "pageTitle"), complaintText("en", "pageTitle"));
});

test("review and final confirmation require review results and generated PDF", () => {
  const form = { ...completeForm(), information_confirmed: true };
  assert.equal(validateComplaintStep(3, form, [], null), "Run the legal review before continuing.");
  assert.equal(validateComplaintStep(3, form, [], {}), "");
  assert.equal(validateComplaintStep(4, form, [], {}, false), "Generate the PDF before submitting.");
  assert.equal(validateComplaintStep(4, form, [], {}, true), "");
  assert.match(validateComplaintStep(4, { ...form, information_confirmed: false }, [], {}, true), /Confirm/);
});
