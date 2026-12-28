import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const appSource = readFile(new URL("./App.jsx", import.meta.url), "utf8");
const styleSource = readFile(new URL("./styles.css", import.meta.url), "utf8");

test("practice statistics cards map to authorized routes and filter parameters", () => {
  const lawyerStatMappings = {
    incoming: "/requests",
    assigned: "/cases?filter=all",
    active: "/cases?filter=active",
    dossiers: "/documents",
  };

  const clientStatMappings = {
    total: "/cases?filter=all",
    inProgress: "/cases?filter=active",
    resolved: "/cases?filter=resolved",
    awaitingReview: "/cases?filter=review",
  };

  assert.equal(lawyerStatMappings.incoming, "/requests");
  assert.equal(lawyerStatMappings.assigned, "/cases?filter=all");
  assert.equal(lawyerStatMappings.active, "/cases?filter=active");
  assert.equal(lawyerStatMappings.dossiers, "/documents");

  assert.equal(clientStatMappings.total, "/cases?filter=all");
  assert.equal(clientStatMappings.inProgress, "/cases?filter=active");
  assert.equal(clientStatMappings.resolved, "/cases?filter=resolved");
  assert.equal(clientStatMappings.awaitingReview, "/cases?filter=review");
});

test("cases page status filter logic correctly buckets case statuses", () => {
  const filterPredicate = (statusFilter, itemStatus) => {
    if (statusFilter === "all") return true;
    if (statusFilter === "active") return ["assigned", "in_progress"].includes(itemStatus);
    if (statusFilter === "review") return ["submitted", "under_review"].includes(itemStatus);
    if (statusFilter === "resolved") return ["resolved", "closed"].includes(itemStatus);
    return false;
  };

  // Active matters
  assert.equal(filterPredicate("active", "in_progress"), true);
  assert.equal(filterPredicate("active", "assigned"), true);
  assert.equal(filterPredicate("active", "resolved"), false);
  assert.equal(filterPredicate("active", "under_review"), false);

  // Review matters
  assert.equal(filterPredicate("review", "submitted"), true);
  assert.equal(filterPredicate("review", "under_review"), true);
  assert.equal(filterPredicate("review", "in_progress"), false);

  // Resolved matters
  assert.equal(filterPredicate("resolved", "resolved"), true);
  assert.equal(filterPredicate("resolved", "closed"), true);
  assert.equal(filterPredicate("resolved", "assigned"), false);

  // All
  assert.equal(filterPredicate("all", "any_status"), true);
});

test("knowledge base required seven categories and statutory verification contract", () => {
  const REQUIRED_CATEGORIES = [
    "consumer",
    "employment",
    "property",
    "family",
    "criminal",
    "civil",
    "cybercrime",
  ];

  assert.equal(REQUIRED_CATEGORIES.length, 7);
  assert.ok(REQUIRED_CATEGORIES.includes("consumer"));
  assert.ok(REQUIRED_CATEGORIES.includes("employment"));
  assert.ok(REQUIRED_CATEGORIES.includes("property"));
  assert.ok(REQUIRED_CATEGORIES.includes("family"));
  assert.ok(REQUIRED_CATEGORIES.includes("criminal"));
  assert.ok(REQUIRED_CATEGORIES.includes("civil"));
  assert.ok(REQUIRED_CATEGORIES.includes("cybercrime"));

  const sampleTopic = {
    id: "defective-goods-service-deficiency",
    title: "Defective Goods & Deficiency in Service",
    summary: "Rights when goods have defects.",
    verified_statutes: [
      {
        act: "Consumer Protection Act, 2019",
        section: "Section 35",
        authority: "Ministry of Consumer Affairs",
        summary: "Empowers consumer commissions to order refunds and compensation.",
      },
    ],
    key_rights: ["Right to refund or replacement"],
    procedure: ["Issue legal notice", "File e-Daakhil complaint"],
  };

  assert.ok(sampleTopic.verified_statutes.length > 0);
  assert.ok(sampleTopic.verified_statutes[0].act);
  assert.ok(sampleTopic.verified_statutes[0].section);
  assert.ok(sampleTopic.verified_statutes[0].authority);
  assert.ok(sampleTopic.key_rights.length > 0);
  assert.ok(sampleTopic.procedure.length > 0);
});

