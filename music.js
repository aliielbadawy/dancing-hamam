'use strict';
// Listening to the music: captures system audio (loopback) and finds the beat.
// Nothing is recorded or saved; the audio is only analysed frame by frame.
(function () {
  const FFT = 1024;
  const GRACE = 5;            // seconds of quiet before the flock goes home
  const START_AFTER = 0.8;    // seconds of real sound before the flock takes off
  const SOUND_RMS = 0.006;    // what counts as real sound

  const M = {
    active: false,     // capture running
    playing: false,    // music counts as playing (with grace)
    beat: 0,           // continuous beat count from the beat clock
    period: 0.5,       // seconds per beat
    onBeat: false,     // a beat boundary was crossed this frame
    drop: false,       // strong bass drop this frame
    level: 0,
  };

  let ctx = null, analyser = null, stream = null, sink = null;
  let freq = null, prevMag = null, time = null;
  let lastSound = -1e9, soundSince = -1, lastT = 0;
  let fluxMean = 0, fluxVar = 0, lastOnset = -1e9;
  let bassSlow = 0, bassFast = 0, lastDrop = -1e9;
  const onsets = new Float64Array(32); let onsetCount = 0, onsetHead = 0;
  const hist = new Float32Array(64);
  let lastBeatInt = 0;
  let statusSent = '';

  async function start() {
    if (M.active) return;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true });
      for (const t of stream.getVideoTracks()) { t.stop(); stream.removeTrack(t); }
      if (!stream.getAudioTracks().length) throw Object.assign(new Error('no audio track'), { name: 'NoAudio' });
      ctx = new AudioContext({ latencyHint: 'interactive' });
      const src = ctx.createMediaStreamSource(stream);
      analyser = ctx.createAnalyser();
      analyser.fftSize = FFT;
      analyser.smoothingTimeConstant = 0;
      // Keep the graph pulling without making any sound.
      sink = ctx.createGain(); sink.gain.value = 0;
      src.connect(analyser); analyser.connect(sink); sink.connect(ctx.destination);
      freq = new Float32Array(analyser.frequencyBinCount);
      prevMag = new Float32Array(analyser.frequencyBinCount);
      time = new Float32Array(FFT);
      M.active = true;
      for (const t of stream.getAudioTracks()) t.addEventListener('ended', () => { stop(); report('error', { name: 'Ended', message: 'audio track ended' }); });
      report('ok');
    } catch (err) {
      stop();
      report('error', err);
    }
  }

  function report(kind, err) {
    if (!window.hamam) return;
    if (kind === 'ok') window.hamam.send('capture-result', { ok: true });
    else window.hamam.send('capture-result', { ok: false, name: (err && err.name) || 'Error', message: String((err && err.message) || err) });
  }

  function stop() {
    M.active = false; M.playing = false;
    if (stream) for (const t of stream.getTracks()) t.stop();
    stream = null;
    if (ctx) ctx.close().catch(() => {});
    ctx = null; analyser = null;
    setStatus('');
  }

  function suspend(yes) {
    if (!ctx) return;
    if (yes) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {});
  }

  function setStatus(s) {
    if (s && s !== statusSent && window.hamam) window.hamam.send('music-status', s);
    statusSent = s;
  }

  // ---------------------------------------------------------------- tempo from onsets
  function addOnset(t) {
    onsets[onsetHead] = t; onsetHead = (onsetHead + 1) % onsets.length; if (onsetCount < onsets.length) onsetCount++;
    // Inter-onset histogram, folded into 80..180 BPM (0.333..0.75 s), 64 bins.
    hist.fill(0);
    for (let i = 0; i < onsetCount; i++)
      for (let j = 0; j < onsetCount; j++) {
        let d = onsets[i] - onsets[j];
        if (d <= 0.2 || d > 3) continue;
        while (d > 0.75) d /= 2;
        while (d < 0.333) d *= 2;
        const k = Math.floor(((d - 0.333) / (0.75 - 0.333)) * 63.999);
        if (k >= 0 && k < 64) { hist[k] += 1; if (k > 0) hist[k - 1] += 0.5; if (k < 63) hist[k + 1] += 0.5; }
      }
    let best = -1, bestV = 0;
    for (let k = 0; k < 64; k++) if (hist[k] > bestV) { bestV = hist[k]; best = k; }
    if (best >= 0 && bestV >= 4) {
      const cand = 0.333 + ((best + 0.5) / 64) * (0.75 - 0.333);
      const rel = Math.abs(cand - M.period) / M.period;
      M.period += (cand - M.period) * (rel < 0.08 ? 0.25 : 0.1);
    }
    // Phase lock: nudge the beat clock toward the onset if it is near a beat.
    const frac = M.beat - Math.round(M.beat);
    if (Math.abs(frac) < 0.3) M.beat -= frac * 0.35;
  }

  // ---------------------------------------------------------------- per-frame read
  // Called every frame by the page with the current time in seconds.
  function update(t) {
    const dt = Math.min(0.2, Math.max(0, t - lastT)); lastT = t;
    M.onBeat = false; M.drop = false;
    if (!M.active || !analyser) { M.playing = false; return M; }

    analyser.getFloatTimeDomainData(time);
    let sum = 0;
    for (let i = 0; i < time.length; i++) sum += time[i] * time[i];
    const rms = Math.sqrt(sum / time.length);
    M.level = rms;

    analyser.getFloatFrequencyData(freq);
    const binHz = ctx.sampleRate / FFT;
    const bassHi = Math.max(2, Math.round(150 / binHz));
    let bass = 0, flux = 0, bassFlux = 0;
    for (let i = 1; i < freq.length; i++) {
      const db = freq[i];
      const mag = db > -100 ? Math.pow(10, db / 20) : 0;
      const d = mag - prevMag[i];
      if (d > 0) { flux += d; if (i <= bassHi) bassFlux += d; }
      if (i <= bassHi) bass += mag;
      prevMag[i] = mag;
    }
    // Novelty: kicks (bass) weighted over general change (spectral flux).
    const novelty = bassFlux * 3 + flux;
    const a = 0.08;
    fluxMean += (novelty - fluxMean) * a;
    fluxVar += ((novelty - fluxMean) * (novelty - fluxMean) - fluxVar) * a;
    const thresh = fluxMean + 1.4 * Math.sqrt(Math.max(0, fluxVar));
    if (rms > SOUND_RMS && novelty > thresh && novelty > 0.02 && t - lastOnset > 0.12) {
      lastOnset = t;
      addOnset(t);
    }

    // Strong bass drop: bass jumps well above its slow average.
    bassFast += (bass - bassFast) * 0.5;
    bassSlow += (bass - bassSlow) * 0.02;
    if (bassFast > bassSlow * 2.4 && bassFast > 0.15 && t - lastDrop > 4) { lastDrop = t; M.drop = true; }

    // Is music playing? Real sound, not only kicks, with a grace period.
    if (rms > SOUND_RMS) {
      lastSound = t;
      if (soundSince < 0) soundSince = t;
    } else if (t - lastSound > 0.6) {
      soundSince = -1;
    }
    if (!M.playing && soundSince >= 0 && t - soundSince > START_AFTER) M.playing = true;
    if (M.playing && t - lastSound > GRACE) M.playing = false;

    // The beat clock keeps running through quiet kicks and busy parts.
    M.beat += dt / M.period;
    const bi = Math.floor(M.beat);
    if (bi > lastBeatInt) { M.onBeat = true; lastBeatInt = bi; }

    setStatus(M.playing ? 'listening' : 'quiet');
    return M;
  }

  M.start = start;
  M.stop = stop;
  M.suspend = suspend;
  M.update = update;
  window.Music = M;
})();
