// Melvi's Kokoro voice, in its own process (started by server.js at low priority).
// Uses the desktop mate's tts.js and model files, so nothing is downloaded twice.
const tts = require(process.argv[2]);

function wav(f32, rate) {
  const n = f32.length, buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.max(-1, Math.min(1, f32[i])) * 32767 | 0, 44 + i * 2);
  return buf;
}

process.on('message', async ({ id, text, voice, speed }) => {
  try {
    await tts.init();
    const parts = tts.chunks ? tts.chunks(text) : [text];
    const pieces = [];
    for (const p of parts) pieces.push(await tts.synthOne(p, voice, speed));
    const total = pieces.reduce((a, b) => a + b.length, 0), all = new Float32Array(total);
    let o = 0; for (const p of pieces) { all.set(p, o); o += p.length; }
    process.send({ id, wav64: wav(all, tts.SAMPLE_RATE || 24000).toString('base64') });
  } catch (e) {
    process.send({ id, error: String(e && e.message || e) });
  }
});
