import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const appSource = readFile(new URL("./App.jsx", import.meta.url), "utf8");
const styleSource = readFile(new URL("./styles.css", import.meta.url), "utf8");

test("VoiceInputButton component provides clear Start, Recording and Stop states", async () => {
  const source = await appSource;
  const styles = await styleSource;

  const voiceComponent = source.slice(
    source.indexOf("export function VoiceInputButton("),
    source.indexOf("function App()"),
  );

  // 1. Idle state: clear microphone icon with 'Start recording' tooltip and aria-label
  assert.match(voiceComponent, /title="Start recording"/);
  assert.match(voiceComponent, /aria-label="Start recording"/);
  assert.match(voiceComponent, /<ControlIcon name="mic" \/>/);

  // 2. Recording state: clear recording indicator (red pulsing dot and waveform) with visible 'Recording…' label
  assert.match(voiceComponent, /className="voice-recording-indicator"/);
  assert.match(voiceComponent, /className="voice-pulse-dot"/);
  assert.match(voiceComponent, /className="voice-waveform"/);
  assert.match(voiceComponent, /className="wave-bar bar-1"/);
  assert.match(voiceComponent, /className="voice-recording-label">Recording…<\/span>/);

  // 3. Distinct Stop (■) button during recording
  assert.match(voiceComponent, /className="voice-stop-btn"/);
  assert.match(voiceComponent, /title="Stop recording"/);
  assert.match(voiceComponent, /aria-label="Stop recording"/);
  assert.match(voiceComponent, /className="voice-stop-icon"[^>]*>■<\/span>/);
  assert.match(voiceComponent, /className="voice-stop-text">Stop<\/span>/);

  // 4. Keyboard support (Escape listener)
  assert.match(voiceComponent, /event\.key === "Escape"/);

  // 5. Styles: pulse dot, waveform animations, and stop button
  assert.match(styles, /\.voice-recording-group/);
  assert.match(styles, /\.voice-pulse-dot/);
  assert.match(styles, /\.voice-waveform/);
  assert.match(styles, /\.voice-stop-btn/);
  assert.match(styles, /@keyframes voicePulseDot/);
  assert.match(styles, /@keyframes waveBounce/);

  // 6. Reduced motion settings respected
  assert.match(styles, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.voice-pulse-dot\s*\{[\s\S]*?animation:\s*none\s*!important/s);
});

test("VoiceInputButton is consistently integrated in all 3 voice-input locations", async () => {
  const source = await appSource;

  // Exactly 3 usages in the frontend
  assert.equal((source.match(/<VoiceInputButton/g) || []).length, 3);

  // Location 1: New Complaint page (description field)
  const complaintPage = source.slice(
    source.indexOf("function NewComplaintPage("),
    source.indexOf("function DirectCaseChat("),
  );
  assert.match(complaintPage, /<VoiceInputButton[\s\S]*?onTranscript=\{/);
  assert.match(complaintPage, /name="description"/);

  // Location 2: Direct Case Chat composer
  const directChat = source.slice(
    source.indexOf("function DirectCaseChat("),
    source.indexOf("function CaseDetailPage("),
  );
  assert.match(directChat, /<VoiceInputButton[\s\S]*?onTranscript=\{/);
  assert.match(directChat, /handleSendMessage/);

  // Location 3: AI Assistant composer
  const assistantPage = source.slice(
    source.indexOf("function AssistantPage("),
    source.indexOf("function KnowledgePage("),
  );
  assert.match(assistantPage, /<VoiceInputButton[\s\S]*?onTranscript=\{/);
  assert.match(assistantPage, /promptComposerRef\.current\?\.focus\(\)/);
});
