import type { Synth } from '../../../engine/audio/synth';

/** A heavy steel plate's ring: each partial's pitch, how long it rings and how loud it starts. */
const CLANG = [[176, 0.5, 0.075], [418, 0.4, 0.05], [731, 0.3, 0.035], [1129, 0.2, 0.022]] as const;

/** Unrecalled's sound recipes: metal, servos, sparks and sirens, all made by the synth rather than recorded. */
export function unrecalledSounds(s: Synth) {
  return {
    /** The chainsaw revved at nothing. */
    rev: () => {
      s.tone(70, 0.4, 'sawtooth', 0.05, 2.4);
      s.noise(0.3, 0.06, 1800, 1.2);
    },
    /** A weapon taken in hand: a latch clicking home and a servo whirring. */
    swap: () => {
      s.noise(0.04, 0.16, 3800, 5);
      s.tone(420, 0.14, 'square', 0.03, 1.8, 0.04);
    },
    /** U-7's fist swung at nothing: a short rush of air. */
    whoosh: () => {
      s.noise(0.14, 0.07, 700, 0.9);
      s.noise(0.08, 0.04, 1800, 1.4, 0.03);
    },
    /**
     * U-7's fist charging as it winds up a blow, over `seconds`: a whine rising in pitch and loudness to the blow, under
     * an electric buzz and a crackle of snaps coming thicker and louder as it charges. Returns what cuts it short, for
     * a charge that fizzles out.
     */
    windUp: (seconds: number): (() => void) => {
      const ac = s.context;
      if (!ac || s.muted) return () => {};
      const t = ac.currentTime;
      const end = t + seconds;
      const out = ac.createGain();
      out.gain.setValueAtTime(0.0001, t);
      out.gain.exponentialRampToValueAtTime(0.07, end);
      out.gain.exponentialRampToValueAtTime(0.0001, end + 0.05);
      out.connect(ac.destination);
      const sources: AudioScheduledSourceNode[] = [];
      for (const [type, from, to] of [['sawtooth', 160, 900], ['sine', 320, 1800]] as const) {
        const whine = ac.createOscillator();
        whine.type = type;
        whine.frequency.setValueAtTime(from, t);
        whine.frequency.exponentialRampToValueAtTime(to, end);
        whine.connect(out);
        sources.push(whine);
      }
      // The buzz: a mains-like hum through a band of its harsh upper notes, swelling as it charges.
      const electric = ac.createGain();
      electric.gain.setValueAtTime(1, t);
      electric.gain.setValueAtTime(1, end);
      electric.gain.exponentialRampToValueAtTime(0.0001, end + 0.04);
      electric.connect(ac.destination);
      const hum = ac.createOscillator();
      hum.type = 'sawtooth';
      hum.frequency.setValueAtTime(110, t);
      hum.frequency.linearRampToValueAtTime(150, end);
      const band = ac.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 1400;
      band.Q.value = 1.5;
      const buzz = ac.createGain();
      buzz.gain.setValueAtTime(0.004, t);
      buzz.gain.linearRampToValueAtTime(0.05, end);
      hum.connect(band).connect(buzz).connect(electric);
      sources.push(hum);
      // The crackle: hissing noise let through only in short snaps, ever closer together and louder towards the blow.
      const hiss = ac.createBufferSource();
      hiss.buffer = s.whiteNoise(ac);
      hiss.loop = true;
      const high = ac.createBiquadFilter();
      high.type = 'highpass';
      high.frequency.value = 3000;
      const snaps = ac.createGain();
      snaps.gain.setValueAtTime(0, t);
      const count = Math.max(3, Math.round(seconds * 90));
      for (let k = 0; k < count; k++) {
        // Even steps in the square of time, so they come thicker towards the end, each nudged off its step.
        const at = t + seconds * Math.sqrt((k + Math.random() * 0.8) / count);
        const loud = 0.05 + 0.2 * ((at - t) / seconds);
        snaps.gain.setValueAtTime(loud * (0.5 + Math.random() * 0.5), at);
        snaps.gain.setTargetAtTime(0, at + 0.002, 0.004);
      }
      hiss.connect(high).connect(snaps).connect(electric);
      sources.push(hiss);
      for (const source of sources) {
        source.start(t);
        source.stop(end + 0.06);
      }
      return () => {
        const now = ac.currentTime;
        if (now >= end) return;
        for (const gain of [out.gain, electric.gain]) {
          gain.cancelScheduledValues(now);
          gain.setTargetAtTime(0, now, 0.008);
        }
        for (const source of sources) source.stop(now + 0.05);
      };
    },
    /** A charge in U-7's fist fizzling out: a short spit of snapping crackle and a buzz dying away. */
    fizzle: () => {
      [0, 0.02, 0.045, 0.08].forEach((d, i) => s.noise(0.03, 0.14 - i * 0.025, 5200, 3, d));
      s.tone(140, 0.14, 'sawtooth', 0.04, 0.6);
    },
    /**
     * U-7's fist landing on a machine: a deep boom with a sub-bass drop under a heavy, low thump, a sharp crack, a heavy
     * steel clang ringing out over it (a struck plate's partials, out of tune with each other as metal's are), and a fizz
     * of the energy it lets out.
     */
    punch: () => {
      s.tone(40, 0.6, 'sine', 0.45, 0.6);
      s.tone(80, 0.32, 'sine', 0.36, 0.45);
      s.noise(0.38, 0.34, 85, 0.7);
      s.tone(58, 0.3, 'triangle', 0.2, 0.6);
      s.noise(0.05, 0.26, 1900, 0.8);
      for (const [frequency, seconds, volume] of CLANG) s.tone(frequency, seconds, 'triangle', volume, 0.985, 0.004);
      s.noise(0.1, 0.07, 6500, 2, 0.02);
    },
    /** U-7's plasma blade snapping out of its forearm: a bright metallic ring rising, over a hiss and an electric buzz. */
    shing: () => {
      s.noise(0.06, 0.1, 6500, 2);
      s.tone(1700, 0.3, 'triangle', 0.045, 1.5, 0.01);
      s.tone(2550, 0.24, 'sine', 0.03, 1.4, 0.01);
      s.tone(180, 0.18, 'sawtooth', 0.025, 1.8);
    },
    /** The blade folding away: a short buzz powering down. */
    bladeFold: () => {
      s.tone(900, 0.16, 'sawtooth', 0.03, 0.3);
      s.noise(0.08, 0.05, 3200, 2);
    },
    /** The blade swung at nothing: a thin, quick swish with a crackle in it. */
    swish: () => {
      s.noise(0.1, 0.07, 2600, 1.6);
      s.noise(0.05, 0.04, 6000, 3, 0.03);
    },
    /** The blade cutting a machine: a crisp electric zap and slice, a snap of sparks and a thin ring of steel. */
    zapSlice: () => {
      s.noise(0.05, 0.22, 5200, 1.2);
      s.tone(1400, 0.09, 'sawtooth', 0.04, 0.4);
      s.tone(320, 0.12, 'square', 0.035, 0.5);
      s.tone(2300, 0.18, 'triangle', 0.025, 0.97, 0.01);
      s.noise(0.12, 0.08, 8000, 3, 0.02);
    },
    /** The wrench, or a bolt, on a machine's casing. */
    clank: () => {
      s.tone(880, 0.08, 'square', 0.035, 0.7);
      s.noise(0.07, 0.2, 3400, 4);
    },
    hurt: () => {
      s.tone(160, 0.2, 'sawtooth', 0.07, 0.6);
      s.noise(0.1, 0.14, 600, 1);
    },
    zap: () => {
      s.tone(300, 0.18, 'sawtooth', 0.05, 3);
      s.noise(0.15, 0.1, 5000, 2);
    },
    emp: () => {
      s.tone(70, 0.5, 'sine', 0.25, 0.6);
      s.tone(200, 0.45, 'sawtooth', 0.05, 6);
      s.noise(0.5, 0.18, 4200, 1.5, 0.05);
    },
    /** Sparks where the EMP goes off. */
    crackle: () => {
      s.noise(0.3, 0.2, 3000, 1.2);
      s.tone(110, 0.25, 'square', 0.04, 0.5);
    },
    scrap: () => {
      s.tone(1560, 0.06, 'triangle', 0.05);
      s.tone(2080, 0.1, 'triangle', 0.04, 1, 0.05);
    },
    patch: () => [0, 0.06, 0.12].forEach((d) => s.noise(0.04, 0.12, 2600, 6, d)),
    level: () => [392, 523, 659, 784, 1046].forEach((f, i) => s.tone(f, 0.22, 'square', 0.05, 1, i * 0.08)),
    door: () => {
      s.noise(0.4, 0.12, 900, 0.8);
      s.tone(90, 0.2, 'square', 0.06, 0.8, 0.3);
    },
    powerDown: () => s.tone(440, 1.4, 'sawtooth', 0.08, 0.15),
    /** A sentry's shot. */
    pew: () => s.tone(1400, 0.16, 'square', 0.035, 0.35),
    scan: () => s.tone(600, 0.6, 'sine', 0.04, 2.5),
    beep: () => s.tone(990, 0.08, 'square', 0.025),
    siren: () => [0, 0.45, 0.9].forEach((d) => {
      s.tone(620, 0.22, 'sawtooth', 0.05, 1, d);
      s.tone(460, 0.22, 'sawtooth', 0.05, 1, d + 0.22);
    }),
    slam: () => {
      s.noise(0.6, 0.35, 180, 0.6);
      s.tone(55, 0.55, 'sine', 0.28, 0.5);
    },
    cache: () => {
      s.noise(0.15, 0.12, 1400, 3);
      [1046, 1318, 1568].forEach((f, i) => s.tone(f, 0.14, 'triangle', 0.05, 1, 0.1 + i * 0.06));
    },
    read: () => [1200, 1500, 1200].forEach((f, i) => s.tone(f, 0.05, 'square', 0.025, 1, i * 0.07)),
    sealed: () => s.tone(110, 0.3, 'sawtooth', 0.06, 0.9),
    deny: () => s.tone(150, 0.14, 'square', 0.05),
  };
}

export type Sounds = ReturnType<typeof unrecalledSounds>;
