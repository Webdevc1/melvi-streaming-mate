// Plays one of your transcribed recordings back to Melvi as if you were saying it live, with the clock running
// from the subtitles, and prints when he'd speak up. No model, no graphics card, no sound.
//   node test/replay.js "..\video-transcriber\output\<video>" "EVE Online"
const fs = require('fs');
const path = require('path');
const { Sense, SOLVED, clean } = require('../sense');

function secs(s) { const [h, m, r] = s.replace(',', '.').split(':').map(Number); return h * 3600 + m * 60 + r; }
function read(dir) {
  const name = path.basename(dir);
  const subs = fs.readFileSync(path.join(dir, name + '.srt'), 'utf8').replace(/\r/g, '').trim().split('\n\n').map(b => {
    const l = b.split('\n'), [a, z] = l[1].split(' --> ').map(secs);
    return { a, z, text: l.slice(2).join(' ') };
  });
  // paragraphs the transcriber marked as the game's own voice: he hears your mic, not the game
  const paras = [];
  try { for (const l of fs.readFileSync(path.join(dir, name + '.txt'), 'utf8').split('\n')) { const m = l.match(/^\[(?:(\d+):)?(\d+):(\d+)\] (Game:)?/); if (m) paras.push({ t: (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3], game: !!m[4] }); } } catch {}
  const mine = subs.filter(s => { if (process.env.ALL) return true; const p = paras.filter(p => p.t <= s.a + 0.6).pop(); return !p || !p.game; });
  // speech-to-text hands over a sentence at each pause, not at each subtitle
  const out = [];
  for (const s of mine) { const l = out[out.length - 1]; if (l && s.a - l.z < 0.6 && l.text.length + s.text.length < 160) { l.text += ' ' + s.text; l.z = s.z; } else out.push({ ...s }); }
  return out;
}
function replay(dir, game) {
  let t = 0; const sense = new Sense(path.join(__dirname, '..', 'know'), { now: () => t * 1000 }), out = [];
  const said = read(dir);
  for (const [i, u] of said.entries()) {
    t = u.z; sense.place(game);
    const h = sense.hear(u.text);
    if (!h || h.solved) continue;
    // he waits three seconds: did you find it yourself by then?
    if (said.slice(i + 1).some(x => x.z < t + 3 && SOLVED.test(clean(x.text)))) { out.push({ t, heard: u.text, title: (h.tip?.title || 'stuck') + ', but you found it yourself', line: '' }); sense.lastHelp = -1e12; continue; }
    if (h.tip) out.push({ t, heard: u.text, title: h.tip.title, line: sense.line(h.tip) });
    else { sense.lastHelp = t * 1000; out.push({ t, heard: u.text, title: 'stuck, no note: he asks what you are trying to do', line: '' }); }
  }
  return { said, out };
}
module.exports = { read, replay };
if (require.main === module) {
  const { said, out } = replay(process.argv[2], process.argv[3] || '');
  for (const o of out) console.log(`${String(Math.floor(o.t / 60)).padStart(2, '0')}:${String(Math.floor(o.t % 60)).padStart(2, '0')}  you: ${o.heard}\n       ${o.line ? 'Melvi: ' + o.line : ''} (${o.title})`);
  console.log(`\n${said.length} things you said, he'd speak up ${out.filter(o => o.line || /he asks/.test(o.title)).length} times.`);
}
