import type { Transition } from 'motion/react';

export const iosSpringSnappy: Transition = {
  type: 'spring',
  stiffness: 480,
  damping: 38,
  mass: 0.85,
};

export const iosSpringSheet: Transition = {
  type: 'spring',
  stiffness: 340,
  damping: 34,
  mass: 1,
};

export const iosSpringFocus: Transition = {
  type: 'spring',
  stiffness: 260,
  damping: 30,
  mass: 1,
};

let audioCtx: AudioContext | null = null;

/**
 * Quiet Web Audio chime used for demo check completion and verification prompts.
 * Gracefully ignores environments where AudioContext is unavailable or blocked.
 */
export function playSoftChime(ascending = true): void {
  try {
    const AudioContextCtor =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return;
    if (!audioCtx) audioCtx = new AudioContextCtor();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    const startFreq = ascending ? 523.25 : 440;
    const endFreq = ascending ? 659.25 : 349.23;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.14);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.06, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  } catch {
    // Silent fallback when audio cannot play
  }
}
