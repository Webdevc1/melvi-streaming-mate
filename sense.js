// Melvi's sense: which game you're in, whether you're stuck, and which of his notes (know/*.md) helps.
// Plain word matching, no AI, so it works in the middle of a game without touching the graphics card.
const fs = require('fs');
const path = require('path');

// ---------- words ----------
const SWEAR = /(?:\bthe )?\w+\*+\w*|\b(?:the )?(?:(?:mother)?fuck\w*|fck\w*|shit\w*|(?:god)?damn\w*|bloody|hell)\b/g;
const FILLER = /\b(?:um+|uh+|hmm+|ah+|dude|bro|brother|buddy|bhai|yaar|achha|like|actually|basically|literally|just|please|ok|okay|alright|again|even|so|oh|well|man|though)\b/g;
function clean(text) {
  return String(text || '').toLowerCase().replace(/[’'`]/g, '').replace(SWEAR, ' ').replace(/[^a-z0-9\s]/g, ' ').replace(FILLER, ' ').replace(/\s+/g, ' ').trim();
}
const SMALL = new Set('a an the is are was were be been am i im ive you your youre he his it its this that these those to of in on at and or but for with my me we us our do does did dont can cant will wont not no yes if then than as so up out by from have has had get got go going what how why where when who which there here now just one some any all more very too also into about over them they their she her him'.split(' '));
function words(text) { return clean(text).split(' ').filter(w => w.length > 2 && !SMALL.has(w)).map(w => w.replace(/(ing|ed|es|s)$/, '')); }
function alike(a, b) {
  const x = new Set(words(a)), y = new Set(words(b));
  if (!x.size || !y.size) return 0;
  let same = 0; for (const w of x) if (y.has(w)) same++;
  return same / Math.min(x.size, y.size);
}

// "why * not fire/firing" -> a pattern. See know/HOW-THIS-WORKS.txt.
function pattern(line) {
  const start = line.trim().startsWith('<');
  const parts = line.replace(/^\s*</, '').trim().toLowerCase().replace(/[’']/g, '').split(/\s+/).map(tok => {
    if (tok === '*') return '(?:\\S+ ){0,5}';
    const maybe = tok.endsWith('?');
    return `(?:${tok.replace(/\?$/, '').split('/').map(w => w.replace(/[^a-z0-9]/g, '')).filter(Boolean).join('|')}) ${maybe ? '' : ''}`.replace(/^(.*)$/, maybe ? '(?:$1)?' : '$1');
  });
  return new RegExp((start ? '^' : '(?:^| )') + parts.join(''));
}
// Does it match, and does the match reach into the last thing he said? (`text` = a moment ago + now)
function hits(re, before, last) {
  const all = (before ? before + ' ' : '') + last + ' ', from = before ? before.length + 1 : 0;
  if (re.test(last + ' ')) return true;
  if (!before) return false;
  const g = new RegExp(re.source, 'g');
  for (let m; (m = g.exec(all));) { if (m.index + m[0].length > from + 1) return true; g.lastIndex = m.index + 1; }
  return false;
}

// ---------- what he knows ----------
function readGame(file) {
  const game = { file: path.basename(file), name: '', windows: [], glossary: '', tips: [] };
  let tip = null;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('## ')) { tip = { id: `${game.file}:${line.slice(3)}`, title: line.slice(3).trim(), heard: [], not: [], keys: [], say: [], fact: '', from: '', anytime: false }; game.tips.push(tip); continue; }
    if (line.startsWith('# ')) { game.name = line.slice(2).trim(); continue; }
    const m = line.match(/^(window|glossary|heard|not|keys|say|fact|from|anytime):\s*(.+)$/i);
    if (!m) continue;
    const key = m[1].toLowerCase(), value = m[2].trim();
    if (key === 'window') game.windows = value.split('/').map(w => new RegExp(w.trim(), 'i'));
    else if (key === 'glossary') game.glossary = value;
    else if (!tip) continue;
    else if (key === 'heard' || key === 'not') tip[key].push(pattern(value));
    else if (key === 'say') tip.say.push(value);
    else if (key === 'keys') tip.keys = value.toLowerCase().split(/\s+/);
    else if (key === 'anytime') tip.anytime = /^y/i.test(value);
    else tip[key] = value;
  }
  return game;
}

// ---------- is he stuck? ----------
const TEACHING = /^(?:(?:and|now|yeah|yes|right|then) )*(?:this is how (?:you|we|i)|thats how|heres how|(?:i will|ill|let me|im going to|im gonna|i am going to) (?:\S+ )?(?:teach|show|tell|explain)|if you (?:dont|do not) know how|(?:you|we) (?:can|have to|need to|should|must) |do you guys)/;
const SOLVED = /\b(?:there (?:it is|we go|you go|they are|he is)|got it|found it|never ?mind|finally|i see|now i (?:see|get|know)|thank you|that worked|it worked|here it is|here we go)\b/;
const STRONG = [/what am i (?:doing|supposed)/, /what (?:do|should|can) i (?:do|press|click)/, /what do you want me/, /(?:doing|done) (?:something|anything|it|this) wrong/, /i (?:dont|do not) (?:know|understand|get) (?:what|how|why|where|it|this)\b/, /no idea/,
  /\bim (?:\S+ )?(?:stuck|lost|confused)/, /cant figure/, /how (?:do|am|can|should) i\b/, /not working/, /doesnt work/];
