import type { Synth } from '../../../engine/audio/synth';

/** A held sound, set every so often to where it should glide to. */
export interface Drone {
  /** Glides over about `seconds` to `frequency` hertz at `volume`, its putter wobbling `wobble` times a second. */
  set(frequency: number, volume: number, wobble: number, seconds?: number): void;
}

/**
 * A held sound, such as an engine, that keeps playing and glides to whatever it's `set` to: a buzz of `type`, an
 * octave-down undertone, and noise for grit, `roughness` of the mix, all chopped by a wobble for a putter. Silent
 * until the synth's audio is unlocked, and while it's muted.
 */
export function createDrone(synth: Synth, type: OscillatorType, roughness: number): Drone {
  let nodes: DroneNodes | null = null;
  return {
    set: (frequency, volume, wobble, seconds = 0.08) => {
      const ac = synth.context;
      if (!ac) return;
      nodes ??= droneNodes(ac, type, roughness, synth.whiteNoise(ac));
      const t = ac.currentTime;
      const glide = seconds / 3;
      nodes.buzz.frequency.setTargetAtTime(frequency, t, glide);
      nodes.under.frequency.setTargetAtTime(frequency / 2, t, glide);
      nodes.tone.frequency.setTargetAtTime(frequency * 6, t, glide);
      nodes.grit.frequency.setTargetAtTime(frequency * 10, t, glide);
      nodes.wobble.frequency.setTargetAtTime(wobble, t, glide);
      nodes.out.gain.setTargetAtTime(synth.muted ? 0 : volume, t, glide);
    },
  };
}

interface DroneNodes {
  buzz: OscillatorNode;
  under: OscillatorNode;
  tone: BiquadFilterNode;
  grit: BiquadFilterNode;
  wobble: OscillatorNode;
  out: GainNode;
}

/** A drone's sound: buzz and undertone through a low-pass, noise through a band-pass, chopped by the wobble. */
function droneNodes(ac: AudioContext, type: OscillatorType, roughness: number, noise: AudioBuffer): DroneNodes {
  const buzz = ac.createOscillator();
  buzz.type = type;
  const under = ac.createOscillator();
  under.type = 'square';
  const tone = ac.createBiquadFilter();
  tone.type = 'lowpass';
  const underLevel = ac.createGain();
  underLevel.gain.value = 0.5;
  buzz.connect(tone);
  under.connect(underLevel).connect(tone);
  const hiss = ac.createBufferSource();
  hiss.buffer = noise;
  hiss.loop = true;
  const grit = ac.createBiquadFilter();
  grit.type = 'bandpass';
  grit.Q.value = 1.2;
  const gritLevel = ac.createGain();
  gritLevel.gain.value = roughness;
  hiss.connect(grit).connect(gritLevel);
  // The putter: the mix's level swings between 0.4 and 1 at the wobble's rate.
  const chopped = ac.createGain();
  chopped.gain.value = 0.7;
  const wobble = ac.createOscillator();
  const depth = ac.createGain();
  depth.gain.value = 0.3;
  wobble.connect(depth).connect(chopped.gain);
  tone.connect(chopped);
  gritLevel.connect(chopped);
  const out = ac.createGain();
  out.gain.value = 0;
  chopped.connect(out).connect(ac.destination);
  for (const source of [buzz, under, hiss, wobble]) source.start();
  return { buzz, under, tone, grit, wobble, out };
}
