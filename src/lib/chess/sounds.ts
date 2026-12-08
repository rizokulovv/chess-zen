/**
 * Tiny Web Audio synthesiser for board sounds — no audio files to download or license.
 * The AudioContext is created lazily on first use (after a user gesture).
 */
export type SoundKind = 'move' | 'capture' | 'check' | 'end' | 'notify' | 'illegal';

type AudioCtor = typeof AudioContext;

class SoundPlayer {
  private ctx: AudioContext | null = null;

  private context(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor: AudioCtor | undefined =
      (globalThis as { AudioContext?: AudioCtor }).AudioContext ??
      (globalThis as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
    } catch {
      return null;
    }
    return this.ctx;
  }

  /** A short, soft "wooden" knock: filtered noise with a fast decay. */
  private knock(ctx: AudioContext, at: number, freq: number, gain: number, length = 0.07) {
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * length), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 3);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = 1.4;
    const amp = ctx.createGain();
    amp.gain.value = gain;
    src.connect(filter).connect(amp).connect(ctx.destination);
    src.start(at);
  }

  private tone(ctx: AudioContext, at: number, freq: number, duration: number, gain: number, type: OscillatorType = 'sine') {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(gain, at + 0.015);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(amp).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + duration + 0.05);
  }

  play(kind: SoundKind): void {
    const ctx = this.context();
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    const t = ctx.currentTime + 0.005;
    switch (kind) {
      case 'move':
        this.knock(ctx, t, 1500, 0.9);
        break;
      case 'capture':
        this.knock(ctx, t, 900, 1.1, 0.09);
        this.knock(ctx, t + 0.045, 1700, 0.6);
        break;
      case 'check':
        this.knock(ctx, t, 1500, 0.8);
        this.tone(ctx, t + 0.02, 740, 0.28, 0.08);
        break;
      case 'end':
        this.tone(ctx, t, 523.25, 0.5, 0.09);
        this.tone(ctx, t + 0.14, 659.25, 0.5, 0.08);
        this.tone(ctx, t + 0.28, 783.99, 0.8, 0.08);
        break;
      case 'notify':
        this.tone(ctx, t, 880, 0.35, 0.07);
        this.tone(ctx, t + 0.12, 1174.66, 0.45, 0.06);
        break;
      case 'illegal':
        this.tone(ctx, t, 196, 0.16, 0.06, 'triangle');
        break;
    }
  }
}

export const sounds = new SoundPlayer();

/** Picks the right sound for a move given its SAN and flags. */
export function soundForMove(move: { san: string; captured?: string }, gameOver: boolean): SoundKind {
  if (gameOver) return 'end';
  if (move.san.includes('+')) return 'check';
  if (move.captured) return 'capture';
  return 'move';
}
