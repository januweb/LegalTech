import {
  Fragment,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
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
  canContinueComplaintStep,
  evidenceTypeLabel,
  EVIDENCE_TYPES,
  INITIAL_COMPLAINT_FORM,
  INITIAL_LEGAL_REVIEW_STATE,
  isLegalReviewComplete,
  isValidComplaintPdf,
  legalReviewReducer,
  validateEvidenceFiles,
  validateComplaintStep,
} from "./complaint_workflow.js";
import { parseAnswerMarkdown, parseInlineAnswer } from "./answer_markdown.js";
import legalGuidanceIllustration from "./legal-guidance.svg";

import CaseCallControls from "./CaseCallControls.jsx";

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

// #AUTHENTICATION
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

// #SHARED-USER-AVATAR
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


// #SHARED-ICONS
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
    view: (
      <>
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    eyeOff: (
      <>
        <path d="M3 3l18 18" />
        <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
        <path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a15.4 15.4 0 0 1-3.1 3.9" />
        <path d="M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7a10.7 10.7 0 0 0 3-.4" />
      </>
    ),
    chat: (
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    ),
    check: (
      <polyline points="20 6 9 17 4 12" />
    ),
    reply: (
      <>
        <polyline points="9 17 4 12 9 7" />
        <path d="M20 18v-2a4 4 0 0 0-4-4H4" />
      </>
    ),
    image: (
      <>
        <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
        <circle cx="8.5" cy="8.5" r="1.5" />
        <polyline points="21 15 16 10 5 21" />
      </>
    ),
    camera: (
      <>
        <path d="M14 4h-4l-2 2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3l-2-2Z" />
        <circle cx="12" cy="13" r="3" />
      </>
    ),
    smile: (
      <>
        <circle cx="12" cy="12" r="10" />
        <path d="M8 14s1.5 2 4 2 4-2 4-2" />
        <line x1="9" y1="9" x2="9.01" y2="9" />
        <line x1="15" y1="9" x2="15.01" y2="9" />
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

// #VOICE-INPUT
export function VoiceInputButton({ onTranscript, disabled = false, title = "Voice input" }) {
  const { language } = useI18n();
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef(null);

  const stop = () => {
    try {
      recognitionRef.current?.stop();
    } catch { }
    setListening(false);
  };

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
      stop();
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

  useEffect(() => {
    if (!listening) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        stop();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [listening]);

  return (
    <div className={`voice-input-control ${listening ? "is-recording is-listening" : "is-idle"}`}>
      {!listening ? (
        <button
          type="button"
          className="icon-action-btn voice-btn"
          onClick={toggle}
          disabled={disabled}
          title="Start recording"
          aria-label="Start recording"
        >
          <ControlIcon name="mic" />
        </button>
      ) : (
        <div className="voice-recording-group" role="status" aria-live="polite">
          <div
            className="voice-recording-indicator"
            title="Recording in progress…"
            onClick={stop}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                stop();
              }
            }}
          >
            <span className="voice-pulse-dot" aria-hidden="true" />
            <span className="voice-waveform" aria-hidden="true">
              <span className="wave-bar bar-1" />
              <span className="wave-bar bar-2" />
              <span className="wave-bar bar-3" />
              <span className="wave-bar bar-4" />
            </span>
            <span className="voice-recording-label">Recording…</span>
          </div>
          <button
            type="button"
            className="voice-stop-btn"
            onClick={stop}
            title="Stop recording"
            aria-label="Stop recording"
          >
            <span className="voice-stop-icon" aria-hidden="true">■</span>
            <span className="voice-stop-text">Stop</span>
          </button>
        </div>
      )}
    </div>
  );
}

// #APP-ROUTES
function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<AuthPage key="login" mode="login" />} />
        <Route path="/register" element={<AuthPage key="register" mode="register" />} />
        <Route path="/forgot-password" element={<PasswordResetPage mode="request" />} />
        <Route path="/reset-password" element={<PasswordResetPage mode="reset" />} />
        <Route element={<RequireAuth />}>
          <Route element={<NotificationsProvider><AppShell /></NotificationsProvider>}>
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

// #LOGIN-PAGE #AUTHENTICATION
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
  const [aadhaarFile, setAadhaarFile] = useState(null);
  const [aadhaarConsent, setAadhaarConsent] = useState(false);
  const [fileError, setFileError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);

  useEffect(() => {
    if (session) navigate("/dashboard", { replace: true });
  }, [session, navigate]);

  const update = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  };

  const handleAadhaarChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) { setAadhaarFile(null); return; }
    const allowedExts = [".pdf", ".jpg", ".jpeg", ".png"];
    const ext = file.name.toLowerCase().slice(file.name.lastIndexOf("."));
    if (!allowedExts.includes(ext)) {
      setFileError("Invalid file type. Please upload a PDF, JPG or PNG file.");
      e.target.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFileError("File size exceeds 5 MB. Please upload a smaller file.");
      e.target.value = "";
      return;
    }
    setFileError("");
    setAadhaarFile(file);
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
        let payload;
        if (aadhaarFile && aadhaarConsent) {
          const formData = new FormData();
          formData.append("full_name", form.full_name);
          formData.append("email", form.email);
          formData.append("phone", form.phone || "");
          formData.append("password", form.password);
          formData.append("aadhaar_card", aadhaarFile);
          formData.append("aadhaar_consent", "true");
          payload = formData;
        } else {
          payload = form;
        }
        const result = await apiPost(`/api/auth/register/${endpoint}`, payload);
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
      <section className="auth-panel">
        <div className="auth-form-wrap">
          <AuthBrand />
          <div className="auth-choice-tabs" role="tablist" aria-label="Authentication choices">
            <Link
              to="/login"
              role="tab"
              aria-selected={!registering}
              className={`auth-choice-tab ${!registering ? "active" : ""}`}
            >
              Login to Portal
            </Link>
            <Link
              to="/register"
              role="tab"
              aria-selected={registering}
              className={`auth-choice-tab ${registering ? "active" : ""}`}
            >
              Sign Up / Register
            </Link>
          </div>
          {shouldShowLanguageSelector({ registering, role }) && (
            <label className="field-group auth-language-field">
              <span>{pageT("displayLanguage")}</span>
              <LanguageSelect id="auth-display-language" />
            </label>
          )}

          {location.state?.expired && (
            <Notice tone="warning">{pageT("sessionExpired")}</Notice>
          )}
          {error && <Notice tone="error">{error}</Notice>}
          {success && (
            <Notice tone="success">
              {success} <Link to="/login">Login to Portal</Link>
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
                    <option value="customer">{pageT("customerRoleOption")} (Client / Customer)</option>
                    <option value="lawyer">{pageT("advocateRoleOption")} (Legal Advocate)</option>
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
              <span className="auth-password-control">
                <input
                  name="password"
                  type={passwordVisible ? "text" : "password"}
                  value={form.password}
                  onChange={update}
                  autoComplete={registering ? "new-password" : "current-password"}
                  minLength={registering ? 8 : undefined}
                  maxLength="128"
                  placeholder="••••••••••••"
                  required
                />
                <button
                  type="button"
                  className="auth-password-toggle"
                  onClick={() => setPasswordVisible((visible) => !visible)}
                  aria-label={pageT(passwordVisible ? "hidePassword" : "showPassword")}
                  aria-pressed={passwordVisible}
                >
                  <ControlIcon name={passwordVisible ? "eyeOff" : "view"} />
                </button>
              </span>
            </label>
            {!registering && (
              <Link to="/forgot-password" className="auth-forgot-link">
                {pageT("forgotPasswordLink")}
              </Link>
            )}
            {registering && (
              <div className="aadhaar-upload-section">
                <label className="field-group">
                  <span className="field-label-row">
                    <strong>Aadhaar Card (Voluntary Verification)</strong>
                    <span className="voluntary-tag">UIDAI &amp; DPDP Act 2023</span>
                  </span>
                  <p className="field-hint">
                    Optional identity verification. Masked e-Aadhaar accepted (first 8 digits hidden). PDF, JPG or PNG up to 5 MB. Stored encrypted.
                  </p>
                  <input
                    type="file"
                    id="aadhaar-upload"
                    accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                    onChange={handleAadhaarChange}
                  />
                </label>
                {fileError && <Notice tone="error">{fileError}</Notice>}
                {aadhaarFile && (
                  <div className="file-selected-note">
                    <span className="file-name">📄 {aadhaarFile.name}</span>
                    <span className="file-size">({(aadhaarFile.size / 1024).toFixed(1)} KB)</span>
                  </div>
                )}
                {aadhaarFile && (
                  <label className="checkbox-field consent-checkbox">
                    <input
                      type="checkbox"
                      checked={aadhaarConsent}
                      onChange={(e) => setAadhaarConsent(e.target.checked)}
                    />
                    <span>
                      I give informed consent to provide this identity document for verification under applicable data-protection principles.
                    </span>
                  </label>
                )}
              </div>
            )}

            <button
              className="button button-primary button-wide auth-submit-btn"
              disabled={busy || Boolean(success)}
            >
              {busy ? (
                <span className="auth-loading-label">
                  <span className="auth-loading-spinner" aria-hidden="true" />
                  {registering ? pageT("processingRequest") : pageT("loginWorking")}
                </span>
              ) : registering ? "Sign Up / Register" : "Login to Portal"}
            </button>
          </form>

        </div>
      </section>
    </main>
  );
}

function AuthBrand() {
  const { t } = useI18n();
  return (
    <header className="auth-brand-header">
      {/* #LOGIN-BRANDING */}
      <Link to="/login" className="brand auth-brand">
        <span className="brand-mark" aria-hidden="true">⚖</span>
        <span className="auth-brand-title">
          {/* #LEGAL-TECH-BRANDING #LEGAL-TECH-LOGO */}
          <strong>Legal Tech</strong>
          <span className="auth-brand-enterprise">Enterprise</span>
        </span>
      </Link>
      <p className="auth-motto">{t("authMotto")}</p>
    </header>
  );
}

