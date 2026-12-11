/**
 * Zero-asset gentle Web Audio API soundscapes for Focus Timer & Motivation mode.
 * Never autoplays — only starts on explicit user click.
 */
class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private sourceNode: AudioNode | null = null;
  private activeMode: 'off' | 'rain' | 'brown' | 'zen' = 'off';

  public getMode() {
    return this.activeMode;
  }

  public stop() {
    try {
      if (this.sourceNode && 'stop' in this.sourceNode && typeof (this.sourceNode as OscillatorNode).stop === 'function') {
        (this.sourceNode as OscillatorNode).stop();
      }
      this.sourceNode?.disconnect();
      this.gainNode?.disconnect();
    } catch {
      // ignore cleanup errors
    }
    this.sourceNode = null;
    this.gainNode = null;
    this.activeMode = 'off';
  }

  public start(mode: 'rain' | 'brown' | 'zen', volume = 0.14) {
    this.stop();
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const gain = this.ctx.createGain();
    gain.gain.value = Math.min(0.25, Math.max(0.02, volume));
    gain.connect(this.ctx.destination);
    this.gainNode = gain;

    if (mode === 'zen') {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      osc.type = 'sine';
      osc.frequency.value = 174; // gentle calm hum
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      osc.connect(filter);
      filter.connect(gain);
      osc.start();
      this.sourceNode = osc;
    } else {
      // Filtered procedural noise buffer (2 seconds looped)
      const bufferSize = this.ctx.sampleRate * 2;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        if (mode === 'brown') {
          data[i] = (lastOut + 0.02 * white) / 1.02;
          lastOut = data[i];
          data[i] *= 3.2;
        } else {
          // soft rain pink-ish noise
          data[i] = (lastOut + 0.08 * white) / 1.08;
          lastOut = data[i];
          data[i] *= 1.6;
        }
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = mode === 'brown' ? 360 : 900;

      noise.connect(filter);
      filter.connect(gain);
      noise.start();
      this.sourceNode = noise;
    }

    this.activeMode = mode;
  }
}

export const ambientAudio = new AmbientAudioEngine();
