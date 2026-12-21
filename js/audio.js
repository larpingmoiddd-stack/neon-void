/* ============================================================
   NEON VOID — tiny WebAudio synth
   Every sound effect is generated live; there are no audio files.
   ============================================================ */
const Sound = (() => {
  let ac = null;
  let master = null;
  let muted = false;

  function unlock() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ac = new AC();
      master = ac.createGain();
      master.gain.value = 0.32;
      master.connect(ac.destination);
    }
    if (ac.state === 'suspended') ac.resume();
  }

  /* Frequency-sweeping oscillator with a quick decay envelope. */
  function tone(f0, f1, dur, type, vol, when) {
    if (!ac || muted) return;
    const t = ac.currentTime + (when || 0);
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /* Filtered noise burst for explosions and impacts. */
  function noise(dur, vol, cutoff, when) {
    if (!ac || muted) return;
    const t = ac.currentTime + (when || 0);
    const n = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, n, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = ac.createBufferSource();
    src.buffer = buf;
    const f = ac.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start(t);
  }

  return {
    unlock,
    toggleMute() { muted = !muted; return muted; },
    isMuted() { return muted; },
    shoot()     { tone(760 + Math.random() * 80, 340, 0.08, 'square', 0.10); },
    explode(big) {
      noise(big ? 0.5 : 0.22, big ? 0.55 : 0.30, big ? 700 : 1100);
      tone(big ? 120 : 170, 40, big ? 0.4 : 0.22, 'sine', 0.35);
    },
    bossHit()   { tone(300, 180, 0.06, 'square', 0.08); },
    playerHit() { tone(220, 50, 0.35, 'sawtooth', 0.40); noise(0.30, 0.35, 800); },
    shieldHit() { tone(980, 620, 0.12, 'triangle', 0.25); },
    powerup()   { tone(520, 880, 0.12, 'square', 0.16); tone(660, 1180, 0.14, 'square', 0.14, 0.08); },
    waveClear() { [660, 880, 1320].forEach((f, i) => tone(f, f, 0.10, 'square', 0.15, i * 0.09)); },
    bossWarn()  { tone(88, 88, 0.5, 'sawtooth', 0.30); tone(88, 88, 0.5, 'sawtooth', 0.30, 0.55); },
    gameover()  { tone(440, 110, 0.9, 'sawtooth', 0.30); noise(0.7, 0.30, 500); }
  };
})();
