/**
 * Sounds playing at once. A crowd landing hits in the same moment would otherwise start dozens of voices, which
 * phones struggle to mix and which only add up to noise.
 */
const MAX_VOICES = 24;

/**
 * Sounds made from tones and filtered noise with the Web Audio API, so a game needs no audio files. Browsers only
 * allow audio after a user gesture, so call `unlock` from one, such as the first tap.
 */
export class Synth {
  private audio: AudioContext | null = null;
  private voices = 0;
  private noiseBuffer: AudioBuffer | null = null;
  muted = false;

  /** The audio context sounds play in, for a game making sounds of its own; null until audio is unlocked. */
  get context(): AudioContext | null {
    return this.audio;
  }

  unlock(): void {
    try {
      if (!this.audio) {
        this.audio = new AudioContext();
        // Held sounds would carry on in a background tab, where the game stops, so all sound waits for its return.
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) void this.audio?.suspend();
          else void this.audio?.resume();
        });
      }
      if (this.audio.state === 'suspended' && !document.hidden) void this.audio.resume();
    } catch {
      // No audio support: the game plays silently.
    }
  }

  /**
   * A tone that fades out over `seconds`. `slide` bends the pitch towards `frequency × slide` by the end, and
   * `delay` starts it later.
   */
  tone(frequency: number, seconds: number, type: OscillatorType = 'sine', volume = 0.12, slide = 0, delay = 0): void {
    const ac = this.audio;
    if (!ac || this.muted || this.voices >= MAX_VOICES) return;
    const t = ac.currentTime + delay;
    const oscillator = ac.createOscillator();
    const gain = ac.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, t);
    if (slide) oscillator.frequency.exponentialRampToValueAtTime(Math.max(30, frequency * slide), t + seconds);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    oscillator.connect(gain).connect(ac.destination);
    this.track(oscillator);
    oscillator.start(t);
    oscillator.stop(t + seconds + 0.02);
  }

  /** A burst of noise through a band-pass filter around `frequency`, fading out over `seconds`. */
  noise(seconds: number, volume = 0.2, frequency = 1200, q = 1, delay = 0): void {
    const ac = this.audio;
    if (!ac || this.muted || this.voices >= MAX_VOICES) return;
    const t = ac.currentTime + delay;
    const source = ac.createBufferSource();
    source.buffer = this.whiteNoise(ac);
    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    source.connect(filter).connect(gain).connect(ac.destination);
    this.track(source);
    source.start(t);
    source.stop(t + seconds);
  }

  /** Over half a second of white noise, made once and shared, such as for a game's own sounds to loop. */
  whiteNoise(ac: AudioContext): AudioBuffer {
    if (!this.noiseBuffer) {
      this.noiseBuffer = ac.createBuffer(1, ac.sampleRate * 0.6, ac.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return this.noiseBuffer;
  }

  private track(voice: AudioScheduledSourceNode): void {
    this.voices++;
    voice.onended = () => this.voices--;
  }
}
