import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const appSource = readFile(new URL("./App.jsx", import.meta.url), "utf8");
const callControlsSource = readFile(new URL("./CaseCallControls.jsx", import.meta.url), "utf8");
const styleSource = readFile(new URL("./styles.css", import.meta.url), "utf8");

test("assigned matters and view cases use icon widgets instead of text buttons", async () => {
  const source = await appSource;
  const styles = await styleSource;

  // ComplaintTable actions
  const complaintTable = source.slice(
    source.indexOf("function ComplaintTable("),
    source.indexOf("function AdvocateRequestsPage("),
  );
  assert.match(complaintTable, /<ControlIcon name="view" \/>/);
  assert.match(complaintTable, /<ControlIcon name="chat" \/>/);
  assert.match(complaintTable, /className="icon-action-btn"/);
  assert.match(complaintTable, /className="icon-action-btn icon-action-primary"/);
  assert.doesNotMatch(complaintTable, /button-outline button-xs/);

  // CaseTrackingCard actions
  const trackingCard = source.slice(
    source.indexOf("function CaseTrackingCard("),
    source.indexOf("function CasesPage("),
  );
  assert.match(trackingCard, /<ControlIcon name="view" \/>/);
  assert.match(trackingCard, /<ControlIcon name="chat" \/>/);
  assert.match(trackingCard, /title="View Details & Timeline"/);
  assert.match(trackingCard, /title="Direct Chat"/);
  assert.doesNotMatch(trackingCard, /View Details & Timeline →/);

  // AdvocateRequestsPage actions
  const requestsPage = source.slice(
    source.indexOf("function AdvocateRequestsPage("),
    source.indexOf("function CaseTrackingCard("),
  );
  assert.match(requestsPage, /<ControlIcon name="view" \/>/);
  assert.match(requestsPage, /<ControlIcon name="check" \/>/);
  assert.match(requestsPage, /title="Review Details"/);

  // CSS styling preserves brown, ivory gold glassmorphism
  assert.match(styles, /\.icon-action-btn\.icon-action-primary\s*\{[^}]*background:\s*var\(--c-gold-subtle\)/s);
});

test("action controls avoid unwanted visible text such as SEND", async () => {
  const source = await appSource;

  // Direct case chat composer uses pure icon widget without visible 'Send' text span
  const directChat = source.slice(
    source.indexOf("function DirectCaseChat("),
    source.indexOf("function CaseDetailPage("),
  );
  assert.doesNotMatch(directChat, /<span className="send-text"/);
  assert.match(directChat, /<button[^>]*className="icon-action-btn compact-send-btn"[^>]*title="Send message"/);
  assert.match(directChat, /<ControlIcon name="send" \/>/);
});

test("direct chat interface integrates audio and video WebRTC calling controls", async () => {
  const source = await appSource;
  const callSource = await callControlsSource;
  const styles = await styleSource;

  // CaseCallControls imported and rendered inside DirectCaseChat
  assert.match(source, /import CaseCallControls from "\.\/CaseCallControls\.jsx";/);
  const directChat = source.slice(
    source.indexOf("function DirectCaseChat("),
    source.indexOf("function CaseDetailPage("),
  );
  assert.match(directChat, /<CaseCallControls[\s\S]*?caseId=\{caseId\}[\s\S]*?currentUserId=\{currentUserId\}[\s\S]*?counterpartyName=\{counterpartyName\}[\s\S]*?\/>/);

  // Calling features in CaseCallControls
  assert.match(callSource, /title="Start audio call"/);
  assert.match(callSource, /title="Start video call"/);
  assert.match(callSource, /incoming-call-banner/);
  assert.match(callSource, /accept-call-button/);
  assert.match(callSource, /call-end-button/);
  assert.match(callSource, /Unmute microphone|Mute microphone/);
  assert.match(callSource, /Turn camera on|Turn camera off/);
  assert.match(callSource, /TURN is not configured/);
  assert.match(callSource, /RTCPeerConnection/);
  assert.match(callSource, /\/api\/complaints\/\$\{caseId\}\/calls/);
  assert.match(callSource, /\/api\/complaints\/\$\{caseId\}\/calls\/\$\{call\.id\}\/signals/);

  // Calling styles in styles.css
  assert.match(styles, /\.case-call-panel/);
  assert.match(styles, /\.call-icon-button/);
  assert.match(styles, /\.incoming-call-banner/);
  assert.match(styles, /\.call-media-grid/);
});