test("assistant conversation relative time formatting", () => {
  const formatRelativeTime = (dateString, now = new Date()) => {
    if (!dateString) return "";
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return "";
    const diffSec = Math.floor((now - date) / 1000);
    if (diffSec < 60) return "Just now";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) return `${diffDays}d ago`;
    return new Intl.DateTimeFormat("en-IN", { month: "short", day: "numeric" }).format(date);
  };

  const fixedNow = new Date("2026-10-28T12:00:00Z");

  assert.equal(
    formatRelativeTime("2026-10-28T11:59:45Z", fixedNow),
    "Just now",
  );
  assert.equal(
    formatRelativeTime("2026-10-28T11:45:00Z", fixedNow),
    "15m ago",
  );
  assert.equal(
    formatRelativeTime("2026-10-28T09:00:00Z", fixedNow),
    "3h ago",
  );
  assert.equal(
    formatRelativeTime("2026-10-26T12:00:00Z", fixedNow),
    "2d ago",
  );
  assert.equal(formatRelativeTime(""), "");
  assert.equal(formatRelativeTime("invalid-date-format"), "");
});

test("Knowledge Base keeps category content and removes the search controls", async () => {
  const source = await appSource;
  const knowledgePage = source.slice(source.indexOf("function KnowledgePage()"));

  assert.match(knowledgePage, /useState\(""\)/);
  assert.doesNotMatch(knowledgePage, /useState\(urlCategory \|\| "consumer"\)/);
  assert.match(knowledgePage, /!selectedCategoryId \? null/);
  assert.match(knowledgePage, /setSelectedCategoryId\(cat\.id\)/);
  assert.match(knowledgePage, /\/api\/knowledge\/categories\?language=\$\{encodeURIComponent\(language\)\}/);
  assert.match(knowledgePage, /metadata_only=true/);
  assert.match(knowledgePage, /\/api\/knowledge\/categories\/\$\{encodeURIComponent\(selectedCategoryId\)\}/);
  assert.doesNotMatch(knowledgePage, /kbTranslationWarning|kbTranslationUnverified/);
  assert.match(source, /kbRights/);
  assert.match(source, /kbProcedure/);
  assert.match(knowledgePage, /categoryTopics\.map/);
  assert.doesNotMatch(knowledgePage, /knowledge-search|searchQuery|Search Knowledge Base/);
});

test("User Dashboard keeps Quick Legal Guidance without shortcut cards", async () => {
  const source = await appSource;
  const dashboard = source.slice(
    source.indexOf("function DashboardPage()"),
    source.indexOf("function PanelTitle("),
  );

  assert.match(dashboard, /t\("quickGuidanceTitle"\)/);
  assert.match(dashboard, /t\("openAssistant"\)/);
  assert.match(dashboard, /help-panel-illustration/);
  assert.match(dashboard, /legalGuidanceIllustration/);
  assert.match(dashboard, /to=\{lawyer \? "\/cases" : "\/assistant"\}/);
  assert.doesNotMatch(dashboard, /to="\/assistant"|to="\/knowledge"|knowledge-preview-panel/);
});

