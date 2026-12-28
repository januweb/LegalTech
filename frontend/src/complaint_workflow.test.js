import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  INITIAL_COMPLAINT_FORM,
  INITIAL_LEGAL_REVIEW_STATE,
  canContinueComplaintStep,
  complaintText,
  complaintCategoryLabel,
  evidenceTypeLabel,
  isLegalReviewComplete,
  isValidComplaintPdf,
  legalReviewDisplayKey,
  legalReviewReducer,
  normalizeLegalReview,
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

test("complaint details require title, category and description", () => {
  const form = completeForm();
  assert.equal(validateComplaintStep(0, { ...form, title: "" }), "Enter a complaint title.");
  assert.equal(validateComplaintStep(0, { ...form, category: "" }), "Select a complaint category.");
  assert.equal(validateComplaintStep(0, { ...form, description: "" }), "Describe what happened.");
  assert.equal(validateComplaintStep(0, form), "");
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

test("evidence uploads enforce count, size and extension limits", () => {
  assert.match(validateEvidenceFiles([{ name: "bad.exe", size: 10 }]), /Choose PDF/);
  assert.match(validateEvidenceFiles([{ name: "proof.pdf", size: 16 * 1024 * 1024 }]), /15 MB/);
  assert.match(validateEvidenceFiles([{ name: "proof.pdf", size: 10 }], 10), /10 evidence files/);
  assert.equal(validateEvidenceFiles([{ name: "proof.pdf", size: 10 }]), "");
});

test("validation messages are localized for each supported complaint language", () => {
  const empty = { ...INITIAL_COMPLAINT_FORM };
  assert.match(validateComplaintStep(0, empty, [], null, false, "hi"), /शीर्षक/);
  assert.match(validateComplaintStep(0, empty, [], null, false, "kn"), /ಶೀರ್ಷಿಕೆ/);
  assert.match(validateComplaintStep(0, empty, [], null, false, "ta"), /புகார்/);
  assert.match(validateComplaintStep(0, empty, [], null, false, "te"), /శీర్షిక/);
  assert.match(validateComplaintStep(0, { ...empty, title: "ಶೀರ್ಷಿಕೆ" }, [], null, false, "kn"), /ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ/);
  assert.notEqual(complaintCategoryLabel("kn", "consumer"), "Consumer");
  assert.notEqual(evidenceTypeLabel("ta", "photos"), "Photos");
});

test("review and submission notices are localized for every supported language", () => {
  for (const language of ["en", "hi", "kn", "ta", "te"]) {
    for (const key of [
      "pageTitle",
      "pageDescription",
      "reviewFailure",
      "reviewTimeout",
      "aiSuggestionsDisclaimer",
      "legalInformationDisclaimer",
      "uploadSuccess",
      "submit",
      "submissionSuccess",
      "referenceId",
    ]) {
      assert.notEqual(complaintText(language, key), key, `${language} ${key}`);
    }
  }
  assert.equal(complaintText("en", "submit"), "Submit Complaint");
  assert.equal(complaintText("en", "submissionSuccess"), "Complaint Submitted Successfully!");
  assert.notEqual(complaintText("ta", "pageTitle"), complaintText("en", "pageTitle"));
});

test("review and final confirmation require review results and generated PDF", () => {
  const form = { ...completeForm(), information_confirmed: true };
  const validReview = completeReview(1, {
    legal_ai_status: "available",
    legal_review: "Review the applicable law and preserve the relevant records.",
    legal_citations: [{ id: "S1", url: "https://example.gov/law" }],
  });
  assert.equal(validateComplaintStep(3, form, [], null), "Run the legal review before continuing.");
  assert.equal(validateComplaintStep(3, form, [], {
    requestId: 1,
    phase: "streaming",
    result: { analysis: { legal_ai_status: "generating", legal_review: "Partial answer" } },
  }), "Run the legal review before continuing.");
  assert.equal(validateComplaintStep(3, form, [], validReview), "");
  assert.equal(validateComplaintStep(4, form, [], null, true), "Run the legal review before continuing.");
  assert.equal(validateComplaintStep(4, form, [], validReview, false), "Generate the PDF before submitting.");
  assert.equal(validateComplaintStep(4, form, [], validReview, true), "");
  assert.equal(
    validateComplaintStep(4, form, [], validReview.result, true),
    "Run the legal review before continuing.",
  );
  assert.match(validateComplaintStep(4, { ...form, information_confirmed: false }, [], validReview, true), /Confirm/);
});

test("generated complaint PDF response requires metadata, PDF content type and PDF signature", async () => {
  const metadata = { file_name: "complaint.pdf" };
  assert.equal(
    await isValidComplaintPdf(metadata, new Blob(["%PDF-1.4\n"], { type: "application/pdf" })),
    true,
  );
  assert.equal(
    await isValidComplaintPdf(metadata, new Blob(["not a PDF"], { type: "application/pdf" })),
    false,
  );
  assert.equal(
    await isValidComplaintPdf(metadata, new Blob(["%PDF-1.4\n"], { type: "application/json" })),
    false,
  );
  assert.equal(
    await isValidComplaintPdf({}, new Blob(["%PDF-1.4\n"], { type: "application/pdf" })),
    false,
  );
});

test("legal review completion requires an available provider result and final answer", () => {
  assert.equal(isLegalReviewComplete(null), false);
  assert.equal(canContinueComplaintStep(3, INITIAL_LEGAL_REVIEW_STATE), false);
  assert.equal(isLegalReviewComplete({
    phase: "streaming",
    result: { analysis: { legal_ai_status: "generating", legal_review: "Draft" } },
  }), false);
  assert.equal(isLegalReviewComplete(completeReview(1, {
    legal_ai_status: "available",
    legal_review: " ",
  })), false);

  const citations = [{ id: "S1", url: "https://example.gov/law" }];
  const normalized = normalizeLegalReview({
    legal_ai_status: "available",
    summary_and_findings: "  A completed answer.  ",
    legal_citations: citations,
  });
  assert.equal(normalized.legal_review, "A completed answer.");
  assert.equal(normalized.summary_and_findings, "A completed answer.");
  assert.equal(normalized.legal_citations, citations);
  const completed = completeReview(1, normalized);
  assert.equal(isLegalReviewComplete(completed), true);
  assert.equal(canContinueComplaintStep(3, completed), false);
  assert.equal(canContinueComplaintStep(3, completed, "stale-answer-key"), false);
  assert.equal(
    canContinueComplaintStep(3, completed, legalReviewDisplayKey(completed)),
    true,
  );
});

test("failed legal review preserves partial text and citations while retaining retry state", () => {
  const started = legalReviewReducer(INITIAL_LEGAL_REVIEW_STATE, {
    type: "start",
    requestId: 1,
  });
  const partial = legalReviewReducer(started, {
    type: "delta",
    requestId: 1,
    data: { text: "Incomplete legal review." },
  });
  const withCitations = legalReviewReducer(partial, {
    type: "sources",
    requestId: 1,
    data: { citations: [{ id: "S1", url: "https://example.gov/law" }] },
  });
  const failed = legalReviewReducer(withCitations, {
    type: "fail",
    requestId: 1,
    error: "Legal review could not be completed. Please retry.",
  });

  assert.equal(failed.phase, "failed");
  assert.equal(failed.result.analysis.legal_review, "Incomplete legal review.");
  assert.deepEqual(failed.result.analysis.legal_citations, [
    { id: "S1", url: "https://example.gov/law" },
  ]);
  assert.equal(isLegalReviewComplete(failed), false);
});

test("retry preserves the prior answer until new streamed text replaces it without duplication", () => {
  const failed = {
    requestId: 1,
    phase: "failed",
    error: "Review failed.",
    result: {
      analysis: {
        legal_ai_status: "failed",
        legal_review: "Previous partial answer.",
        legal_citations: [{ id: "S1" }],
      },
    },
  };
  const retrying = legalReviewReducer(failed, {
    type: "start",
    requestId: 2,
  });
  const analyzing = legalReviewReducer(retrying, {
    type: "analysis",
    requestId: 2,
    data: { legal_ai_status: "generating" },
  });
  assert.equal(analyzing.result.analysis.legal_review, "Previous partial answer.");

  const replaced = legalReviewReducer(analyzing, {
    type: "delta",
    requestId: 2,
    data: { text: "Complete answer." },
  });
  assert.equal(replaced.result.analysis.legal_review, "Complete answer.");
  assert.equal(replaced.result.analysis.answerRevision, 1);
});

test("incomplete saved legal reviews restore for display but cannot enable PDF generation", () => {
  const restored = legalReviewReducer(INITIAL_LEGAL_REVIEW_STATE, {
    type: "restore",
    requestId: 1,
    review: {
      legal_ai_status: "failed",
      legal_review: "Generated partial review.",
      legal_citations: [{ id: "S1", url: "https://example.gov/law" }],
      legal_ai_error: "Review could not be completed.",
    },
  });

  assert.equal(restored.phase, "failed");
  assert.equal(restored.result.analysis.legal_review, "Generated partial review.");
  assert.deepEqual(restored.result.analysis.legal_citations, [
    { id: "S1", url: "https://example.gov/law" },
  ]);
  assert.equal(isLegalReviewComplete(restored), false);
  assert.equal(canContinueComplaintStep(3, restored), false);
});

function completeReview(requestId, review) {
  return legalReviewReducer(
    legalReviewReducer(INITIAL_LEGAL_REVIEW_STATE, { type: "start", requestId }),
    {
      type: "complete",
      requestId,
      data: { analysis: review },
      error: "Review failed.",
    },
  );
}

test("Groq success and streaming completion both enable progression from the final event", () => {
  const groq = completeReview(1, {
    legal_ai_status: "available",
    legal_review: "Groq review answer.",
    legal_citations: [{ id: "S1", url: "https://example.gov/source" }],
  });
  assert.equal(groq.phase, "completed");
  assert.equal(canContinueComplaintStep(3, groq), false);
  assert.equal(
    canContinueComplaintStep(3, groq, legalReviewDisplayKey(groq)),
    true,
  );

  let streaming = legalReviewReducer(INITIAL_LEGAL_REVIEW_STATE, {
    type: "start",
    requestId: 2,
  });
  streaming = legalReviewReducer(streaming, {
    type: "analysis",
    requestId: 2,
    data: { legal_ai_status: "generating" },
  });
  streaming = legalReviewReducer(streaming, {
    type: "sources",
    requestId: 2,
    data: { citations: [{ id: "S2", url: "https://example.gov/actual-source" }] },
  });
  streaming = legalReviewReducer(streaming, {
    type: "delta",
    requestId: 2,
    data: { text: "Streaming answer." },
  });
  assert.equal(canContinueComplaintStep(3, streaming), false);
  streaming = legalReviewReducer(streaming, {
    type: "complete",
    requestId: 2,
    data: { analysis: { answer: "Streaming answer.", legal_ai_status: "available" } },
    error: "Review failed.",
  });
  assert.equal(streaming.phase, "completed");
  assert.equal(canContinueComplaintStep(3, streaming), false);
  assert.equal(
    canContinueComplaintStep(3, streaming, legalReviewDisplayKey(streaming)),
    true,
  );
  assert.deepEqual(streaming.result.analysis.legal_citations, [
    { id: "S2", url: "https://example.gov/actual-source" },
  ]);
});

test("final event can complete a streamed answer without repeating its content", () => {
  let state = legalReviewReducer(INITIAL_LEGAL_REVIEW_STATE, {
    type: "start",
    requestId: 20,
  });
  state = legalReviewReducer(state, {
    type: "analysis",
    requestId: 20,
    data: { legal_ai_status: "generating" },
  });
  state = legalReviewReducer(state, {
    type: "sources",
    requestId: 20,
    data: { citations: [{ id: "S4", url: "https://example.gov/final-source" }] },
  });
  state = legalReviewReducer(state, {
    type: "delta",
    requestId: 20,
    data: { text: "The completed streamed answer." },
  });
  state = legalReviewReducer(state, {
    type: "complete",
    requestId: 20,
    data: { legal_ai_status: "available" },
    error: "Review failed.",
  });

  assert.equal(state.phase, "completed");
  assert.equal(isLegalReviewComplete(state), true);
  assert.equal(canContinueComplaintStep(3, state), false);
  assert.equal(
    canContinueComplaintStep(3, state, legalReviewDisplayKey(state)),
    true,
  );
  assert.equal(state.result.analysis.legal_review, "The completed streamed answer.");
  assert.deepEqual(state.result.analysis.legal_citations, [
    { id: "S4", url: "https://example.gov/final-source" },
  ]);
});

test("failed final status cannot complete a prior streamed answer", () => {
  let state = legalReviewReducer(INITIAL_LEGAL_REVIEW_STATE, {
    type: "start",
    requestId: 21,
  });
  state = legalReviewReducer(state, {
    type: "analysis",
    requestId: 21,
    data: { legal_ai_status: "generating" },
  });
  state = legalReviewReducer(state, {
    type: "delta",
    requestId: 21,
    data: { text: "Partial answer." },
  });
  state = legalReviewReducer(state, {
    type: "complete",
    requestId: 21,
    data: { legal_ai_status: "failed" },
    error: "Review failed.",
  });

  test("generating final status cannot promote partial review text to complete", () => {
    let state = legalReviewReducer(INITIAL_LEGAL_REVIEW_STATE, {
      type: "start",
      requestId: 22,
    });
    state = legalReviewReducer(state, {
      type: "delta",
      requestId: 22,
      data: { text: "Partial answer." },
    });
    state = legalReviewReducer(state, {
      type: "complete",
      requestId: 22,
      data: { legal_ai_status: "generating" },
      error: "Review failed.",
    });

    assert.equal(state.phase, "failed");
    assert.equal(isLegalReviewComplete(state), false);
    assert.equal(canContinueComplaintStep(3, state), false);
  });

  assert.equal(state.phase, "failed");
  assert.equal(isLegalReviewComplete(state), false);
  assert.equal(canContinueComplaintStep(3, state), false);
});

test("completed complaint answers render without restarting the typewriter", async () => {
  const appSource = await readFile(new URL("./App.jsx", import.meta.url), "utf8");
  const markdownAnswer = appSource.slice(
    appSource.indexOf("function MarkdownAnswer("),
    appSource.indexOf("// #COMPLAINT-PAGE-ANALYSIS"),
  );
  const analysisPanel = appSource.slice(
    appSource.indexOf("function AnalysisPanel("),
    appSource.indexOf("// #COMPLAINT-PAGE-EXTRACTION"),
  );
  assert.match(markdownAnswer, /if \(!streaming && !animate\) \{/);
  assert.match(markdownAnswer, /onDisplayStatus\?\.\(streamKey, Boolean\(text\)\)/);
  assert.match(analysisPanel, /animate=\{animate\}/);
  assert.match(analysisPanel, /onDisplayStatus=\{onDisplayStatus\}/);
  assert.match(
    appSource,
    /isLegalReviewComplete\(reviewState\)\s*&&\s*displayedReviewKey === reviewDisplayKey/,
  );
  assert.match(
    appSource,
    /canContinueComplaintStep\(step, reviewState, displayedReviewKey\)/,
  );
  assert.match(appSource, /if \(!receivedDone\)\s*\{\s*throw new Error/);
});

test("Qwen fallback completion accepts absent optional metadata and citations", () => {
  const qwen = completeReview(3, {
    answer: "Fallback review answer.",
  });
  assert.equal(qwen.phase, "completed");
  assert.equal(qwen.result.analysis.legal_ai_status, "available");
  assert.deepEqual(qwen.result.analysis.legal_citations, []);
  assert.equal(canContinueComplaintStep(3, qwen), false);
  assert.equal(
    canContinueComplaintStep(3, qwen, legalReviewDisplayKey(qwen)),
    true,
  );
});

test("failed, empty and partial reviews block progression and keep retry available", () => {
  let failed = legalReviewReducer(INITIAL_LEGAL_REVIEW_STATE, {
    type: "start",
    requestId: 4,
  });
  failed = legalReviewReducer(failed, {
    type: "fail",
    requestId: 4,
    error: "Legal review could not be completed.",
  });
  assert.equal(failed.phase, "failed");
  assert.equal(failed.error, "Legal review could not be completed.");
  assert.equal(canContinueComplaintStep(3, failed), false);

  const empty = completeReview(5, {
    legal_ai_status: "available",
    legal_review: " ",
  });
  assert.equal(empty.phase, "failed");
  assert.equal(canContinueComplaintStep(3, empty), false);

  let partial = legalReviewReducer(INITIAL_LEGAL_REVIEW_STATE, {
    type: "start",
    requestId: 6,
  });
  partial = legalReviewReducer(partial, {
    type: "delta",
    requestId: 6,
    data: { text: "Only a partial answer." },
  });
  assert.equal(partial.phase, "streaming");
  assert.equal(canContinueComplaintStep(3, partial), false);
});

test("successful retry supersedes failure and stale responses cannot overwrite it", () => {
  let state = legalReviewReducer(INITIAL_LEGAL_REVIEW_STATE, {
    type: "start",
    requestId: 7,
  });
  state = legalReviewReducer(state, {
    type: "fail",
    requestId: 7,
    error: "Retry required.",
  });
  state = legalReviewReducer(state, {
    type: "start",
    requestId: 8,
  });
  state = legalReviewReducer(state, {
    type: "complete",
    requestId: 8,
    data: { result: { answer: "Retry succeeded." } },
    error: "Retry failed.",
  });
  const completed = state;
  state = legalReviewReducer(state, {
    type: "fail",
    requestId: 8,
    error: "Late failure after completion.",
  });
  assert.equal(state, completed);
  state = legalReviewReducer(state, {
    type: "fail",
    requestId: 7,
    error: "Stale failure.",
  });
  assert.equal(state, completed);
  assert.equal(state.phase, "completed");
  assert.equal(state.result.analysis.legal_review, "Retry succeeded.");
  assert.equal(canContinueComplaintStep(3, state), false);
  assert.equal(
    canContinueComplaintStep(3, state, legalReviewDisplayKey(state)),
    true,
  );
});

test("restored completed review remains available when navigating between steps", () => {
  const review = {
    answer: "Saved review answer.",
    legal_citations: [{ id: "S3", url: "https://example.gov/saved-source" }],
  };
  const restored = legalReviewReducer(INITIAL_LEGAL_REVIEW_STATE, {
    type: "restore",
    requestId: 9,
    review,
  });
  assert.equal(restored.phase, "completed");
  assert.equal(isLegalReviewComplete(restored), true);
  assert.equal(canContinueComplaintStep(3, restored), false);
  assert.equal(
    canContinueComplaintStep(3, restored, legalReviewDisplayKey(restored)),
    true,
  );
  assert.equal(legalReviewReducer(restored, {
    type: "sources",
    requestId: 9,
    data: { citations: [] },
  }), restored);
});

test("Step 5 still requires a completed review, confirmation and PDF before submission", () => {
  const form = { ...completeForm(), information_confirmed: true };
  const completed = completeReview(10, { answer: "Complete legal review." });
  assert.equal(validateComplaintStep(4, form, [], completed, false), "Generate the PDF before submitting.");
  assert.equal(validateComplaintStep(4, form, [], completed, true), "");
  assert.equal(validateComplaintStep(
    4,
    { ...form, information_confirmed: false },
    [],
    completed,
    true,
  ), "Confirm that you reviewed the information.");
});
