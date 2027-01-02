/** Everything here is synthesised: rain hiss, thunder rumble and a turbine that follows cadence. */
export class CourierAudio {
  constructor() {
    const ctx = (this.ctx = new AudioContext());
    this.out = ctx.createDynamicsCompressor();
    this.master = ctx.createGain();
    this.master.gain.setValueAtTime(0, ctx.currentTime);
    this.master.gain.linearRampToValueAtTime(0.8, ctx.currentTime + 2);
    this.master.connect(this.out).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

    this.#hiss('highpass', 1800, 0.05);
    this.#hiss('bandpass', 520, 0.07); // heavier drops drumming on the bike

    this.humFilter = ctx.createBiquadFilter();
    this.humFilter.type = 'lowpass';
    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0;
    this.humFilter.connect(this.humGain).connect(this.master);
    this.hum = [1, 1.007, 2.01].map((ratio) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.connect(this.humFilter);
      osc.start();
      return { osc, ratio };
    });
    this.whine = ctx.createOscillator(); // the turbine's thin upper note
    this.whine.type = 'triangle';
    this.whineGain = ctx.createGain();
    this.whineGain.gain.value = 0;
    this.whine.connect(this.whineGain).connect(this.master);
    this.whine.start();
    document.addEventListener('visibilitychange', this.#followVisibility);
  }

  // Android keeps web audio playing behind other apps, but the shift itself pauses.
  #followVisibility = () => (document.hidden ? this.ctx.suspend() : this.ctx.resume());

  #loop() {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.start(0, Math.random() * 4);
    return src;
  }

  #hiss(type, frequency, level) {
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    const gain = this.ctx.createGain();
    gain.gain.value = level;
    this.#loop().connect(filter).connect(gain).connect(this.master);
  }

  setRpm(rpm) {
    const t = this.ctx.currentTime;
    const base = 38 + rpm * 0.42;
    for (const { osc, ratio } of this.hum) osc.frequency.setTargetAtTime(base * ratio, t, 0.15);
    this.whine.frequency.setTargetAtTime(190 + rpm * 4.5, t, 0.4);
    this.whineGain.gain.setTargetAtTime(rpm < 1 ? 0 : 0.004 + (rpm / 130) * 0.014, t, 0.4);
    this.humFilter.frequency.setTargetAtTime(120 + rpm * 5, t, 0.2);
    this.humGain.gain.setTargetAtTime(rpm < 1 ? 0 : 0.04 + (rpm / 130) * 0.13, t, 0.3);
  }

  thunder() {
    const t = this.ctx.currentTime + 0.6 + Math.random() * 1.6;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(240, t);
    filter.frequency.exponentialRampToValueAtTime(50, t + 4);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, this.ctx.currentTime);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(1.1, t + 0.12);
    gain.gain.linearRampToValueAtTime(0.45, t + 0.7);
    gain.gain.linearRampToValueAtTime(0.75, t + 1.1);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 5);
    const src = this.#loop();
    src.connect(filter).connect(gain).connect(this.master);
    src.stop(t + 5);
  }

  /** Uses the device's own voice, so there is nothing to download. Silent where there is none. */
  speak(words) {
    if (!globalThis.speechSynthesis) return;
    const line = new SpeechSynthesisUtterance(words.replace('RPM', 'R P M').replace('+', ' or more'));
    line.lang = 'en-GB';
    line.rate = 0.95;
    line.pitch = 0.8;
    speechSynthesis.speak(line);
  }

  close() {
    globalThis.speechSynthesis?.cancel();
    document.removeEventListener('visibilitychange', this.#followVisibility);
    this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
    setTimeout(() => this.ctx.close(), 1500);
  }
}
