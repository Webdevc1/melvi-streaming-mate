// Does he pick the right note for what you say, and stay quiet when there's nothing to help with?
const fs = require('fs'), path = require('path');
const { Sense } = require('../sense');
let t = 1e9, ok = 0, all = 0; const bad = [];
const s = new Sense(path.join(__dirname, '..', 'know'), { now: () => t });
for (const l of fs.readFileSync(path.join(__dirname, process.argv[2] || 'fresh.txt'), 'utf8').split('\n')) {
  if (l.startsWith('@')) { s.place(l.slice(1).trim()); continue; }
  const [say, want] = l.split('|').map(x => x.trim());
  if (!want || l.startsWith('#')) continue;
  t += 200000; s.said = []; s.given.clear(); s.lastHelp = -1e12; s.place(s.game.name);
  const h = s.hear(say), got = h?.tip ? h.tip.title : '-';
  all++; if (got === want) ok++; else bad.push(`  "${say}"  got: ${got}, wanted: ${want}`);
}
console.log(`${ok} of ${all} right`); if (bad.length) console.log(bad.join('\n'));
process.exitCode = bad.length ? 1 : 0;