// #LOGIN-PAGE-PASSWORD-RESET
function PasswordResetPage({ mode }) {
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmationVisible, setConfirmationVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const requesting = mode === "request";

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (!requesting) {
      if (!token) {
        setError(t("resetLinkInvalid"));
        return;
      }
      if (password.length < 8 || password.length > 128) {
        setError(t("passwordRequirements"));
        return;
      }
      if (password !== confirmation) {
        setError(t("passwordsDoNotMatch"));
        return;
      }
    }

    setBusy(true);
    try {
      if (requesting) {
        await apiPost("/api/auth/password-reset/request", { email });
        setSuccess(t("resetRequestAccepted"));
      } else {
        await apiPost("/api/auth/password-reset/confirm", {
          token,
          password,
        });
        setSuccess(t("resetSuccess"));
      }
    } catch (requestError) {
      setError(requestError.message || t("resetUnavailable"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-panel">
        <div className="auth-form-wrap">
          <AuthBrand />
          <h1 className="auth-reset-title">
            {requesting ? t("forgotPasswordTitle") : t("resetPasswordTitle")}
          </h1>
          <p className="auth-reset-description">
            {requesting ? t("forgotPasswordHelp") : t("resetPasswordHelp")}
          </p>
          {error && <Notice tone="error">{error}</Notice>}
          {success && <Notice tone="success">{success}</Notice>}
          {!success && (
            <form className="stack-form" onSubmit={submit}>
              {requesting ? (
                <label>
                  {t("emailAddress")}
                  <input
                    name="email"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    autoComplete="email"
                    maxLength="255"
                    placeholder="name@organization.com"
                    required
                  />
                </label>
              ) : (
                <>
                  <label>
                    {t("newPasswordLabel")}
                    <span className="auth-password-control">
                      <input
                        name="password"
                        type={passwordVisible ? "text" : "password"}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        autoComplete="new-password"
                        minLength="8"
                        maxLength="128"
                        required
                      />
                      <button
                        type="button"
                        className="auth-password-toggle"
                        onClick={() => setPasswordVisible((visible) => !visible)}
                        aria-label={t(passwordVisible ? "hidePassword" : "showPassword")}
                        aria-pressed={passwordVisible}
                      >
                        <ControlIcon name={passwordVisible ? "eyeOff" : "view"} />
                      </button>
                    </span>
                  </label>
                  <label>
                    {t("confirmPasswordLabel")}
                    <span className="auth-password-control">
                      <input
                        name="confirmation"
                        type={confirmationVisible ? "text" : "password"}
                        value={confirmation}
                        onChange={(event) => setConfirmation(event.target.value)}
                        autoComplete="new-password"
                        minLength="8"
                        maxLength="128"
                        required
                      />
                      <button
                        type="button"
                        className="auth-password-toggle"
                        onClick={() => setConfirmationVisible((visible) => !visible)}
                        aria-label={t(confirmationVisible ? "hidePassword" : "showPassword")}
                        aria-pressed={confirmationVisible}
                      >
                        <ControlIcon name={confirmationVisible ? "eyeOff" : "view"} />
                      </button>
                    </span>
                  </label>
                </>
              )}
              <button className="button button-primary button-wide auth-submit-btn" disabled={busy}>
                {busy ? (
                  <span className="auth-loading-label">
                    <span className="auth-loading-spinner" aria-hidden="true" />
                    {t("processingRequest")}
                  </span>
                ) : requesting ? t("sendResetLink") : t("resetPasswordAction")}
              </button>
            </form>
          )}
          <Link to="/login" className="auth-back-link">{t("backToSignIn")}</Link>
        </div>
      </section>
    </main>
  );
}

// #LEGAL-TECH-SIDEBAR #LEGAL-TECH-NAVBAR #SIDEBAR #NAVIGATION
function AppShell() {
  const { session, logout } = useAuth();
  const { t } = useI18n();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const lawyer = session.user.role === "lawyer";
  const assistantRoute = ["/assistant", "/ai-assistant"].includes(location.pathname);
  const { unreadCount, chatUnreadByCase } = useNotifications();
  const [unreadRequestsCount, setUnreadRequestsCount] = useState(0);

  useEffect(() => {
    if (!lawyer) {
      setUnreadRequestsCount(0);
      return undefined;
    }

    let active = true;
    const refreshRequests = async () => {
      try {
        const result = await apiGet("/api/complaints");
        if (active) {
          setUnreadRequestsCount(
            (result.complaints || []).filter(
              (item) =>
                ["submitted", "under_review"].includes(item.status)
                && !item.assigned_lawyer_id
                && !item.viewed_by_me,
            ).length,
          );
        }
      } catch {
        // Keep the last known count when the refresh is temporarily unavailable.
      }
    };

    void refreshRequests();
    const timer = setInterval(() => void refreshRequests(), 4000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [lawyer, location.pathname]);

  const unreadMessagesCount = Object.values(chatUnreadByCase).reduce((total, count) => {
    const unread = Number(count);
    return total + (Number.isFinite(unread) && unread > 0 ? unread : 0);
  }, 0);

  const rawName = session.user.display_name || session.user.full_name || (lawyer ? "Advocate" : "User");
  const profileName = lawyer
    ? (rawName.toLowerCase().startsWith("advocate") ? rawName : `Advocate ${rawName}`)
    : rawName;

  const navItems = lawyer
    ? [
      [t("advocateDashboardNav"), "/dashboard", "⌂"],
      [t("advocateRequestsNav"), "/requests", "✉"],
      [t("advocateAssignedCasesNav"), "/cases", "▱"],
      [t("advocateCaseDossiersNav"), "/documents", "▤"],
      [t("advocateAssistantNav"), "/assistant", "✧"],
    ]
    : [
      [t("userDashboardNav"), "/dashboard", "⌂"],
      [t("userFileComplaintNav"), "/complaints/new", "＋"],
      [t("userMyCasesNav"), "/cases", "▱"],
      [t("userAssistantNav"), "/assistant", "✧"],
      [t("userKnowledgeBaseNav"), "/knowledge", "▧"],
      [t("userDocumentsNav"), "/documents", "▤"],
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
        {/* #SIDEBAR-BRANDING */}
        <div className="sidebar-brand-block">
          <Link className="brand" to="/dashboard" onClick={closeMobile}>
            <span className="brand-mark" aria-hidden="true">⚖</span>
            <div className="brand-copy">
              {/* #LEGAL-TECH-BRANDING #LEGAL-TECH-LOGO */}
              <strong>Legal Tech</strong>
              <span className={`portal-identity-tag ${lawyer ? "is-advocate" : "is-user"}`}>
                {lawyer ? t("advocateSidebarTitle") : t("userSidebarTitle")}
              </span>
            </div>
          </Link>
        </div>

        <nav className="side-nav" aria-label={t("toggleNavigation")}>
          {navItems.map(([label, href, icon]) => {
            const badgeCount = href === "/requests"
              ? unreadRequestsCount
              : href === "/cases"
                ? unreadMessagesCount
                : 0;
            return (
              <NavLink
                key={href}
                to={href}
                end={href === "/dashboard"}
                className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
                onClick={closeMobile}
              >
                <span className="nav-icon" aria-hidden="true">{icon}</span>
                <span>{label}</span>
                {badgeCount > 0 && (
                  <span className="nav-unread-badge" aria-label={`${badgeCount} unread`}>
                    {badgeCount}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-promo">
          <span className="eyebrow">{lawyer ? t("advocateSectionLabel") : t("userSectionLabel")}</span>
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
        {/* #NAVBAR-BRANDING */}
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
              {lawyer ? t("advocateHeaderBadge") : t("userHeaderBadge")}
            </span>

            <div className="topbar-profile-area">
              <Link
                to="/notifications"
                className="profile-action-btn notif-btn-with-badge"
                title={t("notifications")}
                aria-label={t("viewNotifications")}
              >
                <span aria-hidden="true">🔔</span>
                {unreadCount > 0 && (
                  <span className="topbar-unread-badge" aria-label={`${unreadCount} unread notifications`}>
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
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

// #PAGE-HEADINGS
function PageHeading({ eyebrow, title, description, actions }) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        {/* #LEGAL-TECH-TEXT-COLOURS */}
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

// #FEEDBACK-NOTICES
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

// #COMPLAINT-PAGE-CORRECTIONS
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

// #LEGAL-RETRIEVAL-CITATIONS
function CitationDetails({ citations = [] }) {
  if (!citations.length) return null;
  return (
    <details className="citation-details">
      <summary>
        <span className="citation-summary-icon">🏛️</span>
        <span>Verified Legal Authorities & References ({citations.length})</span>
      </summary>
      <ul className="citation-list">
        {citations.map((citation, idx) => {
          const id = citation.id || `S${idx + 1}`;
          const title = citation.title || citation.act || "Authoritative Statutory Reference";
          const date = citation.retrieval_date || citation.date || "";
          const ref = citation.reference || citation.source || "";
          const doc = citation.document_details || "";

          return (
            <li key={citation.id || idx} className="citation-card-item">
              <div className="citation-head-row">
                <span className="citation-badge">[{id}]</span>
                {citation.url ? (
                  <a
                    href={citation.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="citation-title-link"
                    title={`Open official document: ${title}`}
                  >
                    {title} ↗
                  </a>
                ) : (
                  <strong className="citation-title-static">{title}</strong>
                )}
              </div>
              {(ref || date) && (
                <div className="citation-meta-row">
                  {ref && <span className="citation-meta-tag">{ref}</span>}
                  {date && <span className="citation-date-tag">Verified: {date}</span>}
                </div>
              )}
              {doc && <p className="citation-doc-details">{doc}</p>}
              {citation.excerpt && <blockquote className="citation-excerpt">{citation.excerpt}</blockquote>}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

// #AI-ASSISTANT-ANSWER-MARKDOWN
function MarkdownAnswer({
  text = "",
  streaming = false,
  streamKey = "",
  animate = false,
}) {
  const [displayedText, setDisplayedText] = useState(
    streaming || animate ? "" : text,
  );
  const displayedTextRef = useRef(streaming || animate ? "" : text);
  const streamKeyRef = useRef(streamKey);
  const answerRef = useRef(null);
  const scrollTargetRef = useRef(null);
  const autoFollowRef = useRef(true);
  const ignoreScrollUntilRef = useRef(0);
  const lastAutoScrollRef = useRef(0);

  useEffect(() => {
    if (!streaming && displayedTextRef.current.length >= text.length) {
      scrollTargetRef.current = null;
      return undefined;
    }
    const answer = answerRef.current;
    const candidate = answer?.closest(".assistant-chat, .chat-messages");
    const isScrollable = candidate
      && ["auto", "scroll"].includes(window.getComputedStyle(candidate).overflowY);
    const target = isScrollable ? candidate : window;
    scrollTargetRef.current = target;

    const distanceFromBottom = () => (
      target === window
        ? document.documentElement.scrollHeight - window.scrollY - window.innerHeight
        : target.scrollHeight - target.scrollTop - target.clientHeight
    );
    const handleScroll = () => {
      if (distanceFromBottom() < 80) {
        autoFollowRef.current = true;
      } else if (Date.now() >= ignoreScrollUntilRef.current) {
        autoFollowRef.current = false;
      }
    };
    const handleWheel = (event) => {
      if (event.deltaY < 0) {
        ignoreScrollUntilRef.current = 0;
        autoFollowRef.current = false;
      } else if (distanceFromBottom() < 80) {
        autoFollowRef.current = true;
      }
    };
    let touchStartY = 0;
    const handleTouchStart = (event) => {
      touchStartY = event.touches[0]?.clientY || 0;
    };
    const handleTouchMove = (event) => {
      const currentY = event.touches[0]?.clientY || 0;
      if (currentY > touchStartY) {
        ignoreScrollUntilRef.current = 0;
        autoFollowRef.current = false;
      } else if (distanceFromBottom() < 80) {
        autoFollowRef.current = true;
      }
      touchStartY = currentY;
    };
    const handleKeyDown = (event) => {
      if (["ArrowUp", "PageUp", "Home"].includes(event.key)) {
        ignoreScrollUntilRef.current = 0;
        autoFollowRef.current = false;
      } else if (
        ["ArrowDown", "PageDown", "End"].includes(event.key)
        && distanceFromBottom() < 80
      ) {
        autoFollowRef.current = true;
      }
    };

    target.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("wheel", handleWheel, { passive: true });
    window.addEventListener("touchstart", handleTouchStart, { passive: true });
    window.addEventListener("touchmove", handleTouchMove, { passive: true });
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      target.removeEventListener("scroll", handleScroll);
      window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("touchstart", handleTouchStart);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [streamKey, streaming]);

  useEffect(() => {
    if (streamKeyRef.current !== streamKey) {
      streamKeyRef.current = streamKey;
      displayedTextRef.current = "";
      setDisplayedText("");
    }
    if (!streaming && !animate) {
      displayedTextRef.current = text;
      setDisplayedText(text);
      return undefined;
    }
    if (!text.startsWith(displayedTextRef.current)) {
      displayedTextRef.current = "";
      setDisplayedText("");
    }
    if (displayedTextRef.current.length >= text.length) return undefined;

    let timerId;
    const revealNext = () => {
      const nextLength = Math.min(text.length, displayedTextRef.current.length + 1);
      displayedTextRef.current = text.slice(0, nextLength);
      setDisplayedText(displayedTextRef.current);
      const now = Date.now();
      const target = scrollTargetRef.current;
      if (
        autoFollowRef.current
        && target
        && now - lastAutoScrollRef.current >= 120
      ) {
        lastAutoScrollRef.current = now;
        ignoreScrollUntilRef.current = now + 350;
        if (target === window) {
          window.scrollTo({
            top: document.documentElement.scrollHeight,
            behavior: "smooth",
          });
        } else {
          target.scrollTo({ top: target.scrollHeight, behavior: "smooth" });
        }
      }
      if (nextLength < text.length) {
        timerId = window.setTimeout(revealNext, 14);
      }
    };
    timerId = window.setTimeout(revealNext, 0);
    return () => window.clearTimeout(timerId);
  }, [animate, streamKey, streaming, text]);

  const blocks = parseAnswerMarkdown(displayedText);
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
    <div className="formatted-answer" ref={answerRef}>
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
                <Fragment key={`${key}-${lineIndex}`}>
                  {lineIndex > 0 && <br />}
                  {renderInline(line, `${key}-${lineIndex}`)}
                </Fragment>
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

// #LOADING-EMPTY-STATES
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

// #CASE-STATUS-BADGES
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


// #NOTIFICATIONS
const NotificationsContext = createContext(null);

function NotificationsProvider({ children }) {
  const { session } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [chatUnreadByCase, setChatUnreadByCase] = useState({});

  const refresh = useCallback(async () => {
    if (!session?.token) return;
    try {
      const [notifRes, unreadRes] = await Promise.allSettled([
        apiGet("/api/notifications"),
        apiGet("/api/direct-messages/unread-counts"),
      ]);
      if (notifRes.status === "fulfilled" && notifRes.value?.status === "success") {
        setNotifications(notifRes.value.notifications || []);
        setUnreadCount(notifRes.value.unread_count || 0);
      }
      if (unreadRes.status === "fulfilled" && unreadRes.value?.status === "success") {
        setChatUnreadByCase(unreadRes.value.by_complaint || {});
      }
    } catch {
      // safe fallback
    }
  }, [session?.token]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 4000);
    return () => clearInterval(timer);
  }, [refresh]);

  const markCaseChatRead = useCallback(async (caseId) => {
    if (!caseId || !session?.token) return;
    try {
      await apiPost(`/api/notifications/read-case-chat/${caseId}`, {});
      setChatUnreadByCase((prev) => ({ ...prev, [caseId]: 0 }));
    } catch {
      // ignore
    }
  }, [session?.token]);

  return (
    <NotificationsContext.Provider value={{ notifications, unreadCount, chatUnreadByCase, refresh, markCaseChatRead }}>
      {children}
    </NotificationsContext.Provider>
  );
}

function useNotifications() {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    // Fallback when used outside provider (e.g. NotificationsPage standalone)
    return { notifications: [], unreadCount: 0, chatUnreadByCase: {}, refresh: () => { }, markCaseChatRead: () => { } };
  }
  return ctx;
}

// #USER-DASHBOARD #ADVOCATE-DASHBOARD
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
        // #ADVOCATE-DASHBOARD-BRANDING
        <section className="portal-hero-banner portal-hero-advocate">
          <div className="portal-hero-content">
            <div className="portal-tag-prominent">
              <span className="tag-icon" aria-hidden="true">⚖</span>
              <span>{t("advocateWelcomeTitle")}</span>
            </div>
            <h1 className="portal-title-mandatory">{t("advocateDashboardHeading")}</h1>
            <p className="portal-hero-desc">
              Manage client matters, review intake dossiers, post verified status updates,
              and prepare case dossiers.
            </p>
            <div className="portal-badge-row">
              <span className="hero-subbadge">⚖ Bar Council of India Verified</span>
              <span className="hero-subbadge">🛡 Chamber ID: ADV-BCI-{userId || 101}</span>
              <span className="hero-subbadge">🔒 Privileged Counsel (Sec. 126 Evidence Act)</span>
            </div>
          </div>
          <div className="portal-hero-graphic" aria-hidden="true">
            <div className="graphic-seal">⚖</div>
            <div className="graphic-badge">ADVOCATE CONSOLE</div>
          </div>
        </section>
      ) : (
        // #USER-DASHBOARD-BRANDING
        <section className="portal-hero-banner portal-hero-user">
          <div className="portal-hero-content">
            <div className="portal-tag-prominent">
              <span className="tag-icon" aria-hidden="true">⚖</span>
              <span>{t("userWelcomeTitle")}</span>
            </div>
            <h1 className="portal-title-mandatory">{t("userDashboardHeading")}</h1>
            <p className="portal-hero-desc">{t("dashboardIntro")}</p>
            <div className="portal-badge-row">
              <span className="hero-subbadge">✓ Verified Citizen Account</span>
              <span className="hero-subbadge">🛡 Encrypted Grievance Intake</span>
              <span className="hero-subbadge">⚖ Statutory Consumer &amp; Civil Protection</span>
            </div>
            <div className="portal-hero-actions">
              <Link className="button button-primary" to="/complaints/new">
                ＋ {t("userFileComplaintAction")}
              </Link>
              <Link className="button button-outline" to="/cases">
                ▱ {t("userMyCasesAction")}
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
            ["01", t("userComplaintWorkflowStep"), t("fileFactsEvidence")],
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
                    ＋ {t("userFileComplaintShortcutAction")} →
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

          {lawyer ? (
            <>
              <Notice tone="info">
                {generatedDocuments.error ? `${generatedDocuments.error} ` : ""}
                Generated dossiers reflect PDF files compiled by advocates for assigned cases.
              </Notice>
            </>
          ) : (
            <>
              <section className="panel evidentiary-assurance-panel">
                <PanelTitle icon="🛡" title="Digital Evidentiary & Statutory Rights Protection" />
                <div className="assurance-grid">
                  <div className="assurance-item">
                    <div className="assurance-icon">🔒</div>
                    <div>
                      <strong>End-to-End Cryptographic Evidence</strong>
                      <p>All submitted documents, invoices and notices receive immutable timestamps preserving evidentiary chain of custody.</p>
                    </div>
                  </div>
                  <div className="assurance-item">
                    <div className="assurance-icon">⚖</div>
                    <div>
                      <strong>Certified Legal Representation</strong>
                      <p>Direct communication and WebRTC audio/video consultations with enrolled Bar Council advocates under statutory privilege.</p>
                    </div>
                  </div>
                  <div className="assurance-item">
                    <div className="assurance-icon">⏱</div>
                    <div>
                      <strong>Automated Limitation Warnings</strong>
                      <p>System cross-checks statutory deadlines under the Limitation Act and Consumer Protection Act.</p>
                    </div>
                  </div>
                </div>
              </section>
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
  const { chatUnreadByCase } = useNotifications();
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
                {lawyer && !item.assigned_lawyer_id && (
                  <small className={`request-view-state ${item.viewed_by_me ? "is-viewed" : "is-new"}`}>
                    {item.viewed_by_me ? "Viewed" : "New"}
                  </small>
                )}
              </td>
              {lawyer && <td>{item.category || t("generalCategory")}</td>}
              <td>
                <StatusBadge status={item.status} />
              </td>
              <td>{formatDate(item.created_at)}</td>
              <td className="table-actions">
                <Link
                  className="icon-action-btn"
                  to={`/cases/${item.id}`}
                  title={t("viewDetails")}
                  aria-label={`${t("viewDetails")} - Case #${item.id}`}
                >
                  <ControlIcon name="view" />
                </Link>
                {item.assigned_lawyer_id && (
                  <Link
                    className="icon-action-btn icon-action-primary chat-action-with-badge"
                    to={`/cases/${item.id}?tab=direct_chat`}
                    title={t("directChat")}
                    aria-label={`${t("directChat")} - Case #${item.id}`}
                  >
                    <ControlIcon name="chat" />
                    {chatUnreadByCase[item.id] > 0 && (
                      <span className="chat-unread-badge" aria-label={`${chatUnreadByCase[item.id]} unread messages`}>
                        {chatUnreadByCase[item.id]}
                      </span>
                    )}
                  </Link>
                )}
                {lawyer && !item.assigned_lawyer_id && onAccept && (
                  <button
                    type="button"
                    className="icon-action-btn icon-action-primary"
                    onClick={() => onAccept(item)}
                    title={t("acceptCase")}
                    aria-label={`${t("acceptCase")} - Case #${item.id}`}
                  >
                    <ControlIcon name="check" />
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

// #ADVOCATE-DASHBOARD-REQUESTS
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
        title={t("advocateRequestsPageTitle")}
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
                  <span className={`request-tag request-view-tag ${item.viewed_by_me ? "is-viewed" : "is-new"}`}>
                    {item.viewed_by_me ? "Viewed" : "New"}
                  </span>
                  <span className="request-tag intake-tag">Grievance Intake</span>
                  <span className="request-tag limitation-tag">Within Limitation</span>
                  <span>Received {formatDate(item.created_at)}</span>
                </div>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
                <div className="request-footer">
                  <div className="request-footer-info">
                    <span className="request-tag category-tag">{item.category || "General"}</span>
                    <span>Case #{item.id}</span>
                    <span>Complainant #{item.user_id}</span>
                  </div>
                  <div className="row-actions">
                    <Link
                      className="icon-action-btn"
                      to={`/cases/${item.id}`}
                      title="Review Details"
                      aria-label={`Review Details - Case #${item.id}`}
                    >
                      <ControlIcon name="view" />
                    </Link>
                    <button
                      type="button"
                      className="icon-action-btn icon-action-primary"
                      disabled={busyId === item.id}
                      onClick={() => accept(item)}
                      title={busyId === item.id ? "Accepting…" : "Accept Case"}
                      aria-label={busyId === item.id ? "Accepting Case" : `Accept Case #${item.id}`}
                    >
                      <ControlIcon name="check" />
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

// #CASES-PAGE-TRACKING-CARD
function CaseTrackingCard({ caseItem }) {
  const { chatUnreadByCase } = useNotifications();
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
          <Link
            className="icon-action-btn"
            to={`/cases/${caseItem.id}`}
            title="View Details & Timeline"
            aria-label={`View Details & Timeline - Case #${caseItem.id}`}
          >
            <ControlIcon name="view" />
          </Link>
          {caseItem.assigned_lawyer_id && (
            <Link
              className="icon-action-btn icon-action-primary chat-action-with-badge"
              to={`/cases/${caseItem.id}?tab=direct_chat`}
              title="Direct Chat"
              aria-label={`Direct Chat - Case #${caseItem.id}`}
            >
              <ControlIcon name="chat" />
              {chatUnreadByCase[caseItem.id] > 0 && (
                <span className="chat-unread-badge" aria-label={`${chatUnreadByCase[caseItem.id]} unread messages`}>
                  {chatUnreadByCase[caseItem.id]}
                </span>
              )}
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

// #CASES-PAGE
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

  const pageTitle = lawyer ? t("advocateCasesPageTitle") : t("userCasesPageTitle");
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

// #COMPLAINT-PAGE-EVIDENCE-UPLOAD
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

// #COMPLAINT-PAGE-FORM-CONTROLS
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

// #COMPLAINT-PAGE #COMPLAINT-FORM
function NewComplaintPage() {
  const { session } = useAuth();
  const { language: interfaceLanguage, t } = useI18n();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(INITIAL_COMPLAINT_FORM);
  const [reviewState, dispatchReview] = useReducer(
    legalReviewReducer,
    INITIAL_LEGAL_REVIEW_STATE,
  );
  const analysis = reviewState.result;
  const reviewBusy = reviewState.phase === "streaming";
  const [evidence, setEvidence] = useState([]);
  const [draftId, setDraftId] = useState("");
  const [draftReady, setDraftReady] = useState(false);
  const [loadingDraft, setLoadingDraft] = useState(true);
  const [saveStatus, setSaveStatus] = useState("");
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
  const reviewRequestId = useRef(0);
  const reviewController = useRef(null);
  const pdfGenerationInProgress = useRef(false);
  const submissionInProgress = useRef(false);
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
        dispatchReview({
          type: "restore",
          requestId: ++reviewRequestId.current,
          review: loaded.draft.legal_review,
        });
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

  useEffect(() => () => {
    reviewRequestId.current += 1;
    reviewController.current?.abort();
  }, []);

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
        .catch(() => { })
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
      void saveDraft().catch(() => { });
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
      const requestId = ++reviewRequestId.current;
      reviewController.current?.abort();
      reviewController.current = null;
      reviewBusyRef.current = false;
      dispatchReview({ type: "reset", requestId });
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
    const requestId = ++reviewRequestId.current;
    const controller = new AbortController();
    reviewController.current = controller;
    dispatchReview({ type: "start", requestId });
    setError("");
    let timedOut = false;
    let receivedFinalEvent = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 240000);
    try {
      await saveDraft(form, 3);
      if (requestId !== reviewRequestId.current) return;
      await apiPostStream(
        "/api/complaints/analyze/stream",
        { ...form, draft_id: draftId },
        (eventName, data) => {
          if (requestId !== reviewRequestId.current) return;
          if (eventName === "analysis") {
            dispatchReview({ type: "analysis", requestId, data });
          } else if (eventName === "sources") {
            dispatchReview({ type: "sources", requestId, data });
          } else if (eventName === "delta") {
            dispatchReview({ type: "delta", requestId, data });
          } else if (eventName === "reset") {
            dispatchReview({ type: "resetAnswer", requestId, data });
          } else if (eventName === "complete") {
            receivedFinalEvent = true;
            dispatchReview({
              type: "complete",
              requestId,
              data,
              error: copy("reviewFailure"),
            });
          }
        },
        controller.signal,
      );
      if (requestId === reviewRequestId.current && !receivedFinalEvent) {
        dispatchReview({
          type: "fail",
          requestId,
          error: copy("reviewFailure"),
        });
      }
    } catch (requestError) {
      if (requestId === reviewRequestId.current && !receivedFinalEvent) {
        const message = timedOut ? copy("reviewTimeout") : copy("reviewFailure");
        dispatchReview({ type: "fail", requestId, error: message });
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (requestId === reviewRequestId.current) {
        reviewBusyRef.current = false;
        reviewController.current = null;
      }
    }
  }, [draftId, saveDraft, form, interfaceLanguage]);

  useEffect(() => {
    if (step === 3 && draftReady && reviewState.phase === "idle") {
      void runReview();
    }
  }, [step, draftReady, reviewState.phase, runReview]);

  const validate = (targetStep) =>
    validateComplaintStep(
      targetStep,
      form,
      evidence,
      reviewState,
      Boolean(pdf),
      interfaceLanguage,
    );

  const goToStep = async (targetStep) => {
    if (targetStep <= step) {
      setError("");
      await saveDraft(form, targetStep).catch(() => { });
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
    if (pdfGenerationInProgress.current) return;
    const validation = validateComplaintStep(
      4,
      form,
      evidence,
      reviewState,
      true,
      interfaceLanguage,
    );
    if (validation && validation !== complaintText(interfaceLanguage, "pdf")) {
      setError(validation);
      return;
    }
    if (!form.information_confirmed) {
      setError(copy("confirmBeforePdf"));
      return;
    }
    pdfGenerationInProgress.current = true;
    setPdfBusy(true);
    setError("");
    setInfo("");
    try {
      await saveDraft(form, 4);
      const result = await apiPost(`/api/complaints/drafts/${draftId}/pdf`, {});
      const blob = await apiGetBlob(`/api/complaints/drafts/${draftId}/pdf`);
      if (!await isValidComplaintPdf(result?.pdf, blob)) {
        throw new Error(copy("invalidPdfResponse"));
      }
      setPdf(result.pdf);
      setPdfUrl(URL.createObjectURL(blob));
      setInfo(copy("pdfGenerated"));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      pdfGenerationInProgress.current = false;
      setPdfBusy(false);
    }
  };

  const submit = async () => {
    if (submissionInProgress.current || submitted) return;
    const validation = validate(4);
    if (validation) {
      setError(validation);
      return;
    }
    submissionInProgress.current = true;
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
      submissionInProgress.current = false;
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

        {submitted && (
          <section className="panel submission-success" role="status" aria-live="polite">
            <div className="success-badge-mark" aria-hidden="true">
              <span className="success-checkmark">✓</span>
            </div>
            <h2>{copy("submissionSuccess")}</h2>
            <p><strong>{copy("referenceId")}:</strong> #{submitted.id}</p>
            <p>
              {copy("currentStatus")}:{" "}
              {complaintStatusLabel(submitted.status, interfaceLanguage)}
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
              <>
              <AnalysisPanel
                result={analysis}
                language={interfaceLanguage}
                streaming={reviewBusy}
                streamKey={`${reviewState.requestId}-${analysis.answerRevision || 0}`}
              />
                {reviewState.phase === "failed" && (
                  <button
                    type="button"
                    className="button button-outline"
                    onClick={() => void runReview()}
                    disabled={reviewBusyRef.current}
                  >
                    {copy("retryReview")}
                  </button>
                )}
              </>
            ) : (
              reviewState.phase === "failed" && (
                <div className="review-start">
                  <button
                    type="button"
                    className="button button-outline"
                    onClick={() => void runReview()}
                  >
                    {copy("retryReview")}
                  </button>
                </div>
              )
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

            {analysis && (
              <>
                <AnalysisPanel
                  result={analysis}
                  language={interfaceLanguage}
                  streaming={reviewBusy}
                  streamKey={`${reviewState.requestId}-${analysis.answerRevision || 0}`}
                />
                {reviewState.phase === "failed" && (
                  <button
                    type="button"
                    className="button button-outline"
                    onClick={() => void runReview()}
                    disabled={reviewBusyRef.current}
                  >
                    {copy("retryReview")}
                  </button>
                )}
              </>
            )}
            {!analysis && reviewState.phase === "failed" && (
              <div className="review-start">
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => void runReview()}
                >
                  {copy("retryReview")}
                </button>
              </div>
            )}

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
                disabled={
                  pdfBusy
                  || busy
                  || !form.information_confirmed
                  || !isLegalReviewComplete(reviewState)
                }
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
              disabled={
                busy
                || uploading
                || reviewBusy
                || !canContinueComplaintStep(step, reviewState)
              }
            >
              {copy("continue")} <span aria-hidden="true">→</span>
            </button>
          ) : (
            <button
              type="button"
              className="button button-primary"
              onClick={() => void submit()}
              disabled={busy || submitted !== null || pdfBusy || !pdf || !form.information_confirmed}
            >
              {busy ? copy("submitting") : copy("submit")}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

// #COMPLAINT-PAGE-ANALYSIS
function AnalysisPanel({
  result,
  language = "en",
  streaming = false,
  streamKey = "",
}) {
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
      <div className="legal-review">
        <h3>{complaintText(language, "legalSummaryHeading")}</h3>
        {analysis.legal_review ? (
          <MarkdownAnswer
            text={analysis.legal_review}
            streaming={streaming}
            streamKey={streamKey}
            animate={streaming}
          />
        ) : null}
        <CitationDetails citations={analysis.legal_citations} />
      </div>
      <Notice tone="warning">
        Legal information only, not legal advice. Retrieved excerpts may be shown; they do not replace advice from a qualified advocate.
      </Notice>
    </div>
  );
}

// #COMPLAINT-PAGE-EXTRACTION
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


// #CASE-CHAT #CALLING #MODALS
function DirectCaseChat({ caseId, complaint }) {
  const { session } = useAuth();
  const { markCaseChatRead } = useNotifications();
  const lawyer = session.user.role === "lawyer";
  const currentUserId = Number(session.user.id);

  const [loading, setLoading] = useState(true);
  const [messages, setMessages] = useState([]);
  const [client, setClient] = useState(null);
  const [advocate, setAdvocate] = useState(null);
  const [counterpartyOnline, setCounterpartyOnline] = useState(false);
  const [counterpartyTyping, setCounterpartyTyping] = useState(false);
  const [error, setError] = useState("");

  const [messageText, setMessageText] = useState("");
  const [sending, setSending] = useState(false);
  const [replyingTo, setReplyingTo] = useState(null);
  const [attachmentFile, setAttachmentFile] = useState(null);
  const [attachmentPreview, setAttachmentPreview] = useState(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [cameraCapture, setCameraCapture] = useState(false);
  const [activeReactionMenu, setActiveReactionMenu] = useState(null);
  const [lightboxImage, setLightboxImage] = useState(null);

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
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const cameraVideoRef = useRef(null);
  const cameraStreamRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const isNearBottomRef = useRef(true);
  const initialScrollDoneRef = useRef(false);
  const prevMessagesRef = useRef([]);
  const [newMessagesBelow, setNewMessagesBelow] = useState(0);

  const scrollToBottom = useCallback((behavior = "smooth") => {
    messagesEndRef.current?.scrollIntoView({ behavior });
    setNewMessagesBelow(0);
    isNearBottomRef.current = true;
  }, []);

  const handleFeedScroll = () => {
    const feed = messagesFeedRef.current;
    if (!feed) return;
    const isNear = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 80;
    isNearBottomRef.current = isNear;
    if (isNear) {
      setNewMessagesBelow(0);
    }
  };

  const fetchChatAndPayments = useCallback(async (isPolling = false) => {
    if (!isPolling) setLoading(true);
    try {
      const [chatRes, payRes] = await Promise.allSettled([
        apiGet(`/api/complaints/${caseId}/direct-messages`),
        apiGet(`/api/complaints/${caseId}/payments`),
      ]);

      if (chatRes.status === "fulfilled") {
        const nextMessages = chatRes.value.messages || [];
        const prevCount = prevMessagesRef.current.length;
        const newCount = nextMessages.length;

        setMessages(nextMessages);
        prevMessagesRef.current = nextMessages;
        setClient(chatRes.value.client || null);
        setAdvocate(chatRes.value.advocate || null);
        setCounterpartyOnline(Boolean(chatRes.value.counterparty_online));
        setCounterpartyTyping(Boolean(chatRes.value.counterparty_typing));
        setError("");

        if (!initialScrollDoneRef.current && nextMessages.length > 0) {
          initialScrollDoneRef.current = true;
          setTimeout(() => scrollToBottom("auto"), 50);
        } else if (newCount > prevCount && prevCount > 0) {
          const added = newCount - prevCount;
          if (isNearBottomRef.current) {
            scrollToBottom("smooth");
          } else {
            setNewMessagesBelow((count) => count + added);
          }
        }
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
  }, [caseId, scrollToBottom]);

  useEffect(() => {
    markCaseChatRead(caseId);
    fetchChatAndPayments();
    const timer = setInterval(() => {
      fetchChatAndPayments(true);
    }, 3000);
    return () => clearInterval(timer);
  }, [fetchChatAndPayments, markCaseChatRead, caseId]);

  useEffect(() => {
    if (counterpartyTyping && isNearBottomRef.current) {
      scrollToBottom("smooth");
    }
  }, [counterpartyTyping, scrollToBottom]);

  useEffect(() => {
    resizeComposer(messageComposerRef.current);
  }, [messageText]);

  useEffect(() => {
    if (!cameraOpen || !cameraReady || !cameraStreamRef.current || !cameraVideoRef.current) return;
    cameraVideoRef.current.srcObject = cameraStreamRef.current;
    cameraVideoRef.current.play().catch(() => {
      setCameraError("The camera preview could not start. Choose a photo instead.");
    });
  }, [cameraOpen, cameraReady]);

  useEffect(() => () => {
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const handleTextChange = (e) => {
    const val = e.target.value;
    setMessageText(val);

    if (val.trim()) {
      if (!typingTimeoutRef.current) {
        apiPost(`/api/complaints/${caseId}/presence`, { is_typing: true }).catch(() => { });
      }
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        apiPost(`/api/complaints/${caseId}/presence`, { is_typing: false }).catch(() => { });
        typingTimeoutRef.current = null;
      }, 2500);
    }
  };

  const handleFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      alert("Attachment size must be under 8 MB.");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setAttachmentFile({
        name: file.name,
        type: file.type,
        size: file.size,
        data: reader.result,
      });
      setAttachmentPreview(reader.result);
      setCameraCapture(false);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const stopCamera = () => {
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    cameraStreamRef.current = null;
    setCameraReady(false);
    setCameraOpen(false);
  };

  const openCamera = async () => {
    setCameraError("");
    setCameraOpen(true);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access is unavailable in this browser. Choose a photo instead.");
      return;
    }
    try {
      cameraStreamRef.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      setCameraReady(true);
    } catch (cameraRequestError) {
      setCameraReady(false);
      setCameraError(
        cameraRequestError?.name === "NotAllowedError"
          ? "Camera permission was denied. Allow camera access or choose a photo."
          : "The camera could not be opened. Choose a photo instead.",
      );
    }
  };

  const captureCameraPhoto = () => {
    const video = cameraVideoRef.current;
    if (!video?.videoWidth || !video?.videoHeight) {
      setCameraError("The camera is not ready yet. Please wait or choose a photo.");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      setCameraError("The photo could not be captured. Choose a photo instead.");
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) {
        setCameraError("The photo could not be captured. Please try again.");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setAttachmentFile({
          name: `camera-${Date.now()}.jpg`,
          type: "image/jpeg",
          size: blob.size,
          data: reader.result,
        });
        setAttachmentPreview(reader.result);
        setCameraCapture(true);
        stopCamera();
      };
      reader.onerror = () => {
        setCameraError("The captured photo could not be read. Please try again.");
      };
      reader.readAsDataURL(blob);
    }, "image/jpeg", 0.9);
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    const clean = messageText.trim();
    if (!clean && !attachmentFile) return;

    isNearBottomRef.current = true;
    setNewMessagesBelow(0);
    setSending(true);
    try {
      const res = await apiPost(`/api/complaints/${caseId}/direct-messages`, {
        message: clean || (attachmentFile ? `Attached file: ${attachmentFile.name}` : ""),
        reply_to: replyingTo,
        attachment: attachmentFile
          ? {
            name: attachmentFile.name,
            type: attachmentFile.type,
            size: attachmentFile.size,
            url: attachmentFile.data,
          }
          : null,
      });
      if (res.direct_message) {
        setMessages((prev) => [...prev, res.direct_message]);
        prevMessagesRef.current = [...prevMessagesRef.current, res.direct_message];
        setTimeout(() => scrollToBottom("smooth"), 30);
      }
      setMessageText("");
      setReplyingTo(null);
      setAttachmentFile(null);
      setAttachmentPreview(null);
      setCameraCapture(false);
      setCameraCapture(false);
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }
      apiPost(`/api/complaints/${caseId}/presence`, { is_typing: false }).catch(() => { });
    } catch (err) {
      setError(err.message || "Failed to send message.");
    } finally {
      setSending(false);
    }
  };

  const handleReaction = async (messageId, emoji) => {
    setActiveReactionMenu(null);
    try {
      const res = await apiPost(
        `/api/complaints/${caseId}/direct-messages/${messageId}/reaction`,
        { emoji },
      );
      if (res.reactions) {
        setMessages((prev) =>
          prev.map((m) => (m.id === messageId ? { ...m, reactions: res.reactions } : m)),
        );
      }
    } catch { }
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
          <div className="counterparty-avatar-presence-wrap">
            <UserAvatar user={counterparty} size="medium" />
            <span className={`chat-presence-badge ${counterpartyOnline ? "is-online" : ""}`} />
          </div>
          <div className="counterparty-info">
            <div className="counterparty-name-row">
              <strong>{counterpartyName}</strong>
              <span className="channel-badge-confidential">Privileged Matter Thread</span>
            </div>
            <div className="counterparty-presence-row">
              <span className="counterparty-role-subtext">{counterpartyRole}</span>
              <span className="presence-separator">·</span>
              <span className={`presence-text ${counterpartyOnline ? "is-online" : ""}`}>
                {counterpartyTyping ? "typing…" : counterpartyOnline ? "Active now" : "Offline"}
              </span>
            </div>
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

      <CaseCallControls
        caseId={caseId}
        currentUserId={currentUserId}
        counterpartyName={counterpartyName}
        caseTitle={complaint?.title}
      />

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
            const isSeen = msg.read_by && msg.read_by.length > 1;

            // Group reactions
            const groupedReactions = {};
            (msg.reactions || []).forEach((r) => {
              if (!groupedReactions[r.emoji]) groupedReactions[r.emoji] = [];
              groupedReactions[r.emoji].push(r);
            });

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

                  <div className="bubble-interactive-container">
                    <div className={`msg-bubble ${isPaymentNotice ? "payment-invoice-bubble" : ""}`}>
                      {/* Quoted reply preview */}
                      {msg.reply_to && (
                        <div className="quoted-reply-snippet">
                          <span className="quoted-sender">{msg.reply_to.sender_name}</span>
                          <p className="quoted-text">
                            {msg.reply_to.message?.slice(0, 80)}
                            {msg.reply_to.message?.length > 80 ? "…" : ""}
                          </p>
                        </div>
                      )}

                      {/* Image / File attachment */}
                      {msg.attachment && (
                        <div className="msg-attachment-preview">
                          {msg.attachment.type?.startsWith("image/") || msg.attachment.url?.startsWith("data:image/") ? (
                            <img
                              src={msg.attachment.url}
                              alt={msg.attachment.name || "Attachment"}
                              className="chat-attached-image"
                              onClick={() => setLightboxImage(msg.attachment.url)}
                            />
                          ) : (
                            <div className="chat-file-chip">
                              <span className="file-chip-icon">📄</span>
                              <span className="file-chip-name">{msg.attachment.name}</span>
                              <a
                                href={msg.attachment.url}
                                download={msg.attachment.name}
                                className="button button-outline button-xs"
                                target="_blank"
                                rel="noreferrer"
                              >
                                Download
                              </a>
                            </div>
                          )}
                        </div>
                      )}

                      <div className="msg-text-content">{msg.message}</div>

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

                      {/* Read receipts on sender's messages */}
                      {isMe && (
                        <div className="msg-receipt-tag" title={isSeen ? "Seen by counterparty" : "Delivered"}>
                          <span className={`receipt-checks ${isSeen ? "is-seen" : ""}`}>
                            {isSeen ? "✓✓ Seen" : "✓ Sent"}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Quick message action bar (Instagram style) */}
                    <div className="msg-hover-actions">
                      <button
                        type="button"
                        className="msg-action-trigger"
                        onClick={() =>
                          setActiveReactionMenu((prev) => (prev === msg.id ? null : msg.id))
                        }
                        title="React with emoji"
                        aria-label="Add reaction"
                      >
                        <ControlIcon name="smile" />
                      </button>
                      <button
                        type="button"
                        className="msg-action-trigger"
                        onClick={() =>
                          setReplyingTo({
                            id: msg.id,
                            sender_name: isMe ? "You" : msg.sender_name,
                            message: msg.message,
                          })
                        }
                        title="Reply to message"
                        aria-label="Reply"
                      >
                        <ControlIcon name="reply" />
                      </button>

                      {/* Floating reaction picker */}
                      {activeReactionMenu === msg.id && (
                        <div className="floating-reaction-picker">
                          {["👍", "❤️", "⚖️", "👏", "🙏", "😮"].map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              className="reaction-emoji-btn"
                              onClick={() => handleReaction(msg.id, emoji)}
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Reaction pills below bubble */}
                  {Object.keys(groupedReactions).length > 0 && (
                    <div className="msg-reaction-pills-row">
                      {Object.entries(groupedReactions).map(([emoji, userList]) => {
                        const hasMyReaction = userList.some((r) => r.user_id === currentUserId);
                        return (
                          <button
                            key={emoji}
                            type="button"
                            className={`reaction-pill-badge ${hasMyReaction ? "is-my-reaction" : ""}`}
                            onClick={() => handleReaction(msg.id, emoji)}
                            title={userList.map((r) => r.user_name).join(", ")}
                          >
                            <span className="reaction-emoji">{emoji}</span>
                            <span className="reaction-count">{userList.length}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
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

        {/* Real-time typing indicator */}
        {counterpartyTyping && (
          <div className="direct-msg-row msg-them typing-indicator-row">
            <UserAvatar user={counterparty} size="small" className="msg-avatar" />
            <div className="typing-bubble">
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
            </div>
            <span className="typing-label-text">{counterpartyName} is typing…</span>
          </div>
        )}

        {newMessagesBelow > 0 && (
          <div className="chat-jump-bottom-wrapper">
            <button
              type="button"
              className="chat-jump-bottom-pill"
              onClick={() => scrollToBottom("smooth")}
              title="Scroll to latest messages"
              aria-label="Scroll to latest messages"
            >
              <span>↓ {newMessagesBelow} new message{newMessagesBelow > 1 ? "s" : ""}</span>
            </button>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Quoted Reply Banner above composer */}
      {replyingTo && (
        <div className="chat-reply-banner">
          <div className="reply-banner-info">
            <span className="reply-to-tag">Replying to <strong>{replyingTo.sender_name}</strong></span>
            <p className="reply-to-text">
              {replyingTo.message?.slice(0, 80)}
              {replyingTo.message?.length > 80 ? "…" : ""}
            </p>
          </div>
          <button
            type="button"
            className="reply-cancel-btn"
            onClick={() => setReplyingTo(null)}
            title="Cancel reply"
            aria-label="Cancel reply"
          >
            ✕
          </button>
        </div>
      )}

      {/* Attachment Preview Banner above composer */}
      {attachmentPreview && (
        <div className="chat-attachment-banner">
          {attachmentFile?.type?.startsWith("image/") ? (
            <img src={attachmentPreview} alt="Preview" className="banner-preview-thumb" />
          ) : (
            <span className="banner-preview-file">📄 {attachmentFile?.name}</span>
          )}
          <span className="banner-file-name">{attachmentFile?.name}</span>
          {cameraCapture && (
            <button
              type="button"
              className="button button-outline button-small"
              onClick={() => void openCamera()}
              disabled={sending}
            >
              Retake
            </button>
          )}
          <button
            type="button"
            className="attachment-cancel-btn"
            onClick={() => {
              setAttachmentFile(null);
              setAttachmentPreview(null);
              setCameraCapture(false);
            }}
            title="Remove attachment"
            aria-label="Remove attachment"
          >
            ✕
          </button>
        </div>
      )}

      {/* Hidden file input */}
      <input
        type="file"
        ref={fileInputRef}
        style={{ display: "none" }}
        onChange={handleFileSelect}
        accept="image/*,.pdf,.doc,.docx,.txt"
      />
      <input
        type="file"
        ref={cameraInputRef}
        style={{ display: "none" }}
        onChange={handleFileSelect}
        accept="image/*"
        capture="environment"
      />

      <form
        onSubmit={handleSendMessage}
        className="chat-composer-bar"
        aria-busy={sending}
      >
        <button
          type="button"
          className="icon-action-btn composer-attach-btn"
          onClick={() => fileInputRef.current?.click()}
          disabled={sending}
          title="Attach image or file"
          aria-label="Attach image or file"
        >
          <ControlIcon name="attach" />
        </button>
        <button
          type="button"
          className="icon-action-btn composer-camera-btn"
          onClick={() => void openCamera()}
          disabled={sending}
          title="Take a photo"
          aria-label="Take a photo"
        >
          <ControlIcon name="camera" />
        </button>

        <textarea
          ref={messageComposerRef}
          rows="1"
          value={messageText}
          onChange={handleTextChange}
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
            className="icon-action-btn compact-send-btn"
            disabled={sending || (!messageText.trim() && !attachmentFile)}
            title="Send message"
            aria-label={sending ? "Sending message" : "Send message"}
          >
            <ControlIcon name="send" />
          </button>
        </div>
      </form>

      {cameraOpen && (
        <div className="chat-camera-modal">
          <section
            className="chat-camera-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="chat-camera-title"
          >
            <h2 id="chat-camera-title">Take a photo</h2>
            {cameraReady ? (
              <video ref={cameraVideoRef} autoPlay playsInline muted />
            ) : (
              <p className="muted" role={cameraError ? "alert" : "status"}>
                {cameraError || "Waiting for camera permission…"}
              </p>
            )}
            {cameraError && cameraReady && <p className="muted" role="alert">{cameraError}</p>}
            <div className="chat-camera-actions">
              <button
                type="button"
                className="button button-outline"
                onClick={() => cameraInputRef.current?.click()}
              >
                Choose photo
              </button>
              {cameraReady && (
                <button
                  type="button"
                  className="button button-primary"
                  onClick={captureCameraPhoto}
                >
                  Capture photo
                </button>
              )}
              <button
                type="button"
                className="button button-outline"
                onClick={stopCamera}
              >
                Cancel
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Lightbox modal for full image view */}
      {lightboxImage && (
        <div className="chat-lightbox-overlay" onClick={() => setLightboxImage(null)}>
          <div className="chat-lightbox-dialog" onClick={(e) => e.stopPropagation()}>
            <img src={lightboxImage} alt="Enlarged evidence or attachment" className="lightbox-full-img" />
            <button
              type="button"
              className="lightbox-close-btn"
              onClick={() => setLightboxImage(null)}
              aria-label="Close image"
            >
              ✕
            </button>
          </div>
        </div>
      )}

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

// #CASE-DETAIL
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

  useEffect(() => {
    if (
      !lawyer
      || !caseItem
      || caseItem.assigned_lawyer_id
      || !["submitted", "under_review"].includes(caseItem.status)
      || caseItem.viewed_by_me
    ) {
      return;
    }
    let active = true;
    apiPost(`/api/complaints/${caseItem.id}/view`, {})
      .then(() => {
        if (active) {
          setCaseItem((current) => current && current.id === caseItem.id
            ? { ...current, viewed_by_me: true }
            : current);
        }
      })
      .catch((requestError) => {
        if (active) setActionError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, [lawyer, caseItem]);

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
    const userMessageId = `user-${Date.now()}`;
    const assistantMessageId = `assistant-${Date.now()}`;
    setBusy("chat");
    setChatError("");
    setMessages((current) => [
      ...current,
      { id: userMessageId, role: "user", content: prompt },
      {
        id: assistantMessageId,
        role: "assistant",
        content: "",
        citations: [],
        streaming: true,
      },
    ]);
    setChatInput("");
    try {
      const result = await apiPost(`/api/complaints/${id}/chat`, { message: prompt, language });
      setMessages((current) => current.map((message) =>
        message.id === assistantMessageId
          ? {
            ...message,
            content: result.answer,
            citations: result.citations || [],
            analysis: result.analysis,
            streaming: false,
          }
          : message,
      ));
    } catch {
      setMessages((current) => current.filter(
        (message) => ![userMessageId, assistantMessageId].includes(message.id),
      ));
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
                        <MarkdownAnswer
                          text={message.content}
                          streaming={message.streaming}
                          streamKey={message.id || `${message.role}-${index}`}
                        />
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
                  type="submit"
                  className="icon-action-btn compact-send-btn"
                  disabled={busy === "chat" || !chatInput.trim()}
                  title={busy === "chat" ? "Analyzing…" : "Send inquiry"}
                  aria-label={busy === "chat" ? "Analyzing inquiry" : "Send inquiry"}
                >
                  <ControlIcon name="send" />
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
                {!lawyer ? (
                  <section className="panel case-section assigned-counsel-card">
                    <PanelTitle icon="⚖" title="Assigned Legal Counsel" />
                    {caseItem.assigned_lawyer_id ? (
                      <div className="counsel-details">
                        <div className="counsel-header">
                          <div className="counsel-avatar-badge" aria-hidden="true">⚖</div>
                          <div>
                            <strong>Advocate Legal Counsel</strong>
                            <span className="counsel-bci">Bar Council Verified</span>
                          </div>
                        </div>
                        <div className="counsel-meta-list">
                          <div className="counsel-meta-row">
                            <span>Chamber Ref:</span>
                            <strong>ADV-BCI-{caseItem.assigned_lawyer_id}</strong>
                          </div>
                          <div className="counsel-meta-row">
                            <span>Statutory Protection:</span>
                            <strong>Sec. 126 Evidence Act</strong>
                          </div>
                          <div className="counsel-meta-row">
                            <span>Status:</span>
                            <strong className="status-online">Representation Active</strong>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="button button-primary button-small button-wide mt-2"
                          onClick={() => switchTab("direct_chat")}
                        >
                          💬 Direct Consultation & Calling →
                        </button>
                      </div>
                    ) : (
                      <div className="counsel-pending">
                        <p className="muted">Intake review is active. An advocate will be assigned upon formal acceptance.</p>
                      </div>
                    )}
                  </section>
                ) : (
                  <section className="panel case-section client-profile-card">
                    <PanelTitle icon="👤" title="Client Matter File" />
                    <div className="counsel-meta-list">
                      <div className="counsel-meta-row">
                        <span>Client Ref:</span>
                        <strong>Client #{caseItem.user_id}</strong>
                      </div>
                      <div className="counsel-meta-row">
                        <span>Filing Date:</span>
                        <strong>{formatDate(caseItem.created_at)}</strong>
                      </div>
                      <div className="counsel-meta-row">
                        <span>Jurisdiction:</span>
                        <strong>District Commission / Civil</strong>
                      </div>
                      <div className="counsel-meta-row">
                        <span>Limitation Status:</span>
                        <strong className="status-valid">Timely Admitted</strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="button button-primary button-small button-wide mt-2"
                      onClick={() => switchTab("direct_chat")}
                    >
                      💬 Client Chat & Video Consultation →
                    </button>
                  </section>
                )}

                <section className="panel case-section case-milestone-card">
                  <PanelTitle icon="◷" title="Procedural Milestones" />
                  <div className="milestone-timeline">
                    <div className="milestone-step done">
                      <div className="milestone-bullet">1</div>
                      <div className="milestone-text">
                        <strong>Grievance Intake & Screening</strong>
                        <small>Admitted by Intake Panel</small>
                      </div>
                    </div>
                    <div className={`milestone-step ${caseItem.assigned_lawyer_id ? "done" : "current"}`}>
                      <div className="milestone-bullet">2</div>
                      <div className="milestone-text">
                        <strong>Advocate Representation</strong>
                        <small>{caseItem.assigned_lawyer_id ? "Assigned & Accepted" : "Intake Review"}</small>
                      </div>
                    </div>
                    <div className={`milestone-step ${caseItem.status === "in_progress" || caseItem.status === "resolved" ? "done" : "pending"}`}>
                      <div className="milestone-bullet">3</div>
                      <div className="milestone-text">
                        <strong>Proceedings & Pleadings</strong>
                        <small>Written Statement & Evidence</small>
                      </div>
                    </div>
                    <div className={`milestone-step ${caseItem.status === "resolved" ? "done" : "pending"}`}>
                      <div className="milestone-bullet">4</div>
                      <div className="milestone-text">
                        <strong>Final Resolution / Decree</strong>
                        <small>{caseItem.status === "resolved" ? "Matter Closed" : "Final Order Pending"}</small>
                      </div>
                    </div>
                  </div>
                </section>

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

// #DOCUMENTS
// #DOCUMENTS-PDF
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
        eyebrow={t("documentsPageEyebrow")}
        title={t("documentsTitle")}
        description={t("documentsDescription")}
      />
      {(error || docError || actionError) && (
        <Notice tone="error">{actionError || error || docError}</Notice>
      )}

      {loading || docLoading ? (
        <Loading label={`${t("loading")} ${t("documentsLoadingContext")}…`} />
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

// #AI-ASSISTANT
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
    try {
      localStorage.setItem("legaltech.lastAssistantConversationId", convId);
    } catch { }
    setMessages([]);
    setPrompt("");
    setFiles([]);
    setError("");
    closeHistoryDrawer();
    try {
      const response = await apiGet(`/api/assistant/conversations/${convId}`);
      if (requestId === conversationLoadIdRef.current && response?.conversation?.messages) {
        setMessages(response.conversation.messages.map((message) => {
          const cleanMessage = { ...message };
          delete cleanMessage.retrievalStatus;
          return cleanMessage;
        }));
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
      const list = response.conversations || [];
      setConversations(list);
      return list;
    } catch (err) {
      setHistoryError(err.message || t("error"));
      return [];
    } finally {
      setHistoryLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadConversations().then((list) => {
      if (!list || list.length === 0) return;
      try {
        const lastId = localStorage.getItem("legaltech.lastAssistantConversationId");
        if (lastId && list.some((item) => item.id === lastId)) {
          selectConversation(lastId);
        }
      } catch { }
    });
    return () => {
      streamControllerRef.current?.abort();
    };
  }, [loadConversations, selectConversation]);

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

  const startNewChat = () => {
    if (busyRef.current) return;
    conversationLoadIdRef.current += 1;
    streamControllerRef.current?.abort();
    setCurrentConversationId(null);
    try {
      localStorage.removeItem("legaltech.lastAssistantConversationId");
    } catch { }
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

  const send = async (event, retryInfo = null) => {
    if (event) event.preventDefault();
    if (busyRef.current) return;
    const isRetry = Boolean(retryInfo);
    const question = (isRetry ? retryInfo.question : prompt).trim();
    if (!question) return;
    if (question.length > 4000) {
      setError(t("assistantPromptLimit"));
      return;
    }
    const attachedFiles = isRetry ? (retryInfo.files || []) : files;
    const context = attachedFiles.map((file) => `File: ${file.name}\n${file.text}`).join("\n\n");
    if (!isRetry) {
      setPrompt("");
      setFiles([]);
    }
    setError("");

    const userId = isRetry
      ? (retryInfo.userId || `user-${Date.now()}`)
      : `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const assistantId = isRetry
      ? (retryInfo.assistantId || `assistant-${Date.now()}`)
      : `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    let retryingAnswer = isRetry;
    const priorAnswer = isRetry
      ? messages.find((item) => item.id === assistantId)?.content || ""
      : "";

    if (isRetry) {
      setMessages((current) =>
        current.map((item) => {
          if (item.id !== assistantId) return item;
          const retryingMessage = { ...item };
          delete retryingMessage.retrievalStatus;
          return {
            ...retryingMessage,
            streaming: true,
            error: false,
            errorMessage: "",
            retrying: true,
            retryQuestion: question,
            retryFiles: attachedFiles,
            retryUserId: userId,
          };
        }),
      );
    } else {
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
          error: false,
          errorMessage: "",
          retryQuestion: question,
          retryFiles: attachedFiles,
          retryUserId: userId,
        },
      ]);
    }
    busyRef.current = true;
    setBusy(true);

    const history = [];
    let historyLength = 0;
    const allMsgs = messages.filter((m) => m.id !== assistantId && m.id !== userId);
    for (const message of allMsgs.slice(-4).reverse()) {
      const messageLength = (message.content || "").length;
      if (messageLength > 4000 || historyLength + messageLength > 8000) continue;
      history.unshift({ role: message.role, content: message.content });
      historyLength += messageLength;
    }

    const controller = new AbortController();
    streamControllerRef.current = controller;
    const streamTimeoutId = window.setTimeout(() => {
      controller.abort();
    }, 240000);
    let activeConversationId = currentConversationId;
    let assistantAnswer = priorAnswer;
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
        try {
          localStorage.setItem("legaltech.lastAssistantConversationId", activeConversationId);
        } catch { }
      }

      if (!isRetry) {
        await apiPost(
          `/api/assistant/conversations/${activeConversationId}/messages`,
          { id: userId, role: "user", content: question },
        );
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
      }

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
                item.id === assistantId
                  ? {
                    ...item,
                    citations: data.citations || [],
                  }
                  : item,
              ),
            );
          } else if (eventName === "delta") {
            if (retryingAnswer) {
              retryingAnswer = false;
              assistantAnswer = data.text;
            } else {
              assistantAnswer += data.text;
            }
            setMessages((current) =>
              current.map((item) =>
                item.id === assistantId
                  ? {
                    ...item,
                    content: item.retrying ? data.text : item.content + data.text,
                    retrying: false,
                    answerRevision: item.retrying
                      ? (item.answerRevision || 0) + 1
                      : item.answerRevision,
                  }
                  : item,
              ),
            );
          } else if (eventName === "reset") {
            retryingAnswer = false;
            assistantAnswer = data.text || "";
            setMessages((current) =>
              current.map((item) =>
                item.id === assistantId
                  ? {
                    ...item,
                    content: data.text,
                    citations: [],
                    streaming: true,
                    retrying: false,
                    answerRevision: (item.answerRevision || 0) + 1,
                  }
                  : item,
              ),
            );
          } else if (eventName === "error") {
            setMessages((current) =>
              current.map((item) =>
                item.id === assistantId
                  ? {
                    ...item,
                    streaming: false,
                    error: true,
                    errorMessage: "",
                    retryQuestion: question,
                    retryFiles: attachedFiles,
                    retryUserId: userId,
                  }
                  : item,
              ),
            );
          } else if (eventName === "done") {
            setMessages((current) =>
              current.map((item) =>
                item.id === assistantId
                  ? {
                    ...item,
                    citations: data.citations || item.citations || [],
                    language: "en",
                    streaming: false,
                    error: false,
                    retrying: false,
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
    } catch {
      if (controller.signal.aborted) {
        setMessages((current) =>
          current.map((item) =>
            item.id === assistantId
              ? {
                ...item,
                streaming: false,
                content: item.content || priorAnswer,
                error: true,
                errorMessage: "",
                retryQuestion: question,
                retryFiles: attachedFiles,
                retryUserId: userId,
              }
              : item,
          ),
        );
        return;
      }
      setMessages((current) =>
        current.map((item) =>
          item.id === assistantId
            ? {
              ...item,
              streaming: false,
              error: true,
              content: item.content || priorAnswer,
              errorMessage: "",
              retryQuestion: question,
              retryFiles: attachedFiles,
              retryUserId: userId,
            }
            : item,
        ),
      );
      if (activeConversationId) {
        apiPost(`/api/assistant/conversations/${activeConversationId}/messages`, {
          id: assistantId,
          role: "assistant",
          content: assistantAnswer || "",
          error: true,
          error_message: "",
        }).catch(() => { });
      }
    } finally {
      window.clearTimeout(streamTimeoutId);
      busyRef.current = false;
      streamControllerRef.current = null;
      setBusy(false);
    }
  };

  const handleRetry = (msg) => {
    if (busyRef.current) return;
    const q = msg.retryQuestion || (() => {
      const idx = messages.findIndex((m) => m.id === msg.id);
      if (idx > 0) {
        for (let i = idx - 1; i >= 0; i--) {
          if (messages[i].role === "user") return messages[i].content;
        }
      }
      return "";
    })();
    if (!q) return;
    send(null, {
      question: q,
      assistantId: msg.id,
      userId: msg.retryUserId,
      files: msg.retryFiles || [],
    });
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
                  className={`chat-message ${message.role}${message.error ? " chat-message-error" : ""}`}
                  key={message.id || `${message.role}-${index}`}
                >
                  <div className="chat-message-meta">
                    <strong>{message.role === "user" ? t("assistantYou") : t("legalAssistantTitle")}</strong>
                    {message.role === "assistant" && message.streaming && (
                      <span className="streaming-badge" aria-live="polite">
                        <span className="streaming-dot" /> Streaming
                      </span>
                    )}
                  </div>
                  {message.role === "assistant" ? (
                    <>
                      {message.content ? (
                        <MarkdownAnswer
                          text={message.content}
                          streaming={message.streaming}
                          streamKey={`${message.id}-${message.answerRevision || 0}`}
                        />
                      ) : message.streaming ? (
                        <div className="assistant-streaming-indicator" role="status">
                          <span className="streaming-pulse-dot" />
                          <span className="streaming-status-text">
                            {message.analysis?.status || t("assistantReplyLoading")}
                          </span>
                          <button
                            type="button"
                            className="assistant-stop-btn"
                            onClick={() => streamControllerRef.current?.abort()}
                            title="Stop generating"
                            aria-label="Stop generating"
                          >
                            ⏹ Stop
                          </button>
                        </div>
                      ) : null}

                      {message.streaming && message.content && (
                        <div className="streaming-in-progress-bar">
                          <span className="streaming-pulse-dot" />
                          <button
                            type="button"
                            className="assistant-stop-btn-inline"
                            onClick={() => streamControllerRef.current?.abort()}
                            title="Stop generating"
                            aria-label="Stop generating"
                          >
                            ⏹ Stop
                          </button>
                        </div>
                      )}

                      {message.error && (
                        <div className="assistant-error-banner">
                          <button
                            type="button"
                            className="button button-primary button-small assistant-retry-btn"
                            onClick={() => handleRetry(message)}
                            disabled={busy}
                          >
                            ↻ Retry Question
                          </button>
                        </div>
                      )}

                      {!message.error && (
                        <CitationDetails citations={message.citations} />
                      )}
                    </>
                  ) : (
                    <p>{message.content}</p>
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

// #LEGAL-RETRIEVAL #MODALS
function SourcesReportModal({ onClose }) {
  const [sources, setSources] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiGet("/api/knowledge/sources")
      .then((data) => {
        if (active) setSources(data.sources || []);
      })
      .catch((err) => {
        if (active) setError(err.message || "Failed to load statutory sources.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const categories = [
    { id: "all", label: "All Categories" },
    { id: "consumer", label: "Consumer Protection" },
    { id: "employment", label: "Employment & Labour" },
    { id: "property", label: "Property & Real Estate" },
    { id: "family", label: "Family & Matrimonial" },
    { id: "criminal", label: "Criminal Law & Procedure" },
    { id: "civil", label: "Civil Litigation & Contracts" },
    { id: "cybercrime", label: "Cybercrime & Digital Data" },
  ];

  const filteredSources = categoryFilter === "all"
    ? sources
    : sources.filter((s) => s.category === categoryFilter);

  return createPortal(
    <>
      <button
        type="button"
        className="assistant-drawer-backdrop"
        onClick={onClose}
        aria-label="Close sources report"
      />
      <div
        className="sources-report-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Verified Statutory and Judicial Sources Report"
      >
        <div className="sources-modal-header">
          <div>
            <h2>Verified Statutory & Judicial Sources Registry</h2>
            {/* #LEGAL-TECH-BRANDING */}
            <p className="sources-modal-subtitle">
              Authentic legislative enactments and appellate judicial authorities referenced by LegalTech AI
            </p>
          </div>
          <button
            type="button"
            className="drawer-close-btn"
            onClick={onClose}
            aria-label="Close sources report"
            title="Close"
          >
            ✕
          </button>
        </div>

        <div className="sources-modal-summary-banner">
          <div className="summary-stat-chips">
            <span className="summary-stat-chip">
              <strong>{sources.length}</strong> Official Authorities
            </span>
            <span className="summary-stat-chip">
              <strong>7</strong> Legal Disciplines
            </span>
          </div>
          <p className="sources-authenticity-note">
            ✓ Primary sources indexed from the India Code legislative repository (Legislative Department, Ministry of Law and Justice), Supreme Court reports and central ministry regulatory bodies. No citations are fabricated.
          </p>
        </div>

        <div className="sources-filter-tabs" role="tablist" aria-label="Filter sources by statutory category">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={categoryFilter === cat.id}
              className={`sources-tab ${categoryFilter === cat.id ? "active" : ""}`}
              onClick={() => setCategoryFilter(cat.id)}
            >
              {cat.label}
              {cat.id !== "all" && (
                <span className="sources-tab-count">
                  {sources.filter((s) => s.category === cat.id).length}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="sources-modal-body">
          {loading ? (
            <Loading label="Loading verified statutory registry…" />
          ) : error ? (
            <Notice tone="error">{error}</Notice>
          ) : filteredSources.length === 0 ? (
            <p className="sources-empty">No verified sources registered for this category.</p>
          ) : (
            <div className="sources-registry-grid">
              {filteredSources.map((item, idx) => (
                <div key={item.id || idx} className="source-registry-card">
                  <div className="source-card-top">
                    <span className="source-category-tag">{item.category}</span>
                    {item.retrieval_date && (
                      <span className="source-retrieval-tag">Verified: {item.retrieval_date}</span>
                    )}
                  </div>
                  <h4 className="source-card-title">
                    {item.source_url ? (
                      <a
                        href={item.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="source-external-link"
                      >
                        {item.title} <span aria-hidden="true">↗</span>
                      </a>
                    ) : (
                      item.title
                    )}
                  </h4>
                  {item.reference && (
                    <div className="source-reference-line">
                      <strong>Reference:</strong> {item.reference}
                    </div>
                  )}
                  {item.document_details && (
                    <p className="source-document-details">{item.document_details}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>,
    document.body,
  );
}

// #LEGAL-RETRIEVAL-TOPIC-CARD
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

// #LEGAL-RETRIEVAL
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
  const [showSourcesReport, setShowSourcesReport] = useState(false);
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
    window.scrollTo({
      top: document.getElementById("knowledge-ai-consultation")?.offsetTop - 100 || 0,
      behavior: "smooth",
    });
  };

  const submitAiConsultation = async (e) => {
    e.preventDefault();
    if (!aiQuestion.trim() || aiBusy) return;
    setAiBusy(true);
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
              ...(eventName === "done"
                ? {
                  language: data.language || language,
                }
                : {}),
            }));
          }
        },
        controller.signal,
      );
    } catch {
      // Keep any streamed answer visible; the research action remains available to retry.
    } finally {
      setAiBusy(false);
      aiStreamRef.current = null;
    }
  };

  const activeCategory = categoryDetails?.id === selectedCategoryId
    ? categoryDetails
    : null;
  const categoryTopics = activeCategory?.topics || [];
  return (
    <>
      <div className="knowledge-header-action-row">
        <PageHeading
          eyebrow={t("knowledgeBase")}
          title={t("kbPageTitle")}
          description={t("kbPageDescription")}
        />
        <button
          type="button"
          className="button button-outline button-small sources-report-btn"
          onClick={() => setShowSourcesReport(true)}
          title="View verified statutory sources registry"
        >
          📜 Verified Statutory Sources Report
        </button>
      </div>

      {showSourcesReport && (
        <SourcesReportModal onClose={() => setShowSourcesReport(false)} />
      )}

      {!selectedCategoryId && (
        <div className="knowledge-categories-vertical">
          {loading ? (
            <Loading label={t("kbLoading")} />
          ) : error ? (
            <Notice tone="error">{error}</Notice>
          ) : (
            categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className="knowledge-category-card"
                onClick={() => {
                  setSelectedCategoryId(cat.id);
                  setAiTopic(null);
                  setAiQuestion("");
                  setAiResult(null);
                }}
                aria-label={`Open ${cat.name} legal category`}
              >
                <span className="kb-card-icon" aria-hidden="true">{cat.icon}</span>
                <div className="kb-card-body">
                  <h3 className="kb-card-title">{cat.name}</h3>
                  <p className="kb-card-description">{cat.tagline || cat.description}</p>
                  <span className="kb-card-count">{cat.topic_count ?? (cat.topics?.length ?? 0)} topics</span>
                </div>
                <span className="kb-card-arrow" aria-hidden="true">›</span>
              </button>
            ))
          )}
        </div>
      )}

      {selectedCategoryId && (
        <div className="knowledge-category-fullscreen">
          <button
            type="button"
            className="knowledge-back-btn"
            onClick={() => {
              setSelectedCategoryId("");
              setAiTopic(null);
              setAiQuestion("");
              setAiResult(null);
            }}
          >
            ← Back to All Categories
          </button>
        </div>
      )}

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
                    <MarkdownAnswer
                      text={aiResult.answer}
                      streaming={aiBusy}
                      streamKey={`${aiTopic?.id || "topic"}-${aiQuestion}`}
                    />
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

// #NOTIFICATIONS
// #NOTIFICATIONS-PAGE
function NotificationsPage() {
  const { session } = useAuth();
  const { t } = useI18n();
  const lawyer = session.user.role === "lawyer";
  const { notifications, unreadCount, refresh } = useNotifications();
  const [filter, setFilter] = useState("all");
  const [localReadIds, setLocalReadIds] = useState([]);

  const markRead = useCallback(async (id) => {
    setLocalReadIds((prev) => [...prev, id]);
    try {
      await apiPost(`/api/notifications/${id}/read`, {});
      refresh();
    } catch { /* ignore */ }
  }, [refresh]);

  const markAllRead = useCallback(async () => {
    try {
      await apiPost("/api/notifications/read-all", {});
      refresh();
    } catch { /* ignore */ }
  }, [refresh]);

  const readIds = [...localReadIds, ...notifications.filter((n) => n.is_read).map((n) => n.id)];

  const filtered = useMemo(() => {
    if (filter === "unread") return notifications.filter((n) => !n.is_read && !localReadIds.includes(n.id));
    if (filter === "matters")
      return notifications.filter(
        (n) => n.category?.includes("Matter") || n.category?.includes("Case") || n.type?.includes("case"),
      );
    return notifications;
  }, [notifications, filter, localReadIds]);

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
                    to={item.action_link || item.link || `/cases/${item.case_id}`}
                    className="icon-action-btn"
                    onClick={() => markRead(item.id)}
                    title={t("viewMatter")}
                    aria-label={`${t("viewMatter")}: ${item.title}`}
                  >
                    <ControlIcon name="view" />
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

// #SETTINGS-PAGE
function SettingsPage() {
  const { session, logout, updateUser } = useAuth();
  const { t, preferenceError, preferenceNotice, savingLanguage } = useI18n();
  const lawyer = session.user.role === "lawyer";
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
        <div className="settings-vertical-flow">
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
                <h3>Security & Active Session Overview</h3>
                <div className="session-data-grid">
                  <div>
                    <span className="muted">Authentication State:</span>{" "}
                    <strong className="text-success">✓ Verified & Active</strong>
                  </div>
                  <div>
                    <span className="muted">Authorized Portal:</span>{" "}
                    <strong>{lawyer ? "Advocate Legal Console" : "Client Citizen Console"}</strong>
                  </div>
                  <div>
                    <span className="muted">Session Protection:</span>{" "}
                    <strong>End-to-End Privileged Session Guard</strong>
                  </div>
                  <div>
                    <span className="muted">Account Identification:</span>{" "}
                    <strong>{session.user?.email || "Authenticated Account"}</strong>
                  </div>
                </div>
                <button className="button button-danger button-small mt-3" onClick={logout}>
                  Sign Out of Current Session
                </button>
              </div>
            </section>
          </div>

          <div className="settings-section">
            <section className="panel settings-card">
              <PanelTitle icon="⚖" title="Legal Disclosures & Statutory Privacy Notice" />
              <div className="compliance-text-block">
                <h4>1. Advocate-Client Confidentiality</h4>
                {/* #LEGAL-TECH-BRANDING */}
                <p>
                  Communications exchanged through the Legal Tech platform between verified advocates and clients are protected under statutory professional privilege. Documents uploaded as evidence are stored in an encrypted vault accessible solely to the matter parties and assigned advocates.
                </p>

                <h4>2. Legal Intelligence & AI Assistant Disclosures</h4>
                {/* #LEGAL-TECH-BRANDING */}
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
        </div>
      </div>
    </>
  );
}

export default App;