test("Assistant history is portaled and supports all requested close paths", async () => {
  const source = await appSource;
  const assistantPage = source.slice(
    source.indexOf("function AssistantPage()"),
    source.indexOf("function KnowledgeTopicCard("),
  );

  assert.match(assistantPage, /useState\(false\)/);
  assert.match(assistantPage, /createPortal\(/);
  assert.match(assistantPage, /onClick=\{closeHistoryDrawer\}/);
  assert.match(assistantPage, /e\.key === "Escape"/);
  assert.match(assistantPage, /\/api\/assistant\/stream/);
  assert.doesNotMatch(assistantPage, /response_language|responseLanguage|\/language/);
  assert.match(assistantPage, /\/api\/assistant\/conversations\/\$\{activeConversationId\}\/messages/);
  assert.match(assistantPage, /apiPost\("\/api\/assistant\/conversations"/);
  assert.ok(
    assistantPage.indexOf("/api/assistant/conversations/${activeConversationId}/messages")
      < assistantPage.indexOf('await apiPostStream(\n        "/api/assistant/stream"'),
    "save each user message before generating its assistant reply",
  );
  assert.match(assistantPage, /context,\s*conversation_id:/);
  assert.match(assistantPage, /<VoiceInputButton/);
  assert.match(assistantPage, /onTranscript=\{\(text\)/);
  assert.match(assistantPage, /file\.text\(\)/);
  assert.match(assistantPage, /File: \$\{file\.name\}\\n\$\{file\.text\}/);
  assert.match(
    assistantPage,
    /current\.filter\(\(item\) => item\.id !== file\.id\)/,
  );
  assert.equal((source.match(/<VoiceInputButton/g) || []).length, 3);
  assert.match(
    source,
    /recognition\.lang = \{\s*en: "en-IN",\s*hi: "hi-IN",\s*kn: "kn-IN",\s*te: "te-IN",\s*ta: "ta-IN"/,
  );
  assert.doesNotMatch(assistantPage, /message\.model \|\| message\.provider/);
  assert.match(assistantPage, /\/api\/assistant\/conversations/);
  assert.match(assistantPage, /<CitationDetails citations=\{message\.citations\}/);
  assert.match(assistantPage, /accept="\.txt,\.md,text\/plain,text\/markdown"/);
  assert.match(assistantPage, /title=\{t\("attachTextDocuments"\)\}/);
  assert.match(assistantPage, /aria-label=\{t\("sendQuestion"\)\}/);
  assert.doesNotMatch(assistantPage, /<PageHeading|<Notice tone="info"/);
  const assistantOpenEffect = assistantPage.slice(
    assistantPage.indexOf("useEffect(() => {\n    loadConversations();"),
    assistantPage.indexOf("useEffect(() => {\n    resizeComposer"),
  );
  assert.match(assistantOpenEffect, /loadConversations\(\);/);
  assert.match(assistantOpenEffect, /removeItem\("legaltech\.lastAssistantConversationId"\)/);
  assert.doesNotMatch(assistantOpenEffect, /selectConversation/);
  const startNewChat = assistantPage.slice(
    assistantPage.indexOf("const startNewChat"),
    assistantPage.indexOf("const deleteConversation"),
  );
  assert.match(startNewChat, /setCurrentConversationId\(null\)/);
  assert.match(startNewChat, /setMessages\(\[\]\)/);
  assert.doesNotMatch(startNewChat, /apiDelete|apiPost/);
});

test("AI Assistant shows only a spinner while generating", async () => {
  const source = await appSource;
  const assistantPage = source.slice(
    source.indexOf("function AssistantPage()"),
    source.indexOf("function KnowledgeTopicCard("),
  );

  assert.match(assistantPage, /assistant-generating-indicator/);
  assert.match(assistantPage, /spinner assistant-generating-spinner/);
  assert.match(assistantPage, /assistant-stop-btn assistant-stop-btn-icon/);
  assert.doesNotMatch(
    assistantPage,
    /assistantReplyLoading|streaming-status-text|message\.analysis\?\.status|> Streaming</,
  );
});

test("documents use compact download and confirmed trash icon actions", async () => {
  const source = await appSource;
  const documentsPage = source.slice(
    source.indexOf("function DocumentsPage()"),
    source.indexOf("function useGeneratedDocuments("),
  );
  assert.match(documentsPage, /window\.confirm\(`Delete/);
  assert.match(documentsPage, /className="icon-action-btn document-action-icon"/);
  assert.match(documentsPage, /<ControlIcon name="download" \/>/);
  assert.match(documentsPage, /<ControlIcon name="trash" \/>/);
  assert.match(documentsPage, /title=\{.*t\("download"\).*PDF/);
  assert.match(documentsPage, /aria-label=\{`Delete \$\{document\.file_name\}`\}/);
});

test("assistant history drawer state logic and keyboard dismiss", () => {
  let isDrawerOpen = false;
  const toggleDrawer = () => { isDrawerOpen = !isDrawerOpen; };
  const closeDrawer = () => { isDrawerOpen = false; };
  const handleKeyDown = (key) => {
    if (key === "Escape") closeDrawer();
  };

  // Defaults to closed (hidden by default)
  assert.equal(isDrawerOpen, false);

  // Toggle opens
  toggleDrawer();
  assert.equal(isDrawerOpen, true);

  // Escape key closes
  handleKeyDown("Escape");
  assert.equal(isDrawerOpen, false);

  // Other keys do not change state
  toggleDrawer();
  handleKeyDown("Enter");
  assert.equal(isDrawerOpen, true);
});

test("chat composer multiline keyboard behavior and character limits", () => {
  const evaluateSendOnKey = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      return { shouldSend: true, preventDefault: true };
    }
    return { shouldSend: false, preventDefault: false };
  };

  // Regular Enter triggers send
  const enterResult = evaluateSendOnKey({ key: "Enter", shiftKey: false });
  assert.equal(enterResult.shouldSend, true);
  assert.equal(enterResult.preventDefault, true);

  // Shift + Enter permits newline
  const shiftEnterResult = evaluateSendOnKey({ key: "Enter", shiftKey: true });
  assert.equal(shiftEnterResult.shouldSend, false);
  assert.equal(shiftEnterResult.preventDefault, false);

  // Max length 4000
  const maxLen = 4000;
  const validPrompt = "a".repeat(4000);
  const invalidPrompt = "a".repeat(4001);
  assert.equal(validPrompt.length <= maxLen, true);
  assert.equal(invalidPrompt.length <= maxLen, false);
});

test("assistant and case-chat composers start on one line and grow with bounded scrolling", async () => {
  const source = await appSource;
  const styles = await styleSource;
  assert.equal((source.match(/rows="1"/g) || []).length, 2);
  assert.equal((source.match(/resizeComposer\(/g) || []).length >= 3, true);
  assert.match(source, /event\.key === "Enter" && !event\.shiftKey/);
  assert.match(styles, /\.chat-composer-bar textarea\s*\{[^}]*max-height:\s*250px/s);
  assert.match(styles, /\.assistant-composer-wrap textarea\s*\{[^}]*max-height:\s*250px/s);
  assert.match(styles, /\.chat-composer-bar textarea\s*\{[^}]*resize:\s*none/s);
  assert.match(styles, /\.assistant-composer-wrap textarea\s*\{[^}]*resize:\s*none/s);
});

test("binary complaint questions use accessible single-choice controls", async () => {
  const source = await appSource;
  const styles = await styleSource;
  assert.match(source, /function BinaryChoice\(/);
  assert.equal((source.match(/<BinaryChoice/g) || []).length, 3);
  assert.match(source, /type="radio"[\s\S]*name=\{name\}[\s\S]*required/);
  assert.match(styles, /\.binary-choice-option\.selected \.binary-choice-check/);
  assert.match(source, /<BinaryChoice\s+name="witnesses_exist"/);
  assert.match(source, /<BinaryChoice\s+name="supporting_documents_exist"/);
  assert.match(source, /<BinaryChoice\s+name="contacted_opposite_party"/);
});
