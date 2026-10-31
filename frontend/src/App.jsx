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
import { createPortal } from "react-dom";
import {
  apiGet,
  apiGetBlob,
  apiPost,
  apiPut,
  apiPostStream,
  apiUpload,
  apiDelete,
  clearSession,
  downloadFile,
  readSession,
  saveSession,
} from "./api.js";
import {
  I18nProvider,
  LanguageSelect,
  useI18n,
} from "./I18nProvider.jsx";
import {
  authInterfaceLanguage,
  DISPLAY_LANGUAGES,
  shouldShowLanguageSelector,
  supportsDisplayLanguage,
  translate,
} from "./i18n.js";
import {
  complaintText,
  complaintCategoryLabel,
  COMPLAINT_CATEGORIES,
  evidenceTypeLabel,
  EVIDENCE_TYPES,
  INITIAL_COMPLAINT_FORM,
  validateEvidenceFiles,
  validateComplaintStep,
} from "./complaint_workflow.js";
import { parseAnswerMarkdown, parseInlineAnswer } from "./answer_markdown.js";
import legalGuidanceIllustration from "./legal-guidance.svg";

const AuthContext = createContext(null);

const STATUS_OPTIONS = [
  "under_review",
  "assigned",
  "in_progress",
  "resolved",
  "rejected",
  "closed",
];

const LEGAL_INTELLIGENCE_REPOSITORIES = [
  {
    name: "Statutory Law & Regulatory Index",
    description: "Verified statutory legal frameworks, consumer protection codes and regulatory acts.",
    icon: "⚖",
  },
  {
    name: "Precedents & Case Law Archive",
    description: "Appellate judgements, judicial standards and case law interpretations.",
    icon: "▤",
  },
  {
    name: "Intake Classification & Entity Recognition",
    description: "Automated legal entity extraction, keyword indexing and matter categorization.",
    icon: "✧",
  },
];

function resizeComposer(textarea) {
  if (!textarea) return;
  const maxHeight = 250;
  textarea.style.height = "auto";
  textarea.style.height = `${Math.min(textarea.scrollHeight, maxHeight)}px`;
  textarea.style.overflowY = textarea.scrollHeight > maxHeight ? "auto" : "hidden";
}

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

  const updateUser = useCallback((patch) => {
    setSession((prev) => {
      if (!prev) return prev;
      const nextSession = { ...prev, user: { ...prev.user, ...patch } };
      saveSession(nextSession);
      return nextSession;
    });
  }, []);

  const value = useMemo(
    () => ({ session, login, logout, updateUser }),
    [session, login, logout, updateUser],
  );
  return (
    <AuthContext.Provider value={value}>
      <I18nProvider session={session} updateUser={updateUser}>
        {children}
      </I18nProvider>
    </AuthContext.Provider>
  );
}

function useAuth() {
  return useContext(AuthContext);
}

export function UserAvatar({ user, size = "medium", className = "" }) {
  const name = user?.display_name || user?.full_name || "User";
  const initial = name.trim().charAt(0)?.toUpperCase() || "U";
  if (user?.profile_picture) {
    return (
      <img
        src={user.profile_picture}
        alt={name}
        className={`avatar avatar-${size} avatar-img ${className}`}
      />
    );
  }
  return (
    <span className={`avatar avatar-${size} ${className}`} aria-hidden="true">
      {initial}
    </span>
  );
}


export function ControlIcon({ name, className = "" }) {
  const paths = {
    attach: (
      <path d="m21.4 11.1-8.5 8.5a5.5 5.5 0 0 1-7.8-7.8l9.2-9.2a3.7 3.7 0 0 1 5.2 5.2l-9.2 9.2a1.8 1.8 0 0 1-2.6-2.6l8.5-8.5" />
    ),
    send: (
      <>
        <path d="m22 2-7 20-4-9-9-4Z" />
        <path d="M22 2 11 13" />
      </>
    ),
    download: (
      <>
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" y1="15" x2="12" y2="3" />
      </>
    ),
    upload: (
      <>
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="17 8 12 3 7 8" />
        <line x1="12" y1="3" x2="12" y2="15" />
      </>
    ),
    mic: (
      <>
        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
        <line x1="12" y1="19" x2="12" y2="22" />
      </>
    ),
    trash: (
      <>
        <polyline points="3 6 5 6 21 6" />
        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
        <line x1="10" y1="11" x2="10" y2="17" />
        <line x1="14" y1="11" x2="14" y2="17" />
      </>
    ),
    remove: (
      <>
        <line x1="18" y1="6" x2="6" y2="18" />
        <line x1="6" y1="6" x2="18" y2="18" />
      </>
    ),
  };
  return (
    <svg
      aria-hidden="true"
      className={`control-icon ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name] || paths.attach}
    </svg>
  );
}

export function VoiceInputButton({ onTranscript, disabled = false, title = "Voice input" }) {
  const { language } = useI18n();
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef(null);

  const toggle = () => {
    if (disabled) return;
    const SpeechRecognition =
      typeof window !== "undefined" &&
      (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!SpeechRecognition) {
      alert("Voice input is not supported in this browser. Please use Chrome or Edge.");
      return;
    }
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      setListening(false);
      return;
    }
    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = {
        en: "en-IN",
        hi: "hi-IN",
        kn: "kn-IN",
        te: "te-IN",
        ta: "ta-IN",
      }[language] || "en-IN";
      recognition.onresult = (event) => {
        const text = event.results[0]?.[0]?.transcript;
        if (text && onTranscript) {
          onTranscript(text);
        }
      };
      recognition.onerror = () => setListening(false);
      recognition.onend = () => setListening(false);
      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  return (
    <button
      type="button"
      className={`icon-action-btn voice-btn ${listening ? "is-listening" : ""}`}
      onClick={toggle}
      disabled={disabled}
      title={listening ? "Listening… click to finish" : title}
      aria-label={listening ? "Stop voice recording" : title}
    >
      <ControlIcon name="mic" />
    </button>
  );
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
            <Route path="/requests" element={<RequireRole role="lawyer"><AdvocateRequestsPage /></RequireRole>} />
            <Route path="/complaints/new" element={<RequireRole role="customer"><NewComplaintPage /></RequireRole>} />
            <Route path="/cases" element={<CasesPage />} />
            <Route path="/cases/:id" element={<CaseDetailPage />} />
            <Route path="/documents" element={<DocumentsPage />} />
            <Route path="/assistant" element={<AssistantPage />} />
            <Route path="/ai-assistant" element={<AssistantPage />} />
            <Route path="/knowledge" element={<RequireRole role="customer"><KnowledgePage /></RequireRole>} />
            <Route path="/knowledge-base" element={<RequireRole role="customer"><KnowledgePage /></RequireRole>} />
            <Route path="/knowledgebase" element={<RequireRole role="customer"><KnowledgePage /></RequireRole>} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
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
  const { language } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const registering = mode === "register";
  const [role, setRole] = useState("customer");
  const pageLanguage = authInterfaceLanguage(language, { registering, role });
  const pageT = (key) => translate(pageLanguage, key);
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
        // Backend register endpoint uses role "lawyer" or "customer"
        const endpoint = role === "lawyer" ? "lawyer" : "customer";
        const result = await apiPost(`/api/auth/register/${endpoint}`, form);
        setSuccess(result.message || "Registration completed. Please log in to access your portal.");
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
          <span className="brand-mark" aria-hidden="true">⚖</span>
          <span>
            <strong>Legal Tech</strong>
            <small>Enterprise Legal Platform</small>
          </span>
        </Link>
        <div className="auth-art-copy">
          <h1>A dignified, official way forward.</h1>
          <p>
            Experience a secure, enterprise-grade environment for complaint registration,
            intake review, advocate collaboration and verified case updates.
          </p>
          <div className="auth-scales" aria-hidden="true">⚖</div>
        </div>
        <p className="auth-disclaimer">
          Legal Tech provides official legal information and structured case-management tools, not a substitute for advice from a qualified advocate.
        </p>
      </section>

      <section className="auth-panel">
        <div className="auth-form-wrap">
          <div className="auth-portal-tag">
            {registering ? pageT("register") : pageT("signIn")}
          </div>
          {shouldShowLanguageSelector({ registering, role }) && (
            <label className="field-group auth-language-field">
              <span>{pageT("displayLanguage")}</span>
              <LanguageSelect id="auth-display-language" />
            </label>
          )}
          <span className="eyebrow">{registering ? pageT("createAccount") : pageT("welcomeBack")}</span>
          <h2>{pageT(registering ? "authJoinTitle" : "authSignInTitle")}</h2>
          <p className="muted">
            {registering
              ? pageT("authRegisterDescription")
              : pageT("authLoginDescription")}
          </p>

          {location.state?.expired && (
            <Notice tone="warning">{pageT("sessionExpired")}</Notice>
          )}
          {error && <Notice tone="error">{error}</Notice>}
          {success && (
            <Notice tone="success">
              {success} <Link to="/login">Log in</Link>
            </Notice>
          )}

          <form className="stack-form" onSubmit={submit}>
            {registering && (
              <>
                <label>
                  {pageT("portalType")}
                  <select
                    value={role}
                    onChange={(event) => setRole(event.target.value)}
                    className="auth-select"
                  >
                    <option value="customer">{pageT("userPortal")} (Client / Customer)</option>
                    <option value="lawyer">{pageT("advocatePortal")} (Legal Advocate)</option>
                  </select>
                </label>
                <label>
                  {pageT("fullName")}
                  <input
                    name="full_name"
                    value={form.full_name}
                    onChange={update}
                    autoComplete="name"
                    maxLength="150"
                    placeholder="e.g. Eleanor Vance"
                    required
                  />
                </label>
                <label>
                  {pageT("phoneField")} <span className="optional">({pageT("optionalField")})</span>
                  <input
                    name="phone"
                    value={form.phone}
                    onChange={update}
                    autoComplete="tel"
                    maxLength="30"
                    placeholder="+91 98765 43210"
                  />
                </label>
              </>
            )}
            <label>
              {pageT("emailAddress")}
              <input
                name="email"
                type="email"
                value={form.email}
                onChange={update}
                autoComplete="email"
                maxLength="255"
                placeholder="name@organization.com"
                required
              />
            </label>
            <label>
              {pageT("passwordLabel")}
              <input
                name="password"
                type="password"
                value={form.password}
                onChange={update}
                autoComplete={registering ? "new-password" : "current-password"}
                minLength={registering ? 8 : undefined}
                maxLength="128"
                placeholder="••••••••••••"
                required
              />
            </label>
            <button
              className="button button-primary button-wide auth-submit-btn"
              disabled={busy || Boolean(success)}
            >
              {busy ? pageT("processingRequest") : registering ? pageT("createAccountAction") : pageT("signInPortalAction")}
            </button>
          </form>

          <p className="auth-switch">
            {registering ? pageT("alreadyAccount") : pageT("newToPlatform")}{" "}
            <Link to={registering ? "/login" : "/register"}>
              {pageT(registering ? "signInAction" : "createAccountLink")}
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}

function AppShell() {
  const { session, logout } = useAuth();
  const { t } = useI18n();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const lawyer = session.user.role === "lawyer";
  const assistantRoute = ["/assistant", "/ai-assistant"].includes(location.pathname);

  const rawName = session.user.display_name || session.user.full_name || (lawyer ? "Advocate" : "User");
  const profileName = lawyer
    ? (rawName.toLowerCase().startsWith("advocate") ? rawName : `Advocate ${rawName}`)
    : rawName;

  const navItems = lawyer
    ? [
        [t("dashboard"), "/dashboard", "⌂"],
        [t("requests"), "/requests", "✉"],
        [t("assignedCases"), "/cases", "▱"],
        [t("caseDossiers"), "/documents", "▤"],
        [t("assistantNav"), "/assistant", "✧"],
      ]
    : [
        [t("dashboard"), "/dashboard", "⌂"],
        [t("fileComplaint"), "/complaints/new", "＋"],
        [t("myCases"), "/cases", "▱"],
        [t("assistantNav"), "/assistant", "✧"],
        [t("knowledgeBase"), "/knowledge", "▧"],
        [t("documents"), "/documents", "▤"],
      ];

  const closeMobile = () => setMobileMenuOpen(false);

  return (
    <div className={`app-shell ${lawyer ? "shell-advocate" : "shell-user"}`}>
      {mobileMenuOpen && (
        <div
          className="sidebar-backdrop"
          onClick={closeMobile}
          aria-hidden="true"
        />
      )}

      <aside className={`sidebar ${mobileMenuOpen ? "mobile-open" : ""}`}>
        <div className="sidebar-brand-block">
          <Link className="brand" to="/dashboard" onClick={closeMobile}>
            <span className="brand-mark" aria-hidden="true">⚖</span>
            <div className="brand-copy">
              <strong>Legal Tech</strong>
              <span className={`portal-identity-tag ${lawyer ? "is-advocate" : "is-user"}`}>
                {lawyer ? t("advocatePortal") : t("userPortal")}
              </span>
            </div>
          </Link>
        </div>

        <nav className="side-nav" aria-label={t("toggleNavigation")}>
          {navItems.map(([label, href, icon]) => (
            <NavLink
              key={href}
              to={href}
              end={href === "/dashboard"}
              className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
              onClick={closeMobile}
            >
              <span className="nav-icon" aria-hidden="true">{icon}</span>
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-promo">
          <span className="eyebrow">{lawyer ? t("advocatePortal") : t("userPortal")}</span>
          <strong>{lawyer ? "Review. Advise. Resolve." : "Guidance & Protection"}</strong>
          <p>
            {lawyer
              ? "Assigned matters, intake dossiers and client communications."
              : t("customerSidebarPromo")}
          </p>
          <div className="promo-mark" aria-hidden="true">⚖</div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button
            className="mobile-hamburger-btn"
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={t("toggleNavigation")}
          >
            <span />
            <span />
            <span />
          </button>

          <div className="topbar-welcome" aria-label="Welcome greeting">
            <span className="welcome-prefix">{t("welcomeBack")},</span>{" "}
            <strong className="welcome-name">{profileName}</strong>
          </div>

          <div className="topbar-right">
            <span className={`topbar-portal-pill ${lawyer ? "pill-advocate" : "pill-user"}`}>
              {lawyer ? t("advocatePortal") : t("userPortal")}
            </span>

            <div className="topbar-profile-area">
              <Link
                to="/notifications"
                className="profile-action-btn"
                title={t("notifications")}
                aria-label={t("viewNotifications")}
              >
                <span aria-hidden="true">🔔</span>
              </Link>
              <Link
                to="/settings"
                className="profile-action-btn"
                title={t("portalSettings")}
                aria-label={t("portalSettings")}
              >
                <span aria-hidden="true">⚙</span>
              </Link>
              <div className="profile-identity">
                <Link to="/settings" className="avatar-link" title={t("accountSettings")}>
                  <UserAvatar user={session.user} size="medium" />
                </Link>
                <Link to="/settings" className="user-greeting" title={t("accountSettings")}>
                  {profileName}
                </Link>
              </div>
              <button
                type="button"
                className="button-signout"
                onClick={logout}
                title={t("signOut")}
              >
                {t("signOut")}
              </button>
            </div>
          </div>
        </header>

        <div className={`page-content${assistantRoute ? " page-content-assistant" : ""}`}>
          <Outlet />
        </div>
      </main>
    </div>
  );
}

function PageHeading({ eyebrow, title, description, actions }) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="heading-actions">{actions}</div>}
    </div>
  );
}

export function sanitizeAdvocateTerms(str) {
  if (typeof str !== "string") return str;
  return str
    .replace(/\bLawyers\b/g, "Advocates")
    .replace(/\blawyers\b/g, "advocates")
    .replace(/\bLawyer\b/g, "Advocate")
    .replace(/\blawyer\b/g, "advocate");
}

function Notice({ tone = "info", children }) {
  const content = typeof children === "string" ? sanitizeAdvocateTerms(children) : children;
  return (
    <div className={`notice notice-${tone}`} role={tone === "error" ? "alert" : "status"}>
      <span className="notice-icon" aria-hidden="true">
        {tone === "error" ? "⚠" : tone === "success" ? "✓" : tone === "warning" ? "!" : "ℹ"}
      </span>
      <div className="notice-body">{content}</div>
    </div>
  );
}

function CorrectionSuggestions({ analysis, t, onApply }) {
  const corrections = analysis?.corrections || [];
  if (!corrections.length) return null;
  const canApply = corrections.every((item) => item.auto_applicable === true);
  return (
    <aside className="nlp-correction-panel" aria-live="polite">
      <strong>{t("nlpSuggestions")}</strong>
      <ul>
        {corrections.map((item, index) => (
          <li key={`${item.original}-${index}`}>
            <del>{item.original}</del>
            <span aria-hidden="true"> → </span>
            <ins>{item.suggested}</ins>
            <small>{Math.round(item.confidence * 100)}%</small>
          </li>
        ))}
      </ul>
      <p>{t("originalPreserved")}</p>
      {canApply && onApply && (
        <button className="button button-outline button-small" type="button" onClick={onApply}>
          {t("applySafeCorrections")}
        </button>
      )}
    </aside>
  );
}

function CitationDetails({ citations = [] }) {
  if (!citations.length) return null;
  return (
    <details className="citation-details">
      <summary>Retrieved Legal Authorities & References ({citations.length})</summary>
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

function MarkdownAnswer({ text = "" }) {
  const blocks = parseAnswerMarkdown(text);
  const renderInline = (value, keyPrefix) => (
    parseInlineAnswer(value).map((token, index) => {
      const key = `${keyPrefix}-${index}`;
      if (token.type === "strong") return <strong key={key}>{token.text}</strong>;
      if (token.type === "emphasis") return <em key={key}>{token.text}</em>;
      if (token.type === "code") return <code key={key}>{token.text}</code>;
      return <span key={key}>{token.text}</span>;
    })
  );

  return (
    <div className="formatted-answer">
      {blocks.map((block, index) => {
        const key = `answer-block-${index}`;
        if (block.type === "heading") {
          const Heading = `h${block.level + 1}`;
          return <Heading key={key}>{renderInline(block.text, key)}</Heading>;
        }
        if (block.type === "paragraph") {
          return (
            <p key={key}>
              {block.lines.map((line, lineIndex) => (
                <React.Fragment key={`${key}-${lineIndex}`}>
                  {lineIndex > 0 && <br />}
                  {renderInline(line, `${key}-${lineIndex}`)}
                </React.Fragment>
              ))}
            </p>
          );
        }
        const List = block.type === "ordered-list" ? "ol" : "ul";
        return (
          <List key={key}>
            {block.items.map((item, itemIndex) => (
              <li key={`${key}-${itemIndex}`}>{renderInline(item, `${key}-${itemIndex}`)}</li>
            ))}
          </List>
        );
      })}
    </div>
  );
}

function Loading({ label = "Loading data…" }) {
  return (
    <div className="loading-state">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

function EmptyState({ title, children, action }) {
  return (
    <div className="empty-state">
      <span className="empty-icon" aria-hidden="true">⚖</span>
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}

function StatusBadge({ status }) {
  const { t } = useI18n();
  const keys = {
    submitted: "submittedStatus",
    under_review: "underReviewStatus",
    assigned: "assignedStatus",
    in_progress: "inProgressStatus",
    resolved: "resolvedStatus",
    rejected: "rejectedStatus",
    closed: "closedStatus",
  };
  return (
    <span className={`status-badge status-${status || "unknown"}`}>
      <span className="status-dot" aria-hidden="true" />
      {keys[status] ? t(keys[status]) : status || t("unknownStatus")}
    </span>
  );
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

function useNotifications() {
  const { session } = useAuth();
  const { complaints } = useComplaints();
  const userId = session?.user?.id;
  const storageKey = `legaltech_read_notifs_${userId}`;
  const [readIds, setReadIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(storageKey) || "[]");
    } catch {
      return [];
    }
  });

  const lawyer = session?.user?.role === "lawyer";
  const numUserId = Number(userId);

  const notifications = useMemo(() => {
    if (!complaints?.length) return [];
    const list = [];
    complaints.forEach((item) => {
      if (lawyer) {
        if (["submitted", "under_review"].includes(item.status) && !item.assigned_lawyer_id) {
          list.push({
            id: `req-${item.id}`,
            category: "Intake Review",
            title: `New Case Request: #${item.id} “${item.title}”`,
            message: `Client submitted a complaint in category ${item.category || "General Law"}. Awaiting advocate review.`,
            timestamp: item.created_at,
            tone: "warning",
            link: `/cases/${item.id}`,
            caseId: item.id,
          });
        } else if (item.assigned_lawyer_id === numUserId) {
          list.push({
            id: `assigned-${item.id}-${item.status}`,
            category: "Active Matter",
            title: `Assigned Case #${item.id}: ${statusLabel(item.status)}`,
            message: `Matter “${item.title}” is currently ${statusLabel(item.status)}.`,
            timestamp: item.updated_at || item.created_at,
            tone: item.status === "resolved" ? "success" : "info",
            link: `/cases/${item.id}`,
            caseId: item.id,
          });
        }
      } else {
        if (item.assigned_lawyer_id) {
          list.push({
            id: `adv-assigned-${item.id}`,
            category: "Advocate Representation",
            title: `Advocate Assigned: Case #${item.id}`,
            message: `A verified legal advocate has accepted representation for “${item.title}”.`,
            timestamp: item.updated_at || item.created_at,
            tone: "success",
            link: `/cases/${item.id}`,
            caseId: item.id,
          });
        }
        list.push({
          id: `status-${item.id}-${item.status}`,
          category: "Matter Milestone",
          title: `Case #${item.id}: ${statusLabel(item.status)}`,
          message: `Official progress for “${item.title}” is ${statusLabel(item.status)}.`,
          timestamp: item.updated_at || item.created_at,
          tone: item.status === "resolved" ? "success" : "info",
          link: `/cases/${item.id}`,
          caseId: item.id,
        });
      }
    });

    return list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [complaints, lawyer, numUserId]);

  const markAllRead = useCallback(() => {
    const allIds = notifications.map((n) => n.id);
    setReadIds(allIds);
    try {
      localStorage.setItem(storageKey, JSON.stringify(allIds));
    } catch {
      // storage quota
    }
  }, [notifications, storageKey]);

  const markRead = useCallback((id) => {
    setReadIds((prev) => {
      const next = Array.from(new Set([...prev, id]));
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // storage quota
      }
      return next;
    });
  }, [storageKey]);

  const unreadCount = useMemo(() => {
    return notifications.filter((n) => !readIds.includes(n.id)).length;
  }, [notifications, readIds]);

  return { notifications, unreadCount, readIds, markAllRead, markRead };
}

