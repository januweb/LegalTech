import assert from "node:assert/strict";
import test from "node:test";

import {
  DISPLAY_LANGUAGES,
  I18N_KEYS,
  authInterfaceLanguage,
  hasCompleteCatalog,
  hasEquivalentCatalog,
  normalizeLanguage,
  readStoredLanguage,
  shouldShowLanguageSelector,
  supportsDisplayLanguage,
  translate,
  writeStoredLanguage,
} from "./i18n.js";
import {
  complaintCategoryLabel,
  complaintText,
  evidenceTypeLabel,
} from "./complaint_workflow.js";

test("display languages expose exactly the supported codes and names", () => {
  assert.deepEqual(
    DISPLAY_LANGUAGES.map(({ code, name }) => [code, name]),
    [
      ["en", "English"],
      ["hi", "Hindi"],
      ["kn", "Kannada"],
      ["te", "Telugu"],
      ["ta", "Tamil"],
    ],
  );
});

test("all shipped interface catalogues contain a translation for every key", () => {
  assert.ok(I18N_KEYS.length > 0);
  for (const { code } of DISPLAY_LANGUAGES) {
    assert.equal(hasCompleteCatalog(code), true, `${code} catalogue is complete`);
    assert.equal(hasEquivalentCatalog(code), true, `${code} catalogue has the same keys`);
    for (const key of I18N_KEYS) {
      assert.ok(translate(code, key).trim(), `${code}.${key}`);
    }
  }
});

test("User and Advocate Portal occurrences have independent localized keys", () => {
  const portalOccurrenceKeys = [
    "customerRoleOption",
    "advocateRoleOption",
    "userSidebarTitle",
    "advocateSidebarTitle",
    "userSectionLabel",
    "advocateSectionLabel",
    "userHeaderBadge",
    "advocateHeaderBadge",
    "userWelcomeTitle",
    "advocateWelcomeTitle",
    "userDashboardHeading",
    "advocateDashboardHeading",
    "userDashboardNav",
    "advocateDashboardNav",
    "userAssistantNav",
    "advocateAssistantNav",
    "userFileComplaintNav",
    "userMyCasesNav",
    "userKnowledgeBaseNav",
    "userDocumentsNav",
    "advocateRequestsNav",
    "advocateAssignedCasesNav",
    "advocateCaseDossiersNav",
    "userFileComplaintAction",
    "userMyCasesAction",
    "advocateRequestsAction",
    "advocateAssignedCasesAction",
    "advocateCaseDossiersAction",
    "userComplaintWorkflowStep",
    "userFileComplaintShortcutAction",
    "advocateRequestsPageTitle",
    "advocateCasesPageTitle",
    "userCasesPageTitle",
    "documentsPageEyebrow",
    "documentsLoadingContext",
  ];

  for (const { code } of DISPLAY_LANGUAGES) {
    for (const key of portalOccurrenceKeys) {
      assert.ok(I18N_KEYS.includes(key), `${key} is registered`);
      assert.notEqual(translate(code, key), key, `${code}.${key} is translated`);
    }
  }
});

test("Knowledge Base controls are localized in every supported language", () => {
  for (const { code } of DISPLAY_LANGUAGES) {
    for (const key of [
      "kbPageTitle",
      "kbPageDescription",
      "kbRights",
      "kbProcedure",
      "kbQuestionPlaceholder",
    ]) {
      assert.notEqual(translate(code, key), key, `${code}.${key}`);
    }
  }
  assert.equal(I18N_KEYS.includes("responseLanguage"), false);
});

test("legal assistant and customer sidebar copy is concise and localized", () => {
  assert.equal(
    translate("en", "languageHelp"),
    "Choose the language for interface labels and messages. Your original case content remains unchanged.",
  );
  assert.equal(translate("en", "sendQuestion"), "Send question");
  assert.equal(
    translate("en", "assistantEmptyTitle"),
    "What would you like to ask the legal assistant?",
  );
  assert.equal(
    translate("en", "assistantReplyLoading"),
    "Analyzing authorities and preparing an answer…",
  );
  assert.equal(
    translate("en", "customerSidebarPromo"),
    "Register complaints, track hearings and access legal information.",
  );
  for (const { code } of DISPLAY_LANGUAGES) {
    for (const key of ["languageHelp", "assistantEmptyTitle", "customerSidebarPromo"]) {
      assert.ok(translate(code, key).trim(), `${code}.${key}`);
    }
  }
});

test("language selection takes effect immediately and preserves English fallback", () => {
  assert.notEqual(translate("hi", "dashboard"), translate("en", "dashboard"));
  assert.notEqual(complaintText("hi", "complaintDetails"), complaintText("en", "complaintDetails"));
  assert.equal(complaintText("fr", "complaintDetails"), complaintText("en", "complaintDetails"));
});

test("complaint categories and evidence labels are localized in every display language", () => {
  for (const { code } of DISPLAY_LANGUAGES) {
    assert.ok(complaintCategoryLabel(code, "consumer"), `${code} complaint category`);
    assert.ok(evidenceTypeLabel(code, "bills_receipts"), `${code} evidence type`);
  }
  assert.equal(complaintCategoryLabel("fr", "consumer"), complaintCategoryLabel("en", "consumer"));
  assert.equal(evidenceTypeLabel("sa", "messages"), evidenceTypeLabel("en", "messages"));
});

test("language selection is unavailable while registering an advocate account", () => {
  assert.equal(shouldShowLanguageSelector({ registering: true, role: "lawyer" }), false);
  assert.equal(shouldShowLanguageSelector({ registering: true, role: "customer" }), true);
  assert.equal(shouldShowLanguageSelector({ registering: false, role: "lawyer" }), false);
  assert.equal(shouldShowLanguageSelector({ registering: false, role: "customer" }), false);
  assert.equal(supportsDisplayLanguage({ role: "customer" }), true);
  assert.equal(supportsDisplayLanguage({ role: "lawyer" }), false);
  assert.equal(authInterfaceLanguage("hi", { registering: true, role: "lawyer" }), "en");
  assert.equal(authInterfaceLanguage("hi", { registering: true, role: "customer" }), "hi");
  assert.equal(authInterfaceLanguage("hi", { registering: false, role: "lawyer" }), "en");
});

test("language preference reads and writes local storage immediately with safe fallback", () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  assert.equal(readStoredLanguage(storage), "en");
  assert.equal(writeStoredLanguage(storage, "fr"), true);
  assert.equal(readStoredLanguage(storage), "en");
  assert.equal(writeStoredLanguage(storage, "invalid"), true);
  assert.equal(readStoredLanguage(storage), "en");

  const unavailableStorage = {
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("blocked"); },
  };
  assert.equal(readStoredLanguage(unavailableStorage), "en");
  assert.equal(writeStoredLanguage(unavailableStorage, "hi"), false);
});

test("missing and invalid language preferences safely fall back to English", () => {
  assert.equal(normalizeLanguage(null), "en");
  assert.equal(normalizeLanguage("xx"), "en");
  assert.equal(translate("invalid", "settings"), translate("en", "settings"));
  assert.equal(translate("en", "missing.key"), "missing.key");
});
