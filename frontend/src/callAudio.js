// Web Audio API Sound Synthesizer for Calling Feedback
// Provides zero-asset, high-reliability harmonic ringtones, ringbacks and chimes.

let audioCtx = null;
let ringtoneInterval = null;
let ringbackInterval = null;

function getAudioContext() {
  if (typeof window === "undefined") return null;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioCtx || audioCtx.state === "closed") {
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playIncomingRingtone() {
  stopCallAudio();
  const ctx = getAudioContext();
  if (!ctx) return;

  const playChimeSequence = () => {
    try {
      const now = ctx.currentTime;
      // Elegant bell-like two-tone melody (E5: 659.25Hz -> G#5: 830.61Hz -> B5: 987.77Hz)
      const notes = [659.25, 830.61, 987.77, 830.61];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.15);

        gain.gain.setValueAtTime(0, now + idx * 0.15);
        gain.gain.linearRampToValueAtTime(0.18, now + idx * 0.15 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.15 + 0.35);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + idx * 0.15);
        osc.stop(now + idx * 0.15 + 0.4);
      });
    } catch {}
  };

  playChimeSequence();
  ringtoneInterval = window.setInterval(playChimeSequence, 2000);
}

export function playOutgoingRingback() {
  stopCallAudio();
  const ctx = getAudioContext();
  if (!ctx) return;

  const playRingbackPulse = () => {
    try {
      const now = ctx.currentTime;
      // Soft telephone ringback (440Hz + 480Hz dual tone for 1.2s)
      [440, 480].forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now);

        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.08, now + 0.05);
        gain.gain.setValueAtTime(0.08, now + 1.2);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 1.35);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now);
        osc.stop(now + 1.4);
      });
    } catch {}
  };

  playRingbackPulse();
  ringbackInterval = window.setInterval(playRingbackPulse, 3200);
}

export function playCallConnectedTone() {
  stopCallAudio();
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    // Pleasant connected chirp (523.25Hz -> 659.25Hz)
    [523.25, 659.25].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);

      gain.gain.setValueAtTime(0, now + idx * 0.08);
      gain.gain.linearRampToValueAtTime(0.12, now + idx * 0.08 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.2);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.22);
    });
  } catch {}
}

export function playCallEndedTone() {
  stopCallAudio();
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    // Descending tone for call termination (440Hz -> 330Hz)
    [440, 330].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.1);

      gain.gain.setValueAtTime(0, now + idx * 0.1);
      gain.gain.linearRampToValueAtTime(0.14, now + idx * 0.1 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.1 + 0.25);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + idx * 0.1);
      osc.stop(now + idx * 0.1 + 0.28);
    });
  } catch {}
}

export function stopCallAudio() {
  if (ringtoneInterval) {
    window.clearInterval(ringtoneInterval);
    ringtoneInterval = null;
  }
  if (ringbackInterval) {
    window.clearInterval(ringbackInterval);
    ringbackInterval = null;
  }
}

