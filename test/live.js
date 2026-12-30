// Starts the real Melvi server in a throwaway folder with a pretend Ollama and a pretend panel, says things to
// him, and checks what he does. Needs `npm install` to have run once. Nothing here touches your real memory.json.
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const WebSocket = require('ws');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'melvi-test-'));
for (const f of ['server.js', 'eyes.js', 'light.js', 'sense.js', 'memory.js', 'soul.js', 'kokoro-worker.js']) if (fs.existsSync(path.join(ROOT, f))) fs.copyFileSync(path.join(ROOT, f), path.join(dir, f));
fs.cpSync(path.join(ROOT, 'know'), path.join(dir, 'know'), { recursive: true });
fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(dir, 'node_modules'), 'junction');
const PORT = 7791, OLL = 11998, keeper = path.join(dir, 'keeper.json');
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ petName: 'Melvi', creature: 'whale', streamerName: 'Alcom', port: PORT, brain: 'ollama', ollamaUrl: `http://127.0.0.1:${OLL}`, ollamaModel: 'pretend',
  voice: { mode: 'blub' }, cohost: { enabled: true, wakeWords: ['melvy'], chimeInChance: 0, secondsBetweenChimeIns: 25 }, selfTalk: { enabled: false }, orbit: { enabled: false }, vision: 'off', helpAfterSeconds: 0.6 }));
fs.writeFileSync(path.join(dir, 'memory.json'), JSON.stringify({ sessions: [{ at: Date.now() - 2 * 86400000 - 1900000, end: Date.now() - 2 * 86400000, games: ['EVE Online'], stuck: { 'finding things in space': 1, 'locking a target': 3 }, story: ['He finished the first battle and lost the ship.'] }] }));

const asked = []; let replies = [];
const oll = http.createServer((q, s) => { let b = ''; q.on('data', d => b += d); q.on('end', () => { if (q.url === '/api/chat') { const j = JSON.parse(b); if (/Do not repeat these/.test(j.messages[1].content)) return s.end(JSON.stringify({ message: { content: 'Line for later, number ' + Math.random().toString(36).slice(2, 7) } })); asked.push(j); return s.end(JSON.stringify({ message: { content: replies.shift() || 'Nice teeth weather today.' } })); } s.end('{"models":[]}'); }); }).listen(OLL, '127.0.0.1');
const wait = ms => new Promise(r => setTimeout(r, ms));
let good = 0; const bad = [];
function check(what, ok, more = '') { ok ? good++ : bad.push(what); console.log(`${ok ? 'ok ' : 'BAD'} ${what}${ok ? '' : '  ' + more}`); }

