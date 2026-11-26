let context;
let output;
let timer;
const melody = [60, 64, 67, 69, 67, 64, 62, null, 60, 62, 64, 67, 64, 62, 60, null];

function phrase(start) {
  melody.forEach((note, index) => {
    if (note === null) return;
    const at = start + index * .48;
    const voice = context.createOscillator();
    voice.type = 'triangle';
    voice.frequency.value = 440 * 2 ** ((note - 69) / 12);
    const vibrato = context.createOscillator();
    vibrato.frequency.value = 5.2;
    const depth = context.createGain();
    depth.gain.value = 3;
    vibrato.connect(depth).connect(voice.frequency);

    const vowel = context.createBiquadFilter();
    vowel.type = 'peaking';
    vowel.frequency.value = index % 2 ? 780 : 590;
    vowel.Q.value = 1.4;
    vowel.gain.value = 9;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(.16, at + .09);
    envelope.gain.linearRampToValueAtTime(.09, at + .28);
    envelope.gain.linearRampToValueAtTime(0, at + .44);
    voice.connect(vowel).connect(envelope).connect(output);
    voice.start(at);
    vibrato.start(at);
    voice.stop(at + .45);
    vibrato.stop(at + .45);
  });
}

export async function toggleBreakSong() {
  if (context) {
    clearInterval(timer);
    const previous = context;
    context = null;
    await previous.close();
    return false;
  }
  const next = new AudioContext();
  try {
    await next.resume();
  } catch (error) {
    await next.close();
    throw error;
  }
  context = next;
  output = context.createGain();
  output.gain.value = .22;
  output.connect(context.destination);
  const length = melody.length * .48;
  let start = context.currentTime + .07;
  const schedule = () => {
    if (start - context.currentTime > .5) return;
    start = Math.max(start, context.currentTime + .03);
    phrase(start);
    start += length;
  };
  schedule();
  timer = setInterval(schedule, 250);
  return true;
}

window.addEventListener('pagehide', () => {
  if (context) toggleBreakSong().catch(() => {});
});