const MILD = [/\bwhere (?:is|are|the|do|did)\b/, /\bwhy (?:is|are|cant|wont|isnt|am|does|doesnt|did)\b/, /what is (?:this|that|happening|going)/, /what do you mean/, /what the\b/, /can i (?:hit|do|get|see)/, /come on/];
const VIEWERS = /\b(?:(?:what|which|where|who|why) (?:\S+ )?(?:do|are|did|would) you (?!want me|mean)|how (?:do|are|did) you guys)/;        // asking chat, not asking for help
const ASKING = /\b(?:what do i (?:press|click|use|do) to|how (?:do|can|could|should|am|does|to)|do i (?:press|click|need|have)|is there (?:a|any)|not letting me|why (?:is|are) (?:my|the|this) \S+ not|which (?:button|key)|what (?:button|key)|where do i|why (?:cant|wont|isnt|doesnt|arent) (?:i|it|this|the|my)|what (?:is|does) (?:this|that|the|a)|should i|can i)\b/;
function trouble(text) {
  const t = clean(text);
  if (TEACHING.test(t)) return 0;
  const n = STRONG.filter(r => r.test(t)).length * 3 + MILD.filter(r => r.test(t)).length;
  SWEAR.lastIndex = 0;
  return n + (n && SWEAR.test(text.toLowerCase()) ? 1 : 0);
}

class Sense {
  constructor(dir, { gap = 12000, again = 240000, now = Date.now } = {}) {
    this.dir = dir; this.gap = gap; this.again = again; this.now = now;
    this.games = []; this.game = null; this.gameAt = 0;
    this.said = [];                 // { t, text, score }
    this.given = new Map();         // tip id -> { t, times }
    this.lastHelp = -1e12;
    this.load();
  }

  load() {
    let files = [];
    try { files = fs.readdirSync(this.dir).filter(f => f.endsWith('.md')); } catch {}
    this.games = files.map(f => { try { return readGame(path.join(this.dir, f)); } catch { return null; } }).filter(g => g && g.name && g.tips.length);
  }

  // Which game is this? Any of: a window title, "now playing", the name the keeper saw. It stays for five
  // minutes after you alt-tab away, so checking the panel or a guide doesn't make him forget.
  place(...names) {
    for (const n of names) {
      const g = n && this.games.find(x => x.name.toLowerCase() === String(n).toLowerCase() || x.windows.some(w => w.test(n)));
      if (g) { this.game = g; this.gameAt = this.now(); return g; }
    }
    if (this.game && this.now() - this.gameAt > 300000) this.game = null;
    return this.game;
  }

  find(text, before = '') {
    if (!this.game) return null;
    const last = clean(text), b = clean(before);
    const fits = t => !t.not.some(r => r.test(last + ' '));
    return this.game.tips.find(t => t.heard.some(r => hits(r, b, last)) && fits(t)) || this.byWord(last, fits);
  }

  // No phrase fits, but he's asking about something: "which button locks the enemy". One of the note's
  // key words has to come within eight words of the question.
  byWord(last, fits) {
    const m = last.match(ASKING);
    if (!m) return null;
    const near = last.slice(m.index).split(' ').slice(0, 8 + m[0].split(' ').length);
    const scored = this.game.tips.filter(fits).map(t => ({ t, s: t.keys.filter(k => near.includes(k)).length })).filter(x => x.s).sort((a, b) => b.s - a.s);
    return scored.length && (scored.length === 1 || scored[0].s > scored[1].s) ? scored[0].t : null;
  }

  // Notes that have to do with these words, best first. For the model to read before it talks.
  facts(text, n = 4) {
    if (!this.game) return [];
    const ask = new Set(words(text));
    const scored = this.game.tips.map(t => ({ t, s: [...new Set(words(t.title + ' ' + t.fact))].filter(w => ask.has(w)).length })).filter(x => x.s > 0);
    return scored.sort((a, b) => b.s - a.s).slice(0, n).map(x => x.t);
  }

  line(tip) {
    const g = this.given.get(tip.id) || { times: 0 };
    this.given.set(tip.id, { t: this.now(), times: g.times + 1 });
    this.lastHelp = this.now();
    return tip.say[Math.min(g.times, tip.say.length - 1)];
  }

  // He said something, not to Melvi. Returns { tip } when a note fits, { stuck: true } when he's clearly
  // stuck but no note fits, { solved: true } when he found it himself, or null.
  hear(text) {
    const t = this.now(), score = trouble(text), last = clean(text);
    const before = this.said.filter(x => t - x.t < 12000).map(x => x.text).slice(-3).join(' ');
    this.said.push({ t, text, score });
    while (this.said.length && t - this.said[0].t > 45000) this.said.shift();
    if (TEACHING.test(last) || VIEWERS.test(last)) return null;
    const tip = this.find(text, before);
    if (tip) {
      const g = this.given.get(tip.id);
      if (t - this.lastHelp < this.gap || (g && t - g.t < this.again)) return null;
      return { tip };
    }
    if (SOLVED.test(last)) return { solved: true };
    const recent = this.said.filter(x => t - x.t < 40000);
    if (score && t - this.lastHelp > 45000 && recent.reduce((n, x) => n + x.score, 0) >= 7 && recent.some(x => x.score >= 3)) return { stuck: true };
    return null;
  }

  // Something useful he hasn't said yet, for a quiet moment.
  spare() {
    const left = this.game ? this.game.tips.filter(t => t.anytime && !this.given.has(t.id)) : [];
    return left[Math.floor(Math.random() * left.length)] || null;
  }
}

module.exports = { Sense, SOLVED, clean, words, alike, trouble, pattern, readGame };
