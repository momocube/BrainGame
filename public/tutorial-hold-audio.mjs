// Original ascending electric-piano-like cue; its length follows the hold target.
// Generated locally so release/cancel can stop at any point without a looping click.
export function createTutorialHoldBuffer(context, duration) {
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate);
  const samples = buffer.getChannelData(0);
  const notes = [62, 66, 69, 73, 76];
  for (let i = 0; i < samples.length; i++) {
    const time = i / context.sampleRate;
    let sample = 0;
    for (let note = 0; note < notes.length; note++) {
      const age = time - duration * note / notes.length;
      if (age < 0) continue;
      const frequency = 440 * 2 ** ((notes[note] - 69) / 12);
      const phase = 2 * Math.PI * frequency * age;
      const envelope = Math.min(1, age / .008) * Math.exp(-age * 9 / duration);
      sample += .14 * envelope * (Math.sin(phase) + .22 * Math.sin(2 * phase) + .06 * Math.sin(3 * phase));
    }
    samples[i] = sample * Math.min(1, (duration - time) / .035);
  }
  return buffer;
}
