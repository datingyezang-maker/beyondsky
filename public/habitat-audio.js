export function createHabitatAudio(context) {
  const master = context.createGain();
  master.gain.value = .6;
  master.connect(context.destination);
  const length = context.sampleRate * 4;
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const channel = buffer.getChannelData(0);
  let sample = 0;
  for (let index = 0; index < length; index++) {
    sample = (sample + Math.random() * .04 - .02) / 1.02;
    channel[index] = sample * 3;
  }
  const wind = context.createBufferSource(), filter = context.createBiquadFilter(), level = context.createGain();
  wind.buffer = buffer;
  wind.loop = true;
  filter.type = 'lowpass';
  filter.frequency.value = 620;
  level.gain.value = .12;
  wind.connect(filter).connect(level).connect(master);
  wind.start();
  let nextCall = 0;

  function voice(frequency, glide, volume, pan, length, wave) {
    const now = context.currentTime;
    const source = context.createOscillator(), envelope = context.createGain(), stereo = context.createStereoPanner();
    source.type = wave;
    source.frequency.setValueAtTime(frequency, now);
    source.frequency.exponentialRampToValueAtTime(glide, now + length * .85);
    envelope.gain.setValueAtTime(.001, now);
    envelope.gain.linearRampToValueAtTime(volume, now + .04);
    envelope.gain.exponentialRampToValueAtTime(.001, now + length);
    stereo.pan.value = pan;
    source.connect(envelope).connect(stereo).connect(master);
    source.start(now);
    source.stop(now + length + .02);
    source.onended = () => { source.disconnect(); envelope.disconnect(); stereo.disconnect(); };
  }

  return {
    volume(value) { master.gain.setTargetAtTime(value, context.currentTime, .08); },
    animal(type, relativeX = 0) {
      if (context.state !== 'running') return;
      const pan = Math.max(-.8, Math.min(.8, relativeX / 6));
      if (type === 'cat') voice(570, 325, .065, pan, .39, 'triangle');
      else if (type === 'dog') voice(290, 165, .059, pan, .19, 'triangle');
      else voice(220, 147, .027, pan, .13, 'sine');
    },
    update(player, scene, season) {
      if (!player || context.state !== 'running' || context.currentTime < nextCall) return;
      nextCall = context.currentTime + 2.2 + Math.random() * 4.2;
      if (scene === 'break') return;
      const water = scene === 'world' && Math.hypot(player.x + 30, player.z - 23) < 15;
      const emitter = water ? { x: -30, z: 23 } : scene === 'wish' ? { x: -5, z: -7 }
        : scene === 'calm' ? { x: 5, z: -20 } : { x: -5, z: -17 };
      const distance = Math.hypot(player.x - emitter.x, player.z - emitter.z);
      const strength = .12 / (1 + distance * .12);
      const pan = Math.max(-.8, Math.min(.8, (emitter.x - player.x) / 17));
      if (water) {
        if (Math.random() < .58) voice(185, 122, strength, pan, .31, 'triangle');
        else voice(720, 145, strength * .55, pan, .16, 'sine');
      }
      else if (season.rain || season.snow) return;
      else if (season.solar?.night ?? (season.phase.id === 'evening')) voice(520, 360, strength * .55, pan, .27, 'sine');
      else if (season.id === 'summer' && Math.random() < .4) voice(2350, 1900, strength * .38, pan, .42, 'triangle');
      else voice(1060 + Math.random() * 400, 2100, strength * .72, pan, .21, 'sine');
    }
  };
}
