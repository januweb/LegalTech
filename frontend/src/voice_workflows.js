export function complaintVoiceForm(form, transcription, reviewConfirmed = false) {
  if (!reviewConfirmed) {
    throw new Error("Review and confirm the voice transcription before using it in a complaint.");
  }
  return {
    ...form,
    description: transcription.english_translation,
    voice_detected_language: transcription.detected_language,
    voice_original_transcript: transcription.transcript,
    voice_english_translation: transcription.english_translation,
    voice_transcription_confirmed: true,
  };
}

export function assistantVoicePrompt(prompt, transcription) {
  const existingPrompt = prompt.trim();
  const nextPrompt = existingPrompt
    ? `${existingPrompt}\n${transcription.english_translation}`
    : transcription.english_translation;
  if (nextPrompt.length > 4000) {
    throw new Error("The voice question exceeds 4,000 characters. Shorten it before sending.");
  }
  return nextPrompt;
}