(async () => {
  let out = '';
  let game = false;
  const beat = () => fs.writeFileSync(keeper, JSON.stringify({ at: Date.now(), mode: game ? 'game' : 'normal', game: game ? 'EVE Online' : '', fps: 60, hideAlcom: false, ai: { gpu: !game, model: '' } }));
  beat(); const beating = setInterval(beat, 1000);
  const p = spawn(process.execPath, ['server.js', '--no-hotkeys'], { cwd: dir, env: { ...process.env, KEEPER_STATE: keeper, APPDATA: dir } });
  p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
  await wait(1500);
  const lines = [];
  const panel = new WebSocket(`ws://127.0.0.1:${PORT}/ws`), over = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  await Promise.all([panel, over].map(w => new Promise(r => w.on('open', r))));
  panel.send(JSON.stringify({ type: 'hello', role: 'panel' })); over.send(JSON.stringify({ type: 'hello', role: 'overlay' }));
  over.on('message', d => { const m = JSON.parse(d); if (m.type === 'say') { lines.push(m.text); setTimeout(() => over.send(JSON.stringify({ type: 'spoken', id: m.id })), 100); } });
  const speak = async (text, ms = 1300) => { const n = lines.length; panel.send(JSON.stringify({ type: 'speech', text, final: true })); await wait(ms); return lines.slice(n).join(' / '); };
  const last = () => asked[asked.length - 1];

  panel.send(JSON.stringify({ type: 'settings', nowPlaying: 'EVE Online, first time' })); await wait(200);
  let l = await speak('Hello guys, welcome back.');
  check('greets you with what he remembers', /Last time it was locking a target/.test(l), l);
  l = await speak('Where is my fucking ship?');
  check('helps when you are stuck, without his name', /Alt and click/.test(l), l);
  check('and without asking the model', asked.length === 0);
  l = await speak('Where is my ship?');
  check('does not nag', l === '', l);
  await wait(11500);
  let n = lines.length;
  panel.send(JSON.stringify({ type: 'speech', text: 'Why is it not firing?', final: true })); await wait(250);
  panel.send(JSON.stringify({ type: 'speech', text: 'Oh, got it, there we go.', final: true })); await wait(1200);
  check('stays quiet when you find it yourself', lines.length === n, lines.slice(n).join());
  l = await speak('I will teach you how to warp.');
  check('stays quiet when you explain to viewers', l === '', l);

  l = await speak('Melvi, how do I warp to the sun?');
  check('answers a question from his notes', /press S/.test(l), l);
  replies = ['It drinks from your capacitor. Like me and squid.'];
  l = await speak('And why does that make a sound?');
  check('you can go on without his name', /capacitor/.test(l), l);
  check('he gets the conversation so far', last().messages.some(m => m.role === 'user' && /warp to the sun/.test(m.content)) && last().messages.some(m => m.role === 'assistant' && /press S/.test(m.content)));
  check('the model may not think out loud', last().think === false);
  check('he knows the game', /playing|EVE Online/.test(last().messages[0].content));
  await wait(10500);
  n = asked.length; l = await speak('Yesterday I ate a very good pizza with my friends.');
  check('normal talk is not for him', l === '' && asked.length === n, l);

  replies = ['Press Z to do a barrel roll.', 'No idea. My teeth do not have buttons.'];
  l = await speak('Melvi, tell me a trick for this.');
  check('a made-up button is caught, and he tries again', /No idea/.test(l), l);
  await wait(4500);
  replies = ['Press Z to win.', 'Then hold X and press Z.'];
  l = await speak('Melvi, tell me another trick.');
  check('two made-up answers: he admits it', /won't make something up/.test(l), l);
  await wait(4500);
  l = await speak('Melvi, what did we do last time?');
  check('remembers the last session', /2 days ago.*locking a target.*first battle/.test(l), l);
  n = asked.length; panel.send(JSON.stringify({ type: 'speech', text: 'You had trouble with locking a target, he finished the first battle and lost the ship', final: true })); await wait(700);
  check('his own voice in your mic is ignored', asked.length === n);

  game = true; beat(); await wait(2600); n = asked.length;
  await wait(4500);
  l = await speak('Melvi, how do I launch my drones?');
  check('in a game: answers from his notes, model asleep', /Shift F/.test(l) && asked.length === n, l);
  await wait(4500);
  l = await speak('Melvi, how do I beat that huge guy with the hat?');
  check('in a game: says so when he does not know', /note|notes|don't know/.test(l) && asked.length === n, l);
  await wait(11000);
  l = await speak('Where are the ships?');
  check('in a game: still helps when you are stuck', /overview/i.test(l) && asked.length === n, l);

  // his personality (soul.js), still in the middle of a game with the model asleep
  await wait(12500);
  await speak('This is so easy.');
  l = await speak('Oh no, I died.');
  check('quotes your boast back when you die', /this is so easy/i.test(l) && asked.length === n, l);
  l = await speak('Melvi, shut up.');
  check('shuts up when told', l.split(' / ').length === 1 && l.length < 60, l);
  l = await speak('I died again. Where is my cargo?', 2200);
  check('and stays quiet, even to help', l === '', l);
  await wait(4500);
  l = await speak('Melvi, how do I launch my drones?');
  check('his name brings him back, and he still helps', /Shift F/.test(l), l);
  await wait(1500);
  l = await speak('Melvi, here is five squid.');
  check('takes his wages', /squid|paid|wages|full|All of it/i.test(l), l);
  game = false; beat(); await wait(2600); replies = ['You owe me 900 squid.', 'You owe me 900 squid.'];
  const w2 = asked.length; await wait(20500); panel.send(JSON.stringify({ type: 'soul', do: 'died' })); await wait(1500);
  check('the model words his reaction when the GPU is free, but may not invent numbers', asked.length > w2 && !/900/.test(lines[lines.length - 1]), lines[lines.length - 1]);
  check('the model knows who he is now', /co-host, NOT his pet/.test(last().messages[0].content) && /Your mood:/.test(last().messages[0].content));

  // what he keeps
  await wait(300); p.kill('SIGINT'); await wait(500);
  const mem = JSON.parse(fs.readFileSync(path.join(dir, 'memory.json'), 'utf8')).sessions;
  check('keeps the old session and adds this one', mem.length === (mem[mem.length - 1].end - mem[mem.length - 1].at >= 60000 ? 2 : 1), JSON.stringify(mem.map(m => m.stuck)));
  if (mem.length === 2) check('with what you got stuck on', mem[1].stuck['seeing your own ship'] === 1 && mem[1].games[0] === 'EVE Online', JSON.stringify(mem[1]));
  check('no errors in his window', !/Error|undefined/.test(out), out.slice(-600));
  clearInterval(beating); panel.close(); over.close(); oll.close();
  console.log(`\n${good} good, ${bad.length} bad`); process.exit(bad.length ? 1 : 0);
})();
