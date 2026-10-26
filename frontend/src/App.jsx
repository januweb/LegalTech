import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Link,
  NavLink,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  apiGet,
  apiGetBlob,
  apiPost,
  apiPostStream,
  apiUpload,
  apiDelete,
  clearSession,
  downloadFile,
  readSession,
  saveSession,
} from "./api.js";
import VoiceInput from "./VoiceInput.jsx";
import { SUPPORTED_VOICE_LANGUAGES } from "./voice_input.js";
import {
  complaintText,
  complaintCategoryLabel,
  COMPLAINT_CATEGORIES,
  evidenceTypeLabel,
  EVIDENCE_TYPES,
  getQuestionForLanguage,
  INITIAL_COMPLAINT_FORM,
  validateEvidenceFiles,
  validateComplaintStep,
} from "./complaint_workflow.js";
import {
  assistantVoicePrompt,
  complaintVoiceForm,
} from "./voice_workflows.js";

const AuthContext = createContext(null);
const STATUS_OPTIONS = [
  "under_review",
  "assigned",
  "in_progress",
  "resolved",
  "rejected",
  "closed",
];
const AI_PROVIDERS = [
  { name: "Groq · primary" },
  { name: "Qwen 2.5 3B · local fallback" },
];

function AuthProvider({ children }) {
  const navigate = useNavigate();
  const [session, setSession] = useState(() => readSession());

  useEffect(() => {
    const handleUnauthorized = () => {
      clearSession();
      setSession(null);
      navigate("/login", { replace: true, state: { expired: true } });
    };
    window.addEventListener("legaltech:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("legaltech:unauthorized", handleUnauthorized);
  }, [navigate]);

  const login = useCallback((data) => {
    const nextSession = { token: data.access_token, user: data.user };
    saveSession(nextSession);
    setSession(nextSession);
  }, []);

  const logout = useCallback(() => {
    clearSession();
    setSession(null);
    navigate("/login", { replace: true });
  }, [navigate]);

  const value = useMemo(
    () => ({ session, login, logout }),
    [session, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function useAuth() {
  return useContext(AuthContext);
}

function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<AuthPage key="login" mode="login" />} />
        <Route path="/register" element={<AuthPage key="register" mode="register" />} />
        <Route element={<RequireAuth />}>
          <Route element={<AppShell />}>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/requests" element={<RequireRole role="lawyer"><LawyerRequestsPage /></RequireRole>} />
            <Route path="/complaints/new" element={<RequireRole role="customer"><NewComplaintPage /></RequireRole>} />
            <Route path="/cases" element={<CasesPage />} />
            <Route path="/cases/:id" element={<CaseDetailPage />} />
            <Route path="/documents" element={<DocumentsPage />} />
            <Route path="/assistant" element={<AssistantPage />} />
            <Route path="/knowledge" element={<KnowledgePage />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </AuthProvider>
  );
}

function RequireAuth({ children }) {
  const { session } = useAuth();
  const location = useLocation();
  if (!session) return <Navigate to="/login" replace state={{ from: location }} />;
  return children || <Outlet />;
}

function RequireRole({ role, children }) {
  const { session } = useAuth();
  return session.user.role === role ? children : <Navigate to="/dashboard" replace />;
}

function AuthPage({ mode }) {
  const { session, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const registering = mode === "register";
  const [role, setRole] = useState("customer");
  const [form, setForm] = useState({ full_name: "", email: "", phone: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    if (session) navigate("/dashboard", { replace: true });
  }, [session, navigate]);

  const update = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  };

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      if (registering) {
        const endpoint = role === "lawyer" ? "lawyer" : "customer";
        const result = await apiPost(`/api/auth/register/${endpoint}`, form);
        setSuccess(result.message || "Registration completed. Please sign in.");
      } else {
        const result = await apiPost("/api/auth/login", {
          email: form.email,
          password: form.password,
        });
        login(result);
        navigate(location.state?.from?.pathname || "/dashboard", { replace: true });
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-art">
        <Link to="/login" className="brand brand-light">
          <span className="brand-mark">⚖</span>
          <span><strong>LegalTech</strong><small>Legal support, made clear</small></span>
        </Link>
        <div className="auth-art-copy">
          <span className="eyebrow">A calmer way forward</span>
          <h1>Make your next legal step with confidence.</h1>
          <p>Keep your complaint, case updates, and legal information together in one secure workspace.</p>
          <div className="auth-scales" aria-hidden="true">⚖</div>
        </div>
        <p className="auth-disclaimer">LegalTech provides legal information and case-management tools, not a substitute for advice from a qualified lawyer.</p>
      </section>
      <section className="auth-panel">
        <div className="auth-form-wrap">
          <span className="eyebrow">{registering ? "Create your account" : "Welcome back"}</span>
          <h2>{registering ? "Join LegalTech" : "Sign in to continue"}</h2>
          <p className="muted">{registering ? "Choose how you will use the portal." : "Access your legal workspace."}</p>
          {location.state?.expired && <Notice tone="warning">Your session expired. Please sign in again.</Notice>}
          {error && <Notice tone="error">{error}</Notice>}
          {success && <Notice tone="success">{success} <Link to="/login">Sign in</Link></Notice>}
          <form className="stack-form" onSubmit={submit}>
            {registering && (
              <>
                <label>Account type
                  <select value={role} onChange={(event) => setRole(event.target.value)}>
                    <option value="customer">Customer</option>
                    <option value="lawyer">Lawyer / Advocate</option>
                  </select>
                </label>
                <label>Full name
                  <input name="full_name" value={form.full_name} onChange={update} autoComplete="name" maxLength="150" required />
                </label>
                <label>Phone <span className="optional">(optional)</span>
                  <input name="phone" value={form.phone} onChange={update} autoComplete="tel" maxLength="30" />
                </label>
              </>
            )}
            <label>Email
              <input name="email" type="email" value={form.email} onChange={update} autoComplete="email" maxLength="255" required />
            </label>
            <label>Password
              <input name="password" type="password" value={form.password} onChange={update} autoComplete={registering ? "new-password" : "current-password"} minLength={registering ? 8 : undefined} maxLength="128" required />
            </label>
            <button className="button button-primary button-wide" disabled={busy || Boolean(success)}>
              {busy ? "Please wait…" : registering ? "Create account" : "Sign in"}
            </button>
          </form>
          <p className="auth-switch">
            {registering ? "Already have an account?" : "New to LegalTech?"}{" "}
            <Link to={registering ? "/login" : "/register"}>{registering ? "Sign in" : "Create an account"}</Link>
          </p>
        </div>
      </section>
    </main>
  );
}

function AppShell() {
  const { session, logout } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const lawyer = session.user.role === "lawyer";
  const navItems = lawyer
    ? [
      ["Dashboard", "/dashboard", "⌂"],
      ["Incoming requests", "/requests", "✉"],
      ["My cases", "/cases", "▱"],
      ["Documents", "/documents", "▤"],
      ["Legal assistant", "/assistant", "✧"],
      ["Knowledge base", "/knowledge", "▧"],
    ]
    : [
      ["Home", "/dashboard", "⌂"],
      ["New complaint", "/complaints/new", "＋"],
      ["My cases", "/cases", "▱"],
      ["Track status", "/cases?track=1", "◷"],
      ["Knowledge base", "/knowledge", "▧"],
      ["AI assistant", "/assistant", "✧"],
      ["Documents", "/documents", "▤"],
    ];

  const submitSearch = (event) => {
    event.preventDefault();
    navigate(`/cases?q=${encodeURIComponent(query.trim())}`);
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link className="brand" to="/dashboard">
          <span className="brand-mark">⚖</span>
          <span><strong>LegalTech</strong><small>{lawyer ? "Advocate Portal" : "AI Legal Assistant"}</small></span>
        </Link>
        <nav className="side-nav" aria-label="Main navigation">
          {navItems.map(([label, href, icon]) => (
            <NavLink key={label} to={href} end={href === "/dashboard"} className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
              <span className="nav-icon" aria-hidden="true">{icon}</span><span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-promo">
          <span className="eyebrow">{lawyer ? "Advocate workspace" : "Legal guidance"}</span>
          <strong>{lawyer ? "Review. Advise. Resolve." : "One step at a time."}</strong>
          <p>{lawyer ? "Your assigned cases and client requests, in one place." : "File a complaint, understand your case, and track updates."}</p>
          <div className="promo-mark" aria-hidden="true">⚖</div>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <form className="search-box" onSubmit={submitSearch} role="search">
            <span aria-hidden="true">⌕</span>
            <input aria-label="Search cases" placeholder="Search case titles and complaint details…" value={query} onChange={(event) => setQuery(event.target.value)} />
            <button className="sr-only" type="submit">Search</button>
          </form>
          <div className="topbar-user">
            <span className="avatar" aria-hidden="true">{session.user.full_name?.charAt(0)?.toUpperCase() || "L"}</span>
            <span className="user-greeting">Hi, {session.user.full_name?.split(" ")[0] || (lawyer ? "Advocate" : "there")}</span>
            <button className="button-link" onClick={logout}>Sign out</button>
          </div>
        </header>
        <div className="page-content"><Outlet /></div>
      </main>
    </div>
  );
}

function PageHeading({ eyebrow, title, description, actions }) {
  return (
    <div className="page-heading">
      <div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1>{description && <p>{description}</p>}</div>
      {actions && <div className="heading-actions">{actions}</div>}
    </div>
  );
}

function Notice({ tone = "info", children }) {
  return <div className={`notice notice-${tone}`} role={tone === "error" ? "alert" : "status"}>{children}</div>;
}

function CitationDetails({ citations = [] }) {
  if (!citations.length) return null;
  return (
    <details className="citation-details">
      <summary>Retrieved legal references ({citations.length})</summary>
      <ul>
        {citations.map((citation) => (
          <li key={citation.id}>
            <a href={citation.url} target="_blank" rel="noreferrer">
              [{citation.id}] {citation.title}
            </a>
            <small>{citation.source}{citation.date ? ` · ${citation.date}` : ""}</small>
            <p>{citation.excerpt}</p>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Loading({ label = "Loading…" }) {
  return <div className="loading-state"><span className="spinner" />{label}</div>;
}

function EmptyState({ title, children, action }) {
  return <div className="empty-state"><span className="empty-icon" aria-hidden="true">⚖</span><h3>{title}</h3><p>{children}</p>{action}</div>;
}

function StatusBadge({ status }) {
  const labels = {
    submitted: "Submitted",
    under_review: "Under review",
    assigned: "Assigned",
    in_progress: "In progress",
    resolved: "Resolved",
    rejected: "Rejected",
    closed: "Closed",
  };
  return <span className={`status-badge status-${status || "unknown"}`}>{labels[status] || status || "Unknown"}</span>;
}

function useComplaints() {
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await apiGet("/api/complaints");
      setComplaints(result.complaints || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  return { complaints, loading, error, refresh };
}

function DashboardPage() {
  const { session } = useAuth();
  const lawyer = session.user.role === "lawyer";
  const { complaints, loading, error } = useComplaints();
  const userId = Number(session.user.id);
  const generatedDocuments = useGeneratedDocuments(
    complaints,
    lawyer && !loading && !error,
    userId,
  );
  const incoming = complaints.filter((item) =>
    ["submitted", "under_review"].includes(item.status) && !item.assigned_lawyer_id,
  );
  const assigned = complaints.filter((item) => item.assigned_lawyer_id === userId);
  const active = complaints.filter((item) => ["assigned", "in_progress", "under_review"].includes(item.status));
  const resolved = complaints.filter((item) => item.status === "resolved");
  const waiting = complaints.filter((item) => ["submitted", "under_review"].includes(item.status));

  return (
    <>
      <section className={`hero-card ${lawyer ? "hero-lawyer" : ""}`}>
        <div className="hero-copy">
          <span className="eyebrow">Good day, {session.user.full_name?.split(" ")[0] || (lawyer ? "Advocate" : "there")}</span>
          <h1>{lawyer ? <>Manage cases.<br /><em>Deliver justice.</em></> : <>Simplifying legal<br />help for <em>everyone.</em></>}</h1>
          <p>{lawyer ? "Review new requests, manage assigned cases, and keep each matter moving." : "File a complaint, get legal information, and follow your case — all in one place."}</p>
          <div className="hero-actions">
            {lawyer ? (
              <>
                <Link className="button button-primary" to="/requests">Review new requests <span aria-hidden="true">→</span></Link>
                <Link className="button button-outline" to="/cases">Open my cases</Link>
              </>
            ) : (
              <>
                <Link className="button button-primary" to="/complaints/new">＋ File new complaint</Link>
                <Link className="button button-outline" to="/assistant">✧ Ask legal assistant</Link>
              </>
            )}
          </div>
        </div>
        <div className="hero-illustration" aria-hidden="true">
          <div className="arch-shape" />
          <div className="plant">❧</div>
          <div className="balance">⚖</div>
          <div className="book book-one">LEGAL INFORMATION</div>
          <div className="book book-two">YOUR CASE</div>
          <div className="quote-card"><span>“</span><p>{lawyer ? "Justice is not just about the law, it’s about people." : "The law is not just about rules, it’s about justice."}</p></div>
        </div>
      </section>
      <section className="process-strip" aria-label="How LegalTech works">
        {(lawyer
          ? [["01", "Request received", "Client submits a case"], ["02", "Review & accept", "Assess details and take the case"], ["03", "Consult client", "Clarify facts and documents"], ["04", "Prepare & process", "Review legal information"], ["05", "Update case", "Share progress and next steps"]]
          : [["01", "You submit", "Share your story"], ["02", "We understand", "Review extracted details"], ["03", "AI-assisted review", "Check suggestions manually"], ["04", "Generate dossier", "When assigned to a lawyer"], ["05", "Track & update", "Follow case progress"]]
        ).map(([number, title, description]) => (
          <div className="process-step" key={number}><span className="process-number">{number}</span><div><strong>{title}</strong><small>{description}</small></div></div>
        ))}
      </section>
      {loading ? <Loading label="Loading your cases…" /> : error ? <Notice tone="error">{error}</Notice> : (
        <>
          <div className="dashboard-grid">
            <section className="panel glance-panel">
              <PanelTitle icon="▣" title="At a glance" />
              <div className="stats-grid">
                {lawyer ? (
                  <>
                    <StatCard icon="✉" value={incoming.length} label="New requests" />
                    <StatCard icon="▱" value={assigned.length} label="Assigned cases" />
                    <StatCard icon="◷" value={assigned.filter((caseItem) => ["assigned", "in_progress"].includes(caseItem.status)).length} label="Active cases" />
                    <StatCard icon="▤" value={!generatedDocuments.ready || generatedDocuments.loading || generatedDocuments.error ? "—" : generatedDocuments.documents.length} label="Generated documents" />
                  </>
                ) : (
                  <>
                    <StatCard icon="▱" value={complaints.length} label="Total cases filed" />
                    <StatCard icon="◷" value={active.length} label="In progress" />
                    <StatCard icon="✓" value={resolved.length} label="Resolved" />
                    <StatCard icon="✉" value={waiting.length} label="Awaiting response" />
                  </>
                )}
              </div>
              <p className="data-note">Statistics reflect records currently returned by your account.</p>
            </section>
            <section className="panel help-panel">
              <PanelTitle icon="✧" title={lawyer ? "Client connection" : "Quick help"} />
              <p>{lawyer ? "Open an assigned matter to review case details, message in the case chat, and post an update." : "Ask the legal assistant a general question, or discuss a case with its assigned lawyer."}</p>
              <Link className="button button-outline button-small" to={lawyer ? "/cases" : "/assistant"}>{lawyer ? "Open my cases" : "Ask AI assistant"} <span aria-hidden="true">→</span></Link>
              <span className="help-mark" aria-hidden="true">✦</span>
            </section>
          </div>
          {lawyer ? (
            <section className="panel list-panel">
              <PanelTitle icon="✉" title="Incoming case requests" action={<Link to="/requests">View all requests →</Link>} />
              <ComplaintTable complaints={incoming.slice(0, 4)} lawyer />
            </section>
          ) : (
            <section className="panel list-panel">
              <PanelTitle icon="▱" title="Recent cases" action={<Link to="/cases">View all cases →</Link>} />
              <ComplaintTable complaints={complaints.slice(0, 5)} />
            </section>
          )}
          {lawyer && <Notice tone="info">{generatedDocuments.error ? `${generatedDocuments.error} ` : ""}The backend has no document-review workflow or hearing calendar, so these are generated dossier counts (not pending reviews), and no hearing schedule is displayed.</Notice>}
        </>
      )}
      {!lawyer && (
        <section className="panel topic-panel">
          <PanelTitle icon="⚖" title="Legal information providers" action={<Link to="/knowledge">Explore knowledge base →</Link>} />
          <div className="topic-chips">{AI_PROVIDERS.map((source) => <span className="topic-chip" key={source.name}>{source.name}</span>)}</div>
        </section>
      )}
    </>
  );
}

function PanelTitle({ icon, title, action }) {
  return <div className="panel-title"><div><span className="panel-icon" aria-hidden="true">{icon}</span><h2>{title}</h2></div>{action}</div>;
}

function StatCard({ icon, value, label }) {
  return <div className="stat-card"><span className="stat-icon" aria-hidden="true">{icon}</span><strong>{value}</strong><span>{label}</span></div>;
}

function ComplaintTable({ complaints, lawyer = false, onAccept }) {
  if (!complaints.length) {
    return <EmptyState title={lawyer ? "No requests to review" : "No cases yet"}>
      {lawyer ? "New unassigned complaints will appear here when submitted." : "When you submit a complaint, its status and updates will appear here."}
      {!lawyer && <span className="inline-block"><Link to="/complaints/new">File your first complaint →</Link></span>}
    </EmptyState>;
  }
  return (
    <div className="table-scroll">
      <table>
        <thead><tr><th>Case title</th>{lawyer && <th>Category</th>}<th>Status</th><th>Received</th><th>Actions</th></tr></thead>
        <tbody>{complaints.map((item) => (
          <tr key={item.id}>
            <td><strong>{item.title}</strong><small className="table-subtitle">Case #{item.id}</small></td>
            {lawyer && <td>{item.category || "Not specified"}</td>}
            <td><StatusBadge status={item.status} /></td>
            <td>{formatDate(item.created_at)}</td>
            <td className="table-actions">
              <Link className="button button-outline button-xs" to={`/cases/${item.id}`}>View details</Link>
              {lawyer && !item.assigned_lawyer_id && onAccept && <button className="button button-primary button-xs" onClick={() => onAccept(item)}>Accept case</button>}
            </td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function LawyerRequestsPage() {
  const { complaints, loading, error, refresh } = useComplaints();
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState("");
  const requests = complaints.filter((item) =>
    ["submitted", "under_review"].includes(item.status) && !item.assigned_lawyer_id,
  );
  const accept = async (item) => {
    if (!window.confirm(`Accept “${item.title}” as an assigned case?`)) return;
    setBusyId(item.id);
    setActionError("");
    try {
      await apiPost(`/api/complaints/${item.id}/accept`, {});
      await refresh();
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setBusyId(null);
    }
  };
  return (
    <>
      <PageHeading eyebrow="Advocate portal" title="Incoming requests" description="Review unassigned complaints returned by the case service before accepting a matter." />
      {error && <Notice tone="error">{error}</Notice>}
      {actionError && <Notice tone="error">{actionError}</Notice>}
      {loading ? <Loading label="Loading incoming requests…" /> : (
        <section className="panel list-panel">
          <PanelTitle icon="✉" title={`${requests.length} request${requests.length === 1 ? "" : "s"} available`} />
          {requests.length ? requests.map((item) => (
            <article className="request-card" key={item.id}>
              <div className="request-meta"><StatusBadge status={item.status} /><span>Received {formatDate(item.created_at)}</span></div>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
              <div className="request-footer"><span>Category: {item.category || "Not specified"}</span><span>Case #{item.id}</span>
                <div className="row-actions"><Link className="button button-outline button-small" to={`/cases/${item.id}`}>Review details</Link>
                  <button className="button button-primary button-small" disabled={busyId === item.id} onClick={() => accept(item)}>{busyId === item.id ? "Accepting…" : "Accept case"}</button></div>
              </div>
              {item.assigned_lawyer_id && <p className="muted">This request has been assigned to a lawyer.</p>}
            </article>
          )) : <EmptyState title="No incoming requests">There are no unassigned complaints available to review right now.</EmptyState>}
        </section>
      )}
    </>
  );
}

function CasesPage() {
  const { session } = useAuth();
  const { complaints, loading, error } = useComplaints();
  const [searchParams] = useSearchParams();
  const lawyer = session.user.role === "lawyer";
  const query = (searchParams.get("q") || "").toLowerCase();
  const filtered = complaints.filter((item) => {
    const isMyCase = !lawyer || item.assigned_lawyer_id === Number(session.user.id);
    return isMyCase && (!query || `${item.title} ${item.description} ${item.category} ${item.id}`.toLowerCase().includes(query));
  });
  return (
    <>
      <PageHeading eyebrow={lawyer ? "Advocate portal" : "Your legal workspace"} title={lawyer ? "My cases" : searchParams.has("track") ? "Track case status" : "My cases"} description={lawyer ? "Cases accepted and assigned to your account." : "Every status below comes from the case service. Open a case to see its update history."}
        actions={!lawyer && <Link className="button button-primary" to="/complaints/new">＋ New complaint</Link>} />
      {error && <Notice tone="error">{error}</Notice>}
      {loading ? <Loading label="Loading cases…" /> : filtered.length ? <section className="panel list-panel"><ComplaintTable complaints={filtered} /></section> : (
        <EmptyState title={query ? "No matching cases" : "No cases found"}>{query ? "Try a different search phrase." : lawyer ? "Accepted cases will appear here." : "Your submitted complaints will appear here once filed."}
          {!lawyer && !query && <Link className="button button-primary button-small" to="/complaints/new">File a complaint</Link>}
        </EmptyState>
      )}
    </>
  );
}

function NewComplaintPage() {
  const { session } = useAuth();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({
    ...INITIAL_COMPLAINT_FORM,
    voice_detected_language: "",
    voice_original_transcript: "",
    voice_english_translation: "",
    voice_transcription_confirmed: false,
  });
  const [analysis, setAnalysis] = useState(null);
  const [evidence, setEvidence] = useState([]);
  const [draftId, setDraftId] = useState("");
  const [draftReady, setDraftReady] = useState(false);
  const [loadingDraft, setLoadingDraft] = useState(true);
  const [saveStatus, setSaveStatus] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewAttempted, setReviewAttempted] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdf, setPdf] = useState(null);
  const [pdfUrl, setPdfUrl] = useState("");
  const [submitted, setSubmitted] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const saveQueue = useRef(Promise.resolve());
  const saveRequestId = useRef(0);
  const queuedSave = useRef(null);
  const lastSavedSnapshot = useRef("");
  const reviewBusyRef = useRef(false);
  const initialization = useRef(null);
  const copy = (key) => complaintText(form.language, key);
  const steps = complaintText(form.language, "steps");
  const draftStorageKey = `legaltech.complaint-draft.${session.user.id}`;

  useEffect(() => {
    let active = true;
    if (!initialization.current) {
      initialization.current = (async () => {
        const storedId = window.sessionStorage.getItem(draftStorageKey);
        let loaded = null;
        if (storedId) {
          try {
            loaded = await apiGet(`/api/complaints/drafts/${storedId}`);
          } catch (requestError) {
            if (requestError.status !== 404) throw requestError;
            window.sessionStorage.removeItem(draftStorageKey);
            window.sessionStorage.removeItem(`legaltech.complaint-voice.${storedId}`);
          }
        }
        if (!loaded) {
          loaded = await apiPost("/api/complaints/drafts", {
            data: INITIAL_COMPLAINT_FORM,
            step: 0,
          });
          window.sessionStorage.setItem(draftStorageKey, loaded.draft_id);
        }
        return loaded;
      })();
    }
    setLoadingDraft(true);
    setError("");
    void initialization.current.then(async (loaded) => {
      if (!active) return;
      setDraftId(loaded.draft_id);
      let savedVoiceResult = null;
      const voiceStorageKey = `legaltech.complaint-voice.${loaded.draft_id}`;
      try {
        savedVoiceResult = JSON.parse(
          window.sessionStorage.getItem(voiceStorageKey) || "null",
        );
        if (
          !savedVoiceResult
          || typeof savedVoiceResult.transcript !== "string"
          || typeof savedVoiceResult.english_translation !== "string"
          || typeof savedVoiceResult.detected_language !== "string"
        ) {
          savedVoiceResult = null;
        }
      } catch {
        window.sessionStorage.removeItem(voiceStorageKey);
      }
      const restored = {
        ...INITIAL_COMPLAINT_FORM,
        voice_detected_language: "",
        voice_original_transcript: "",
        voice_english_translation: "",
        voice_transcription_confirmed: false,
        ...loaded.draft.data,
        ...(savedVoiceResult ? {
          voice_detected_language: savedVoiceResult.detected_language,
          voice_original_transcript: savedVoiceResult.transcript,
          voice_english_translation: savedVoiceResult.english_translation,
        } : {}),
        language: "en",
      };
      if (!Array.isArray(restored.evidence_types)) restored.evidence_types = [];
      setForm(restored);
      setStep(loaded.draft.step || 0);
      setEvidence(loaded.draft.evidence || []);
      if (loaded.draft.legal_review) {
        setAnalysis({
          status: "success",
          analysis: loaded.draft.legal_review,
          nlp_extraction: loaded.draft.legal_review.nlp_extraction,
          suggested_categories: loaded.draft.legal_review.suggested_categories || [],
        });
      }
      setPdf(loaded.draft.pdf || null);
      setDraftReady(true);
      if (loaded.draft.pdf) {
        try {
          const blob = await apiGetBlob(`/api/complaints/drafts/${loaded.draft_id}/pdf`);
          if (active) setPdfUrl(URL.createObjectURL(blob));
        } catch {
          if (active) {
            setPdf(null);
            setError(complaintText(restored.language, "savedPdfMissing"));
          }
        }
      }
    }).catch((requestError) => {
      if (active) setError(requestError.message);
    }).finally(() => {
      if (active) setLoadingDraft(false);
    });
    return () => { active = false; };
  }, [draftStorageKey]);

  useEffect(() => () => {
    if (pdfUrl) URL.revokeObjectURL(pdfUrl);
  }, [pdfUrl]);

  const saveDraft = useCallback((nextForm = form, nextStep = step) => {
    if (!draftId || !draftReady || submitted) return Promise.resolve();
    const snapshot = JSON.stringify({ data: nextForm, step: nextStep });
    if (snapshot === lastSavedSnapshot.current && !queuedSave.current) {
      return Promise.resolve();
    }
    if (queuedSave.current?.snapshot === snapshot) {
      return queuedSave.current.promise;
    }
    const requestId = ++saveRequestId.current;
    const request = saveQueue.current
      .catch(() => {})
      .then(() => apiPost("/api/complaints/drafts", {
        draft_id: draftId,
        data: nextForm,
        step: nextStep,
      }));
    saveQueue.current = request;
    setSaveStatus(complaintText(form.language, "draftSaving"));
    const trackedRequest = request.then((result) => {
      lastSavedSnapshot.current = snapshot;
      if (queuedSave.current?.requestId === requestId) {
        queuedSave.current = null;
      }
      if (requestId === saveRequestId.current) {
        setSaveStatus(complaintText(form.language, "draftSaved"));
      }
      return result;
    }).catch((requestError) => {
      if (queuedSave.current?.requestId === requestId) {
        queuedSave.current = null;
      }
      if (requestId === saveRequestId.current) {
        setSaveStatus("");
        setError(requestError.message);
      }
      throw requestError;
    });
    queuedSave.current = {
      snapshot,
      requestId,
      promise: trackedRequest,
    };
    return trackedRequest;
  }, [draftId, draftReady, form, step, submitted]);

  useEffect(() => {
    if (!draftReady || loadingDraft || submitted) return undefined;
    const timeout = window.setTimeout(() => { void saveDraft().catch(() => {}); }, 400);
    return () => window.clearTimeout(timeout);
  }, [draftReady, loadingDraft, form, step, saveDraft, submitted]);

  const updateForm = (changes, invalidateReview = true) => {
    saveRequestId.current += 1;
    setForm((current) => ({
      ...current,
      ...(typeof changes === "function" ? changes(current) : changes),
      ...(invalidateReview ? { information_confirmed: false } : {}),
    }));
    if (invalidateReview) {
      setAnalysis(null);
      setReviewAttempted(step === 3);
      setPdf(null);
      setPdfUrl("");
    }
    setError("");
  };

  const update = (event) => {
    const { name, type, value, checked } = event.target;
    updateForm(
      { [name]: type === "checkbox" ? checked : value },
      name !== "information_confirmed",
    );
  };

  const runReview = useCallback(async () => {
    if (reviewBusyRef.current || !draftId) return;
    reviewBusyRef.current = true;
    setReviewAttempted(true);
    setReviewBusy(true);
    setError("");
    try {
      await saveDraft(form, 3);
      const {
        voice_detected_language,
        voice_original_transcript,
        voice_english_translation,
        ...complaintData
      } = form;
      const result = await apiPost("/api/complaints/analyze", {
        ...complaintData,
        draft_id: draftId,
      });
      setAnalysis(result);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      reviewBusyRef.current = false;
      setReviewBusy(false);
    }
  }, [reviewBusy, draftId, saveDraft, form]);

  useEffect(() => {
    if (step === 3 && draftReady && !analysis && !reviewBusy && !reviewAttempted) {
      void runReview();
    }
  }, [step, draftReady, analysis, reviewBusy, reviewAttempted, runReview]);

  const validate = (targetStep) => validateComplaintStep(
    targetStep,
    form,
    evidence,
    analysis,
    Boolean(pdf),
    form.language,
  );

  const goToStep = async (targetStep) => {
    if (targetStep <= step) {
      setError("");
      await saveDraft(form, targetStep).catch(() => {});
      saveRequestId.current += 1;
      setStep(targetStep);
      return;
    }
    if (targetStep !== step + 1) return;
    const validation = validate(step);
    if (validation) {
      setError(validation);
      return;
    }
    try {
      await saveDraft(form, targetStep);
      setError("");
      saveRequestId.current += 1;
      setStep(targetStep);
      if (targetStep === 3) setReviewAttempted(false);
    } catch {
      return;
    }
  };

  const uploadEvidence = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    const validation = validateEvidenceFiles(files, evidence.length, form.language);
    if (validation) {
      setError(validation);
      return;
    }
    setUploading(true);
    setError("");
    try {
      await saveDraft(form, step);
      const data = new FormData();
      files.forEach((file) => data.append("files", file, file.name));
      const result = await apiUpload(`/api/complaints/drafts/${draftId}/evidence`, data);
      setEvidence((current) => [...current, ...result.evidence]);
      setPdf(null);
      setPdfUrl("");
      setInfo(copy("uploadSuccess"));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setUploading(false);
    }
  };

  const removeEvidence = async (fileId) => {
    setError("");
    try {
      await apiDelete(`/api/complaints/drafts/${draftId}/evidence/${fileId}`);
      setEvidence((current) => current.filter((item) => item.id !== fileId));
      setPdf(null);
      setPdfUrl("");
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const generatePdf = async () => {
    const validation = validateComplaintStep(4, form, evidence, analysis, true, form.language);
    if (validation && validation !== complaintText(form.language, "pdf")) {
      setError(validation);
      return;
    }
    if (!form.information_confirmed) {
      setError(copy("confirmBeforePdf"));
      return;
    }
    setPdfBusy(true);
    setError("");
    try {
      await saveDraft(form, 4);
      const result = await apiPost(`/api/complaints/drafts/${draftId}/pdf`, {});
      const blob = await apiGetBlob(`/api/complaints/drafts/${draftId}/pdf`);
      setPdf(result.pdf);
      setPdfUrl(URL.createObjectURL(blob));
      setInfo(copy("pdfGenerated"));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setPdfBusy(false);
    }
  };

  const submit = async () => {
    const validation = validate(4);
    if (validation) {
      setError(validation);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await saveDraft(form, 4);
      const {
        voice_detected_language,
        voice_original_transcript,
        voice_english_translation,
        ...complaintData
      } = form;
      const result = await apiPost("/api/complaints", {
        ...complaintData,
        draft_id: draftId,
      });
      setSubmitted(result.complaint);
      window.sessionStorage.removeItem(draftStorageKey);
      window.sessionStorage.removeItem(`legaltech.complaint-voice.${draftId}`);
      setInfo("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  if (loadingDraft) return <Loading label={copy("draftLoading")} />;

  const question = getQuestionForLanguage(step, form.language);
  const textField = (name, label, props = {}) => (
    <label key={name}>{label}
      <input name={name} value={form[name]} onChange={update} {...props} />
    </label>
  );
  const displayedFacts = [
    [copy("title"), form.title],
    [copy("category"), complaintCategoryLabel(form.language, form.category)],
    [copy("description"), form.description],
    [copy("incidentDate"), form.incident_date],
    [copy("location"), form.incident_location],
    [copy("complainant"), form.complainant_name],
    [copy("phone"), form.complainant_phone],
    [copy("oppositeParty"), form.opposite_party_name],
    [copy("oppositeAddress"), form.opposite_party_address],
    [copy("witnesses"), form.witnesses_exist === null ? "" : form.witnesses_exist ? form.witness_details : copy("no")],
    [copy("evidenceTypes"), form.evidence_types.map((type) => evidenceTypeLabel(form.language, type)).join(", ")],
    [copy("supportingDocs"), form.supporting_documents_exist === null ? "" : form.supporting_documents_exist ? copy("yes") : copy("no")],
    [copy("contacted"), form.contacted_opposite_party === null ? "" : form.contacted_opposite_party ? `${copy("yes")} — ${form.opposite_party_response}` : copy("no")],
  ];

  return (
    <>
      <PageHeading eyebrow={copy("pageEyebrow")} title={copy("pageTitle")} description={copy("pageDescription")} />
      {saveStatus && <p className="field-help" role="status">{saveStatus}</p>}
      {error && <Notice tone="error">{error}</Notice>}
      {info && <Notice tone="info">{info}</Notice>}
      {submitted && <section className="panel submission-success" role="status">
        <h2>{copy("complaintRegistered")}</h2>
        <p>{copy("backendConfirmed")} #{submitted.id}. {copy("currentStatus")}: {complaintStatusLabel(submitted.status, form.language)}.</p>
        <div className="row-actions">
          <Link className="button button-primary" to={`/cases/${submitted.id}`}>{copy("viewCase")} #{submitted.id}</Link>
          {submitted.generated_pdf?.id && <button type="button" className="button button-outline" onClick={() => downloadFile(`/api/complaints/${submitted.id}/documents/${submitted.generated_pdf.id}/download`, submitted.generated_pdf.file_name || "complaint.pdf")}>{copy("downloadFinalPdf")}</button>}
        </div>
      </section>}
      <section className="panel wizard-panel">
        <div className="wizard-steps" aria-label={copy("wizardAria")}>
          {steps.map((label, index) => (
            <button type="button" className={`wizard-step${step === index ? " current" : ""}${step > index ? " complete" : ""}`} key={label} aria-current={step === index ? "step" : undefined} onClick={() => { if (index < step) void goToStep(index); }}>
              <span>{index < step ? "✓" : index + 1}</span><small>{label}</small>
            </button>
          ))}
        </div>
        {submitted && <Notice tone="success">{copy("registeredNotice")}</Notice>}
        {step === 0 && (
          <div className="wizard-content">
            <div className="step-question-heading"><div><h2>{copy("complaintDetails")}</h2><p className="muted">{copy("detailsHelp")}</p></div><SpeakQuestion text={question} language={form.language} /></div>
            <small className="field-help">{copy("englishOnlyHelp")}</small>
            {textField("title", copy("title"), { maxLength: 250, placeholder: copy("titlePlaceholder"), required: true })}
            <small className="field-help">{form.title.length}/250 characters</small>
            <label>{copy("category")}
              <select name="category" value={form.category} onChange={update} required>
                <option value="">{copy("chooseCategory")}</option>
                {COMPLAINT_CATEGORIES.map(([value]) => <option key={value} value={value}>{complaintCategoryLabel(form.language, value)}</option>)}
              </select>
            </label>
            <label>{copy("description")}
              <textarea name="description" value={form.description} onChange={update} rows="7" maxLength="10000" placeholder={copy("descriptionPlaceholder")} required />
              <small className="field-help">{form.description.length}/10,000 characters</small>
            </label>
            <VoiceInput
              requireConfirmation
              result={form.voice_english_translation ? {
                detected_language: form.voice_detected_language,
                transcript: form.voice_original_transcript,
                english_translation: form.voice_english_translation,
                reviewed: form.voice_transcription_confirmed === true,
              } : null}
              onTranscript={(transcription) => {
                updateForm((current) => complaintVoiceForm(
                  current,
                  transcription,
                  true,
                ));
                try {
                  window.sessionStorage.setItem(
                    `legaltech.complaint-voice.${draftId}`,
                    JSON.stringify(transcription),
                  );
                } catch {
                  setError("The original transcript could not be saved for review in this browser session.");
                }
              }}
              disabled={busy || uploading}
            />
            <div className="form-grid">
              <label>{copy("incidentDate")} <span className="optional">({copy("optional")})</span>
                <input name="incident_date" type="date" value={form.incident_date} onChange={update} />
              </label>
              {textField("incident_location", `${copy("location")} (${copy("optional")})`, { maxLength: 250 })}
            </div>
          </div>
        )}
        {step === 1 && (
          <div className="wizard-content">
            <div className="step-question-heading"><div><h2>{copy("parties")}</h2><p className="muted">{copy("partiesHelp")}</p></div><SpeakQuestion text={question} language={form.language} /></div>
            <small className="field-help">{copy("englishOnlyHelp")}</small>
            <div className="form-grid">
              {textField("complainant_name", copy("complainant"), { maxLength: 150, required: true })}
              {textField("complainant_phone", copy("phone"), { maxLength: 30, required: true })}
            </div>
            {textField("opposite_party_name", copy("oppositeParty"), { maxLength: 200, required: true })}
            {textField("opposite_party_address", `${copy("oppositeAddress")} (${copy("optional")})`, { maxLength: 500 })}
            <label>{copy("witnesses")}
              <select value={form.witnesses_exist === null ? "" : String(form.witnesses_exist)} onChange={(event) => updateForm({ witnesses_exist: event.target.value === "" ? null : event.target.value === "true", ...(event.target.value === "true" ? {} : { witness_details: "" }) })} required>
                <option value="">{copy("yesNo")}</option><option value="true">{copy("yes")}</option><option value="false">{copy("no")}</option>
              </select>
            </label>
            {form.witnesses_exist && <label>{copy("witnessDetails")}
              <textarea name="witness_details" value={form.witness_details} onChange={update} rows="3" maxLength="2000" placeholder={copy("witnessPlaceholder")} required />
            </label>}
          </div>
        )}
        {step === 2 && (
          <div className="wizard-content">
            <div className="step-question-heading"><div><h2>{copy("evidence")}</h2><p className="muted">{copy("evidenceHelp")}</p></div><SpeakQuestion text={question} language={form.language} /></div>
            <small className="field-help">{copy("englishOnlyHelp")}</small>
            <fieldset className="choice-group"><legend>{copy("evidenceTypes")}</legend>
              {EVIDENCE_TYPES.map(([value]) => <label className="checkbox-label" key={value}><input type="checkbox" checked={form.evidence_types.includes(value)} onChange={(event) => updateForm({ evidence_types: event.target.checked ? [...form.evidence_types, value] : form.evidence_types.filter((item) => item !== value) })} />{evidenceTypeLabel(form.language, value)}</label>)}
            </fieldset>
            <label>{copy("supportingDocs")}
              <select value={form.supporting_documents_exist === null ? "" : String(form.supporting_documents_exist)} onChange={(event) => updateForm({ supporting_documents_exist: event.target.value === "" ? null : event.target.value === "true" })} required>
                <option value="">{copy("yesNo")}</option><option value="true">{copy("yes")}</option><option value="false">{copy("no")}</option>
              </select>
            </label>
            {form.supporting_documents_exist && <div className="evidence-upload">
              <label className={`button button-outline button-small file-button${uploading ? " disabled" : ""}`}>{uploading ? copy("uploading") : copy("chooseFiles")}
                <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.mp4,.webm,.txt,application/pdf,image/jpeg,image/png,image/webp,video/mp4,video/webm,text/plain" onChange={uploadEvidence} disabled={uploading || !draftId} />
              </label>
              <small className="field-help">{copy("fileHelp")}</small>
              {evidence.length > 0 && <ul className="evidence-list">{evidence.map((file) => <li key={file.id}><span>{file.file_name} · {(file.file_size / 1024).toFixed(0)} KB</span><button type="button" className="button-link" disabled={uploading} onClick={() => void removeEvidence(file.id)}>{copy("remove")}</button></li>)}</ul>}
            </div>}
            <label>{copy("contacted")}
              <select value={form.contacted_opposite_party === null ? "" : String(form.contacted_opposite_party)} onChange={(event) => updateForm({ contacted_opposite_party: event.target.value === "" ? null : event.target.value === "true", ...(event.target.value === "true" ? {} : { opposite_party_response: "" }) })} required>
                <option value="">{copy("yesNo")}</option><option value="true">{copy("yes")}</option><option value="false">{copy("no")}</option>
              </select>
            </label>
            {form.contacted_opposite_party && <label>{copy("response")}
              <textarea name="opposite_party_response" value={form.opposite_party_response} onChange={update} rows="3" maxLength="4000" required />
            </label>}
          </div>
        )}
        {step === 3 && (
          <div className="wizard-content">
            <div className="step-question-heading"><div><h2>{copy("review")}</h2><p className="muted">{copy("reviewHelp")}</p></div><SpeakQuestion text={question} language={form.language} /></div>
            <small className="field-help">{copy("englishOnlyHelp")}</small>
            <section className="review-facts"><h3>{copy("providedInfo")}</h3>{displayedFacts.filter(([, value]) => value !== "").map(([label, value]) => <p key={label}><strong>{label}:</strong> {value}</p>)}</section>
            {form.voice_original_transcript && <section className="voice-result">
              <p><strong>Original voice transcript ({SUPPORTED_VOICE_LANGUAGES[form.voice_detected_language] || form.voice_detected_language}):</strong> {form.voice_original_transcript}</p>
              <p><strong>English translation used for the description:</strong> {form.voice_english_translation}</p>
            </section>}
            {reviewBusy && <Loading label={copy("reviewLoading")} />}
            {analysis ? <AnalysisPanel result={analysis} language={form.language} /> : <div className="review-start">
              {!reviewBusy && <Notice tone={error ? "warning" : "info"}>{error ? copy("reviewRetryNotice") : copy("noVerifiedSources")}</Notice>}
              <button type="button" className="button button-outline" onClick={() => { setReviewAttempted(false); void runReview(); }} disabled={reviewBusy}>{reviewBusy ? copy("reviewing") : copy("retryReview")}</button>
            </div>}
          </div>
        )}
        {step === 4 && (
          <div className="wizard-content">
            <div className="step-question-heading"><div><h2>{copy("generateSubmit")}</h2><p className="muted">{copy("finalHelp")}</p></div><SpeakQuestion text={question} language={form.language} /></div>
            <small className="field-help">{copy("englishOnlyHelp")}</small>
            <div className="submission-preview"><strong>{form.title}</strong><StatusBadge status="submitted" /><p>{form.description}</p>
              <ul className="final-details">{displayedFacts.slice(1).filter(([, value]) => value !== "").map(([label, value]) => <li key={label}><strong>{label}:</strong> {value}</li>)}</ul>
              {evidence.length > 0 && <div><strong>{copy("attachedDocuments")}</strong><ul>{evidence.map((file) => <li key={file.id}>{file.file_name}</li>)}</ul></div>}
            </div>
            {analysis && <AnalysisPanel result={analysis} language={form.language} />}
            <label className="checkbox-label confirmation-check"><input type="checkbox" name="information_confirmed" checked={form.information_confirmed} onChange={update} />{copy("confirmation")}</label>
            <div className="pdf-actions">
              <button type="button" className="button button-outline" onClick={() => void generatePdf()} disabled={pdfBusy || busy || !form.information_confirmed}>{pdfBusy ? copy("generatingPdf") : pdf ? copy("regeneratePdf") : copy("generatePdf")}</button>
              {pdf && <span className="field-help">{copy("generatedLabel")}: {pdf.file_name}</span>}
              {pdfUrl && <a className="button button-outline button-small" href={pdfUrl} download={pdf.file_name || "complaint.pdf"}>{copy("downloadPdf")}</a>}
            </div>
            {pdfUrl && <iframe className="pdf-preview" title="Generated complaint PDF preview" src={pdfUrl} />}
          </div>
        )}
        <div className="wizard-footer">
          <button type="button" className="button button-outline" onClick={() => void goToStep(step - 1)} disabled={step === 0 || busy || uploading || pdfBusy}>{copy("back")}</button>
          {step < 4
            ? <button type="button" className="button button-primary" onClick={() => void goToStep(step + 1)} disabled={busy || uploading || reviewBusy}>{copy("continue")} <span aria-hidden="true">→</span></button>
            : <button type="button" className="button button-primary" onClick={() => void submit()} disabled={busy || pdfBusy || !pdf || !form.information_confirmed}>{busy ? copy("submitting") : copy("submit")}</button>}
        </div>
      </section>
    </>
  );
}

function SpeakQuestion({ text, language }) {
  const [message, setMessage] = useState("");
  const [voicesVersion, setVoicesVersion] = useState(0);
  useEffect(() => {
    const synthesis = window.speechSynthesis;
    if (!synthesis) return undefined;
    const updateVoices = () => setVoicesVersion((version) => version + 1);
    synthesis.addEventListener?.("voiceschanged", updateVoices);
    updateVoices();
    return () => synthesis.removeEventListener?.("voiceschanged", updateVoices);
  }, []);
  const speak = () => {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      setMessage(complaintText(language, "speechPlaybackFailed"));
      return;
    }
    const speechLanguage = ({ en: "en-IN", hi: "hi-IN", kn: "kn-IN", ta: "ta-IN", te: "te-IN" })[language] || "en-IN";
    const availableVoices = window.speechSynthesis.getVoices();
    if (!availableVoices.length) {
      setMessage(complaintText(language, "speechVoicesLoading"));
      return;
    }
    const selectedVoice = availableVoices.find((voice) =>
      voice.lang.toLowerCase() === speechLanguage.toLowerCase(),
    ) || availableVoices.find((voice) =>
      voice.lang.toLowerCase().startsWith(`${language.toLowerCase()}-`),
    ) || availableVoices.find((voice) =>
      voice.lang.toLowerCase() === language.toLowerCase(),
    );
    if (!selectedVoice) {
      setMessage(complaintText(language, "speechVoiceMissing"));
      return;
    }
    const utterance = new window.SpeechSynthesisUtterance(text);
    utterance.lang = speechLanguage;
    utterance.voice = selectedVoice;
    utterance.onstart = () => setMessage("");
    utterance.onerror = () => setMessage(complaintText(language, "speechPlaybackFailed"));
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  };
  void voicesVersion;
  return <div className="speak-question"><button type="button" className="button button-outline button-small" onClick={speak}>{complaintText(language, "speakQuestion")}</button>{message && <small role="status">{message}</small>}</div>;
}

function AnalysisPanel({ result, language = "en" }) {
  const nlp = result.nlp_extraction;
  const analysis = result.analysis || {};
  return (
    <div className="analysis-panel">
      <Notice tone="info">{complaintText(language, "aiSuggestionsDisclaimer")}</Notice>
      {nlp && <section><h3>{complaintText(language, "nlpHeading")}</h3><NlpDetails extraction={nlp} language={language} /></section>}
      {!nlp?.possible_categories?.length && result.suggested_categories?.length > 0 && <div><strong>{complaintText(language, "suggestedCategories")}</strong><div className="tag-list">{result.suggested_categories.map((item) => <span className="tag" key={item}>{item}</span>)}</div></div>}
      {analysis.ai_extraction && <div className="ai-field-suggestions"><h3>{complaintText(language, "aiSuggestionsHeading")}</h3>
        {Object.entries(analysis.ai_extraction).map(([key, value]) => value !== null && value !== "" && <p key={key}><strong>{complaintText(language, key)}:</strong> {Array.isArray(value) ? value.join(", ") : String(value)}</p>)}
      </div>}
      {analysis.ai_extraction_status === "unavailable" && <Notice tone="warning">{complaintText(language, "aiExtractionUnavailable")} {analysis.ai_extraction_error || complaintText(language, "noAiSuggestions")}</Notice>}
      <div className="legal-review">
        <h3>{complaintText(language, "legalSummaryHeading")}{analysis.legal_ai_provider ? ` · ${analysis.legal_ai_provider === "groq" ? "Groq" : "Qwen"}` : ""}</h3>
        {analysis.legal_review ? <p>{analysis.legal_review}</p> : <p>{complaintText(language, "noLegalSummary")}</p>}
        <CitationDetails citations={analysis.legal_citations} />
        {analysis.legal_ai_status === "unavailable" && <Notice tone="warning">{complaintText(language, "legalLlmUnavailable")} {analysis.legal_ai_error || complaintText(language, "noSummaryReturned")}</Notice>}
      </div>
      <Notice tone="warning">Legal information only, not legal advice. Retrieved excerpts may be shown; they do not replace advice from a qualified lawyer.</Notice>
    </div>
  );
}

function NlpDetails({ extraction, language = "en" }) {
  return (
    <div className="nlp-details">
      <div><strong>{complaintText(language, "originalText")}</strong><p>{extraction.original_text || complaintText(language, "noOriginalText")}</p></div>
      <div><strong>{complaintText(language, "correctedText")}</strong><p>{extraction.corrected_text || complaintText(language, "noCorrectedText")}</p></div>
      {extraction.keywords?.length > 0 && <div><strong>{complaintText(language, "extractedKeywords")}</strong><div className="tag-list">{extraction.keywords.map((item) => <span className="tag" key={item}>{item}</span>)}</div></div>}
      {extraction.entities?.length > 0 && <div><strong>{complaintText(language, "extractedEntities")}</strong><div className="tag-list">{extraction.entities.map((item, index) => <span className="tag" key={`${item.text}-${index}`}>{item.text} · {item.label}</span>)}</div></div>}
      {extraction.possible_categories?.length > 0 && <div><strong>{complaintText(language, "suggestedCategories")}</strong><div className="tag-list">{extraction.possible_categories.map((item) => <span className="tag" key={item}>{item}</span>)}</div></div>}
      {!extraction.keywords?.length && !extraction.entities?.length && !extraction.possible_categories?.length && <p className="muted">{complaintText(language, "noNlpResults")}</p>}
    </div>
  );
}

function CaseDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const { session } = useAuth();
  const [caseItem, setCaseItem] = useState(null);
  const [updates, setUpdates] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [messages, setMessages] = useState([]);
  const [updatesError, setUpdatesError] = useState("");
  const [documentsError, setDocumentsError] = useState("");
  const [historyUnavailable, setHistoryUnavailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [chatError, setChatError] = useState("");
  const [status, setStatus] = useState("in_progress");
  const [statusMessage, setStatusMessage] = useState("");
  const [chatInput, setChatInput] = useState("");
  const [busy, setBusy] = useState("");
  const [actionError, setActionError] = useState("");
  const lawyer = session.user.role === "lawyer";
  const currentUserId = Number(session.user.id);
  const assigned = caseItem && (!lawyer || caseItem.assigned_lawyer_id === currentUserId);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    setUpdates([]);
    setDocuments([]);
    setMessages([]);
    setUpdatesError("");
    setDocumentsError("");
    setChatError("");
    setHistoryUnavailable(false);
    try {
      const response = await apiGet("/api/complaints");
      const found = (response.complaints || []).find((item) => String(item.id) === id);
      if (!found) {
        setError("This case was not found in the complaints available to your account.");
        setCaseItem(null);
        return;
      }
      setCaseItem(found);
      setStatus(found.status === "submitted" ? "under_review" : found.status);
      if (!lawyer || found.assigned_lawyer_id === currentUserId) {
        const results = await Promise.allSettled([
          apiGet(`/api/complaints/${id}/updates`),
          apiGet(`/api/complaints/${id}/documents`),
          apiGet(`/api/complaints/${id}/chat`),
        ]);
        if (results[0].status === "fulfilled") setUpdates(results[0].value.updates || []);
        if (results[1].status === "fulfilled") setDocuments(results[1].value.documents || []);
        if (results[2].status === "fulfilled") setMessages(results[2].value.messages || []);
        setUpdatesError(results[0].status === "rejected" ? results[0].reason.message : "");
        setDocumentsError(results[1].status === "rejected" ? results[1].reason.message : "");
        const historyResult = results[2];
        setHistoryUnavailable(historyResult.status === "rejected" && historyResult.reason.status === 405);
        setChatError(
          historyResult.status === "rejected" && historyResult.reason.status !== 405
            ? historyResult.reason.message
            : "",
        );
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [id, lawyer, currentUserId]);

  useEffect(() => { void load(); }, [load]);

  const accept = async () => {
    if (!caseItem || !window.confirm(`Accept “${caseItem.title}” as an assigned case?`)) return;
    setBusy("accept");
    setActionError("");
    try { await apiPost(`/api/complaints/${id}/accept`, {}); await load(); }
    catch (requestError) { setActionError(requestError.message); }
    finally { setBusy(""); }
  };
  const postUpdate = async (event) => {
    event.preventDefault();
    if (!statusMessage.trim()) return;
    setBusy("update");
    setActionError("");
    try {
      await apiPost(`/api/complaints/${id}/updates`, { status, message: statusMessage });
      setStatusMessage("");
      await load();
    } catch (requestError) { setActionError(requestError.message); }
    finally { setBusy(""); }
  };
  const sendMessage = async (event) => {
    event.preventDefault();
    if (!chatInput.trim()) return;
    const prompt = chatInput.trim();
    setBusy("chat");
    setChatError("");
    setMessages((current) => [...current, { role: "user", content: prompt }]);
    setChatInput("");
    try {
      const result = await apiPost(`/api/complaints/${id}/chat`, { message: prompt });
      setMessages((current) => [...current, {
        role: "assistant",
        content: result.answer,
        citations: result.citations || [],
        provider: result.provider,
      }]);
    } catch (requestError) {
      setChatError(requestError.message);
      setMessages((current) => current.filter((message, index) => !(index === current.length - 1 && message.role === "user" && message.content === prompt)));
      setChatInput(prompt);
    } finally { setBusy(""); }
  };
  const generateDossier = async () => {
    if (!window.confirm("Generate a PDF legal intake dossier for this case?")) return;
    setBusy("document");
    setActionError("");
    try {
      await apiPost(`/api/complaints/${id}/documents`, {});
      const result = await apiGet(`/api/complaints/${id}/documents`);
      setDocuments(result.documents || []);
    } catch (requestError) { setActionError(requestError.message); }
    finally { setBusy(""); }
  };
  const download = async (document) => {
    setBusy(`download-${document.id}`);
    setActionError("");
    try { await downloadFile(`/api/complaints/${id}/documents/${document.id}/download`, document.file_name || "legal-dossier.pdf"); }
    catch (requestError) { setActionError(requestError.message); }
    finally { setBusy(""); }
  };

  if (loading) return <Loading label="Loading case details…" />;
  if (error) return <><PageHeading eyebrow="Case workspace" title="Case unavailable" /><Notice tone="error">{error}</Notice><Link to="/cases">← Back to cases</Link></>;
  if (!caseItem) return null;
  return (
    <>
      <PageHeading eyebrow={`Case #${caseItem.id}`} title={caseItem.title} description={`Submitted ${formatDate(caseItem.created_at)} · ${caseItem.category || "Category not specified"}`}
        actions={<StatusBadge status={caseItem.status} />} />
      {actionError && <Notice tone="error">{actionError}</Notice>}
      {location.state?.submitted && <Notice tone="success">Your complaint was saved by the backend. Its case ID is {caseItem.id}.</Notice>}
      {lawyer && !assigned ? (
        <section className="panel case-section"><h2>Review this request</h2><p>{caseItem.description}</p><Notice tone="info">Case status, documents, and chat are available to the assigned lawyer. Accept the request to open its case workspace.</Notice><button className="button button-primary" onClick={accept} disabled={busy === "accept"}>{busy === "accept" ? "Accepting…" : "Accept case"}</button></section>
      ) : (
        <>
          <div className="case-layout">
            <div className="case-main-column">
              <section className="panel case-section"><PanelTitle icon="▤" title="Complaint details" /><p className="complaint-body">{caseItem.description}</p>
                {caseItem.extracted_data && <NlpDetails extraction={caseItem.extracted_data} />}
              </section>
              <section className="panel case-section"><PanelTitle icon="◷" title="Status history" />
                {updatesError && <Notice tone="error">{updatesError}</Notice>}
                {updates.length ? <ol className="timeline">{updates.map((item) => <li key={item.id}><span className="timeline-dot" /><div><div className="timeline-header"><StatusBadge status={item.status} /><time>{formatDate(item.created_at)}</time></div><p>{item.message}</p></div></li>)}</ol> : <p className="muted">No case updates have been recorded yet.</p>}
                {lawyer && <form className="status-form" onSubmit={postUpdate}><h3>Post a case update</h3><label>New status<select value={status} onChange={(event) => setStatus(event.target.value)}>{STATUS_OPTIONS.map((item) => <option key={item} value={item}>{statusLabel(item)}</option>)}</select></label><label>Update message<textarea rows="3" value={statusMessage} onChange={(event) => setStatusMessage(event.target.value)} maxLength="2000" required placeholder="Share a clear progress update with the client." /></label><button className="button button-primary button-small" disabled={busy === "update" || !statusMessage.trim()}>{busy === "update" ? "Saving…" : "Save update"}</button></form>}
              </section>
              <section className="panel case-section"><PanelTitle icon="✧" title="Case legal assistant" /><p className="muted">Groq answers first using relevant retrieval where applicable; local Qwen 2.5 3B is the fallback.</p>
                <div className="chat-messages" aria-live="polite">{messages.length ? messages.map((message, index) => <div className={`chat-message ${message.role}`} key={`${message.role}-${index}`}><strong>{message.role === "user" ? "You" : `AI legal assistant${message.provider ? ` · ${message.provider === "groq" ? "Groq" : "Qwen"}` : ""}`}</strong><p>{message.content}</p>{message.role === "assistant" && <CitationDetails citations={message.citations} />}</div>) : <p className="muted">No messages in this case chat yet.</p>}</div>
                {chatError && <Notice tone="error">{chatError}</Notice>}
                {historyUnavailable && <Notice tone="info">This backend version does not expose saved chat history. New messages still work for this case; rebuilding the backend enables loading prior messages.</Notice>}
                <form className="chat-form" onSubmit={sendMessage}><label className="sr-only" htmlFor="case-question">Your question</label><textarea id="case-question" value={chatInput} onChange={(event) => setChatInput(event.target.value)} maxLength="4000" rows="3" placeholder="Ask a case-related question…" /><button className="button button-primary" disabled={busy === "chat" || !chatInput.trim()}>{busy === "chat" ? "Thinking…" : "Send question"}</button></form>
              </section>
            </div>
            <aside className="case-side-column">
              <section className="panel case-section"><PanelTitle icon="▤" title="Documents" />
                {documentsError && <Notice tone="error">{documentsError}</Notice>}
                {documents.length ? documents.map((document) => <div className="document-row" key={document.id}><div><strong>{document.file_name}</strong><small>{document.document_type?.replaceAll("_", " ")}</small></div><button className="button button-outline button-xs" onClick={() => download(document)} disabled={busy === `download-${document.id}`}>{busy === `download-${document.id}` ? "Downloading…" : "Download"}</button></div>) : <p className="muted">No generated PDF dossier is available for this case.</p>}
                {lawyer && <button className="button button-primary button-small button-wide" onClick={generateDossier} disabled={busy === "document"}>{busy === "document" ? "Generating…" : "Generate PDF dossier"}</button>}
              </section>
            </aside>
          </div>
        </>
      )}
    </>
  );
}

function DocumentsPage() {
  const { session } = useAuth();
  const { complaints, loading, error } = useComplaints();
  const documentsResult = useGeneratedDocuments(complaints, !loading && !error, Number(session.user.id));
  const { documents, loading: docLoading, error: docError } = documentsResult;
  const [busyId, setBusyId] = useState(null);
  const [busyAction, setBusyAction] = useState("");
  const [actionError, setActionError] = useState("");

  const download = async (document) => {
    setBusyId(document.id);
    setBusyAction("download");
    setActionError("");
    try { await downloadFile(`/api/complaints/${document.complaint_id}/documents/${document.id}/download`, document.file_name || "legal-dossier.pdf"); }
    catch (requestError) { setActionError(requestError.message); }
    finally { setBusyId(null); setBusyAction(""); }
  };
  const remove = async (document) => {
    if (!window.confirm(`Delete "${document.file_name}"? This cannot be undone.`)) return;
    setBusyId(document.id);
    setBusyAction("delete");
    setActionError("");
    try {
      await apiDelete(`/api/complaints/${document.complaint_id}/documents/${document.id}`);
      documentsResult.setDocuments((current) => current.filter(
        (item) => item.id !== document.id
          || item.complaint_id !== document.complaint_id,
      ));
    } catch (requestError) {
      setActionError(requestError.message);
    }
    finally { setBusyId(null); setBusyAction(""); }
  };
  return (
    <>
      <PageHeading eyebrow="Case workspace" title="Documents" description="Generated PDF dossiers listed by the backend for cases available to your account." />
      {(error || docError || actionError) && <Notice tone="error">{actionError || error || docError}</Notice>}
      {loading || docLoading ? <Loading label="Loading case documents…" /> : documents.length ? <section className="panel list-panel">{documents.map((document) => <div className="document-row document-row-large" key={`${document.complaint_id}-${document.id}`}><div><strong>{document.file_name}</strong><small>{document.case_title} · {formatDate(document.created_at)}</small></div><div className="document-actions"><button className="button button-outline button-small" onClick={() => download(document)} disabled={busyId === document.id}>{busyId === document.id && busyAction === "download" ? "Downloading…" : "Download PDF"}</button><button className="button button-danger button-small" onClick={() => remove(document)} disabled={busyId === document.id} aria-label={`Delete ${document.file_name}`}>{busyId === document.id && busyAction === "delete" ? "Deleting…" : "Delete"}</button></div></div>)}</section> : <EmptyState title="No generated documents">A lawyer can generate a PDF dossier from an assigned case. The current backend does not provide a global upload/document library.</EmptyState>}
    </>
  );
}

function useGeneratedDocuments(complaints, enabled, userId) {
  const { session } = useAuth();
  const isLawyer = session.user.role === "lawyer";
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let current = true;
    const accessibleCases = complaints.filter(
      (item) => !isLawyer || item.assigned_lawyer_id === userId,
    );
    setLoading(true);
    setError("");
    Promise.allSettled(accessibleCases.map(async (item) => {
      const result = await apiGet(`/api/complaints/${item.id}/documents`);
      return (result.documents || []).map((document) => ({ ...document, case_title: item.title }));
    })).then((results) => {
      if (!current) return;
      setDocuments(results.flatMap((result) => result.status === "fulfilled" ? result.value : []));
      if (results.some((result) => result.status === "rejected")) {
        setError("Some case documents could not be loaded.");
      }
    }).finally(() => {
      if (current) {
        setLoading(false);
        setReady(true);
      }
    });
    return () => { current = false; };
  }, [complaints, enabled, isLawyer, userId]);

  return { documents, setDocuments, loading, error, ready };
}

function ControlIcon({ name }) {
  const paths = {
    microphone: <><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0M12 17v5m-4 0h8" /></>,
    attach: <path d="m21.4 11.1-8.5 8.5a5.5 5.5 0 0 1-7.8-7.8l9.2-9.2a3.7 3.7 0 0 1 5.2 5.2l-9.2 9.2a1.8 1.8 0 0 1-2.6-2.6l8.5-8.5" />,
    send: <><path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" /></>,
    speaker: <><path d="M11 5 6 9H2v6h4l5 4z" /><path d="M15.5 8.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13" /></>,
    stop: <rect x="5" y="5" width="14" height="14" rx="2" />,
  };
  return <svg aria-hidden="true" className="control-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

function AssistantPage() {
  const [messages, setMessages] = useState([]);
  const [prompt, setPrompt] = useState("");
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [readingFiles, setReadingFiles] = useState(false);
  const chatRef = useRef(null);
  const promptRef = useRef("");
  const streamControllerRef = useRef(null);
  const busyRef = useRef(false);
  useEffect(() => () => {
    streamControllerRef.current?.abort();
    window.speechSynthesis?.cancel();
  }, []);
  useEffect(() => {
    const chat = chatRef.current;
    if (chat) chat.scrollTop = chat.scrollHeight;
  }, [messages, busy]);

  const addFiles = async (event) => {
    const selected = Array.from(event.target.files || []);
    event.target.value = "";
    setError("");
    if (files.length + selected.length > 3) {
      setError("Attach no more than 3 text files.");
      return;
    }
    setReadingFiles(true);
    try {
      const additions = await Promise.all(selected.map(async (file) => {
        if (!/\.(txt|md)$/i.test(file.name) || file.size > 1024 * 1024) {
          throw new Error("Choose .txt or .md files no larger than 1 MB each.");
        }
        return {
          id: `${file.name}-${file.lastModified}-${Math.random()}`,
          name: file.name,
          size: file.size,
          text: await file.text(),
        };
      }));
      const next = [...files, ...additions];
      if (next.reduce((total, file) => total + file.text.length + file.name.length + 8, 0) > 12000) {
        setError("Attached text must total 12,000 characters or fewer.");
        return;
      }
      setFiles(next);
    } catch (fileError) {
      setError(fileError.message);
    } finally {
      setReadingFiles(false);
    }
  };

  const speakAnswer = (content) => {
    if (!window.speechSynthesis) {
      setError("Speech playback is not supported by this browser.");
      return;
    }
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(content));
  };

  const send = async (event) => {
    event.preventDefault();
    if (busyRef.current) return;
    const question = prompt.trim();
    if (!question) return;
    if (question.length > 4000) {
      setError("The backend accepts prompts up to 4,000 characters. Shorten the question before sending.");
      return;
    }
    const context = files.map((file) => `File: ${file.name}\n${file.text}`).join("\n\n");
    promptRef.current = "";
    setPrompt("");
    setError("");
    setFiles([]);
    const userId = `user-${Date.now()}-${Math.random()}`;
    const next = [...messages, { id: userId, role: "user", content: question }];
    const assistantId = `assistant-${Date.now()}-${Math.random()}`;
    setMessages([...next, {
      id: assistantId,
      role: "assistant",
      content: "",
      citations: [],
      streaming: true,
    }]);
    busyRef.current = true;
    setBusy(true);
    const history = [];
    let historyLength = 0;
    for (const message of next.slice(0, -1).slice(-4).reverse()) {
      const messageLength = message.content.length;
      if (messageLength > 4000 || historyLength + messageLength > 8000) continue;
      history.unshift(message);
      historyLength += messageLength;
    }
    const controller = new AbortController();
    streamControllerRef.current = controller;
    try {
      await apiPostStream(
        "/api/llm/ask/stream",
        { prompt: question, history, context },
        (eventName, data) => {
          if (eventName === "sources") {
            setMessages((current) => current.map((item) => item.id === assistantId
              ? { ...item, citations: data.citations || [] }
              : item));
          } else if (eventName === "delta") {
            setMessages((current) => current.map((item) => item.id === assistantId
              ? { ...item, content: item.content + data.text }
              : item));
          } else if (eventName === "reset") {
            setMessages((current) => current.map((item) => item.id === assistantId
              ? { ...item, content: data.text, citations: [], streaming: true }
              : item));
          } else if (eventName === "done") {
            setMessages((current) => current.map((item) => item.id === assistantId
              ? {
                  ...item,
                  citations: data.citations || [],
                  provider: data.provider,
                  streaming: false,
                }
              : item));
          }
        },
        controller.signal,
      );
    } catch (requestError) {
      if (controller.signal.aborted) return;
      setError(requestError.message);
      setMessages((current) => current.filter(
        (item) => item.id !== assistantId && item.id !== userId,
      ));
      promptRef.current = question;
      setPrompt(question);
      setFiles(files);
    } finally {
      busyRef.current = false;
      streamControllerRef.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };
  return (
    <>
      <PageHeading eyebrow="Legal information" title="AI legal assistant" description="Groq answers first using relevant legal retrieval where applicable; local Qwen 2.5 3B is the fallback." />
      <section className="panel assistant-panel">
        <Notice tone="info">Attached documents are user-provided facts, not legal authority. Avoid sharing unnecessary sensitive personal information.</Notice>
        <div ref={chatRef} className="assistant-chat" aria-live="polite" aria-busy={busy}>{messages.length ? messages.map((message, index) => <div className={`chat-message ${message.role}`} key={message.id || `${message.role}-${index}`}><strong>{message.role === "user" ? "You" : `AI legal assistant${message.provider ? ` · ${message.provider === "groq" ? "Groq" : "Qwen"}` : ""}`}</strong><p>{message.content || (message.streaming ? "Preparing an answer…" : "")}</p>{message.role === "assistant" && <><CitationDetails citations={message.citations} />{!message.streaming && message.content && <button className="button button-outline button-small answer-speak" type="button" onClick={() => speakAnswer(message.content)}><ControlIcon name="speaker" /> Listen to answer</button>}</>}</div>) : <EmptyState title="What would you like to understand?">Ask a question. Relevant legal excerpts may be provided to the assistant.</EmptyState>}
          {busy && <div className="chat-message assistant chat-loading" role="status"><span className="loading-dot" aria-hidden="true" />Preparing an answer…</div>}
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        {readingFiles && <p className="assistant-feedback" role="status"><span className="loading-dot" />Reading attached text file…</p>}
        {files.length > 0 && <ul className="assistant-file-list" aria-label="Attached text files">{files.map((file) => <li key={file.id}><span><ControlIcon name="attach" /><span><strong>{file.name} · {Math.ceil(file.size / 1024)} KB</strong><small>{file.text.slice(0, 140)}{file.text.length > 140 ? "…" : ""}</small></span></span><button className="button button-outline button-small" type="button" onClick={() => setFiles((current) => current.filter((item) => item.id !== file.id))} aria-label={`Remove ${file.name}`}>Remove</button></li>)}</ul>}
        <form className="chat-form assistant-chat-form" onSubmit={send}>
          <label className="sr-only" htmlFor="assistant-prompt">Ask a legal question</label>
          <textarea id="assistant-prompt" rows="3" maxLength="4000" value={prompt} onChange={(event) => { promptRef.current = event.target.value; setPrompt(event.target.value); }} placeholder="Type a legal question…" />
          <div className="assistant-controls">
            <label className="button button-outline assistant-control" htmlFor="assistant-files"><ControlIcon name="attach" />Attach text files</label>
            <input id="assistant-files" className="sr-only" type="file" accept=".txt,.md,text/plain,text/markdown" multiple onChange={addFiles} disabled={busy} />
            <VoiceInput
              compact
              disabled={busy || readingFiles}
              onTranscript={(transcription) => {
                try {
                  const nextPrompt = assistantVoicePrompt(
                    promptRef.current,
                    transcription,
                  );
                  promptRef.current = nextPrompt;
                  setPrompt(nextPrompt);
                  setError("");
                } catch (promptError) {
                  setError(promptError.message);
                  throw promptError;
                }
              }}
            />
            <button className="button button-primary assistant-control" disabled={busy || readingFiles || !prompt.trim()}><ControlIcon name="send" />{busy ? "Generating…" : "Send question"}</button>
          </div>
        </form>
        <p className="assistant-hint">English only · .txt/.md files up to 1 MB each · up to 3 files · 12,000 characters total</p>
      </section>
    </>
  );
}

function KnowledgePage() {
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState("");
  const research = async (event) => {
    event.preventDefault();
    if (busyRef.current) return;
    const prompt = question.trim();
    if (!prompt) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const response = { answer: "", citations: [], provider: "" };
      setResult(response);
      await apiPostStream(
        "/api/llm/ask/stream",
        { prompt },
        (eventName, data) => {
          if (eventName === "sources") {
            setResult((current) => ({ ...current, citations: data.citations || [] }));
          } else if (eventName === "delta") {
            setResult((current) => ({ ...current, answer: current.answer + data.text }));
          } else if (eventName === "reset") {
            setResult({ answer: data.text, citations: [], provider: "" });
          } else if (eventName === "done") {
            setResult((current) => ({
              ...current,
              citations: data.citations || [],
              provider: data.provider || "",
            }));
          }
        },
      );
    } catch (requestError) {
      setResult(null);
      setError(requestError.message);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  return (
    <>
      <PageHeading eyebrow="Legal information" title="AI legal information" description="Groq is the primary model; local Qwen 2.5 3B is the fallback. Relevant legal retrieval is used where applicable." />
      <section className="panel research-panel">
        <form className="research-form" onSubmit={research}>
          <label htmlFor="legal-research-question">What would you like to ask?</label>
          <textarea id="legal-research-question" rows="3" maxLength="4000" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="For example: What does the Consumer Protection Act say about filing a complaint?" />
          <button className="button button-primary" disabled={busy || !question.trim()}><ControlIcon name="send" />{busy ? "Generating…" : "Ask question"}</button>
        </form>
        {busy && <p className="assistant-feedback" role="status"><span className="loading-dot" />Generating an answer…</p>}
        {error && <Notice tone="error">{error}</Notice>}
        {result && <article className="research-answer"><h2>AI answer{result.provider ? ` · ${result.provider === "groq" ? "Groq" : "Qwen"}` : ""}</h2><p>{result.answer}</p><CitationDetails citations={result.citations} /></article>}
      </section>
      <h2 className="source-heading">AI providers</h2>
      <div className="resource-grid">{AI_PROVIDERS.map((source) => <article className="panel resource-card" key={source.name}><span className="resource-icon" aria-hidden="true">⚖</span><h2>{source.name}</h2><p>{source.name.startsWith("Groq") ? "Primary provider for answers, with relevant retrieval context when applicable." : "Local model for complaint-field extraction and AI fallback."}</p></article>)}</div>
    </>
  );
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

function statusLabel(status) {
  return ({
    submitted: "Submitted",
    under_review: "Under review",
    assigned: "Assigned",
    in_progress: "In progress",
    resolved: "Resolved",
    rejected: "Rejected",
    closed: "Closed",
  })[status] || status;
}

function complaintStatusLabel(status, language) {
  const statusKeys = {
    submitted: "statusSubmitted",
    under_review: "statusUnderReview",
    assigned: "statusAssigned",
    in_progress: "statusInProgress",
    resolved: "statusResolved",
    rejected: "statusRejected",
    closed: "statusClosed",
  };
  const key = statusKeys[status];
  return key ? complaintText(language, key) : statusLabel(status);
}

export default App;
