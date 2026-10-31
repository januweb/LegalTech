import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { apiPut } from "./api.js";
import {
  DISPLAY_LANGUAGES,
  LANGUAGE_CODES,
  readStoredLanguage,
  supportsDisplayLanguage,
  translate,
  writeStoredLanguage,
} from "./i18n.js";

const I18nContext = createContext(null);

function storedLanguage() {
  return readStoredLanguage(window.localStorage);
}

function persistLanguageLocally(language) {
  return writeStoredLanguage(window.localStorage, language);
}

export function I18nProvider({ children, session, updateUser }) {
  const [selectedLanguage, setSelectedLanguage] = useState(() => {
    const profileLanguage = session?.user?.display_language;
    return LANGUAGE_CODES.has(profileLanguage) ? profileLanguage : storedLanguage();
  });
  const language = session?.user?.role === "lawyer" ? "en" : selectedLanguage;
  const [preferenceError, setPreferenceError] = useState("");
  const [preferenceNotice, setPreferenceNotice] = useState("");
  const [savingLanguage, setSavingLanguage] = useState(false);
  const syncedUserId = useRef(null);
  const saveQueue = useRef(Promise.resolve());

  const t = useCallback((key) => translate(language, key), [language]);

  useEffect(() => {
    const locale = DISPLAY_LANGUAGES.find((item) => item.code === language)?.locale || "en";
    document.documentElement.lang = locale;
  }, [language]);

  useEffect(() => {
    const user = session?.user;
    if (!user) {
      syncedUserId.current = null;
      return;
    }

    const userId = String(user.id);
    if (user.role === "lawyer") {
      syncedUserId.current = userId;
      return;
    }
    if (LANGUAGE_CODES.has(user.display_language)) {
      syncedUserId.current = userId;
      setSelectedLanguage(user.display_language);
      if (!persistLanguageLocally(user.display_language)) {
        setPreferenceError("languageLocalError");
      }
      return;
    }
    if (syncedUserId.current === userId) return;

    syncedUserId.current = userId;
    setSavingLanguage(true);
    setPreferenceError("");
    const save = saveQueue.current
      .catch(() => null)
      .then(() => apiPut("/api/auth/profile", { display_language: selectedLanguage }));
    saveQueue.current = save;
    void save
      .then((result) => {
        if (result.user) updateUser(result.user);
      })
      .catch(() => setPreferenceError("languageSaveError"))
      .finally(() => setSavingLanguage(false));
  }, [selectedLanguage, session?.user, updateUser]);

  const setLanguage = useCallback(async (value) => {
    const nextLanguage = LANGUAGE_CODES.has(value) ? value : "en";
    setSelectedLanguage(nextLanguage);
    setPreferenceError("");
    setPreferenceNotice("");

    if (!persistLanguageLocally(nextLanguage)) {
      setPreferenceError("languageLocalError");
    }

    if (!session?.user || session.user.role === "lawyer") {
      setPreferenceNotice("languageSaved");
      return;
    }

    setSavingLanguage(true);
    const save = saveQueue.current
      .catch(() => null)
      .then(() => apiPut("/api/auth/profile", { display_language: nextLanguage }));
    saveQueue.current = save;
    try {
      const result = await save;
      if (result.user) updateUser(result.user);
      setPreferenceNotice("languageSaved");
    } catch {
      setPreferenceError("languageSaveError");
    } finally {
      setSavingLanguage(false);
    }
  }, [session?.user, updateUser]);

  const value = useMemo(
    () => ({
      language,
      setLanguage,
      t,
      enabled: supportsDisplayLanguage(session?.user),
      savingLanguage,
      preferenceError: preferenceError ? t(preferenceError) : "",
      preferenceNotice: preferenceNotice ? t(preferenceNotice) : "",
    }),
    [language, setLanguage, t, savingLanguage, preferenceError, preferenceNotice, session?.user?.role],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error("useI18n must be used within an I18nProvider.");
  }
  return context;
}

export function LanguageSelect({ id = "display-language", className = "" }) {
  const { language, setLanguage, t, savingLanguage } = useI18n();
  return (
    <select
      id={id}
      className={className}
      value={language}
      onChange={(event) => void setLanguage(event.target.value)}
      aria-label={t("displayLanguage")}
      disabled={savingLanguage}
    >
      {DISPLAY_LANGUAGES.map(({ code, name }) => (
        <option value={code} key={code}>{name}</option>
      ))}
    </select>
  );
}
