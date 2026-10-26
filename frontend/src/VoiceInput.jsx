import { useEffect, useRef, useState } from "react";
import {
  MAX_VOICE_UPLOAD_BYTES,
  SUPPORTED_VOICE_LANGUAGES,
  transcribeVoice,
  voiceUploadError,
} from "./voice_input.js";

const MEDIA_RECORDING_TYPES = [
  ["audio/webm;codecs=opus", "webm"],
  ["audio/webm", "webm"],
  ["audio/ogg;codecs=opus", "ogg"],
  ["audio/mp4", "mp4"],
];

export default function VoiceInput({
  onTranscript,
  disabled = false,
  result,
  compact = false,
  requireConfirmation = false,
}) {
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  const [currentResult, setCurrentResult] = useState(result || null);
  const [pendingResult, setPendingResult] = useState(null);
  const [reviewTranslation, setReviewTranslation] = useState("");
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [spokenLanguage, setSpokenLanguage] = useState("auto");
  const [selectedFile, setSelectedFile] = useState(null);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const fileInputRef = useRef(null);
  const recordingStartTimeRef = useRef(null);

  useEffect(() => {
    if (!result) return;
    const transcription = {
      detected_language: result.detected_language,
      transcript: result.transcript,
      english_translation: result.english_translation,
      reviewed: result.reviewed,
    };
    if (requireConfirmation && result.reviewed !== true) {
      setPendingResult(transcription);
      setReviewTranslation(transcription.english_translation || "");
      setReviewConfirmed(false);
      return;
    }
    setCurrentResult(transcription);
    setPendingResult(null);
  }, [
    result?.detected_language,
    result?.transcript,
    result?.english_translation,
    result?.reviewed,
    requireConfirmation,
  ]);

  useEffect(() => () => {
    const recorder = recorderRef.current;
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onerror = null;
      recorder.onstop = null;
      if (recorder.state === "recording") recorder.stop();
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const processFile = async (file) => {
    if (!file) return;
    const validationError = voiceUploadError(file);
    if (validationError) {
      setError(validationError);
      setStatus("error");
      return;
    }
    setSelectedFile(file);
    setPendingResult(null);
    setReviewConfirmed(false);
    setError("");
    setStatus("processing");
    try {
      const transcription = await transcribeVoice(file, spokenLanguage);
      if (requireConfirmation) {
        setPendingResult(transcription);
        setReviewTranslation(transcription.english_translation);
      } else {
        onTranscript(transcription);
        setCurrentResult(transcription);
      }
      setStatus("idle");
    } catch (requestError) {
      setError(requestError.message || "Voice transcription failed. Please retry.");
      setStatus("error");
    }
  };

  const confirmTranscription = () => {
    const englishTranslation = reviewTranslation.trim();
    if (!pendingResult || !reviewConfirmed || !englishTranslation) return;

    const transcription = {
      ...pendingResult,
      english_translation: englishTranslation,
    };
    try {
      onTranscript(transcription);
      setCurrentResult(transcription);
      setPendingResult(null);
      setReviewConfirmed(false);
    } catch (confirmationError) {
      setError(confirmationError.message || "Could not use the reviewed transcription.");
      setStatus("error");
    }
  };

  const uploadSelectedFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    void processFile(file);
  };

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError("Audio recording is not supported by this browser. Upload an audio file instead.");
      setStatus("error");
      return;
    }

    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      recordingStartTimeRef.current = Date.now();
      streamRef.current = stream;
      const recordingType = MEDIA_RECORDING_TYPES.find(
        ([mimeType]) => (
          typeof window.MediaRecorder.isTypeSupported === "function"
          && window.MediaRecorder.isTypeSupported(mimeType)
        ),
      );
      const recorder = recordingType
        ? new window.MediaRecorder(stream, { mimeType: recordingType[0] })
        : new window.MediaRecorder(stream);
      const chunks = [];
      let recordingSize = 0;
      let exceedsSizeLimit = false;
      recorder.ondataavailable = (event) => {
        if (!event.data?.size || exceedsSizeLimit) return;
        recordingSize += event.data.size;
        if (recordingSize > MAX_VOICE_UPLOAD_BYTES) {
          exceedsSizeLimit = true;
          setError("Recording exceeded the 25 MB audio limit. Record a shorter clip.");
          setStatus("error");
          if (recorder.state === "recording") recorder.stop();
          return;
        }
        chunks.push(event.data);
      };
      recorder.onerror = () => {
        setError("The microphone recording failed. Try again or upload an audio file.");
        setStatus("error");
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        if (streamRef.current === stream) streamRef.current = null;
        if (exceedsSizeLimit) return;
        const durationMs = Date.now() - (recordingStartTimeRef.current || 0);
        if (durationMs < 1000) {
          setError("Recording too short, please speak again.");
          setStatus("error");
          return;
        }
        if (!chunks.length) {
          setError("No audio was recorded. Try again.");
          setStatus("error");
          return;
        }
        const mimeType = recorder.mimeType || recordingType?.[0] || "audio/webm";
        const extension = recordingType?.[1] || (
          mimeType.includes("ogg") ? "ogg" : mimeType.includes("mp4") ? "mp4" : "webm"
        );
        const recording = new File(
          chunks,
          `voice-recording.${extension}`,
          { type: mimeType },
        );
        void processFile(recording);
      };
      recorderRef.current = recorder;
      recorder.start(1000);
      setStatus("recording");
    } catch (recordingError) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setError(
        recordingError.name === "NotAllowedError"
          ? "Microphone access was denied. Allow access or upload an audio file."
          : "Could not start the microphone. Try again or upload an audio file.",
      );
      setStatus("error");
    }
  };

  const toggleRecording = () => {
    if (status === "recording") {
      recorderRef.current?.stop();
      return;
    }
    void startRecording();
  };

  return (
    <div className={`voice-input${compact ? " voice-input-compact" : ""}`}>
      <label className="voice-language-picker">
        Spoken language
        <select
          value={spokenLanguage}
          onChange={(event) => setSpokenLanguage(event.target.value)}
          disabled={disabled || status === "processing" || status === "recording"}
        >
          <option value="auto">Auto-detect</option>
          {Object.entries(SUPPORTED_VOICE_LANGUAGES).map(([code, name]) => (
            <option key={code} value={code}>{name}</option>
          ))}
        </select>
      </label>
      <div className="voice-controls">
        <button
          className={`button ${status === "recording" ? "button-primary" : "button-outline"} button-small`}
          type="button"
          onClick={toggleRecording}
          disabled={disabled || status === "processing"}
        >
          {status === "recording" ? "Stop recording" : <>
            <svg aria-hidden="true" className="control-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="9" y="2" width="6" height="12" rx="3" />
              <path d="M5 10a7 7 0 0 0 14 0M12 17v5m-4 0h8" />
            </svg>
            Record audio
          </>}
        </button>
        <label className={`button button-outline button-small voice-file-button${disabled || status === "processing" || status === "recording" ? " disabled" : ""}`}>
          Upload audio
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.aac,.flac,.m4a,.mp3,.mp4,.ogg,.opus,.wav,.webm,.wma"
            onChange={uploadSelectedFile}
            disabled={disabled || status === "processing" || status === "recording"}
          />
        </label>
      </div>
      {status === "recording" && <p className="voice-feedback" role="status"><span className="recording-indicator" />Recording… speak in English, Tamil, Telugu, Kannada, or Hindi.</p>}
      {status === "processing" && <p className="voice-feedback" role="status"><span className="loading-dot" />Processing audio…</p>}
      {status === "error" && <div className="voice-error" role="alert">
        <span>{error}</span>
        {selectedFile && <button type="button" className="button-link" onClick={() => void processFile(selectedFile)} disabled={disabled}>Retry</button>}
      </div>}
      {requireConfirmation && pendingResult && <section className="voice-result voice-review" aria-live="polite">
        <p><strong>Original transcript ({SUPPORTED_VOICE_LANGUAGES[pendingResult.detected_language] || pendingResult.detected_language}):</strong> {pendingResult.transcript || "No original transcript was returned."}</p>
        <label>
          Review and edit the English translation before using it in the complaint.
          <textarea
            rows="4"
            value={reviewTranslation}
            onChange={(event) => setReviewTranslation(event.target.value)}
          />
        </label>
        <label className="voice-review-confirm">
          <input
            type="checkbox"
            checked={reviewConfirmed}
            onChange={(event) => setReviewConfirmed(event.target.checked)}
          />
          I reviewed the original transcript and confirm the English text reflects what I said.
        </label>
        <button
          className="button button-primary button-small"
          type="button"
          onClick={confirmTranscription}
          disabled={disabled || !reviewConfirmed || !reviewTranslation.trim()}
        >
          Confirm and use in complaint
        </button>
      </section>}
      {!requireConfirmation && currentResult && <div className="voice-result" aria-live="polite">
        <p><strong>Detected language:</strong> {SUPPORTED_VOICE_LANGUAGES[currentResult.detected_language] || currentResult.detected_language}</p>
        {currentResult.transcript && <p><strong>Original transcript:</strong> {currentResult.transcript}</p>}
        <p><strong>English translation:</strong> {currentResult.english_translation}</p>
      </div>}
      <small className="field-help">English, Tamil, Telugu, Kannada, or Hindi · audio up to 25 MB</small>
    </div>
  );
}