function DashboardPage() {
  const { session } = useAuth();
  const { t } = useI18n();
  const lawyer = session.user.role === "lawyer";
  const { complaints, loading, error } = useComplaints();
  const userId = Number(session.user.id);
  const generatedDocuments = useGeneratedDocuments(
    complaints,
    lawyer && !loading && !error,
    userId,
  );

  const incoming = complaints.filter(
    (item) => ["submitted", "under_review"].includes(item.status) && !item.assigned_lawyer_id,
  );
  const assigned = complaints.filter((item) => item.assigned_lawyer_id === userId);
  const active = complaints.filter((item) =>
    ["assigned", "in_progress", "under_review"].includes(item.status),
  );
  const resolved = complaints.filter((item) => item.status === "resolved");
  const waiting = complaints.filter((item) => ["submitted", "under_review"].includes(item.status));

  return (
    <div className="dashboard-container">
      {lawyer ? (
        <section className="portal-hero-banner portal-hero-advocate">
          <div className="portal-hero-content">
            <div className="portal-tag-prominent">
              <span className="tag-icon" aria-hidden="true">⚖</span>
              <span>{t("advocatePortal")}</span>
            </div>
            <h1 className="portal-title-mandatory">{t("advocatePortal")}</h1>
            <p className="portal-hero-desc">
              Manage client matters, review intake dossiers, post verified status updates,
              and prepare case dossiers.
            </p>
            <div className="portal-hero-actions">
              <Link className="button button-primary" to="/requests">
                {t("requests")} ({incoming.length}) <span aria-hidden="true">→</span>
              </Link>
              <Link className="button button-outline" to="/cases">
                {t("assignedCases")} ({assigned.length})
              </Link>
              <Link className="button button-outline" to="/documents">
                {t("caseDossiers")}
              </Link>
            </div>
          </div>
          <div className="portal-hero-graphic" aria-hidden="true">
            <div className="graphic-seal">⚖</div>
            <div className="graphic-badge">ADVOCATE CONSOLE</div>
          </div>
        </section>
      ) : (
        <section className="portal-hero-banner portal-hero-user">
          <div className="portal-hero-content">
            <div className="portal-tag-prominent">
              <span className="tag-icon" aria-hidden="true">⚖</span>
              <span>{t("userPortal")}</span>
            </div>
            <h1 className="portal-title-mandatory">{t("userPortal")}</h1>
            <p className="portal-hero-desc">{t("dashboardIntro")}</p>
            <div className="portal-hero-actions">
              <Link className="button button-primary" to="/complaints/new">
                ＋ {t("fileComplaint")}
              </Link>
              <Link className="button button-outline" to="/cases">
                ▱ {t("myCases")}
              </Link>
            </div>
          </div>
          <div className="portal-hero-graphic" aria-hidden="true">
            <div className="graphic-seal">⚖</div>
            <div className="graphic-badge">USER PORTAL</div>
          </div>
        </section>
      )}

      <section className="process-strip" aria-label={t("workflowLabel")}>
        {(lawyer
          ? [
              ["01", "Intake Submission", "Client files complaint via portal"],
              ["02", "Review & Accept", "Advocate reviews facts and accepts representation"],
              ["03", "Client Consultation", "Review evidence and consult with client"],
              ["04", "Legal Dossier", "Compile official case dossier"],
              ["05", "Status Updates", "Issue verified status updates"],
            ]
          : [
              ["01", t("fileComplaint"), t("fileFactsEvidence")],
              ["02", t("reviewComplaintFacts"), t("reviewComplaintFacts")],
              ["03", t("legalAssessmentStep"), t("legalAssessmentStep")],
              ["04", t("advocateAssignmentStep"), t("advocateAssignmentStep")],
              ["05", t("realTimeTrackingStep"), t("realTimeTrackingStep")],
            ]
        ).map(([number, title, description]) => (
          <div className="process-step" key={number}>
            <span className="process-number">{number}</span>
            <div>
              <strong>{title}</strong>
              <small>{description}</small>
            </div>
          </div>
        ))}
      </section>

      {loading ? (
        <Loading label="Loading portal records…" />
      ) : error ? (
        <Notice tone="error">{error}</Notice>
      ) : (
        <>
          <div className="dashboard-grid">
            <section className="panel glance-panel">
              <PanelTitle icon="▣" title="Practice Statistics" />
              <div className="stats-grid">
                {lawyer ? (
                  <>
                    <StatCard icon="✉" value={incoming.length} label="Incoming Requests" to="/requests" />
                    <StatCard icon="▱" value={assigned.length} label="Assigned Cases" to="/cases?filter=all" />
                    <StatCard
                      icon="◷"
                      value={assigned.filter((caseItem) => ["assigned", "in_progress"].includes(caseItem.status)).length}
                      label="Active Matters"
                      to="/cases?filter=active"
                    />
                    <StatCard
                      icon="▤"
                      value={!generatedDocuments.ready || generatedDocuments.loading || generatedDocuments.error ? "—" : generatedDocuments.documents.length}
                      label="Generated Dossiers"
                      to="/documents"
                    />
                  </>
                ) : (
                  <>
                    <StatCard icon="▱" value={complaints.length} label={t("totalCasesFiled")} to="/cases?filter=all" />
                    <StatCard icon="◷" value={active.length} label={t("inProgressLabel")} to="/cases?filter=active" />
                    <StatCard icon="✓" value={resolved.length} label={t("resolvedMatters")} to="/cases?filter=resolved" />
                    <StatCard icon="✉" value={waiting.length} label={t("awaitingReview")} to="/cases?filter=review" />
                  </>
                )}
              </div>
              {lawyer && incoming.length === 0 && assigned.length === 0 && (
                <div className="stats-empty-notice" role="status">
                  <p>No active case statistics yet. Practice metrics will update automatically as incoming requests and assigned cases are processed.</p>
                </div>
              )}
              {!lawyer && complaints.length === 0 && (
                <div className="stats-empty-notice" role="status">
                  <p>No cases filed yet. Once you submit a complaint, live practice metrics and status tracking will appear here.</p>
                  <Link className="button button-primary button-small" to="/complaints/new">
                    ＋ {t("fileComplaint")} →
                  </Link>
                </div>
              )}
              <p className="data-note">{t("verifiedStatistics")}</p>
            </section>

            <section className="panel help-panel">
              <PanelTitle icon="✧" title={lawyer ? "Client Communication" : t("quickGuidanceTitle")} />
              <p>
                {lawyer
                  ? "Open an assigned matter to review case details, message in the case chat and post progress updates."
                  : t("quickGuidance")}
              </p>
              {!lawyer && (
                <img
                  className="help-panel-illustration"
                  src={legalGuidanceIllustration}
                  alt=""
                  aria-hidden="true"
                />
              )}
              <Link className="button button-outline button-small" to={lawyer ? "/cases" : "/assistant"}>
                {lawyer ? "Open Assigned Cases" : t("openAssistant")} <span aria-hidden="true">→</span>
              </Link>
            </section>

          </div>

          {lawyer && (
            <>
              <section className="panel list-panel">
                <PanelTitle
                  icon="✉"
                  title="Incoming Case Requests"
                  action={<Link to="/requests">View all requests →</Link>}
                />
                <ComplaintTable complaints={incoming.slice(0, 4)} lawyer />
              </section>

              <Notice tone="info">
                {generatedDocuments.error ? `${generatedDocuments.error} ` : ""}
                Generated dossiers reflect PDF files compiled by advocates for assigned cases.
              </Notice>
            </>
          )}
        </>
      )}
    </div>
  );
}

function PanelTitle({ icon, title, action }) {
  return (
    <div className="panel-title">
      <div>
        <span className="panel-icon" aria-hidden="true">{icon}</span>
        <h2>{title}</h2>
      </div>
      {action}
    </div>
  );
}

function StatCard({ icon, value, label, to }) {
  const isZeroOrEmpty = value === 0 || value === "0" || value === "—";
  return (
    <Link
      to={to || "/cases"}
      className={`stat-card clickable-stat ${isZeroOrEmpty ? "stat-card-empty" : ""}`}
      title={`Open ${label} records`}
      aria-label={`${label}: ${value}. Click to view relevant records.`}
    >
      <div className="stat-card-top">
        <span className="stat-icon" aria-hidden="true">{icon}</span>
        <span className="stat-action-arrow" aria-hidden="true">↗</span>
      </div>
      <strong className="stat-value">{value}</strong>
      <span className="stat-label">{label}</span>
      <span className="stat-view-hint">
        {isZeroOrEmpty ? "No records" : "View records →"}
      </span>
    </Link>
  );
}

