let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor) audioCtx = new Ctor();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playTone(freqHz = 660, durationMs = 100, type: OscillatorType = 'sine'): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqHz, ctx.currentTime);
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
  } catch {
    // ignore audio block
  }
}

export function playRepTone(): void {
  playTone(880, 75, 'sine');
}

export function playNoRepBuzz(): void {
  playTone(170, 220, 'sawtooth');
}

export function playCountdownBeep(final = false): void {
  playTone(final ? 1040 : 620, final ? 240 : 90, 'triangle');
}

export function speakItalian(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const synth = window.speechSynthesis;
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'it-IT';
    utter.rate = 1.05;
    utter.pitch = 1.0;
    if (synth.speaking || synth.pending) {
      synth.cancel();
      setTimeout(() => {
        try {
          synth.speak(utter);
        } catch {
          // ignore TTS errors
        }
      }, 60);
    } else {
      synth.speak(utter);
    }
  } catch {
    // ignore TTS errors
  }
}

export function formatTimeSpoken(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m === 0) return `${rem} secondi`;
  if (rem === 0) return `${m} ${m === 1 ? 'minuto' : 'minuti'}`;
  return `${m} ${m === 1 ? 'minuto' : 'minuti'} e ${rem} secondi`;
}

export function formatDeltaSpoken(deltaSec: number): string {
  const rounded = Math.round(deltaSec);
  if (rounded === 0) return 'in linea perfetta';
  if (rounded < 0) return `${Math.abs(rounded)} secondi in anticipo`;
  return `${rounded} secondi in ritardo`;
}
