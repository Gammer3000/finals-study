import { S } from '../store';

let ctx: AudioContext | null = null;
function tone(freqs: number[], dur = 0.09, type: OscillatorType = 'sine', vol = 0.06) {
  try {
    ctx ??= new (window.AudioContext || (window as any).webkitAudioContext)();
    let t = ctx.currentTime;
    for (const f of freqs) {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur); t += dur * 0.8;
    }
  } catch { /* audio unavailable */ }
}
export function sfx(kind: 'correct' | 'wrong' | 'flip' | 'done' | 'tap') {
  if (S.settings.sound) {
    if (kind === 'correct') tone([660, 880]);
    else if (kind === 'wrong') tone([220, 180], 0.12, 'triangle');
    else if (kind === 'flip') tone([520], 0.05, 'sine', 0.03);
    else if (kind === 'done') tone([523, 659, 784, 1047], 0.1);
  }
  if (S.settings.haptics && navigator.vibrate) {
    if (kind === 'wrong') navigator.vibrate(30); else if (kind === 'correct') navigator.vibrate(10);
  }
}