test("authentication stays focused on branding, portal choice and the relevant form", async () => {
  const source = await appSource;
  const styles = await styleSource;

  const authPage = source.slice(
    source.indexOf("function AuthPage("),
    source.indexOf("function AppShell("),
  );

  // Segmented choice tabs
  assert.match(authPage, /className="auth-choice-tabs"/);
  assert.match(authPage, /Login to Portal/);
  assert.match(authPage, /Sign Up \/ Register/);

  assert.match(authPage, /className="brand auth-brand"/);
  assert.match(authPage, /auth-brand-enterprise">Enterprise/);
  assert.match(authPage, /authMotto/);
  assert.match(authPage, /pageT\("forgotPasswordLink"\)/);
  assert.match(authPage, /auth-password-toggle/);
  assert.match(authPage, /name=\{passwordVisible \? "eyeOff" : "view"\}/);
  assert.match(authPage, /auth-loading-spinner/);
  assert.doesNotMatch(authPage, /auth-art-copy|auth-disclaimer|A dignified, official way forward/);
  assert.doesNotMatch(authPage, /Already registered users|New users who have not registered/);
  assert.match(authPage, /navigate\(location\.state\?\.from\?\.pathname \|\| "\/dashboard", \{ replace: true \}\)/);

  // Preserve role selection and validation for registration
  assert.match(authPage, /<option value="customer">/);
  assert.match(authPage, /<option value="lawyer">/);
  assert.match(authPage, /minLength=\{registering \? 8 : undefined\}/);

  // Styles for auth choice tabs
  assert.match(styles, /\.auth-choice-tabs/);
  assert.match(styles, /\.auth-choice-tab\.active/);
  assert.match(styles, /\.auth-choice-tab\.active\s*\{[^}]*#3D2B1F[^}]*#FAF7F2/s);
  assert.match(styles, /\.auth-choice-tab\.active:hover\s*\{[^}]*#513B2B/s);
  assert.match(styles, /\.auth-submit-btn,\s*\.auth-submit-btn:hover:not\(:disabled\)\s*\{[^}]*#3D2B1F/s);
});

test("password recovery uses the reset APIs, confirmation and user-safe messaging", async () => {
  const source = await appSource;
  const authPage = source.slice(
    source.indexOf("function AuthPage("),
    source.indexOf("function AppShell("),
  );
  assert.match(source, /path="\/forgot-password" element=\{<PasswordResetPage mode="request" \/>/);
  assert.match(source, /path="\/reset-password" element=\{<PasswordResetPage mode="reset" \/>/);
  assert.match(authPage, /apiPost\("\/api\/auth\/password-reset\/request"/);
  assert.match(authPage, /apiPost\("\/api\/auth\/password-reset\/confirm"/);
  assert.match(authPage, /password !== confirmation/);
  assert.match(authPage, /minLength="8"/);
  assert.match(authPage, /resetRequestAccepted/);
  assert.match(authPage, /resetLinkInvalid/);
  assert.match(authPage, /aria-pressed=\{passwordVisible\}/);
});

test("direct chat supports permission-aware camera capture and existing image attachments", async () => {
  const source = await appSource;
  const styles = await styleSource;
  const directChat = source.slice(
    source.indexOf("function DirectCaseChat("),
    source.indexOf("function CaseDetailPage("),
  );
  assert.match(directChat, /navigator\.mediaDevices\?\.getUserMedia/);
  assert.match(directChat, /facingMode: \{ ideal: "environment" \}/);
  assert.match(directChat, /Camera permission was denied/);
  assert.match(directChat, /capture="environment"/);
  assert.match(directChat, /title="Take a photo"/);
  assert.match(directChat, /Capture photo/);
  assert.match(directChat, /Choose photo/);
  assert.match(directChat, /cameraCapture &&/);
  assert.match(directChat, /Retake/);
  assert.match(directChat, /attachmentPreview &&/);
  assert.match(directChat, /chat-camera-dialog/);
  assert.match(styles, /\.chat-camera-modal/);
  assert.match(styles, /\.chat-camera-dialog video/);
});

test("advocate request view state is persisted only from its detail view", async () => {
  const source = await appSource;
  const requestRoutes = await readFile(
    new URL("../../backend/routes/complaints.py", import.meta.url),
    "utf8",
  );
  const caseDetail = source.slice(
    source.indexOf("function CaseDetailPage("),
    source.indexOf("function DocumentsPage("),
  );
  assert.match(caseDetail, /caseItem\.viewed_by_me/);
  assert.match(caseDetail, /apiPost\(`\/api\/complaints\/\$\{caseItem\.id\}\/view`, \{\}\)/);
  assert.match(requestRoutes, /"viewed_by_advocates": 1/);
  assert.match(requestRoutes, /"\$addToSet": \{"viewed_by_advocates": g\.user_id\}/);
});

test("Step 4 does not show the generic retrieval failure disclaimer", async () => {
  const source = await appSource;
  const panel = source.slice(
    source.indexOf("function AnalysisPanel("),
    source.indexOf("function NlpDetails("),
  );
  const assistant = source.slice(
    source.indexOf("function AssistantPage("),
    source.indexOf("function SourcesReportModal("),
  );
  assert.doesNotMatch(source, /Current legal sources could not be retrieved|retrievalUnavailable|noVerifiedSources/);
  assert.doesNotMatch(assistant, /retrievalStatus === "unavailable"/);
  assert.match(panel, /<CitationDetails citations=\{analysis\.legal_citations\} \/>/);
});

test("dashboard and complaint table safely access notifications context without reference errors", async () => {
  const source = await appSource;

  // ComplaintTable must destructure chatUnreadByCase from useNotifications
  const complaintTable = source.slice(
    source.indexOf("function ComplaintTable("),
    source.indexOf("function AdvocateRequestsPage("),
  );
  assert.match(complaintTable, /const\s*\{\s*chatUnreadByCase\s*\}\s*=\s*useNotifications\(\);/);
  assert.match(complaintTable, /chatUnreadByCase\[item\.id\]/);

  // DirectCaseChat must destructure markCaseChatRead from useNotifications
  const directChat = source.slice(
    source.indexOf("function DirectCaseChat("),
    source.indexOf("function CaseDetailPage("),
  );
  assert.match(directChat, /const\s*\{\s*markCaseChatRead\s*\}\s*=\s*useNotifications\(\);/);
  assert.match(directChat, /markCaseChatRead\(caseId\);/);

  // DashboardPage preserves role-based dashboards for both customer and lawyer
  const dashboard = source.slice(
    source.indexOf("function DashboardPage("),
    source.indexOf("function PanelTitle("),
  );
  assert.match(dashboard, /const lawyer = session\.user\.role === "lawyer";/);
  assert.match(dashboard, /portal-hero-advocate/);
  assert.match(dashboard, /portal-hero-user/);

  // User Dashboard: Recent Filed Matters completely removed
  assert.doesNotMatch(dashboard, /Recent Filed Matters/);
  assert.doesNotMatch(dashboard, /<ComplaintTable complaints=\{complaints\.slice\(0, 4\)\} \/>/);

  // Advocate Dashboard: Three sections completely removed
  assert.doesNotMatch(dashboard, /Active Assigned Matters Docket/);
  assert.doesNotMatch(dashboard, /Upcoming Procedural Milestones & Hearings/);
  assert.doesNotMatch(dashboard, /Practice Compliance & Retainer Overview/);
  assert.doesNotMatch(dashboard, /<ComplaintTable complaints=\{assigned\.slice\(0, 4\)\} lawyer \/>/);

  // Advocate Dashboard: Incoming Case Requests section removed, while statistics remain
  assert.doesNotMatch(dashboard, /title="Incoming Case Requests"/);
  assert.match(dashboard, /title="Practice Statistics"/);
  assert.doesNotMatch(dashboard, /advocateRequestsAction/);
  assert.doesNotMatch(dashboard, /advocateAssignedCasesAction/);
  assert.doesNotMatch(dashboard, /advocateCaseDossiersAction/);

  // Navigation shows unread counts from existing request and direct-message state
  const appShell = source.slice(
    source.indexOf("function AppShell("),
    source.indexOf("function StatusBadge("),
  );
  assert.match(appShell, /unreadRequestsCount/);
  assert.match(appShell, /unreadMessagesCount/);
  assert.match(appShell, /className="nav-unread-badge"/);

  // Security & Sessions: Never displays session tokens or transport protocol details
  assert.doesNotMatch(source, /Session Token:/);
  assert.doesNotMatch(source, /Transport Protocol:/);
  assert.match(source, /Security & Active Session Overview/);
});
