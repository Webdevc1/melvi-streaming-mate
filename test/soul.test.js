// Checks the personality: node test\soul.test.js
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const { Soul, PLOT, matches } = require('../soul');
const MIN = 60000, HOUR = 60 * MIN;
function make(o = {}) {
  const dir = o.dir || fs.mkdtempSync(path.join(os.tmpdir(), 'soul-'));
  const c = { t: o.t || Date.UTC(2026, 11, 25, 6), seed: o.seed || 1 };
  const random = () => { c.seed = (c.seed * 16807) % 2147483647; return c.seed / 2147483647; };
  const soul = new Soul({ file: path.join(dir, 'soul.json'), clipsFile: path.join(dir, 'clips.md'), now: () => c.t, random, settings: o.settings, ...(o.blocked ? { blocked: o.blocked } : {}) });
  return { soul, c, dir };
}
test('hears deaths, not almost-deaths', () => {
  for (const t of ['I died', 'oh no I just died again', "I'm dead", 'we carted', 'it killed me', 'he one shot me', 'my ship exploded', 'I got killed']) assert(matches('death', t), t);
  for (const t of ['I almost died', "I didn't die", 'if I died here', "don't let me die", 'have I died before?', "I'm not dead", 'it almost killed me', 'he died', 'this never killed me', 'the dead sea']) assert(!matches('death', t), t);
});
test('hears wins and boasts', () => {
  for (const t of ['we did it', 'I finally beat him', 'it works', 'all tests pass', 'I made it']) assert(matches('win', t), t);
  for (const t of ['it works by sending a message', 'I got it', 'I made it in Tripo', "if we did it right", "I haven't won"]) assert(!matches('win', t), t);
  for (const t of ['this is easy', "that's so easy", 'I got this', 'watch this', 'how hard can it be']) assert(matches('boast', t), t);
  for (const t of ['this is not easy', "it isn't easy"]) assert(!matches('boast', t), t);
});
test('a boast followed by a death is quoted back, once', () => {
  const { soul, c } = make();
  soul.hear('this is so easy', { game: 'MH' }); c.t += 4 * MIN;
  const { act } = soul.hear('I died', { game: 'MH' });
  assert.equal(act.kind, 'payoff'); assert.match(act.line + act.task, /this is so easy/); assert.match(act.task, /4 minutes ago/);
  c.t += MIN; assert.equal(soul.hear('I died', { game: 'MH' }).act.kind, 'death');
  assert.equal(soul.s.games['@MH'].deaths, 2);
});
test('the same death said twice counts once', () => {
  const { soul, c } = make(); soul.hear('I died'); c.t += 3000; assert.equal(soul.hear('I just died').act, null); assert.equal(soul.today.deaths, 1);
});
test('wages, payment and interest', () => {
  const a = make(); a.c.t += 2 * HOUR; a.soul.tick(); assert.equal(a.soul.s.wages.owed, 12);
  assert.equal(a.soul.hear('here is five squid', { named: true }).act.kind, 'paid'); assert.equal(a.soul.s.wages.owed, 7);
  assert.equal(a.soul.hear("I'm not paying you any squid", { named: true }).act, null); assert.equal(a.soul.s.wages.owed, 7);
  a.soul.keepLast();
  assert.equal(make({ dir: a.dir, t: a.c.t + MIN }).soul.s.wages.owed, 7, 'restart adds nothing');
  assert.equal(make({ dir: a.dir, t: a.c.t + 30 * HOUR }).soul.s.wages.owed, 8, 'next day adds a tenth');
});
test('bets settle both ways, survive an alt-tab, and are void after leaving', () => {
  const { soul, c } = make(); soul.s.wages.owed = 10;
  soul.perform('bet', { game: 'MH' }); let b = soul.bet; assert.equal(soul.hear('I died', { game: 'MH' }).act.kind, 'betwon'); assert.equal(soul.s.wages.owed, 10 + b.squid);
  soul.s.wages.owed = 10; soul.perform('bet', { game: 'MH' }); b = soul.bet; soul.paidAt = c.t + HOUR;
  soul.tick({ game: '' }); c.t += 20000; soul.tick({ game: 'MH' }); assert(soul.bet);
  c.t = b.until; assert.equal(soul.tick({ game: 'MH' }).kind, 'betlost'); assert.equal(soul.s.wages.owed, 10 - b.squid);
  soul.perform('bet', { game: 'MH' }); soul.tick({ game: '' }); c.t += 61000; soul.tick({ game: '' }); assert.equal(soul.bet, null);
});
test('told to be quiet: silent, then his name brings him back', () => {
  const { soul, c } = make();
  assert.equal(soul.hear('shut up', {}).act, null, 'said to someone else');
  soul.spoke('hello'); assert.equal(soul.hear('shut up', {}).act.kind, 'quiet'); assert(soul.quiet); assert.equal(soul.mood(), 'sulking');
  soul.hear('Melvi come back', { named: true }); assert(!soul.quiet);
  soul.hear('Melvi be quiet', { named: true }); c.t += 5 * MIN + 1; assert(!soul.quiet);
});
test('really fed up: no teasing at all for ten minutes', () => {
  const { soul, c } = make(); soul.s.wages.owed = 50; soul.hear('this is easy');
  assert.equal(soul.hear('I want to quit').act.kind, 'care');
  for (let i = 0; i < 100; i++) { c.t += 5000; const a = soul.next({ game: 'MH' }); assert(!a || a.kind === 'sweet', a?.kind); assert.doesNotMatch(soul.mind(), /squid|scheme/); }
  assert.doesNotMatch(soul.hear('I died').act.task, /deadpan|Quote/);
});
test('invented numbers and repeats are thrown away', () => {
  const { soul } = make(); soul.s.wages.owed = 14; const act = soul.perform('wages');
  assert.equal(soul.settle(act, 'You owe me 500 squid.'), act.line);
  assert.equal(soul.settle(act, 'You owe me twenty squid.'), act.line);
  assert.equal(soul.settle(act, 'Fourteen squid. I can wait.'), 'Fourteen squid. I can wait.');
  soul.spoke('Fourteen squid. I can wait.'); assert.equal(soul.settle(act, 'Fourteen squid, I can wait!'), act.line);
  assert.equal(soul.settle(act, null), act.line);
});
test('laughter makes a running joke and a clip', () => {
  const { soul, c, dir } = make(); soul.spoke('The marine reptiles ate the book.'); c.t += 5000; soul.viewer('sam', 'LMAO'); soul.viewer('bob', 'lol');
  assert.equal(soul.s.gags.length, 1); assert.equal(soul.s.gags[0].hits, 1); assert.match(fs.readFileSync(path.join(dir, 'clips.md'), 'utf8'), /sam laughed: The marine/);
  soul.spoke('Another line here'); c.t += 60000; soul.viewer('sam', 'lol'); assert.equal(soul.s.gags.length, 1);
});
test('viewers: new, regular, away, odd names, no messages kept', () => {
  const a = make(); assert.match(a.soul.viewer('Sam', 'my secret'), /never met.*plankton/); assert.match(a.soul.viewer('__proto__', 'x'), /never met/); a.soul.save();
  const b = make({ dir: a.dir, t: a.c.t + 20 * 24 * HOUR }); assert.match(b.soul.viewer('sam'), /back after 20 days.*krill/);
  assert.doesNotMatch(fs.readFileSync(path.join(a.dir, 'soul.json'), 'utf8'), /secret/);
});
test('damaged memory is kept aside', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soul-')); fs.writeFileSync(path.join(dir, 'soul.json'), '{oops');
  assert.equal(make({ dir }).soul.s.wages.owed, 0); assert(fs.existsSync(path.join(dir, 'soul.json.damaged')));
  fs.writeFileSync(path.join(dir, 'soul.json'), '{"wages":null,"gags":{},"plot":{"chapter":99},"feelings":{"hunger":"x"}}'); make({ dir }).soul.next({ game: 'MH' });
});
test('thirty streams of two hours: varied, no broken lines, plot goes round', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soul-')); let t = Date.UTC(2026, 11, 25, 6); const count = {}, chapters = new Set(); let advice = 0, total = 0, repeats = 0;
  for (let day = 0; day < 30; day++) {
    const { soul, c } = make({ dir, t, seed: day + 7 }); let prev = '', moved = soul.s.plot.chapter, start = moved;
    for (let i = 0; i < 190; i++) {
      c.t += 38000; soul.tick({ game: 'MH' });
      if (i % 23 === 5) soul.hear('this is easy', { game: 'MH' });
      if (i % 31 === 7) soul.hear('I died', { game: 'MH' });
      const a = soul.next({ game: 'MH' }); total++; if (!a) { advice++; continue; }
      const line = soul.settle(a, null); assert(line && !/undefined|NaN|null|\$\{/.test(line + a.task), line + a.task); assert(line.length < 200);
      count[a.kind] = (count[a.kind] || 0) + 1; if (line === prev) repeats++; prev = line; soul.spoke(line); chapters.add(soul.s.plot.chapter);
    }
    assert((soul.s.plot.chapter - start + PLOT.length) % PLOT.length <= 1); soul.keepLast(); t = c.t + 22 * HOUR;
  }
  console.log({ advice: +(advice / total).toFixed(2), repeats, chapters: chapters.size, ...count, kb: Math.round(fs.statSync(path.join(dir, 'soul.json')).size / 1024) });
  assert(Math.abs(advice / total - 0.3) < 0.04); assert.equal(repeats, 0); assert.equal(chapters.size, PLOT.length); assert(Object.keys(count).length >= 10);
});
