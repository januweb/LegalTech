import { apiUpload } from "./api.js";

export const VOICE_API_PATH = "/api/voice/transcribe";
export const MAX_VOICE_UPLOAD_BYTES = 25 * 1024 * 1024;
export const SUPPORTED_VOICE_LANGUAGES = {
  en: "English",
  ta: "Tamil",
  te: "Telugu",
  kn: "Kannada",
  hi: "Hindi",
};

const SUPPORTED_AUDIO_EXTENSIONS = new Set([
  ".aac",
  ".flac",
  ".m4a",
  ".mp3",
  ".mp4",
  ".ogg",
  ".opus",
  ".wav",
  ".webm",
  ".wma",
]);

export function voiceUploadError(file) {
  if (!file?.name) return "Choose an audio file.";
  const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
  if (!SUPPORTED_AUDIO_EXTENSIONS.has(extension)) {
    return "Choose an audio file with a supported format such as WAV, MP3, M4A, OGG, or WebM.";
  }
  if (file.size > MAX_VOICE_UPLOAD_BYTES) {
    return "Audio files must be 25 MB or smaller.";
  }
  return "";
}

export async function transcribeVoice(file, language = "auto") {
  const fileError = voiceUploadError(file);
  if (fileError) throw new Error(fileError);
  if (language !== "auto" && !Object.hasOwn(SUPPORTED_VOICE_LANGUAGES, language)) {
    throw new Error("Choose a supported spoken language or use auto-detect.");
  }

  const data = new FormData();
  data.append("audio", file, file.name);
  if (language !== "auto") data.append("language", language);
  const result = await apiUpload(VOICE_API_PATH, data);
  if (
    !result
    || result.status !== "success"
    || !Object.hasOwn(SUPPORTED_VOICE_LANGUAGES, result.detected_language)
  ) {
    throw new Error("The transcription response was incomplete. Please retry.");
  }

  const transcript = typeof result.transcript === "string"
    ? result.transcript.trim()
    : "";
  const englishTranslation = typeof result.english_translation === "string"
    ? result.english_translation.trim()
    : result.detected_language === "en" ? transcript : "";
  if (!transcript && !englishTranslation) {
    throw new Error("No speech was recognized. Record or upload the audio again.");
  }
  return {
    detected_language: result.detected_language,
    transcript,
    english_translation: englishTranslation,
  };
}