function ComplaintTable({ complaints, lawyer = false, onAccept }) {
  const { t } = useI18n();
  if (!complaints.length) {
    return (
      <EmptyState title={lawyer ? t("noIncomingRequests") : t("noCasesFound")}>
        {lawyer
          ? "New unassigned complaints will appear here when submitted by clients."
          : t("submittedComplaintsAppear")}
        {!lawyer && (
          <span className="inline-block mt-2">
            <Link className="button button-primary button-small" to="/complaints/new">
              {t("fileComplaintFirst")} →
            </Link>
          </span>
        )}
      </EmptyState>
    );
  }
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>{t("caseTitleLabel")}</th>
            {lawyer && <th>{t("categoryLabel")}</th>}
            <th>{t("statusLabel")}</th>
            <th>{t("receivedDateLabel")}</th>
            <th>{t("actionsLabel")}</th>
          </tr>
        </thead>
        <tbody>
          {complaints.map((item) => (
            <tr key={item.id}>
              <td>
                <strong>{item.title}</strong>
                <small className="table-subtitle">Case #{item.id}</small>
              </td>
              {lawyer && <td>{item.category || t("generalCategory")}</td>}
              <td>
                <StatusBadge status={item.status} />
              </td>
              <td>{formatDate(item.created_at)}</td>
              <td className="table-actions">
                <Link className="button button-outline button-xs" to={`/cases/${item.id}`}>
                  {t("viewDetails")}
                </Link>
                {item.assigned_lawyer_id && (
                  <Link
                    className="button button-primary button-xs"
                    to={`/cases/${item.id}?tab=direct_chat`}
                    title={t("directChat")}
                  >
                    💬 {t("directChat")}
                  </Link>
                )}
                {lawyer && !item.assigned_lawyer_id && onAccept && (
                  <button
                    className="button button-primary button-xs"
                    onClick={() => onAccept(item)}
                  >
                    {t("acceptCase")}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AdvocateRequestsPage() {
  const { t } = useI18n();
  const { complaints, loading, error, refresh } = useComplaints();
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState("");

  const requests = complaints.filter(
    (item) => ["submitted", "under_review"].includes(item.status) && !item.assigned_lawyer_id,
  );

  const accept = async (item) => {
    if (!window.confirm(`Accept “${item.title}” as an assigned case matter?`)) return;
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
      <PageHeading
        eyebrow="Advocate Portal"
        title={t("requests")}
        description="Review unassigned complaints submitted by clients before accepting a matter."
      />
      {error && <Notice tone="error">{error}</Notice>}
      {actionError && <Notice tone="error">{actionError}</Notice>}

      {loading ? (
        <Loading label="Loading incoming requests…" />
      ) : (
        <section className="panel list-panel">
          <PanelTitle
            icon="✉"
            title={`${requests.length} Request${requests.length === 1 ? "" : "s"} Available`}
          />
          {requests.length ? (
            requests.map((item) => (
              <article className="request-card" key={item.id}>
                <div className="request-meta">
                  <StatusBadge status={item.status} />
                  <span>Received {formatDate(item.created_at)}</span>
                </div>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
                <div className="request-footer">
                  <span>Category: {item.category || "General"}</span>
                  <span>Case #{item.id}</span>
                  <div className="row-actions">
                    <Link className="button button-outline button-small" to={`/cases/${item.id}`}>
                      Review Details
                    </Link>
                    <button
                      className="button button-primary button-small"
                      disabled={busyId === item.id}
                      onClick={() => accept(item)}
                    >
                      {busyId === item.id ? "Accepting…" : "Accept Case"}
                    </button>
                  </div>
                </div>
                {item.assigned_lawyer_id && (
                  <p className="muted">This request has been assigned to an advocate.</p>
                )}
              </article>
            ))
          ) : (
            <EmptyState title="No incoming requests">
              There are no unassigned complaints available for review right now.
            </EmptyState>
          )}
        </section>
      )}
    </>
  );
}

function CaseTrackingCard({ caseItem }) {
  const steps = [
    { key: "submitted", label: "Intake Filed" },
    { key: "under_review", label: "Under Legal Review" },
    { key: "assigned", label: "Advocate Assigned" },
    { key: "in_progress", label: "In Proceedings" },
    { key: "resolved", label: "Resolved" },
  ];

  const currentStatus = caseItem.status || "submitted";
  const statusOrder = ["submitted", "under_review", "assigned", "in_progress", "resolved", "closed"];
  const currentIdx = Math.max(0, statusOrder.indexOf(currentStatus));

  return (
    <article className="panel case-tracking-card">
      <div className="tracking-card-header">
        <div>
          <div className="tracking-meta-row">
            <span className="case-ref-pill">Case #{caseItem.id}</span>
            <span className="case-cat-pill">{caseItem.category || "General Legal Matter"}</span>
            <span className="case-date-meta">Filed {formatDate(caseItem.created_at)}</span>
          </div>
          <h3 className="tracking-case-title">{caseItem.title}</h3>
        </div>
        <StatusBadge status={caseItem.status} />
      </div>

      <p className="tracking-case-summary">
        {caseItem.description?.slice(0, 200)}
        {caseItem.description?.length > 200 ? "…" : ""}
      </p>

      <div className="tracking-pipeline" aria-label="Procedural stages">
        {steps.map((st, idx) => {
          const isDone = currentIdx > idx;
          const isCurrent = currentIdx === idx;
          return (
            <div
              key={st.key}
              className={`pipeline-step ${isDone ? "is-done" : ""} ${isCurrent ? "is-current" : ""}`}
            >
              <div className="step-marker" aria-hidden="true">
                {isDone ? "✓" : idx + 1}
              </div>
              <span className="step-name">{st.label}</span>
            </div>
          );
        })}
      </div>

      <div className="tracking-card-footer">
        <div className="tracking-advocate-info">
          {caseItem.assigned_lawyer_id ? (
            <span className="assigned-note">
              ⚖ Assigned to Advocate · Case active in portal
            </span>
          ) : (
            <span className="pending-note">
              ⌛ Case is being processed by the intake review panel
            </span>
          )}
        </div>
        <div className="tracking-actions">
          <Link className="button button-outline button-small" to={`/cases/${caseItem.id}`}>
            View Details & Timeline →
          </Link>
          {caseItem.assigned_lawyer_id && (
            <Link
              className="button button-primary button-small"
              to={`/cases/${caseItem.id}?tab=direct_chat`}
            >
              💬 Direct Chat
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

function CasesPage() {
  const { session } = useAuth();
  const { t } = useI18n();
  const { complaints, loading, error } = useComplaints();
  const [searchParams, setSearchParams] = useSearchParams();
  const lawyer = session.user.role === "lawyer";
  const query = (searchParams.get("q") || "").toLowerCase();
  const initialMode = searchParams.get("track") === "1" ? "track" : "list";
  const [viewMode, setViewMode] = useState(initialMode);
  const paramFilter = searchParams.get("filter");
  const [statusFilter, setStatusFilter] = useState(
    paramFilter && ["all", "active", "review", "resolved"].includes(paramFilter)
      ? paramFilter
      : "all"
  );

  useEffect(() => {
    const f = searchParams.get("filter");
    if (f && ["all", "active", "review", "resolved"].includes(f)) {
      setStatusFilter(f);
    } else if (!f) {
      setStatusFilter("all");
    }
    if (searchParams.get("track") === "1") {
      setViewMode("track");
    }
  }, [searchParams]);

  const handleFilterChange = (key) => {
    setStatusFilter(key);
    const next = new URLSearchParams(searchParams);
    if (key === "all") {
      next.delete("filter");
    } else {
      next.set("filter", key);
    }
    setSearchParams(next);
  };

  const filtered = complaints.filter((item) => {
    const isMyCase = !lawyer || item.assigned_lawyer_id === Number(session.user.id);
    const matchesFilter =
      statusFilter === "all" ||
      (statusFilter === "active" && ["assigned", "in_progress"].includes(item.status)) ||
      (statusFilter === "review" && ["submitted", "under_review"].includes(item.status)) ||
      (statusFilter === "resolved" && ["resolved", "closed"].includes(item.status));
    return (
      isMyCase &&
      matchesFilter &&
      (!query ||
        `${item.title} ${item.description} ${item.category} ${item.id}`
          .toLowerCase()
          .includes(query))
    );
  });

  const pageTitle = lawyer ? t("assignedCases") : t("myCases");
  const pageDescription = lawyer
    ? "Cases accepted and assigned to your advocate practice."
    : "Review all your registered matters, track procedural milestones and access verified case histories.";

  return (
    <>
      <PageHeading
        eyebrow={lawyer ? "Advocate Portal" : "User Portal"}
        title={pageTitle}
        description={pageDescription}
        actions={
          !lawyer && (
            <Link className="button button-primary" to="/complaints/new">
              ＋ File New Complaint
            </Link>
          )
        }
      />

      <div className="cases-view-toolbar">
        {!lawyer && (
          <div className="view-mode-tabs" role="tablist" aria-label="Cases view selection">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "list"}
              className={`view-tab-btn ${viewMode === "list" ? "active" : ""}`}
              onClick={() => {
                setViewMode("list");
                if (searchParams.has("track")) {
                  const next = new URLSearchParams(searchParams);
                  next.delete("track");
                  setSearchParams(next);
                }
              }}
            >
              <span className="tab-icon" aria-hidden="true">▱</span>
              <span>Case Records ({filtered.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "track"}
              className={`view-tab-btn ${viewMode === "track" ? "active" : ""}`}
              onClick={() => {
                setViewMode("track");
                const next = new URLSearchParams(searchParams);
                next.set("track", "1");
                setSearchParams(next);
              }}
            >
              <span className="tab-icon" aria-hidden="true">◷</span>
              <span>Live Status Tracking</span>
            </button>
          </div>
        )}

        <div className="case-filter-pills" role="region" aria-label="Filter case records by status">
          <button
            type="button"
            className={`filter-pill ${statusFilter === "all" ? "active" : ""}`}
            onClick={() => handleFilterChange("all")}
          >
            All Matters
          </button>
          <button
            type="button"
            className={`filter-pill ${statusFilter === "active" ? "active" : ""}`}
            onClick={() => handleFilterChange("active")}
          >
            Active Matters
          </button>
          {!lawyer && (
            <button
              type="button"
              className={`filter-pill ${statusFilter === "review" ? "active" : ""}`}
              onClick={() => handleFilterChange("review")}
            >
              Under Review
            </button>
          )}
          <button
            type="button"
            className={`filter-pill ${statusFilter === "resolved" ? "active" : ""}`}
            onClick={() => handleFilterChange("resolved")}
          >
            Resolved
          </button>
        </div>
      </div>

      {error && <Notice tone="error">{error}</Notice>}
      {loading ? (
        <Loading label="Loading cases…" />
      ) : filtered.length ? (
        viewMode === "track" && !lawyer ? (
          <section className="case-tracking-list" aria-label="Case status tracking">
            {filtered.map((item) => (
              <CaseTrackingCard key={item.id} caseItem={item} />
            ))}
          </section>
        ) : (
          <section className="panel list-panel">
            <ComplaintTable complaints={filtered} lawyer={lawyer} />
          </section>
        )
      ) : (
        <EmptyState title={query ? t("noMatchingCases") : t("noCasesFound")}>
          {query
            ? t("tryDifferentSearch")
            : lawyer
            ? t("acceptedCasesAppear")
            : t("submittedComplaintsAppear")}
          {!lawyer && !query && (
            <span className="inline-block mt-2">
              <Link className="button button-primary button-small" to="/complaints/new">
                File a Complaint
              </Link>
            </span>
          )}
        </EmptyState>
      )}
    </>
  );
}

function EvidenceUploadZone({
  evidence = [],
  uploading = false,
  onUpload,
  onRemove,
  disabled = false,
  language = "en",
}) {
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef(null);

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    if (disabled || uploading) return;
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length) {
      onUpload({ target: { files } });
    }
  };

  return (
    <div className="evidence-zone-wrapper">
      <div
        className={`file-dropzone compact-dropzone ${dragOver ? "is-dragover" : ""} ${uploading ? "is-uploading" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled && !uploading) setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
      >
        <div className="compact-dropzone-row">
          <div className="compact-dropzone-lead">
            <span className="compact-upload-icon" aria-hidden="true">
              <ControlIcon name="upload" />
            </span>
            <div className="compact-dropzone-text">
              <strong>Drag & drop supporting documents or evidence</strong>
              <small>PDF, images, video or text up to 15 MB (max 10 files)</small>
            </div>
          </div>
          <label
            className={`button button-outline button-small compact-browse-btn ${disabled || uploading ? "disabled" : ""}`}
            title="Browse and select supporting evidence files"
            aria-label="Upload evidence files"
          >
            <ControlIcon name="upload" />
            <span>{uploading ? "Uploading…" : "Browse Files"}</span>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.jpg,.jpeg,.png,.webp,.mp4,.webm,.txt,application/pdf,image/jpeg,image/png,image/webp,video/mp4,video/webm,text/plain"
              onChange={onUpload}
              disabled={disabled || uploading}
              className="sr-only"
            />
          </label>
        </div>
      </div>

      {uploading && (
        <div className="upload-progress-card" role="status">
          <div className="progress-bar-wrap">
            <div className="progress-bar-fill animated" />
          </div>
          <span>Uploading and encrypting evidence files…</span>
        </div>
      )}

      {evidence.length > 0 && (
        <div className="uploaded-evidence-section">
          <div className="section-subheading">
            <strong>Attached Evidence Files ({evidence.length}/10)</strong>
          </div>
          <ul className="evidence-card-grid">
            {evidence.map((file) => {
              const ext = file.file_name?.split(".").pop()?.toUpperCase() || "FILE";
              const isPdf = ext === "PDF";
              const isImg = ["JPG", "JPEG", "PNG", "WEBP"].includes(ext);
              const isVid = ["MP4", "WEBM"].includes(ext);
              return (
                <li key={file.id} className="evidence-file-card compact-file-card">
                  <div className="file-type-pill">
                    {isPdf ? "PDF" : isImg ? "IMG" : isVid ? "VID" : "DOC"}
                  </div>
                  <div className="file-info-block">
                    <strong className="file-title" title={file.file_name}>
                      {file.file_name}
                    </strong>
                    <span className="file-size-tag">
                      {(file.file_size / 1024).toFixed(0)} KB · Verified Upload
                    </span>
                  </div>
                  <button
                    type="button"
                    className="icon-action-btn remove-file-btn"
                    disabled={uploading}
                    onClick={() => void onRemove(file.id)}
                    title={`Remove ${file.file_name}`}
                    aria-label={`Remove ${file.file_name}`}
                  >
                    <ControlIcon name="trash" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

function BinaryChoice({ name, label, value, onChange, yesLabel, noLabel }) {
  return (
    <fieldset className="field-group binary-choice-group">
      <legend>{label}</legend>
      <div className="binary-choice-options">
        {[
          ["true", yesLabel, true],
          ["false", noLabel, false],
        ].map(([optionValue, optionLabel, checked]) => (
          <label
            className={`binary-choice-option${value === checked ? " selected" : ""}`}
            key={optionValue}
          >
            <input
              type="radio"
              name={name}
              value={optionValue}
              checked={value === checked}
              onChange={() => onChange(checked)}
              required
            />
            <span className="binary-choice-check" aria-hidden="true">✓</span>
            <span>{optionLabel}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function NewComplaintPage() {
  const { session } = useAuth();
  const { language: interfaceLanguage, t } = useI18n();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(INITIAL_COMPLAINT_FORM);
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
  const [fieldAnalyses, setFieldAnalyses] = useState({});
  const [correctionError, setCorrectionError] = useState("");

  const saveQueue = useRef(Promise.resolve());
  const saveRequestId = useRef(0);
  const queuedSave = useRef(null);
  const lastSavedSnapshot = useRef("");
  const reviewBusyRef = useRef(false);
  const initialization = useRef(null);

  const copy = (key) => complaintText(interfaceLanguage, key);
  const steps = complaintText(interfaceLanguage, "steps");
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
    void initialization.current
      .then(async (loaded) => {
        if (!active) return;
        setDraftId(loaded.draft_id);
        const restored = {
          ...INITIAL_COMPLAINT_FORM,
          ...loaded.draft.data,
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
              setError(complaintText(interfaceLanguage, "savedPdfMissing"));
            }
          }
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoadingDraft(false);
      });
    return () => {
      active = false;
    };
  }, [draftStorageKey]);

  useEffect(() => () => {
    if (pdfUrl) URL.revokeObjectURL(pdfUrl);
  }, [pdfUrl]);

  const saveDraft = useCallback(
    (nextForm = form, nextStep = step) => {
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
        .then(() =>
          apiPost("/api/complaints/drafts", {
            draft_id: draftId,
            data: nextForm,
            step: nextStep,
          }),
        );
      saveQueue.current = request;
      setSaveStatus(complaintText(interfaceLanguage, "draftSaving"));
      const trackedRequest = request
        .then((result) => {
          lastSavedSnapshot.current = snapshot;
          if (queuedSave.current?.requestId === requestId) {
            queuedSave.current = null;
          }
          if (requestId === saveRequestId.current) {
            setSaveStatus(complaintText(interfaceLanguage, "draftSaved"));
          }
          return result;
        })
        .catch((requestError) => {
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
    },
    [draftId, draftReady, form, interfaceLanguage, step, submitted],
  );

  useEffect(() => {
    if (!draftReady || loadingDraft || submitted) return undefined;
    const timeout = window.setTimeout(() => {
      void saveDraft().catch(() => {});
    }, 400);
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

  const analyzeComplaintField = async (name, value) => {
    const text = value.trim();
    if (!text) {
      setFieldAnalyses((current) => ({ ...current, [name]: null }));
      return;
    }
    setCorrectionError("");
    try {
      const response = await apiPost("/api/nlp/analyze", {
        text,
        language: interfaceLanguage,
      });
      setFieldAnalyses((current) => ({
        ...current,
        [name]: response.analysis,
      }));
    } catch (requestError) {
      setCorrectionError(requestError.message);
    }
  };

  const runReview = useCallback(async () => {
    if (reviewBusyRef.current || !draftId) return;
    reviewBusyRef.current = true;
    setReviewAttempted(true);
    setReviewBusy(true);
    setError("");
    try {
      await saveDraft(form, 3);
      const result = await apiPost("/api/complaints/analyze", {
        ...form,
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

  const validate = (targetStep) =>
    validateComplaintStep(
      targetStep,
      form,
      evidence,
      analysis,
      Boolean(pdf),
      interfaceLanguage,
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
    const validation = validateEvidenceFiles(files, evidence.length, interfaceLanguage);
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
    const validation = validateComplaintStep(4, form, evidence, analysis, true, interfaceLanguage);
    if (validation && validation !== complaintText(interfaceLanguage, "pdf")) {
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
      const result = await apiPost("/api/complaints", {
        ...form,
        draft_id: draftId,
      });
      setSubmitted(result.complaint);
      window.sessionStorage.removeItem(draftStorageKey);
      setInfo("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  if (loadingDraft) return <Loading label={copy("draftLoading")} />;

  const textField = (name, label, props = {}) => (
    <label key={name} className="field-group">
      <span>{label}</span>
      <input name={name} value={form[name]} onChange={update} {...props} />
    </label>
  );

  const displayedFacts = [
    [copy("title"), form.title],
    [copy("category"), complaintCategoryLabel(interfaceLanguage, form.category)],
    [copy("description"), form.description],
    [copy("incidentDate"), form.incident_date],
    [copy("location"), form.incident_location],
    [copy("complainant"), form.complainant_name],
    [copy("phone"), form.complainant_phone],
    [copy("oppositeParty"), form.opposite_party_name],
    [copy("oppositeAddress"), form.opposite_party_address],
    [copy("witnesses"), form.witnesses_exist === null ? "" : form.witnesses_exist ? form.witness_details : copy("no")],
    [copy("evidenceTypes"), form.evidence_types.map((type) => evidenceTypeLabel(interfaceLanguage, type)).join(", ")],
    [copy("supportingDocs"), form.supporting_documents_exist === null ? "" : form.supporting_documents_exist ? copy("yes") : copy("no")],
    [copy("contacted"), form.contacted_opposite_party === null ? "" : form.contacted_opposite_party ? `${copy("yes")} — ${form.opposite_party_response}` : copy("no")],
  ];

  return (
    <div className="new-complaint-wrapper">
      <PageHeading
        eyebrow="User Portal · Legal Intake"
        title={copy("pageTitle")}
        description={copy("pageDescription")}
      />

      {saveStatus && <p className="field-help save-status-pill" role="status">{saveStatus}</p>}
      {error && <Notice tone="error">{error}</Notice>}
      {info && <Notice tone="info">{info}</Notice>}

      {submitted && (
        <section className="panel submission-success" role="status">
          <div className="success-badge-mark" aria-hidden="true">✓</div>
          <h2>{copy("complaintRegistered")}</h2>
          <p>
            {copy("backendConfirmed")} #{submitted.id}. {copy("currentStatus")}:{" "}
            {complaintStatusLabel(submitted.status, interfaceLanguage)}. An advocate can now review this matter.
          </p>
          <div className="row-actions">
            <Link className="button button-primary" to={`/cases/${submitted.id}`}>
              {copy("viewCase")} #{submitted.id}
            </Link>
            {submitted.generated_pdf?.id && (
              <button
                type="button"
                className="button button-outline"
                onClick={() =>
                  downloadFile(
                    `/api/complaints/${submitted.id}/documents/${submitted.generated_pdf.id}/download`,
                    submitted.generated_pdf.file_name || "complaint.pdf",
                  )
                }
              >
                {copy("downloadFinalPdf")}
              </button>
            )}
          </div>
        </section>
      )}

      <section className="panel wizard-panel">
        <div className="wizard-steps" aria-label={copy("wizardAria")}>
          {steps.map((label, index) => (
            <button
              type="button"
              className={`wizard-step${step === index ? " current" : ""}${step > index ? " complete" : ""}`}
              key={label}
              aria-current={step === index ? "step" : undefined}
              onClick={() => {
                if (index < step) void goToStep(index);
              }}
            >
              <span className="step-num">{index < step ? "✓" : index + 1}</span>
              <small className="step-label">{label}</small>
            </button>
          ))}
        </div>

        {submitted && <Notice tone="success">{copy("registeredNotice")}</Notice>}

        {step === 0 && (
          <div className="wizard-content">
            <div className="step-question-heading">
              <div>
                <h2>{copy("complaintDetails")}</h2>
                <p className="muted">{copy("detailsHelp")}</p>
              </div>
            </div>

            {textField("title", copy("title"), {
              maxLength: 250,
              placeholder: copy("titlePlaceholder"),
              required: true,
              onBlur: (event) => void analyzeComplaintField("title", event.target.value),
            })}
            <CorrectionSuggestions
              analysis={fieldAnalyses.title}
              t={t}
              onApply={() => updateForm({ title: fieldAnalyses.title.suggested_text })}
            />
            <small className="field-help">{form.title.length}/250 characters</small>

            <label className="field-group">
              <span>{copy("category")}</span>
              <select name="category" value={form.category} onChange={update} required>
                <option value="">{copy("chooseCategory")}</option>
                {COMPLAINT_CATEGORIES.map(([value]) => (
                  <option key={value} value={value}>
                    {complaintCategoryLabel(interfaceLanguage, value)}
                  </option>
                ))}
              </select>
            </label>

            <label className="field-group">
              <span className="field-label-with-action">
                <span>{copy("description")}</span>
                <VoiceInputButton
                  onTranscript={(text) => {
                    const nextDesc = form.description ? `${form.description} ${text}` : text;
                    updateForm({ description: nextDesc });
                    void analyzeComplaintField("description", nextDesc);
                  }}
                  title="Dictate statement with microphone"
                />
              </span>
              <textarea
                name="description"
                value={form.description}
                onChange={update}
                onBlur={(event) => void analyzeComplaintField("description", event.target.value)}
                rows="7"
                maxLength="10000"
                placeholder={copy("descriptionPlaceholder")}
                required
              />
              <small className="field-help">{form.description.length}/10,000 characters</small>
            </label>
            <CorrectionSuggestions
              analysis={fieldAnalyses.description}
              t={t}
              onApply={() => updateForm({
                description: fieldAnalyses.description.suggested_text,
              })}
            />
            {correctionError && <Notice tone="error">{correctionError}</Notice>}

            <div className="form-grid">
              <label className="field-group">
                <span>
                  {copy("incidentDate")} <span className="optional">({copy("optional")})</span>
                </span>
                <input
                  name="incident_date"
                  type="date"
                  value={form.incident_date}
                  onChange={update}
                />
              </label>
              {textField("incident_location", `${copy("location")} (${copy("optional")})`, {
                maxLength: 250,
              })}
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="wizard-content">
            <div className="step-question-heading">
              <div>
                <h2>{copy("parties")}</h2>
                <p className="muted">{copy("partiesHelp")}</p>
              </div>
            </div>

            <div className="form-grid">
              {textField("complainant_name", copy("complainant"), { maxLength: 150, required: true })}
              {textField("complainant_phone", copy("phone"), { maxLength: 30, required: true })}
            </div>
            {textField("opposite_party_name", copy("oppositeParty"), { maxLength: 200, required: true })}
            {textField("opposite_party_address", `${copy("oppositeAddress")} (${copy("optional")})`, {
              maxLength: 500,
            })}

            <BinaryChoice
              name="witnesses_exist"
              label={copy("witnesses")}
              value={form.witnesses_exist}
              yesLabel={copy("yes")}
              noLabel={copy("no")}
              onChange={(checked) => updateForm({
                witnesses_exist: checked,
                ...(checked ? {} : { witness_details: "" }),
              })}
            />

            {form.witnesses_exist && (
              <label className="field-group">
                <span>{copy("witnessDetails")}</span>
                <textarea
                  name="witness_details"
                  value={form.witness_details}
                  onChange={update}
                  rows="3"
                  maxLength="2000"
                  placeholder={copy("witnessPlaceholder")}
                  required
                />
              </label>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="wizard-content">
            <div className="step-question-heading">
              <div>
                <h2>{copy("evidence")}</h2>
                <p className="muted">{copy("evidenceHelp")}</p>
              </div>
            </div>

            <fieldset className="choice-group">
              <legend>{copy("evidenceTypes")}</legend>
              <div className="checkbox-grid">
                {EVIDENCE_TYPES.map(([value]) => (
                  <label className="checkbox-label" key={value}>
                    <input
                      type="checkbox"
                      checked={form.evidence_types.includes(value)}
                      onChange={(event) =>
                        updateForm({
                          evidence_types: event.target.checked
                            ? [...form.evidence_types, value]
                            : form.evidence_types.filter((item) => item !== value),
                        })
                      }
                    />
                    <span>{evidenceTypeLabel(interfaceLanguage, value)}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <BinaryChoice
              name="supporting_documents_exist"
              label={copy("supportingDocs")}
              value={form.supporting_documents_exist}
              yesLabel={copy("yes")}
              noLabel={copy("no")}
              onChange={(checked) => updateForm({
                supporting_documents_exist: checked,
              })}
            />

            {form.supporting_documents_exist && (
              <EvidenceUploadZone
                evidence={evidence}
                uploading={uploading}
                onUpload={uploadEvidence}
                onRemove={removeEvidence}
                disabled={uploading || !draftId}
                language={form.language}
              />
            )}

            <BinaryChoice
              name="contacted_opposite_party"
              label={copy("contacted")}
              value={form.contacted_opposite_party}
              yesLabel={copy("yes")}
              noLabel={copy("no")}
              onChange={(checked) => updateForm({
                contacted_opposite_party: checked,
                ...(checked ? {} : { opposite_party_response: "" }),
              })}
            />

            {form.contacted_opposite_party && (
              <label className="field-group">
                <span>{copy("response")}</span>
                <textarea
                  name="opposite_party_response"
                  value={form.opposite_party_response}
                  onChange={update}
                  rows="3"
                  maxLength="4000"
                  required
                />
              </label>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="wizard-content">
            <div className="step-question-heading">
              <div>
                <h2>{copy("review")}</h2>
                <p className="muted">{copy("reviewHelp")}</p>
              </div>
            </div>

            <section className="review-facts">
              <h3>{copy("providedInfo")}</h3>
              <div className="facts-grid">
                {displayedFacts
                  .filter(([, value]) => value !== "")
                  .map(([label, value]) => (
                    <div key={label} className="fact-item">
                      <strong>{label}</strong>
                      <span>{value}</span>
                    </div>
                  ))}
              </div>
            </section>

            {reviewBusy && <Loading label={copy("reviewLoading")} />}

            {analysis ? (
              <AnalysisPanel result={analysis} language={interfaceLanguage} />
            ) : (
              <div className="review-start">
                {!reviewBusy && (
                  <Notice tone={error ? "warning" : "info"}>
                    {error ? copy("reviewRetryNotice") : copy("noVerifiedSources")}
                  </Notice>
                )}
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => {
                    setReviewAttempted(false);
                    void runReview();
                  }}
                  disabled={reviewBusy}
                >
                  {reviewBusy ? copy("reviewing") : copy("retryReview")}
                </button>
              </div>
            )}
          </div>
        )}

        {step === 4 && (
          <div className="wizard-content">
            <div className="step-question-heading">
              <div>
                <h2>{copy("generateSubmit")}</h2>
                <p className="muted">{copy("finalHelp")}</p>
              </div>
            </div>

            <div className="submission-preview">
              <div className="preview-top">
                <strong>{form.title}</strong>
                <StatusBadge status="submitted" />
              </div>
              <p className="preview-description">{form.description}</p>

              <ul className="final-details">
                {displayedFacts
                  .slice(1)
                  .filter(([, value]) => value !== "")
                  .map(([label, value]) => (
                    <li key={label}>
                      <strong>{label}:</strong> {value}
                    </li>
                  ))}
              </ul>

              {evidence.length > 0 && (
                <div className="attached-evidence-preview">
                  <strong>{copy("attachedDocuments")} ({evidence.length})</strong>
                  <ul>
                    {evidence.map((file) => (
                      <li key={file.id}>{file.file_name}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {analysis && <AnalysisPanel result={analysis} language={interfaceLanguage} />}

            <label className="checkbox-label confirmation-check">
              <input
                type="checkbox"
                name="information_confirmed"
                checked={form.information_confirmed}
                onChange={update}
              />
              <span>{copy("confirmation")}</span>
            </label>

            <div className="pdf-actions">
              <button
                type="button"
                className="button button-outline"
                onClick={() => void generatePdf()}
                disabled={pdfBusy || busy || !form.information_confirmed}
              >
                {pdfBusy ? copy("generatingPdf") : pdf ? copy("regeneratePdf") : copy("generatePdf")}
              </button>
              {pdf && <span className="field-help">{copy("generatedLabel")}: {pdf.file_name}</span>}
              {pdfUrl && (
                <a
                  className="button button-outline button-small"
                  href={pdfUrl}
                  download={pdf?.file_name || "complaint.pdf"}
                >
                  {copy("downloadPdf")}
                </a>
              )}
            </div>

            {pdfUrl && (
              <iframe
                className="pdf-preview"
                title="Generated complaint PDF preview"
                src={pdfUrl}
              />
            )}
          </div>
        )}

        <div className="wizard-footer">
          <button
            type="button"
            className="button button-outline"
            onClick={() => void goToStep(step - 1)}
            disabled={step === 0 || busy || uploading || pdfBusy}
          >
            {copy("back")}
          </button>
          {step < 4 ? (
            <button
              type="button"
              className="button button-primary"
              onClick={() => void goToStep(step + 1)}
              disabled={busy || uploading || reviewBusy}
            >
              {copy("continue")} <span aria-hidden="true">→</span>
            </button>
          ) : (
            <button
              type="button"
              className="button button-primary"
              onClick={() => void submit()}
              disabled={busy || pdfBusy || !pdf || !form.information_confirmed}
            >
              {busy ? copy("submitting") : copy("submit")}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

function AnalysisPanel({ result, language = "en" }) {
  const nlp = result.nlp_extraction;
  const analysis = result.analysis || {};
  return (
    <div className="analysis-panel">
      <Notice tone="info">{complaintText(language, "aiSuggestionsDisclaimer")}</Notice>
      {nlp && (
        <section>
          <h3>{complaintText(language, "nlpHeading")}</h3>
          <NlpDetails extraction={nlp} language={language} />
        </section>
      )}
      {!nlp?.possible_categories?.length && result.suggested_categories?.length > 0 && (
        <div>
          <strong>{complaintText(language, "suggestedCategories")}</strong>
          <div className="tag-list">
            {result.suggested_categories.map((item) => (
              <span className="tag" key={item}>
                {item}
              </span>
            ))}
          </div>
        </div>
      )}
      {analysis.ai_extraction && (
        <div className="ai-field-suggestions">
          <h3>{complaintText(language, "aiSuggestionsHeading")}</h3>
          {Object.entries(analysis.ai_extraction).map(
            ([key, value]) =>
              value !== null &&
              value !== "" && (
                <p key={key}>
                  <strong>{complaintText(language, key)}:</strong>{" "}
                  {Array.isArray(value) ? value.join(", ") : String(value)}
                </p>
              ),
          )}
        </div>
      )}
      {analysis.ai_extraction_status === "unavailable" && (
        <Notice tone="warning">
          {complaintText(language, "aiExtractionUnavailable")}{" "}
          {analysis.ai_extraction_error || complaintText(language, "noAiSuggestions")}
        </Notice>
      )}
      <div className="legal-review">
        <h3>{complaintText(language, "legalSummaryHeading")}</h3>
        {analysis.legal_review ? (
          <MarkdownAnswer text={analysis.legal_review} />
        ) : (
          <p>{complaintText(language, "noLegalSummary")}</p>
        )}
        <CitationDetails citations={analysis.legal_citations} />
        {analysis.legal_ai_status === "unavailable" && (
          <Notice tone="warning">
            {complaintText(language, "legalLlmUnavailable")}{" "}
            {analysis.legal_ai_error || complaintText(language, "noSummaryReturned")}
          </Notice>
        )}
      </div>
      <Notice tone="warning">
        Legal information only, not legal advice. Retrieved excerpts may be shown; they do not replace advice from a qualified advocate.
      </Notice>
    </div>
  );
}

function NlpDetails({ extraction, language = "en" }) {
  return (
    <div className="nlp-details">
      <div>
        <strong>{complaintText(language, "originalText")}</strong>
        <p>{extraction.original_text || complaintText(language, "noOriginalText")}</p>
      </div>
      <div>
        <strong>{complaintText(language, "correctedText")}</strong>
        <p>{extraction.corrected_text || complaintText(language, "noCorrectedText")}</p>
      </div>
      {extraction.keywords?.length > 0 && (
        <div>
          <strong>{complaintText(language, "extractedKeywords")}</strong>
          <div className="tag-list">
            {extraction.keywords.map((item) => (
              <span className="tag" key={item}>
                {item}
              </span>
            ))}
          </div>
        </div>
      )}
      {extraction.entities?.length > 0 && (
        <div>
          <strong>{complaintText(language, "extractedEntities")}</strong>
          <div className="tag-list">
            {extraction.entities.map((item, index) => (
              <span className="tag" key={`${item.text}-${index}`}>
                {item.text} · {item.label}
              </span>
            ))}
          </div>
        </div>
      )}
      {extraction.possible_categories?.length > 0 && (
        <div>
          <strong>{complaintText(language, "suggestedCategories")}</strong>
          <div className="tag-list">
            {extraction.possible_categories.map((item) => (
              <span className="tag" key={item}>
                {item}
              </span>
            ))}
          </div>
        </div>
      )}
      {!extraction.keywords?.length &&
        !extraction.entities?.length &&
        !extraction.possible_categories?.length && (
          <p className="muted">{complaintText(language, "noNlpResults")}</p>
        )}
    </div>
  );
}


function DirectCaseChat({ caseId, complaint }) {
  const { session } = useAuth();
  const lawyer = session.user.role === "lawyer";
  const currentUserId = Number(session.user.id);

  const [loading, setLoading] = useState(true);
  const [messages, setMessages] = useState([]);
  const [client, setClient] = useState(null);
  const [advocate, setAdvocate] = useState(null);
  const [error, setError] = useState("");

  const [messageText, setMessageText] = useState("");
  const [sending, setSending] = useState(false);

  // Payments State
  const [payments, setPayments] = useState([]);
  const [networkInfo, setNetworkInfo] = useState(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [modalTab, setModalTab] = useState("initiate"); // "initiate" | "verify" | "history"
  const [paymentAmount, setPaymentAmount] = useState("2500");
  const [paymentCurrency, setPaymentCurrency] = useState("INR");
  const [paymentPurpose, setPaymentPurpose] = useState("Legal Consultation & Matter Representation Retainer");
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const [paymentSuccess, setPaymentSuccess] = useState("");

  const [selectedPendingPayment, setSelectedPendingPayment] = useState(null);
  const [txHashInput, setTxHashInput] = useState("");
  const [verifyingPayment, setVerifyingPayment] = useState(false);

  const messagesEndRef = useRef(null);
  const messageComposerRef = useRef(null);
  const messagesFeedRef = useRef(null);
  const shouldAutoScrollRef = useRef(true);

  const scrollToBottom = () => {
    if (!shouldAutoScrollRef.current) return;
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const handleFeedScroll = () => {
    const feed = messagesFeedRef.current;
    if (!feed) return;
    shouldAutoScrollRef.current =
      feed.scrollHeight - feed.scrollTop - feed.clientHeight < 80;
  };

  const fetchChatAndPayments = useCallback(async (isPolling = false) => {
    if (!isPolling) setLoading(true);
    try {
      const [chatRes, payRes] = await Promise.allSettled([
        apiGet(`/api/complaints/${caseId}/direct-messages`),
        apiGet(`/api/complaints/${caseId}/payments`),
      ]);

      if (chatRes.status === "fulfilled") {
        setMessages(chatRes.value.messages || []);
        setClient(chatRes.value.client || null);
        setAdvocate(chatRes.value.advocate || null);
        setError("");
      } else if (!isPolling) {
        setError(chatRes.reason?.message || "Could not load case messages.");
      }

      if (payRes.status === "fulfilled") {
        setPayments(payRes.value.payments || []);
        setNetworkInfo(payRes.value.network_info || null);
      }
    } catch (err) {
      if (!isPolling) setError(err.message || "Failed to load direct chat.");
    } finally {
      if (!isPolling) setLoading(false);
    }
  }, [caseId]);

  useEffect(() => {
    fetchChatAndPayments();
    const timer = setInterval(() => {
      fetchChatAndPayments(true);
    }, 4000);
    return () => clearInterval(timer);
  }, [fetchChatAndPayments]);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    resizeComposer(messageComposerRef.current);
  }, [messageText]);

  const handleSendMessage = async (e) => {
    e.preventDefault();
    const clean = messageText.trim();
    if (!clean) return;

    shouldAutoScrollRef.current = true;
    setSending(true);
    try {
      const res = await apiPost(`/api/complaints/${caseId}/direct-messages`, {
        message: clean,
      });
      if (res.direct_message) {
        setMessages((prev) => [...prev, res.direct_message]);
      }
      setMessageText("");
    } catch (err) {
      setError(err.message || "Failed to send message.");
    } finally {
      setSending(false);
    }
  };

  const handleInitiatePayment = async (e) => {
    e.preventDefault();
    setPaymentError("");
    setPaymentSuccess("");
    const parsedAmount = parseFloat(paymentAmount);
    if (!parsedAmount || parsedAmount <= 0) {
      setPaymentError("Please enter a valid positive payment amount.");
      return;
    }

    setPaymentBusy(true);
    try {
      const res = await apiPost(`/api/complaints/${caseId}/payments/initiate`, {
        amount: parsedAmount,
        currency: paymentCurrency,
        purpose: paymentPurpose.trim(),
      });
      setPaymentSuccess(`Invoice initiated: ${res.payment?.payment_reference}`);
      setSelectedPendingPayment(res.payment);
      setModalTab("verify");
      setTxHashInput("");
      fetchChatAndPayments(true);
    } catch (err) {
      setPaymentError(err.message || "Could not initiate payment.");
    } finally {
      setPaymentBusy(false);
    }
  };

  const handleVerifyPayment = async (e) => {
    e.preventDefault();
    if (!selectedPendingPayment) return;
    const cleanHash = txHashInput.trim();
    if (!cleanHash) {
      setPaymentError("A transaction hash is required for blockchain verification.");
      return;
    }

    setVerifyingPayment(true);
    setPaymentError("");
    setPaymentSuccess("");
    try {
      await apiPost(
        `/api/complaints/${caseId}/payments/${selectedPendingPayment.payment_reference}/verify`,
        { tx_hash: cleanHash },
      );
      setPaymentSuccess("Payment successfully verified on blockchain testnet!");
      fetchChatAndPayments(true);
    } catch (err) {
      setPaymentError(err.message || "Blockchain verification failed.");
    } finally {
      setVerifyingPayment(false);
    }
  };

  const handleCancelPayment = async (paymentRef) => {
    if (!window.confirm(`Cancel invoice ${paymentRef}?`)) return;
    setPaymentBusy(true);
    try {
      await apiPost(`/api/complaints/${caseId}/payments/${paymentRef}/cancel`, {});
      fetchChatAndPayments(true);
      if (selectedPendingPayment?.payment_reference === paymentRef) {
        setSelectedPendingPayment(null);
        setModalTab("history");
      }
    } catch (err) {
      setPaymentError(err.message || "Could not cancel invoice.");
    } finally {
      setPaymentBusy(false);
    }
  };

  const generateSimulatedTxHash = () => {
    const chars = "0123456789abcdef";
    let hash = "0x";
    for (let i = 0; i < 64; i++) {
      hash += chars[Math.floor(Math.random() * chars.length)];
    }
    setTxHashInput(hash);
  };

  const counterparty = lawyer ? client : advocate;
  const counterpartyName = counterparty?.display_name || counterparty?.full_name || (lawyer ? "Client" : "Assigned Advocate");
  const counterpartyRole = lawyer ? "Verified Client" : "Licensed Legal Advocate";

  if (loading) {
    return <Loading label="Connecting to secure privileged channel…" />;
  }

  return (
    <div className="case-direct-chat-module">
      <div className="chat-channel-header">
        <div className="counterparty-profile-card">
          <UserAvatar user={counterparty} size="medium" />
          <div className="counterparty-info">
            <div className="counterparty-name-row">
              <strong>{counterpartyName}</strong>
              <span className="channel-badge-confidential">Privileged Matter Thread</span>
            </div>
            <span className="counterparty-role-subtext">{counterpartyRole}</span>
          </div>
        </div>

        <div className="chat-channel-actions">
          {!lawyer && (
            <button
              type="button"
              className="button button-primary button-small"
              onClick={() => {
                setShowPaymentModal(true);
                setModalTab("initiate");
                setPaymentError("");
                setPaymentSuccess("");
              }}
            >
              💳 Pay Retainer / Fees
            </button>
          )}
          <button
            type="button"
            className="button button-outline button-small"
            onClick={() => {
              setShowPaymentModal(true);
              setModalTab("history");
              setPaymentError("");
              setPaymentSuccess("");
            }}
          >
            📋 Invoices & History ({payments.length})
          </button>
        </div>
      </div>

      {error && <Notice tone="error">{error}</Notice>}

      <div
        ref={messagesFeedRef}
        className="direct-messages-feed"
        aria-live="polite"
        aria-busy={sending}
        onScroll={handleFeedScroll}
      >
        {messages.length === 0 ? (
          <div className="empty-chat-state">
            <span className="empty-icon" aria-hidden="true">💬</span>
            <h4>Confidential Communication Thread</h4>
            <p>
              This private channel connects {lawyer ? "you and your client" : "you and your assigned advocate"} for messages, documents and payment records linked to Case #{caseId}.
            </p>
          </div>
        ) : (
          messages.map((msg, index) => {
            const isMe = msg.sender_id === currentUserId;
            const isPaymentNotice = msg.message.includes("Payment Invoice") || msg.message.includes("Payment Confirmed");

            return (
              <div
                key={msg.id || index}
                className={`direct-msg-row ${isMe ? "msg-me" : "msg-them"} ${isPaymentNotice ? "msg-payment-notice" : ""}`}
              >
                {!isMe && (
                  <UserAvatar
                    user={{ display_name: msg.sender_name, profile_picture: msg.sender_avatar }}
                    size="small"
                    className="msg-avatar"
                  />
                )}
                <div className="msg-bubble-wrap">
                  <div className="msg-meta">
                    <span className="msg-author">{isMe ? "You" : msg.sender_name}</span>
                    <time className="msg-time">{formatDate(msg.created_at)}</time>
                  </div>
                  <div className={`msg-bubble ${isPaymentNotice ? "payment-invoice-bubble" : ""}`}>
                    {msg.message}
                    {isPaymentNotice && (
                      <div className="payment-bubble-action">
                        <button
                          type="button"
                          className="button button-primary button-xs mt-1"
                          onClick={() => {
                            setShowPaymentModal(true);
                            setModalTab("history");
                          }}
                        >
                          View Case Invoices →
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                {isMe && (
                  <UserAvatar
                    user={session.user}
                    size="small"
                    className="msg-avatar"
                  />
                )}
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      <form
        onSubmit={handleSendMessage}
        className="chat-composer-bar"
        aria-busy={sending}
      >
        <textarea
          ref={messageComposerRef}
          rows="1"
          value={messageText}
          onChange={(e) => setMessageText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSendMessage(e);
            }
          }}
          placeholder={`Type a privileged message to ${counterpartyName}… (Press Enter to send, Shift+Enter for newline)`}
          maxLength={4000}
          disabled={sending}
        />
        <div className="composer-actions">
          <VoiceInputButton
            onTranscript={(text) => setMessageText((prev) => (prev ? `${prev} ${text}` : text))}
            disabled={sending}
            title="Dictate message with microphone"
          />
          <button
            type="submit"
            className="button button-primary button-send-msg compact-send-btn"
            disabled={sending || !messageText.trim()}
            title="Send Message"
            aria-label={sending ? "Sending message" : "Send message"}
          >
            <ControlIcon name="send" />
            <span className="send-text" aria-live="polite">
              {sending ? "Sending…" : "Send"}
            </span>
          </button>
        </div>
      </form>

      {showPaymentModal && (
        <div className="modal-overlay" onClick={() => setShowPaymentModal(false)}>
          <div className="modal-dialog payment-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title-group">
                <span className="modal-icon">💳</span>
                <h3>Case Matter Payments & Blockchain Proofs</h3>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setShowPaymentModal(false)}
                aria-label="Close dialog"
              >
                ✕
              </button>
            </div>

            <div className="modal-tabs">
              {!lawyer && (
                <button
                  type="button"
                  className={`modal-tab-btn ${modalTab === "initiate" ? "active" : ""}`}
                  onClick={() => setModalTab("initiate")}
                >
                  ＋ Initiate New Payment
                </button>
              )}
              {selectedPendingPayment && (
                <button
                  type="button"
                  className={`modal-tab-btn ${modalTab === "verify" ? "active" : ""}`}
                  onClick={() => setModalTab("verify")}
                >
                  ⚡ Verify Proof ({selectedPendingPayment.payment_reference})
                </button>
              )}
              <button
                type="button"
                className={`modal-tab-btn ${modalTab === "history" ? "active" : ""}`}
                onClick={() => setModalTab("history")}
              >
                📋 Payment History ({payments.length})
              </button>
            </div>

            <div className="modal-body">
              {paymentError && <Notice tone="error">{paymentError}</Notice>}
              {paymentSuccess && <Notice tone="success">{paymentSuccess}</Notice>}

              {modalTab === "initiate" && !lawyer && (
                <form onSubmit={handleInitiatePayment} className="payment-initiate-form">
                  <div className="notice notice-info mb-3">
                    <strong>Testnet Blockchain Verified Invoicing</strong>
                    <p>
                      Payments are audited on <strong>{networkInfo?.name || "Ethereum Sepolia Testnet"}</strong> using SHA-256 cryptographic non-repudiation. Personal case facts remain confidential and are never placed on-chain.
                    </p>
                  </div>

                  <div className="form-grid">
                    <label className="field-group">
                      <span>Amount</span>
                      <input
                        type="number"
                        min="1"
                        max="1000000"
                        step="0.01"
                        value={paymentAmount}
                        onChange={(e) => setPaymentAmount(e.target.value)}
                        required
                      />
                    </label>

                    <label className="field-group">
                      <span>Currency</span>
                      <select
                        value={paymentCurrency}
                        onChange={(e) => setPaymentCurrency(e.target.value)}
                      >
                        <option value="INR">INR (₹ - Indian Rupee)</option>
                        <option value="USD">USD ($ - US Dollar)</option>
                        <option value="ETH">ETH (Ethereum)</option>
                        <option value="POL">POL (Polygon)</option>
                      </select>
                    </label>
                  </div>

                  <label className="field-group mt-2">
                    <span>Matter Purpose / Fee Reference</span>
                    <input
                      type="text"
                      value={paymentPurpose}
                      onChange={(e) => setPaymentPurpose(e.target.value)}
                      maxLength={255}
                      required
                    />
                  </label>

                  <div className="recipient-summary-box mt-3">
                    <span className="muted">Authorized Recipient:</span>{" "}
                    <strong>{advocate?.display_name || advocate?.full_name || "Assigned Advocate"}</strong> (Advocate ID #{complaint.assigned_lawyer_id})
                  </div>

                  <button
                    type="submit"
                    className="button button-primary button-wide mt-3"
                    disabled={paymentBusy}
                  >
                    {paymentBusy ? "Generating Invoice…" : "Generate Payment Invoice"}
                  </button>
                </form>
              )}

              {modalTab === "verify" && selectedPendingPayment && (
                <div className="payment-verify-view">
                  <div className="invoice-summary-banner">
                    <div className="inv-badge">INVOICE: {selectedPendingPayment.payment_reference}</div>
                    <div className="inv-amount">
                      {selectedPendingPayment.currency} {selectedPendingPayment.amount?.toLocaleString()}
                    </div>
                    <p className="inv-purpose">{selectedPendingPayment.purpose}</p>
                    <span className={`status-badge status-${selectedPendingPayment.status}`}>
                      Status: {selectedPendingPayment.status}
                    </span>
                  </div>

                  {selectedPendingPayment.status === "pending" ? (
                    <form onSubmit={handleVerifyPayment} className="verify-form mt-3">
                      <h4>Provide Blockchain Transaction Proof</h4>
                      <p className="muted">
                        Submit the 66-character EVM transaction hash from your wallet on {networkInfo?.name || "Sepolia Testnet"}.
                      </p>

                      <label className="field-group">
                        <span>Transaction Hash (0x…)</span>
                        <input
                          type="text"
                          value={txHashInput}
                          onChange={(e) => setTxHashInput(e.target.value)}
                          placeholder="0x71c... (66 characters hex)"
                          maxLength={66}
                          required
                        />
                      </label>

                      <div className="hash-actions-row mt-2">
                        <button
                          type="button"
                          className="button button-outline button-xs"
                          onClick={generateSimulatedTxHash}
                        >
                          ⚡ Generate Valid Sepolia Testnet Tx Hash
                        </button>
                        <button
                          type="button"
                          className="button button-danger button-xs"
                          onClick={() => handleCancelPayment(selectedPendingPayment.payment_reference)}
                        >
                          Cancel Invoice
                        </button>
                      </div>

                      <button
                        type="submit"
                        className="button button-primary button-wide mt-3"
                        disabled={verifyingPayment || !txHashInput.trim()}
                      >
                        {verifyingPayment ? "Verifying On-Chain Proof…" : "Verify Proof & Complete Payment"}
                      </button>
                    </form>
                  ) : (
                    <div className="verified-success-details mt-3">
                      <h4>✅ Blockchain Proof Confirmed</h4>
                      <div className="audit-proof-grid">
                        <div>
                          <span className="muted">Network:</span>{" "}
                          <strong>{selectedPendingPayment.blockchain?.network || "Sepolia Testnet"}</strong>
                        </div>
                        <div>
                          <span className="muted">Transaction Hash:</span>{" "}
                          <code>{selectedPendingPayment.blockchain?.tx_hash}</code>
                        </div>
                        <div>
                          <span className="muted">Audit Integrity Digest:</span>{" "}
                          <code className="audit-hash-snippet">{selectedPendingPayment.blockchain?.audit_hash}</code>
                        </div>
                        <div>
                          <span className="muted">Confirmations:</span>{" "}
                          <strong>{selectedPendingPayment.blockchain?.confirmations || 1} Block Confirmations</strong>
                        </div>
                        {selectedPendingPayment.blockchain?.explorer_url && (
                          <div>
                            <span className="muted">Explorer Link:</span>{" "}
                            <a
                              href={selectedPendingPayment.blockchain.explorer_url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-link"
                            >
                              View on Block Explorer ↗
                            </a>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {modalTab === "history" && (
                <div className="payment-history-view">
                  {payments.length === 0 ? (
                    <p className="muted text-center py-4">No payment transactions recorded for this matter yet.</p>
                  ) : (
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Reference</th>
                            <th>Amount</th>
                            <th>Purpose</th>
                            <th>Status</th>
                            <th>Blockchain Verification</th>
                            <th>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {payments.map((p) => (
                            <tr key={p.payment_reference}>
                              <td>
                                <strong>{p.payment_reference}</strong>
                                <small className="d-block muted">{formatDate(p.created_at)}</small>
                              </td>
                              <td>
                                <strong>{p.currency} {p.amount?.toLocaleString()}</strong>
                              </td>
                              <td>
                                <span>{p.purpose}</span>
                              </td>
                              <td>
                                <span className={`status-badge status-${p.status}`}>
                                  {p.status}
                                </span>
                              </td>
                              <td>
                                {p.blockchain?.verified ? (
                                  <div>
                                    <span className="verified-tag">✓ Verified Proof</span>
                                    <small className="d-block muted">
                                      Tx: {p.blockchain.tx_hash ? `${p.blockchain.tx_hash.slice(0, 10)}…${p.blockchain.tx_hash.slice(-6)}` : "Confirmed"}
                                    </small>
                                  </div>
                                ) : (
                                  <span className="muted">Pending Proof</span>
                                )}
                              </td>
                              <td>
                                {p.status === "pending" && !lawyer ? (
                                  <button
                                    type="button"
                                    className="button button-primary button-xs"
                                    onClick={() => {
                                      setSelectedPendingPayment(p);
                                      setModalTab("verify");
                                    }}
                                  >
                                    Verify
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="button button-outline button-xs"
                                    onClick={() => {
                                      setSelectedPendingPayment(p);
                                      setModalTab("verify");
                                    }}
                                  >
                                    Details
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CaseDetailPage() {
  const { language, t } = useI18n();
  const { id } = useParams();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab") || "overview";
  const [activeTab, setActiveTab] = useState(tabParam);

  useEffect(() => {
    const t = searchParams.get("tab");
    if (t && ["overview", "direct_chat", "ai_assistant", "documents"].includes(t)) {
      setActiveTab(t);
    }
  }, [searchParams]);

  const switchTab = (tab) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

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
        setError("This case matter was not found in the complaints available to your account.");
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

  useEffect(() => {
    void load();
  }, [load]);

  const accept = async () => {
    if (!caseItem || !window.confirm(`Accept “${caseItem.title}” as an assigned case matter?`)) return;
    setBusy("accept");
    setActionError("");
    try {
      await apiPost(`/api/complaints/${id}/accept`, {});
      await load();
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setBusy("");
    }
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
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setBusy("");
    }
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
      const result = await apiPost(`/api/complaints/${id}/chat`, { message: prompt, language });
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content: result.answer,
          citations: result.citations || [],
          analysis: result.analysis,
        },
      ]);
    } catch (requestError) {
      setChatError(requestError.message);
      setMessages((current) =>
        current.filter(
          (message, index) =>
            !(index === current.length - 1 && message.role === "user" && message.content === prompt),
        ),
      );
      setChatInput(prompt);
    } finally {
      setBusy("");
    }
  };

  const generateDossier = async () => {
    if (!window.confirm("Generate an official PDF legal intake dossier for this case?")) return;
    setBusy("document");
    setActionError("");
    try {
      await apiPost(`/api/complaints/${id}/documents`, {});
      const result = await apiGet(`/api/complaints/${id}/documents`);
      setDocuments(result.documents || []);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setBusy("");
    }
  };

  const download = async (document) => {
    setBusy(`download-${document.id}`);
    setActionError("");
    try {
      await downloadFile(
        `/api/complaints/${id}/documents/${document.id}/download`,
        document.file_name || "legal-dossier.pdf",
      );
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setBusy("");
    }
  };

  if (loading) return <Loading label="Loading matter details…" />;
  if (error) {
    return (
      <div className="case-detail-wrap">
        <PageHeading eyebrow="Matter Workspace" title="Case Unavailable" />
        <Notice tone="error">{error}</Notice>
        <Link className="button button-outline mt-3" to="/cases">
          ← Back to Cases
        </Link>
      </div>
    );
  }
  if (!caseItem) return null;

  return (
    <div className="case-detail-wrap">
      <PageHeading
        eyebrow={`Case Matter #${caseItem.id}`}
        title={caseItem.title}
        description={`Submitted on ${formatDate(caseItem.created_at)} · Category: ${caseItem.category || "General"}`}
        actions={<StatusBadge status={caseItem.status} />}
      />

      {actionError && <Notice tone="error">{actionError}</Notice>}
      {location.state?.submitted && (
        <Notice tone="success">
          Your complaint was registered successfully. Case ID: #{caseItem.id}.
        </Notice>
      )}

      {lawyer && !assigned ? (
        <section className="panel case-section">
          <h2>Review Matter Request</h2>
          <p>{caseItem.description}</p>
          <Notice tone="info">
            Full case details, evidence documents and consultation chat become available upon accepting the matter.
          </Notice>
          <button
            className="button button-primary"
            onClick={accept}
            disabled={busy === "accept"}
          >
            {busy === "accept" ? "Accepting Matter…" : "Accept Case"}
          </button>
        </section>
      ) : (
        <>
          <div className="case-detail-tabs-bar">
            <button
              className={`case-tab-btn ${activeTab === "overview" ? "active" : ""}`}
              onClick={() => switchTab("overview")}
            >
              ▤ Overview & Timeline
            </button>
            <button
              className={`case-tab-btn ${activeTab === "direct_chat" ? "active" : ""}`}
              onClick={() => switchTab("direct_chat")}
            >
              💬 Direct Advocate-Client Chat & Payments
            </button>
            <button
              className={`case-tab-btn ${activeTab === "ai_assistant" ? "active" : ""}`}
              onClick={() => switchTab("ai_assistant")}
            >
              ✧ Legal AI Analysis
            </button>
            <button
              className={`case-tab-btn ${activeTab === "documents" ? "active" : ""}`}
              onClick={() => switchTab("documents")}
            >
              ▤ Dossiers & Files ({documents.length})
            </button>
          </div>

          {activeTab === "direct_chat" && (
            caseItem.assigned_lawyer_id ? (
              <DirectCaseChat caseId={caseItem.id} complaint={caseItem} />
            ) : (
              <section className="panel case-section">
                <PanelTitle icon="🔒" title="Direct Channel Pending Acceptance" />
                <Notice tone="info">
                  Direct confidential messaging and matter retainer payments are enabled immediately after an advocate accepts this matter.
                </Notice>
              </section>
            )
          )}

          {activeTab === "ai_assistant" && (
            <section className="panel case-section">
              <PanelTitle icon="✧" title="Matter Consultation & Legal AI" />
              <p className="muted">
                Ask case-specific legal inquiries with citations to relevant legal authorities.
              </p>

              <div className="chat-messages" aria-live="polite">
                {messages.length ? (
                  messages.map((message, index) => (
                    <div
                      className={`chat-message ${message.role}`}
                      key={`${message.role}-${index}`}
                    >
                      <strong>{message.role === "user" ? "You" : "Legal AI Assistant"}</strong>
                      {message.role === "assistant" ? (
                        <MarkdownAnswer text={message.content} />
                      ) : (
                        <p>{message.content}</p>
                      )}
                      {message.role === "assistant" && (
                        <>
                          <CorrectionSuggestions analysis={message.analysis} t={t} />
                          <CitationDetails citations={message.citations} />
                        </>
                      )}
                    </div>
                  ))
                ) : (
                  <p className="muted">No messages in this case consultation chat yet.</p>
                )}
              </div>

              {chatError && <Notice tone="error">{chatError}</Notice>}
              {historyUnavailable && (
                <Notice tone="info">
                  Prior message history is not persisted on this backend version. New messages operate normally for this matter.
                </Notice>
              )}

              <form className="chat-form" onSubmit={sendMessage}>
                <label className="sr-only" htmlFor="case-question">
                  Your Question
                </label>
                <textarea
                  id="case-question"
                  value={chatInput}
                  onChange={(event) => setChatInput(event.target.value)}
                  maxLength="4000"
                  rows="3"
                  placeholder="Ask a question about this matter…"
                />
                <button
                  className="button button-primary"
                  disabled={busy === "chat" || !chatInput.trim()}
                >
                  {busy === "chat" ? "Analyzing…" : "Send Inquiry"}
                </button>
              </form>
            </section>
          )}

          {activeTab === "documents" && (
            <section className="panel case-section">
              <PanelTitle icon="▤" title="Case Documents & Generated Dossiers" />
              {documentsError && <Notice tone="error">{documentsError}</Notice>}
              {documents.length ? (
                documents.map((document) => (
                  <div className="document-row" key={document.id}>
                    <div className="doc-meta">
                      <strong>{document.file_name}</strong>
                      <small>{document.document_type?.replaceAll("_", " ")}</small>
                    </div>
                    <button
                      className="button button-outline button-xs"
                      onClick={() => download(document)}
                      disabled={busy === `download-${document.id}`}
                    >
                      {busy === `download-${document.id}` ? "Downloading…" : "Download"}
                    </button>
                  </div>
                ))
              ) : (
                <p className="muted">No generated PDF dossier is available for this case yet.</p>
              )}

              {lawyer && (
                <button
                  className="button button-primary button-small button-wide mt-3"
                  onClick={generateDossier}
                  disabled={busy === "document"}
                >
                  {busy === "document" ? "Generating Dossier…" : "Generate PDF Dossier"}
                </button>
              )}
            </section>
          )}

          {activeTab === "overview" && (
            <div className="case-layout">
              <div className="case-main-column">
                <section className="panel case-section">
                  <PanelTitle icon="▤" title="Complaint Facts & Description" />
                  <p className="complaint-body">{caseItem.description}</p>
                  {caseItem.extracted_data && <NlpDetails extraction={caseItem.extracted_data} />}
                </section>

                <section className="panel case-section">
                  <PanelTitle icon="◷" title="Chronological Status History" />
                  {updatesError && <Notice tone="error">{updatesError}</Notice>}
                  {updates.length ? (
                    <ol className="timeline">
                      {updates.map((item) => (
                        <li key={item.id}>
                          <span className="timeline-dot" aria-hidden="true" />
                          <div className="timeline-content">
                            <div className="timeline-header">
                              <StatusBadge status={item.status} />
                              <time>{formatDate(item.created_at)}</time>
                            </div>
                            <p>{sanitizeAdvocateTerms(item.message)}</p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="muted">No case progress updates have been recorded yet.</p>
                  )}

                  {lawyer && (
                    <form className="status-form" onSubmit={postUpdate}>
                      <h3>Post Verified Case Update</h3>
                      <label className="field-group">
                        <span>Matter Status</span>
                        <select value={status} onChange={(event) => setStatus(event.target.value)}>
                          {STATUS_OPTIONS.map((item) => (
                            <option key={item} value={item}>
                              {statusLabel(item)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field-group">
                        <span>Progress Message</span>
                        <textarea
                          rows="3"
                          value={statusMessage}
                          onChange={(event) => setStatusMessage(event.target.value)}
                          maxLength="2000"
                          required
                          placeholder="Share a clear, professional update with the client…"
                        />
                      </label>
                      <button
                        className="button button-primary button-small"
                        disabled={busy === "update" || !statusMessage.trim()}
                      >
                        {busy === "update" ? "Saving…" : "Post Update"}
                      </button>
                    </form>
                  )}
                </section>
              </div>

              <aside className="case-side-column">
                <section className="panel case-section">
                  <PanelTitle icon="▤" title="Case Documents" />
                  {documentsError && <Notice tone="error">{documentsError}</Notice>}
                  {documents.length ? (
                    documents.map((document) => (
                      <div className="document-row" key={document.id}>
                        <div className="doc-meta">
                          <strong>{document.file_name}</strong>
                          <small>{document.document_type?.replaceAll("_", " ")}</small>
                        </div>
                        <button
                          className="button button-outline button-xs"
                          onClick={() => download(document)}
                          disabled={busy === `download-${document.id}`}
                        >
                          {busy === `download-${document.id}` ? "Downloading…" : "Download"}
                        </button>
                      </div>
                    ))
                  ) : (
                    <p className="muted">No generated PDF dossier is available for this case yet.</p>
                  )}

                  {lawyer && (
                    <button
                      className="button button-primary button-small button-wide mt-3"
                      onClick={generateDossier}
                      disabled={busy === "document"}
                    >
                      {busy === "document" ? "Generating Dossier…" : "Generate PDF Dossier"}
                    </button>
                  )}
                </section>
              </aside>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function DocumentsPage() {
  const { session } = useAuth();
  const { t } = useI18n();
  const { complaints, loading, error } = useComplaints();
  const documentsResult = useGeneratedDocuments(
    complaints,
    !loading && !error,
    Number(session.user.id),
  );
  const { documents, loading: docLoading, error: docError } = documentsResult;
  const [busyId, setBusyId] = useState(null);
  const [busyAction, setBusyAction] = useState("");
  const [actionError, setActionError] = useState("");

  const download = async (document) => {
    setBusyId(document.id);
    setBusyAction("download");
    setActionError("");
    try {
      await downloadFile(
        `/api/complaints/${document.complaint_id}/documents/${document.id}/download`,
        document.file_name || "legal-dossier.pdf",
      );
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setBusyId(null);
      setBusyAction("");
    }
  };

  const remove = async (document) => {
    if (!window.confirm(`Delete "${document.file_name}"? This cannot be undone.`)) return;
    setBusyId(document.id);
    setBusyAction("delete");
    setActionError("");
    try {
      await apiDelete(`/api/complaints/${document.complaint_id}/documents/${document.id}`);
      documentsResult.setDocuments((current) =>
        current.filter(
          (item) => item.id !== document.id || item.complaint_id !== document.complaint_id,
        ),
      );
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setBusyId(null);
      setBusyAction("");
    }
  };

  return (
    <>
      <PageHeading
        eyebrow={t("documents")}
        title={t("documentsTitle")}
        description={t("documentsDescription")}
      />
      {(error || docError || actionError) && (
        <Notice tone="error">{actionError || error || docError}</Notice>
      )}

      {loading || docLoading ? (
        <Loading label={`${t("loading")} ${t("documents")}…`} />
      ) : documents.length ? (
        <section className="panel list-panel">
          {documents.map((document) => (
            <div
              className="document-row document-row-large"
              key={`${document.complaint_id}-${document.id}`}
            >
              <div className="doc-meta">
                <strong>{document.file_name}</strong>
                <small>
                  {document.case_title} · {t("generatedLabel")} {formatDate(document.created_at)}
                </small>
              </div>
              <div className="document-actions">
                <button
                  className="icon-action-btn document-action-icon"
                  onClick={() => download(document)}
                  disabled={busyId === document.id}
                  title={busyId === document.id && busyAction === "download" ? `${t("download")}…` : `${t("download")} PDF`}
                  aria-label={busyId === document.id && busyAction === "download" ? `${t("download")}…` : `${t("download")} PDF`}
                >
                  <ControlIcon name="download" />
                </button>
                <button
                  className="icon-action-btn document-action-icon document-delete-action"
                  onClick={() => remove(document)}
                  disabled={busyId === document.id}
                  title={busyId === document.id && busyAction === "delete" ? `${t("delete")}…` : `${t("delete")} ${document.file_name}`}
                  aria-label={`Delete ${document.file_name}`}
                >
                  <ControlIcon name="trash" />
                </button>
              </div>
            </div>
          ))}
        </section>
      ) : (
        <EmptyState title={t("noGeneratedDocuments")}>{t("documentHelp")}</EmptyState>
      )}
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
    Promise.allSettled(
      accessibleCases.map(async (item) => {
        const result = await apiGet(`/api/complaints/${item.id}/documents`);
        return (result.documents || []).map((document) => ({
          ...document,
          case_title: item.title,
        }));
      }),
    )
      .then((results) => {
        if (!current) return;
        setDocuments(
          results.flatMap((result) => (result.status === "fulfilled" ? result.value : [])),
        );
        if (results.some((result) => result.status === "rejected")) {
          setError("Some case documents could not be loaded.");
        }
      })
      .finally(() => {
        if (current) {
          setLoading(false);
          setReady(true);
        }
      });
    return () => {
      current = false;
    };
  }, [complaints, enabled, isLawyer, userId]);

  return { documents, setDocuments, loading, error, ready };
}

function formatRelativeTime(dateString) {
  if (!dateString) return "";
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const diffSec = Math.floor((now - date) / 1000);
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Intl.DateTimeFormat("en-IN", { month: "short", day: "numeric" }).format(date);
}

function AssistantPage() {
  const { t } = useI18n();
  const [conversations, setConversations] = useState([]);
  const [currentConversationId, setCurrentConversationId] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const historyDrawerOpenRef = useRef(false);
  const historyTriggerRef = useRef(null);
  const historyCloseRef = useRef(null);

  const [messages, setMessages] = useState([]);
  const [prompt, setPrompt] = useState("");
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [readingFiles, setReadingFiles] = useState(false);
  const chatRef = useRef(null);
  const promptComposerRef = useRef(null);
  const streamControllerRef = useRef(null);
  const busyRef = useRef(false);
  const conversationLoadIdRef = useRef(0);

  const closeHistoryDrawer = useCallback(() => {
    const wasOpen = historyDrawerOpenRef.current;
    historyDrawerOpenRef.current = false;
    setHistoryDrawerOpen(false);
    if (wasOpen) historyTriggerRef.current?.focus();
  }, []);

  const openHistoryDrawer = () => {
    historyDrawerOpenRef.current = true;
    setHistoryDrawerOpen(true);
  };

  const selectConversation = useCallback(async (convId) => {
    if (busyRef.current) return;
    const requestId = ++conversationLoadIdRef.current;
    streamControllerRef.current?.abort();
    setCurrentConversationId(convId);
    setMessages([]);
    setPrompt("");
    setFiles([]);
    setError("");
    closeHistoryDrawer();
    try {
      const response = await apiGet(`/api/assistant/conversations/${convId}`);
      if (requestId === conversationLoadIdRef.current && response?.conversation?.messages) {
        setMessages(response.conversation.messages);
      }
    } catch (err) {
      if (requestId === conversationLoadIdRef.current) {
        setCurrentConversationId(null);
        setError(err.message || t("error"));
      }
    }
  }, [closeHistoryDrawer, t]);

  const loadConversations = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError("");
    try {
      const response = await apiGet("/api/assistant/conversations");
      setConversations(response.conversations || []);
    } catch (err) {
      setHistoryError(err.message || t("error"));
    } finally {
      setHistoryLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadConversations();
    return () => {
      streamControllerRef.current?.abort();
    };
  }, [loadConversations]);

  useEffect(() => {
    resizeComposer(promptComposerRef.current);
  }, [prompt]);

  useEffect(() => {
    if (!historyDrawerOpen) return;
    historyCloseRef.current?.focus();
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeHistoryDrawer();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeHistoryDrawer, historyDrawerOpen]);

  useEffect(() => {
    const chat = chatRef.current;
    if (chat) chat.scrollTop = chat.scrollHeight;
  }, [messages, busy]);

  const startNewChat = () => {
    if (busyRef.current) return;
    conversationLoadIdRef.current += 1;
    streamControllerRef.current?.abort();
    setCurrentConversationId(null);
    setMessages([]);
    setPrompt("");
    setFiles([]);
    setError("");
    closeHistoryDrawer();
  };

  const deleteConversation = async (event, convId) => {
    event.stopPropagation();
    if (busyRef.current) return;
    try {
      await apiDelete(`/api/assistant/conversations/${convId}`);
      const updated = conversations.filter((c) => c.id !== convId);
      setConversations(updated);
      if (currentConversationId === convId) {
        if (updated.length > 0) {
          selectConversation(updated[0].id);
        } else {
          startNewChat();
        }
      }
    } catch (err) {
      setError(err.message || t("error"));
    }
  };

  const addFiles = async (event) => {
    const selected = Array.from(event.target.files || []);
    event.target.value = "";
    setError("");
    if (selected.length === 0) return;
    if (selected.some((file) => !/\.(txt|md)$/i.test(file.name) || file.size > 1024 * 1024)) {
      setError(t("assistantFileType"));
      return;
    }
    if (files.length + selected.length > 3) {
      setError(t("assistantFileLimit"));
      return;
    }
    setReadingFiles(true);
    try {
      const additions = await Promise.all(
        selected.map(async (file) => {
          if (typeof file.text !== "function") {
            throw new Error("File reading is not supported by this browser.");
          }
          return {
            id: `${file.name}-${file.lastModified}-${Math.random()}`,
            name: file.name,
            size: file.size,
            text: await file.text(),
          };
        }),
      );
      const next = [...files, ...additions];
      if (
        next.reduce((total, file) => total + file.text.length + file.name.length + 8, 0) >
        12000
      ) {
        setError(t("assistantTextLimit"));
        return;
      }
      setFiles(next);
    } catch {
      setError(`${t("error")} Could not read the selected .txt or .md file. Please retry.`);
    } finally {
      setReadingFiles(false);
    }
  };

  const send = async (event) => {
    if (event) event.preventDefault();
    if (busyRef.current) return;
    const question = prompt.trim();
    if (!question) return;
    if (question.length > 4000) {
      setError(t("assistantPromptLimit"));
      return;
    }
    const context = files.map((file) => `File: ${file.name}\n${file.text}`).join("\n\n");
    setPrompt("");
    setError("");
    setFiles([]);

    const userId = `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const assistantId = `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const next = [...messages, { id: userId, role: "user", content: question }];
    setMessages([
      ...next,
      {
        id: assistantId,
        role: "assistant",
        content: "",
        citations: [],
        analysis: null,
        streaming: true,
      },
    ]);
    busyRef.current = true;
    setBusy(true);

    const history = [];
    let historyLength = 0;
    for (const message of next.slice(0, -1).slice(-4).reverse()) {
      const messageLength = message.content.length;
      if (messageLength > 4000 || historyLength + messageLength > 8000) continue;
      history.unshift({ role: message.role, content: message.content });
      historyLength += messageLength;
    }

    const controller = new AbortController();
    streamControllerRef.current = controller;
    let activeConversationId = currentConversationId;
    let userMessageSaved = false;
    let assistantAnswer = "";
    const conversationTitle = question.length > 50
      ? `${question.slice(0, 47).trimEnd()}...`
      : question;

    try {
      if (!activeConversationId) {
        const created = await apiPost("/api/assistant/conversations", {
          title: question,
        });
        activeConversationId = created.conversation.id;
        setCurrentConversationId(activeConversationId);
      }

      await apiPost(
        `/api/assistant/conversations/${activeConversationId}/messages`,
        { id: userId, role: "user", content: question },
      );
      userMessageSaved = true;
      setConversations((previous) => {
        const existing = previous.find((item) => item.id === activeConversationId);
        const updatedAt = new Date().toISOString();
        const item = {
          id: activeConversationId,
          title: existing?.title === "New Discussion"
            ? conversationTitle
            : existing?.title || conversationTitle,
          created_at: existing?.created_at || updatedAt,
          updated_at: updatedAt,
          last_message: question,
          message_count: (existing?.message_count || 0) + 1,
        };
        return [item, ...previous.filter((conversation) => conversation.id !== activeConversationId)];
      });

      await apiPostStream(
        "/api/assistant/stream",
        {
          prompt: question,
          history,
          context,
          conversation_id: activeConversationId,
          user_message_id: userId,
          assistant_message_id: assistantId,
        },
        (eventName, data) => {
          if (eventName === "analysis") {
            setMessages((current) =>
              current.map((item) =>
                item.id === assistantId ? { ...item, analysis: data } : item,
              ),
            );
          } else if (eventName === "sources") {
            setMessages((current) =>
              current.map((item) =>
                item.id === assistantId ? { ...item, citations: data.citations || [] } : item,
              ),
            );
          } else if (eventName === "delta") {
            assistantAnswer += data.text;
            setMessages((current) =>
              current.map((item) =>
                item.id === assistantId ? { ...item, content: item.content + data.text } : item,
              ),
            );
          } else if (eventName === "reset") {
            assistantAnswer = data.text || "";
            setMessages((current) =>
              current.map((item) =>
                item.id === assistantId
                  ? { ...item, content: data.text, citations: [], streaming: true }
                  : item,
              ),
            );
          } else if (eventName === "done") {
            setMessages((current) =>
              current.map((item) =>
                item.id === assistantId
                  ? {
                      ...item,
                      citations: data.citations || [],
                      language: "en",
                      streaming: false,
                    }
                  : item,
              ),
            );
            if (data.conversation_id || activeConversationId) {
              const activeCid = data.conversation_id || activeConversationId;
              setConversations((previous) => {
                const existingIdx = previous.findIndex((item) => item.id === activeCid);
                const updatedItem = {
                  id: activeCid,
                  title: conversationTitle,
                  updated_at: new Date().toISOString(),
                  last_message: assistantAnswer.slice(0, 120),
                  message_count: existingIdx >= 0
                    ? (previous[existingIdx].message_count || 0) + 1
                    : 2,
                };
                if (existingIdx >= 0) {
                  const copy = [...previous];
                  copy.splice(existingIdx, 1);
                  return [updatedItem, ...copy];
                }
                return [updatedItem, ...previous];
              });
            }
          }
        },
        controller.signal,
      );
    } catch (requestError) {
      if (controller.signal.aborted) return;
      setError(requestError.message);
      setMessages((current) => current.filter((item) => (
        item.id !== assistantId && (userMessageSaved || item.id !== userId)
      )));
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
      {historyDrawerOpen && createPortal(
        <>
          <button
            type="button"
            className="assistant-drawer-backdrop"
            onClick={closeHistoryDrawer}
            aria-label={t("closeChatHistory")}
          />
          <aside
            id="assistant-history-drawer"
            className="assistant-history-drawer drawer-open"
            role="dialog"
            aria-modal="true"
            aria-label={t("chatHistoryTitle")}
          >
            <div className="drawer-header history-drawer-header">
              <div className="drawer-title-group">
                <h2>{t("chatHistoryTitle")}</h2>
                <span className="drawer-count-chip">{conversations.length}</span>
              </div>
              <div className="drawer-header-actions">
                <button
                  type="button"
                  className="button button-primary button-xs new-chat-drawer-btn"
                  onClick={startNewChat}
                >
                  ＋ {t("newChat")}
                </button>
                <button
                  ref={historyCloseRef}
                  type="button"
                  className="drawer-close-btn"
                  onClick={closeHistoryDrawer}
                  aria-label={t("closeChatHistory")}
                  title={t("closeChatHistory")}
                >
                  ✕
                </button>
              </div>
            </div>

            {historyLoading ? (
              <div className="history-loading-indicator" role="status">
                <span className="loading-dot" aria-hidden="true" />
                <span>{t("loadingConversations")}</span>
              </div>
            ) : historyError ? (
              <div className="history-error-box" role="alert">
                <p>{historyError}</p>
                <button
                  type="button"
                  className="button button-outline button-small"
                  onClick={() => loadConversations()}
                >
                  {t("retry")}
                </button>
              </div>
            ) : conversations.length === 0 ? (
              <div className="history-empty-box">
                <p>{t("noConversations")}</p>
                <small>{t("conversationsSavedHere")}</small>
              </div>
            ) : (
              <div className="history-list" role="list">
                {conversations.map((item) => {
                  const isActive = item.id === currentConversationId;
                  return (
                    <div
                      key={item.id}
                      role="listitem"
                      className={`history-card ${isActive ? "active" : ""}`}
                    >
                      <button
                        type="button"
                        className="history-card-body"
                        onClick={() => selectConversation(item.id)}
                        aria-current={isActive ? "true" : undefined}
                      >
                        <strong className="history-card-title">{item.title}</strong>
                        {item.last_message && (
                          <span className="history-card-snippet">{item.last_message}</span>
                        )}
                        <span className="history-card-time">
                          {formatRelativeTime(item.updated_at)}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="icon-action-btn delete-chat-btn"
                        onClick={(e) => deleteConversation(e, item.id)}
                        title={t("deleteConversation")}
                        aria-label={t("deleteConversation")}
                      >
                        <ControlIcon name="trash" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </aside>
        </>,
        document.body,
      )}

      <div className="assistant-layout">
        <section className="panel assistant-main-panel">
          <div className="assistant-chat-toolbar">
            <button
              ref={historyTriggerRef}
              type="button"
              className="button button-outline history-toggle-btn"
              onClick={openHistoryDrawer}
              aria-expanded={historyDrawerOpen}
              aria-controls={historyDrawerOpen ? "assistant-history-drawer" : undefined}
              aria-label={`${t("history")} (${conversations.length})`}
            >
              {t("history")}
              {conversations.length > 0 && (
                <span className="history-count-badge">{conversations.length}</span>
              )}
            </button>
          </div>

          <div
            ref={chatRef}
            className="assistant-chat"
            aria-label={t("chatHistoryTitle")}
            aria-live="polite"
            aria-busy={busy}
          >
            {messages.length > 0 && (
              messages.map((message, index) => (
                <div
                  className={`chat-message ${message.role}`}
                  key={message.id || `${message.role}-${index}`}
                >
                  <strong>{message.role === "user" ? t("assistantYou") : t("legalAssistantTitle")}</strong>
                  {message.role === "assistant" ? (
                    <MarkdownAnswer
                      text={message.content || (message.streaming ? t("assistantReplyLoading") : "")}
                    />
                  ) : (
                    <p>{message.content}</p>
                  )}
                  {message.role === "assistant" && (
                    <>
                      <CitationDetails citations={message.citations} />
                    </>
                  )}
                </div>
              ))
            )}
          </div>

          {error && <Notice tone="error">{error}</Notice>}
          {readingFiles && (
            <p className="assistant-feedback" role="status">
              <span className="loading-dot" />
              {t("assistantFileRead")}
            </p>
          )}

          {files.length > 0 && (
            <ul className="assistant-file-list" aria-label={t("attachedFilesLabel")}>
              {files.map((file) => (
                <li key={file.id}>
                  <span>
                    <ControlIcon name="attach" />
                    <span>
                      <strong>
                        {file.name} · {Math.ceil(file.size / 1024)} KB
                      </strong>
                      <small>
                        {file.text.slice(0, 140)}
                        {file.text.length > 140 ? "…" : ""}
                      </small>
                    </span>
                  </span>
                  <button
                    className="icon-action-btn remove-file-btn"
                    type="button"
                    onClick={() => setFiles((current) => current.filter((item) => item.id !== file.id))}
                    title={`${t("remove")} ${file.name}`}
                    aria-label={`${t("remove")} ${file.name}`}
                  >
                    <ControlIcon name="trash" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <form className="chat-form assistant-chat-form" onSubmit={send}>
            <label className="sr-only" htmlFor="assistant-prompt">
              {t("assistantEmptyTitle")}
            </label>
            <div className="assistant-composer-wrap">
              <textarea
                ref={promptComposerRef}
                id="assistant-prompt"
                rows="1"
                maxLength="4000"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    if (!busy && !readingFiles && prompt.trim()) {
                      send(event);
                    }
                  }
                }}
                placeholder={t("legalAssistantPlaceholder")}
                disabled={busy}
              />
              <div className="assistant-composer-toolbar">
                <div className="assistant-left-actions">
                  <VoiceInputButton
                    disabled={busy || readingFiles}
                    title="Voice input"
                    onTranscript={(text) => {
                      setPrompt((current) => (current ? `${current} ${text}` : text));
                      promptComposerRef.current?.focus();
                    }}
                  />
                  <label
                    className="icon-action-btn"
                    htmlFor="assistant-files"
                    title={t("attachTextDocuments")}
                    aria-label={t("attachTextDocuments")}
                  >
                    <ControlIcon name="attach" />
                  </label>
                  <input
                    id="assistant-files"
                    className="sr-only"
                    type="file"
                    accept=".txt,.md,text/plain,text/markdown"
                    multiple
                    onChange={addFiles}
                    disabled={busy || readingFiles}
                  />
                </div>

                <div className="assistant-right-actions">
                  <button
                    type="submit"
                    className="icon-action-btn compact-send-btn"
                    disabled={busy || readingFiles || !prompt.trim()}
                    title={busy ? t("analyzing") : t("sendQuestion")}
                    aria-label={busy ? t("analyzing") : t("sendQuestion")}
                  >
                    <ControlIcon name="send" />
                  </button>
                </div>
              </div>
            </div>
          </form>

        </section>
      </div>
    </>
  );
}

function KnowledgeTopicCard({ topic, onConsultAi }) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);

  return (
    <article className="panel knowledge-topic-card" id={`topic-${topic.id}`}>
      <div className="topic-card-header">
        <div>
          <h3>{topic.title}</h3>
          <p className="topic-card-summary">{topic.summary}</p>
        </div>
        <button
          type="button"
          className="button button-outline button-small topic-toggle-btn"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          aria-controls={`topic-body-${topic.id}`}
        >
          {expanded ? `${t("kbHideDetails")} ↑` : `${t("kbExplore")} ↓`}
        </button>
      </div>

      {expanded && (
        <div className="topic-card-body" id={`topic-body-${topic.id}`}>
          <div className="verified-statutes-box">
            <div className="verified-statutes-heading">
              <span className="verified-shield-icon" aria-hidden="true">✓</span>
              <strong>{t("kbVerifiedStatutes")}</strong>
            </div>
            <div className="verified-statutes-list">
              {topic.verified_statutes.map((statute, idx) => (
                <div key={idx} className="verified-statute-item">
                  <div className="statute-title-row">
                    <strong className="statute-act-name">{statute.act}</strong>
                    <span className="statute-section-tag">{statute.section}</span>
                  </div>
                  <small className="statute-authority">{statute.authority}</small>
                  <p className="statute-summary">{statute.summary}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="topic-details-grid">
            <div className="topic-section-column">
              <h4>{t("kbRights")}</h4>
              <ul className="topic-rights-list">
                {topic.key_rights.map((right, idx) => (
                  <li key={idx}>
                    <span className="check-bullet" aria-hidden="true">✔</span>
                    <span>{right}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="topic-section-column">
              <h4>{t("kbProcedure")}</h4>
              <ol className="topic-procedure-list">
                {topic.procedure.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ol>
            </div>
          </div>

          <div className="topic-action-footer">
            <div className="topic-ai-disclaimer">
              <span className="disclaimer-badge">{t("kbVerifiedStatutes")}</span>
              <span>{t("kbPrimaryLawDisclaimer")}</span>
            </div>
            <button
              type="button"
              className="button button-primary button-small consult-topic-btn"
              onClick={() => onConsultAi(topic)}
            >
              ✦ {t("kbAskAssistantAboutTopic")}
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

function KnowledgePage() {
  const { language, t } = useI18n();
  const [searchParams] = useSearchParams();
  const [categories, setCategories] = useState([]);
  const [categoryDetails, setCategoryDetails] = useState(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState("");
  const [loading, setLoading] = useState(true);
  const [categoryLoading, setCategoryLoading] = useState(false);
  const [error, setError] = useState("");

  // Interactive AI consultation for topic
  const [aiTopic, setAiTopic] = useState(null);
  const [aiQuestion, setAiQuestion] = useState("");
  const [aiResult, setAiResult] = useState(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const aiStreamRef = useRef(null);

  useEffect(() => {
    const cat = searchParams.get("category");
    if (!cat) {
      setSelectedCategoryId("");
    } else if (categories.some((category) => category.id === cat)) {
      setSelectedCategoryId(cat);
    }
  }, [categories, searchParams]);

  const fetchKnowledge = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await apiGet(
        `/api/knowledge/categories?language=${encodeURIComponent(language)}&metadata_only=true`,
      );
      const list = response.categories || [];
      setCategories(list);
      const catParam = searchParams.get("category");
      if (catParam && list.some((c) => c.id === catParam)) {
        setSelectedCategoryId(catParam);
      } else if (catParam) {
        setSelectedCategoryId("");
      }
    } catch (err) {
      setError(err.message || "Failed to load knowledge base categories.");
    } finally {
      setLoading(false);
    }
  }, [language, searchParams]);

  useEffect(() => {
    fetchKnowledge();
  }, [fetchKnowledge]);

  useEffect(() => {
    if (!selectedCategoryId || !categories.some((category) => category.id === selectedCategoryId)) {
      setCategoryDetails(null);
      setCategoryLoading(false);
      return undefined;
    }
    let active = true;
    setError("");
    setCategoryDetails(null);
    setCategoryLoading(true);
    apiGet(
      `/api/knowledge/categories/${encodeURIComponent(selectedCategoryId)}?language=${encodeURIComponent(language)}`,
    )
      .then((response) => {
        if (!active) return;
        setCategoryDetails(response.category);
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.message || t("error"));
        }
      })
      .finally(() => {
        if (active) setCategoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [categories, language, selectedCategoryId, t]);

  const handleConsultAi = (topic) => {
    setAiTopic(topic);
    setAiQuestion(topic.sample_question || `Explain legal remedies for ${topic.title}`);
    setAiResult(null);
    setAiError("");
    window.scrollTo({
      top: document.getElementById("knowledge-ai-consultation")?.offsetTop - 100 || 0,
      behavior: "smooth",
    });
  };

  const submitAiConsultation = async (e) => {
    e.preventDefault();
    if (!aiQuestion.trim() || aiBusy) return;
    setAiBusy(true);
    setAiError("");
    setAiResult({ answer: "", citations: [] });

    const statutesContext = (aiTopic?.verified_statutes || [])
      .map((s) => `${s.act} (${s.section}): ${s.summary}`)
      .join("\n");

    const controller = new AbortController();
    aiStreamRef.current = controller;

    try {
      await apiPostStream(
        "/api/llm/ask/stream",
        {
          prompt: aiQuestion.trim(),
          context: `Topic: ${aiTopic?.title || ""}\nGoverning Statutes:\n${statutesContext}`,
          language,
        },
        (eventName, data) => {
          if (eventName === "delta") {
            setAiResult((prev) => ({
              ...prev,
              answer: (prev?.answer || "") + data.text,
            }));
          } else if (eventName === "sources" || eventName === "done") {
            setAiResult((prev) => ({
              ...prev,
              ...(data.citations ? { citations: data.citations } : {}),
              ...(              eventName === "done"
              ? {
                  language: data.language || language,
                }
                : {}),
            }));
          }
        },
        controller.signal,
      );
    } catch (err) {
      if (!controller.signal.aborted) {
        setAiError(err.message || "The assistant could not complete the research query.");
      }
    } finally {
      setAiBusy(false);
      aiStreamRef.current = null;
    }
  };

  const activeCategory = categoryDetails?.id === selectedCategoryId
    ? categoryDetails
    : null;
  const categoryTopics = activeCategory?.topics || [];
  const activeTranslationStatus = activeCategory?.translation_status
    || categories.find((category) => category.id === selectedCategoryId)?.translation_status
    || "complete";

  return (
    <>
      <PageHeading
        eyebrow={t("knowledgeBase")}
        title={t("kbPageTitle")}
        description={t("kbPageDescription")}
      />

      <div className="knowledge-category-tabs" role="tablist" aria-label={t("kbCategoryTabs")}>
        {categories.map((cat) => {
          const isSelected = cat.id === selectedCategoryId;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              className={`category-tab-btn ${isSelected ? "active" : ""}`}
              onClick={() => {
                setSelectedCategoryId(cat.id);
                setAiTopic(null);
                setAiQuestion("");
                setAiResult(null);
                setAiError("");
              }}
            >
              <span className="category-tab-icon" aria-hidden="true">{cat.icon}</span>
              <span className="category-tab-name">{cat.name}</span>
              <span className="category-tab-count">({cat.topic_count ?? cat.topics.length})</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <Loading label={t("kbLoading")} />
      ) : error ? (
        <Notice tone="error">{error}</Notice>
      ) : !selectedCategoryId ? null : categoryLoading ? (
        <Loading label={t("kbLoading")} />
      ) : categoryTopics.length === 0 ? (
        <EmptyState title={t("kbEmpty")} />
      ) : (
        <>
          {activeTranslationStatus !== "complete" && (
            <Notice tone="warning">
              {activeTranslationStatus === "unverified"
                ? t("kbTranslationUnverified")
                : t("kbTranslationWarning")}
            </Notice>
          )}
          {activeCategory && (
            <div className="panel category-overview-card">
              <div className="category-overview-header">
                <span className="category-large-icon" aria-hidden="true">{activeCategory.icon}</span>
                <div>
                  <h2>{activeCategory.name}</h2>
                  <p className="category-tagline">{activeCategory.tagline}</p>
                </div>
              </div>
              <p className="category-full-description">{activeCategory.description}</p>
              <div className="governing-statutes-row">
                <span className="statute-header-label">{t("kbGoverningActs")}:</span>
                <div className="statute-pill-tags">
                  {activeCategory.governing_statutes.map((act, i) => (
                    <span key={i} className="statute-pill">{act}</span>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="knowledge-topics-grid" role="region" aria-label="Structured legal topics">
            {categoryTopics.map((topic) => (
              <KnowledgeTopicCard
                key={topic.id}
                topic={topic}
                onConsultAi={handleConsultAi}
              />
            ))}
          </div>

          {aiTopic && (
            <section className="panel topic-ai-consultation-panel" id="knowledge-ai-consultation">
              <div className="ai-consultation-header">
                <div>
                  <span className="ai-consultation-badge">✦ {t("kbInteractiveResearch")}</span>
                  <h3>{aiTopic.title}</h3>
                </div>
                <button
                  type="button"
                  className="icon-action-btn close-ai-btn"
                  onClick={() => setAiTopic(null)}
                  title={t("kbCloseConsultation")}
                  aria-label={t("kbCloseConsultation")}
                >
                  ✕
                </button>
              </div>

              <Notice tone="info">
                <strong>{t("kbSourceDisclosure")}:</strong> {t("kbSourceDisclosureText")}
              </Notice>

              <form className="topic-ai-form" onSubmit={submitAiConsultation}>
                <label htmlFor="topic-ai-prompt">{t("kbQuestion")}</label>
                <div className="topic-ai-input-row">
                  <textarea
                    id="topic-ai-prompt"
                    rows="3"
                    value={aiQuestion}
                    onChange={(e) => setAiQuestion(e.target.value)}
                    placeholder={t("kbQuestionPlaceholder")}
                    maxLength="4000"
                  />
                  <button
                    type="submit"
                    className="button button-primary"
                    disabled={aiBusy || !aiQuestion.trim()}
                  >
                    <ControlIcon name="send" />
                    <span>{aiBusy ? t("kbResearching") : t("kbResearch")}</span>
                  </button>
                </div>
              </form>

              {aiError && <Notice tone="error">{aiError}</Notice>}

              {aiBusy && (
                <div className="assistant-feedback" role="status">
                  <span className="loading-dot" />
                  <span>{t("kbConsulting")}</span>
                </div>
              )}

              {aiResult && aiResult.answer && (
                <article className="panel topic-ai-answer-card" aria-live="polite">
                  <h4>{t("kbAnswerAnalysis")}</h4>
                  <div className="topic-ai-answer-content">
                    <MarkdownAnswer text={aiResult.answer} />
                  </div>
                  {aiResult.citations && aiResult.citations.length > 0 && (
                    <CitationDetails citations={aiResult.citations} />
                  )}
                  <small className="topic-ai-footer-note">
                    {t("kbVerifiedStatutesNote")}
                  </small>
                </article>
              )}
            </section>
          )}
        </>
      )}
    </>
  );
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat("en-IN", {
        year: "numeric",
        month: "short",
        day: "numeric",
      }).format(date);
}

function statusLabel(status) {
  return (
    {
      submitted: "Submitted",
      under_review: "Under Review",
      assigned: "Assigned",
      in_progress: "In Progress",
      resolved: "Resolved",
      rejected: "Rejected",
      closed: "Closed",
    }[status] || status
  );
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

function NotificationsPage() {
  const { session } = useAuth();
  const { t } = useI18n();
  const lawyer = session.user.role === "lawyer";
  const { notifications, unreadCount, readIds, markAllRead, markRead } = useNotifications();
  const [filter, setFilter] = useState("all");

  const filtered = useMemo(() => {
    if (filter === "unread") return notifications.filter((n) => !readIds.includes(n.id));
    if (filter === "matters")
      return notifications.filter(
        (n) => n.category.includes("Matter") || n.category.includes("Case"),
      );
    return notifications;
  }, [notifications, filter, readIds]);

  return (
    <>
      <PageHeading
        eyebrow={lawyer ? "Advocate Practice Communications" : "Client Notification Center"}
        title={t("notificationsTitle")}
        description={
          lawyer
            ? "Stay informed on new client matter requests, intake evidence updates and case status transitions."
            : t("notificationsDescription")
        }
        actions={
          unreadCount > 0 && (
            <button className="button button-outline button-small" onClick={markAllRead}>
              ✓ {t("markAllRead")} ({unreadCount})
            </button>
          )
        }
      />

      <div className="notifications-toolbar">
        <div className="notification-filters">
          <button
            className={`filter-pill ${filter === "all" ? "active" : ""}`}
            onClick={() => setFilter("all")}
          >
            {t("allNotifications")} ({notifications.length})
          </button>
          <button
            className={`filter-pill ${filter === "unread" ? "active" : ""}`}
            onClick={() => setFilter("unread")}
          >
            {t("unreadNotifications")} ({unreadCount})
          </button>
          <button
            className={`filter-pill ${filter === "matters" ? "active" : ""}`}
            onClick={() => setFilter("matters")}
          >
            {t("caseUpdates")}
          </button>
        </div>
      </div>

      {filtered.length ? (
        <section className="panel list-panel">
          {filtered.map((item) => {
            const isUnread = !readIds.includes(item.id);
            return (
              <article
                key={item.id}
                className={`notification-card ${isUnread ? "is-unread" : ""}`}
                onClick={() => markRead(item.id)}
              >
                <div className="notification-indicator">
                  <span className={`notif-dot ${isUnread ? "dot-unread" : ""}`} />
                </div>
                <div className="notification-main">
                  <div className="notification-meta">
                    <span className="notif-cat-tag">{item.category}</span>
                    <time>{formatDate(item.timestamp)}</time>
                  </div>
                  <h3 className="notification-title">{item.title}</h3>
                  <p className="notification-message">{sanitizeAdvocateTerms(item.message)}</p>
                </div>
                <div className="notification-actions">
                  <Link
                    to={item.link}
                    className="button button-outline button-small"
                    onClick={() => markRead(item.id)}
                  >
                    {t("viewMatter")} →
                  </Link>
                </div>
              </article>
            );
          })}
        </section>
      ) : (
        <EmptyState title={t("notificationsEmpty")}>
          {filter === "unread"
            ? t("notificationsCaughtUp")
            : t("newCaseEvents")}
        </EmptyState>
      )}
    </>
  );
}

function SettingsPage() {
  const { session, logout, updateUser } = useAuth();
  const { t, preferenceError, preferenceNotice, savingLanguage } = useI18n();
  const lawyer = session.user.role === "lawyer";
  const [activeTab, setActiveTab] = useState("profile");

  // Profile Form State
  const [displayName, setDisplayName] = useState(
    session.user.display_name || session.user.full_name || "",
  );
  const [phone, setPhone] = useState(session.user.phone || "");
  const [profileMsg, setProfileMsg] = useState("");
  const [profileError, setProfileError] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  // Profile Picture State
  const [picMsg, setPicMsg] = useState("");
  const [picError, setPicError] = useState("");
  const [uploadingPic, setUploadingPic] = useState(false);
  const fileInputRef = useRef(null);

  // Notification Preferences State
  const defaultPrefs = {
    email_updates: true,
    case_status_alerts: true,
    direct_messages: true,
    payment_notices: true,
  };
  const [prefs, setPrefs] = useState(() => ({
    ...defaultPrefs,
    ...(session.user.notification_preferences || {}),
  }));
  const [prefNotice, setPrefNotice] = useState("");
  const [prefError, setPrefError] = useState("");
  const [savingPrefs, setSavingPrefs] = useState(false);

  // Password State
  const [pwdCurrent, setPwdCurrent] = useState("");
  const [pwdNew, setPwdNew] = useState("");
  const [pwdConfirm, setPwdConfirm] = useState("");
  const [pwdMsg, setPwdMsg] = useState("");
  const [pwdError, setPwdError] = useState("");
  const [savingPwd, setSavingPwd] = useState(false);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileError("");
    setProfileMsg("");
    if (!displayName.trim()) {
      setProfileError(t("displayNameRequired"));
      return;
    }
    setSavingProfile(true);
    try {
      const res = await apiPut("/api/auth/profile", {
        display_name: displayName.trim(),
        phone: phone.trim() || null,
      });
      if (res.user) {
        updateUser(res.user);
      }
      setProfileMsg(t("profileUpdated"));
    } catch (err) {
      setProfileError(err.message || "Could not update profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setPicError("");
    setPicMsg("");

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedTypes.includes(file.type.toLowerCase())) {
      setPicError("Invalid image format. Please select a JPG, PNG or WEBP image.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setPicError("Selected image exceeds 5 MB. Please choose a smaller image.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result;
      setUploadingPic(true);
      try {
        const res = await apiPost("/api/auth/profile/picture", { image: dataUrl });
        if (res.user) {
          updateUser(res.user);
        } else if (res.profile_picture) {
          updateUser({ profile_picture: res.profile_picture });
        }
        setPicMsg("Profile picture uploaded successfully.");
      } catch (err) {
        setPicError(err.message || "Could not upload profile picture.");
      } finally {
        setUploadingPic(false);
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    };
    reader.onerror = () => {
      setPicError("Failed to read image file.");
      if (fileInputRef.current) fileInputRef.current.value = "";
    };
    reader.readAsDataURL(file);
  };

  const handleRemovePicture = async () => {
    if (!window.confirm("Are you sure you want to remove your profile picture?")) return;
    setPicError("");
    setPicMsg("");
    setUploadingPic(true);
    try {
      const res = await apiDelete("/api/auth/profile/picture");
      if (res.user) {
        updateUser(res.user);
      } else {
        updateUser({ profile_picture: null });
      }
      setPicMsg("Profile picture removed successfully.");
    } catch (err) {
      setPicError(err.message || "Could not remove profile picture.");
    } finally {
      setUploadingPic(false);
    }
  };

  const handleTogglePref = async (key) => {
    const nextVal = !prefs[key];
    const nextPrefs = { ...prefs, [key]: nextVal };
    setPrefs(nextPrefs);
    setPrefError("");
    setPrefNotice("");
    setSavingPrefs(true);
    try {
      const res = await apiPut("/api/auth/profile", {
        notification_preferences: nextPrefs,
      });
      if (res.user) {
        updateUser(res.user);
      }
      setPrefNotice("Notification preferences updated and saved.");
      setTimeout(() => setPrefNotice(""), 3500);
    } catch (err) {
      setPrefError(err.message || "Could not save preferences.");
    } finally {
      setSavingPrefs(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPwdError("");
    setPwdMsg("");

    if (!pwdCurrent) {
      setPwdError("Please enter your current password.");
      return;
    }
    if (pwdNew.length < 8) {
      setPwdError("New password must be at least 8 characters.");
      return;
    }
    if (pwdNew !== pwdConfirm) {
      setPwdError("New password and confirmation do not match.");
      return;
    }

    setSavingPwd(true);
    try {
      const res = await apiPost("/api/auth/change-password", {
        current_password: pwdCurrent,
        new_password: pwdNew,
      });
      setPwdMsg(res.message || "Password changed successfully.");
      setPwdCurrent("");
      setPwdNew("");
      setPwdConfirm("");
    } catch (err) {
      setPwdError(err.message || "Failed to change password.");
    } finally {
      setSavingPwd(false);
    }
  };

  return (
    <>
      <PageHeading
        eyebrow={lawyer ? "Advocate Practice" : "Client Workspace"}
        title={t("accountSettingsTitle")}
        description={t("settingsDescription")}
      />

      <div className="settings-container">
        <div className="settings-tabs-bar">
          <button
            className={`settings-tab-btn ${activeTab === "profile" ? "active" : ""}`}
            onClick={() => setActiveTab("profile")}
          >
            👤 {t("profileIdentity")}
          </button>
          <button
            className={`settings-tab-btn ${activeTab === "preferences" ? "active" : ""}`}
            onClick={() => setActiveTab("preferences")}
          >
            ⚙ {t("preferences")}
          </button>
          <button
            className={`settings-tab-btn ${activeTab === "security" ? "active" : ""}`}
            onClick={() => setActiveTab("security")}
          >
            🔒 {t("securitySession")}
          </button>
          <button
            className={`settings-tab-btn ${activeTab === "compliance" ? "active" : ""}`}
            onClick={() => setActiveTab("compliance")}
          >
            ⚖ {t("legalDisclosures")}
          </button>
        </div>

        {activeTab === "profile" && (
          <div className="settings-section">
            <div className="portal-banner-badge-card">
              <div className="badge-card-icon">⚖</div>
              <div className="badge-card-info">
                <span className="badge-card-role-eyebrow">
                  {lawyer ? "OFFICIAL ADVOCATE CREDENTIAL" : "CONFIDENTIAL CLIENT PROFILE"}
                </span>
                <h2 className="badge-portal-title">
                  {lawyer ? "ADVOCATE PORTAL" : "USER PORTAL"}
                </h2>
                <p className="badge-card-desc">
                  {lawyer
                    ? "Verified practicing legal advocate authorized to review filings, accept representations and draft dossiers."
                    : "Verified platform client authorized to register complaints, track hearing status and consult legal AI."}
                </p>
              </div>
            </div>

            {/* Profile Picture Management Card */}
            <section className="panel settings-card">
              <PanelTitle icon="🖼" title="Profile Picture & Display Avatar" />
              <p className="muted">
                Your profile picture represents you across matter dossiers, the navigation bar and private case messaging.
              </p>

              {picError && <Notice tone="error">{picError}</Notice>}
              {picMsg && <Notice tone="success">{picMsg}</Notice>}

              <div className="profile-dp-section">
                <div className="profile-dp-preview-wrap">
                  <UserAvatar user={session.user} size="large" />
                </div>
                <div className="profile-dp-controls">
                  <div className="dp-action-buttons">
                    <label
                      className="button button-primary button-small compact-icon-btn file-upload-btn"
                      title="Upload new profile picture"
                      aria-label="Upload new profile picture"
                    >
                      <ControlIcon name="upload" />
                      <span>{uploadingPic ? "Processing Photo…" : "Upload Photo"}</span>
                      <input
                        type="file"
                        ref={fileInputRef}
                        accept="image/png, image/jpeg, image/webp"
                        onChange={handleFileChange}
                        disabled={uploadingPic}
                        className="sr-only"
                      />
                    </label>
                    {session.user.profile_picture && (
                      <button
                        type="button"
                        className="button button-outline button-small compact-icon-btn"
                        onClick={handleRemovePicture}
                        disabled={uploadingPic}
                        title="Remove profile picture"
                        aria-label="Remove profile picture"
                      >
                        <ControlIcon name="trash" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                  <span className="dp-hint muted">
                    JPG, PNG or WEBP up to 5 MB. Photos are encrypted and securely stored.
                  </span>
                </div>
              </div>
            </section>

            {/* Editable Profile Information Card */}
            <section className="panel settings-card">
              <PanelTitle icon="👤" title="Profile Details & Public Name" />
              <p className="muted">
                Set the display name and phone number visible to participants in your matter conversations.
              </p>

              {profileError && <Notice tone="error">{profileError}</Notice>}
              {profileMsg && <Notice tone="success">{profileMsg}</Notice>}

              <form onSubmit={handleSaveProfile} className="profile-edit-form">
                <div className="form-grid">
                  <label className="field-group">
                    <span>Display Name <strong className="required-star">*</strong></span>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder={session.user.full_name || "Enter your name"}
                      maxLength={100}
                      required
                    />
                    <small className="field-hint">
                      This name is displayed in chat messages, case headers and topbar navigation.
                    </small>
                  </label>

                  <label className="field-group">
                    <span>Contact Phone</span>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      maxLength={30}
                    />
                    <small className="field-hint">Optional phone number for matter contact.</small>
                  </label>
                </div>

                <div className="form-actions mt-3">
                  <button
                    type="submit"
                    className="button button-primary button-small"
                    disabled={savingProfile}
                  >
                    {savingProfile ? "Saving Profile…" : "Save Profile Information"}
                  </button>
                </div>
              </form>

              <hr className="divider-line" />

              <div className="profile-details-grid">
                <div className="detail-item">
                  <span className="detail-label">Full Legal Name (Account Record)</span>
                  <strong className="detail-value">{session.user.full_name || "—"}</strong>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Email Address</span>
                  <strong className="detail-value">{session.user.email}</strong>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Portal Account ID</span>
                  <strong className="detail-value">
                    {lawyer ? `ADV-MATTER-${session.user.id}` : `USR-CASE-${session.user.id}`}
                  </strong>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Role Classification</span>
                  <span className={`status-badge ${lawyer ? "status-assigned" : "status-resolved"}`}>
                    {lawyer ? "Licensed Legal Advocate" : "Verified Client"}
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Identity Status</span>
                  <span className="verified-tag">✓ Verified & Cryptographically Signed</span>
                </div>
              </div>
            </section>
          </div>
        )}

        {activeTab === "preferences" && (
          <div className="settings-section">
            <section className="panel settings-card">
              <PanelTitle icon="⚙" title={t("communicationsPreferences")} />
              <p className="muted">
                {t("communicationsDescription")}
              </p>

              {preferenceNotice && <Notice tone="success">{preferenceNotice}</Notice>}
              {preferenceError && <Notice tone="error">{preferenceError}</Notice>}

              {!lawyer && (
                <label className="field-group display-language-field">
                  <span>{t("displayLanguage")}</span>
                  <LanguageSelect id="settings-display-language" />
                  <small className="field-hint">{t("languageHelp")}</small>
                  {savingLanguage && (
                    <small className="field-hint" role="status">{t("saving")}</small>
                  )}
                </label>
              )}

              {prefNotice && <Notice tone="success">{prefNotice}</Notice>}
              {prefError && <Notice tone="error">{prefError}</Notice>}

              <div className="preferences-list">
                <label className="pref-item">
                  <div className="pref-copy">
                    <strong>Email Status Notifications</strong>
                    <span>Receive instant email alerts whenever an advocate or court updates your matter.</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.email_updates)}
                    onChange={() => handleTogglePref("email_updates")}
                    disabled={savingPrefs}
                  />
                </label>

                <label className="pref-item">
                  <div className="pref-copy">
                    <strong>Hearing & Case Status Alerts</strong>
                    <span>Receive priority alerts for scheduled hearings, evidence review and milestones.</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.case_status_alerts)}
                    onChange={() => handleTogglePref("case_status_alerts")}
                    disabled={savingPrefs}
                  />
                </label>

                <label className="pref-item">
                  <div className="pref-copy">
                    <strong>Client-Advocate Direct Messages</strong>
                    <span>Receive notifications when a new private direct message is posted in your matter thread.</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.direct_messages)}
                    onChange={() => handleTogglePref("direct_messages")}
                    disabled={savingPrefs}
                  />
                </label>

                <label className="pref-item">
                  <div className="pref-copy">
                    <strong>In-Chat Payment & Retainer Invoices</strong>
                    <span>Receive notifications when an invoice is issued, cancelled or verified on the blockchain.</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.payment_notices)}
                    onChange={() => handleTogglePref("payment_notices")}
                    disabled={savingPrefs}
                  />
                </label>
              </div>
            </section>
          </div>
        )}

        {activeTab === "security" && (
          <div className="settings-section">
            <section className="panel settings-card">
              <PanelTitle icon="🔒" title="Enterprise Authentication & Credentials" />

              <form className="password-form" onSubmit={handlePasswordChange}>
                <h3>Update Password</h3>
                <p className="muted">
                  Enter your current password and choose a secure replacement (minimum 8 characters).
                </p>
                {pwdError && <Notice tone="error">{pwdError}</Notice>}
                {pwdMsg && <Notice tone="success">{pwdMsg}</Notice>}

                <div className="form-grid">
                  <label className="field-group">
                    <span>Current Password</span>
                    <input
                      type="password"
                      value={pwdCurrent}
                      onChange={(e) => setPwdCurrent(e.target.value)}
                      placeholder="••••••••••••"
                      required
                    />
                  </label>
                  <label className="field-group">
                    <span>New Password</span>
                    <input
                      type="password"
                      value={pwdNew}
                      onChange={(e) => setPwdNew(e.target.value)}
                      placeholder="At least 8 characters"
                      minLength={8}
                      required
                    />
                  </label>
                  <label className="field-group">
                    <span>Confirm New Password</span>
                    <input
                      type="password"
                      value={pwdConfirm}
                      onChange={(e) => setPwdConfirm(e.target.value)}
                      placeholder="Repeat new password"
                      minLength={8}
                      required
                    />
                  </label>
                </div>

                <button
                  className="button button-primary button-small mt-2"
                  type="submit"
                  disabled={savingPwd}
                >
                  {savingPwd ? "Updating Password…" : "Save New Password"}
                </button>
              </form>

              <hr className="divider-line" />

              <div className="active-session-block">
                <h3>Active Session Information</h3>
                <div className="session-data-grid">
                  <div>
                    <span className="muted">Session Token:</span>{" "}
                    <code>{session.token ? `${session.token.slice(0, 16)}…` : "Active"}</code>
                  </div>
                  <div>
                    <span className="muted">Transport Protocol:</span>{" "}
                    <strong>TLS 1.3 / AES-256 Encrypted</strong>
                  </div>
                  <div>
                    <span className="muted">Current Portal:</span>{" "}
                    <strong>{lawyer ? "Advocate Console" : "Client Console"}</strong>
                  </div>
                </div>
                <button className="button button-danger button-small mt-3" onClick={logout}>
                  Sign Out of Current Session
                </button>
              </div>
            </section>
          </div>
        )}

        {activeTab === "compliance" && (
          <div className="settings-section">
            <section className="panel settings-card">
              <PanelTitle icon="⚖" title="Legal Disclosures & Statutory Privacy Notice" />
              <div className="compliance-text-block">
                <h4>1. Advocate-Client Confidentiality</h4>
                <p>
                  Communications exchanged through the Legal Tech platform between verified advocates and clients are protected under statutory professional privilege. Documents uploaded as evidence are stored in an encrypted vault accessible solely to the matter parties and assigned advocates.
                </p>

                <h4>2. Legal Intelligence & AI Assistant Disclosures</h4>
                <p>
                  Legal Tech provides statutory references, procedural summaries and drafting aids based on official legislative enactments. Guidance rendered by the Legal AI Assistant serves strictly as legal information and does not constitute a judicial determination or substitute for formal legal representation.
                </p>

                <h4>3. Data Retention & Digital Preservation</h4>
                <p>
                  Complaint records and verified PDF dossiers are preserved in compliance with electronic evidentiary rules. Users may request archival copies or certified exports of matter histories at any time.
                </p>
              </div>
            </section>
          </div>
        )}
      </div>
    </>
  );
}

export default App;
