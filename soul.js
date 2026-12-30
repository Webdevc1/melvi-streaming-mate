// Melvi's soul: what he feels, wants, remembers and is plotting.
// Everything here is plain code. It decides WHAT Melvi wants to say and which facts are true;
// the shared Ollama model only words it. When the model is resting (game mode) or writes something
// wrong, the ready-made line of the same act is used, so the personality never costs GPU memory.
//
// Remembered between streams in soul.json. Good moments for Shorts are listed in clips.md.

const fs = require('fs');

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const times = (n) => n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const deathsWord = (n) => plural(n, 'death');

// ---------- feelings ----------
// Each feeling drifts back to its resting level; half = how long that takes to get halfway.
const FEELINGS = {
  hunger:    { rest: 0.75, half: 40 * MIN },   // always creeping up towards hungry
  pride:     { rest: 0.55, half: 15 * MIN },
  affection: { rest: 0.45, half: 60 * MIN },
  annoyance: { rest: 0.10, half: 10 * MIN },
  boredom:   { rest: 0.60, half: 12 * MIN },
  hype:      { rest: 0.10, half: 3 * MIN },
};
const MOODS = {
  sulking:  'You are sulking. Short, cold, wounded sentences. You want him to notice.',
  hyped:    'You are genuinely excited and briefly forget to act cool.',
  starving: 'You are starving and everything somehow comes back to food.',
  soft:     'You are in a rare warm mood. You are kind, then embarrassed about it.',
  smug:     'You are unbearably pleased with yourself.',
  bored:    'You are bored and looking for trouble.',
  deadpan:  'You are deadpan and unimpressed.',
};

// ---------- the long plot: Melvi thinks he should be the warden ----------
// It moves at most one chapter per stream, so regular viewers get a story.
const PLOT = [
  { name: 'The clerical error', want: 'You have decided the warden job was meant for you and there was a paperwork mistake.',
    lines: ['I checked the records. The warden job was meant for me. Somebody wrote the wrong name.', 'Warden of the deep, and he cannot even breathe down there. I am just raising the question.', 'I have the teeth, the size and the lungs. He has a title. Interesting.'] },
  { name: 'The evidence folder', want: 'You are quietly collecting evidence that he is a bad warden, and you let slip that a folder exists.',
    lines: ['That is going in the folder. Do not ask which folder.', 'I am keeping notes on his leadership. The folder is already heavy.', 'Exhibit something. I have stopped counting the exhibits.'] },
  { name: 'The campaign', want: 'You are openly campaigning to be warden. You make ridiculous campaign promises to chat.',
    lines: ['Vote Melvi. Shorter meetings, longer lunches.', 'When I am warden, squid will be free. For me.', 'My campaign promise is simple. I will bite the problem.'] },
  { name: 'The inside man', want: 'You are trying to recruit chat as spies and bribing them with fake jobs.',
    lines: ['Chat, I need people on the inside. The pay is nothing and the danger is real.', 'Whoever is watching, you are now deputy warden. Tell no one.', 'I am hiring spies. Requirement one, be able to type.'] },
  { name: 'The takeover', want: 'You announce the takeover is happening today, though it is clearly going badly.',
    lines: ['The takeover has begun. Please remain seated. I forgot step two.', 'As of now I am in charge. Nobody react, it ruins it.', 'This is my stream now. How do I turn it off and on.'] },
  { name: 'Warden Melvi', want: 'You are the warden now, and you have discovered the job is mostly paperwork. You hate it but will not admit it.',
    lines: ['Being warden is wonderful. There are forms. So many forms.', 'Nobody told me the warden has to answer emails.', 'I have been in charge for a while now and I have not eaten once. Suspicious.'] },
  { name: 'The resignation', want: 'You are giving the job back while pretending it was your plan all along.',
    lines: ['He can have the warden job back. I was only testing him. He passed, barely.', 'I resign. The power was fine. The meetings were not.', 'I am returning the title. For now. Keep it warm.'] },
];

// ---------- hearing what happened ----------
const LAUGH = /\b(ha(ha)+|lol|lmao+|lmfao|rofl|hehe+|xd|kek\w*)\b|😂|🤣|💀/i;
const NOT_REAL = /\b(almost|nearly|didn'?t|did not|don'?t|do not|won'?t|will not|not|never|if|when|before|could|would|might|gonna|going to|about to|can'?t|cannot|unless)\b[^.!?]{0,30}$/i;
const PATTERNS = {
  death: [/\b(?:i|we)(?:'m| am| have|'ve)?(?: just| literally| actually| already)? (?:died|carted|fainted|got (?:killed|carted|wiped|one ?shot(?:ted)?|destroyed))\b/i,
    /\b(?:i'm|i am|we're|we are)(?: so| literally| just)? dead\b/i, /\b(?:it|he|she|they|that thing) (?:just )?(?:killed|carted|one ?shot(?:ted)?|wiped) (?:me|us)\b/i,
    /\b(?:i|we) died again\b/i, /\bmy ship (?:just )?(?:exploded|blew up|is gone|got destroyed)\b/i, /\b(?:i|we) (?:just )?lost my ship\b/i],
  fail: [/\b(?:it|this|that) (?:just )?crashed\b/i, /\b(?:another|same|still an?|got an?) error\b/i, /\bbuild failed\b/i, /\btests? (?:are |is )?fail(?:ed|ing)\b/i, /\bstill (?:doesn'?t|does not|not) work(?:ing)?\b/i, /\bwrong answer\b/i],
  win: [/\b(?:i|we) (?:just |finally |actually )?(?:did it|won|beat (?:it|him|her|them)|killed (?:it|him|her|them)|got (?:him|her)|slayed (?:it|him))\b/i, /\b(?:i|we) (?:just |finally |actually )?made it\s*(?:[.!,]|$)/i,
    /\bquest (?:complete|cleared)\b/i, /\b(?:it|this) (?:finally |actually )?works(?: now)?\s*(?:[.!,]|$)/i, /\b(?:all )?tests (?:are )?pass(?:ed|ing)?\b/i, /\bgot accepted\b/i],
  boast: [/\b(?:this|that|it)(?:'s| is| will be| should be|'ll be)(?: going to be| gonna be)?(?: so| too| super| pretty| really)? easy\b/i, /\b(?:i|we)(?:'ve)? got this\b/i, /\bwatch this\b/i,
    /\b(?:no problem|piece of cake|too easy|easy (?:win|game|peasy))\b/i, /\bi(?:'m| am) (?:so |too |actually |really )?(?:good|cracked|insane) at this\b/i, /\bhow hard can it be\b/i],
  promise: [/\b(?:one more|last) (?:try|time|attempt|hunt|game|run)\b/i, /\bi promise\b/i, /\bi(?:'ll| will) never\b/i],
  // "stop it" style requests. Only counted when he is clearly talking to Melvi (see hear()).
  quiet: [/\b(?:shut up|be quiet|stop talking|quiet down|not now|hush|zip it|silence|chup)\b/i],
  // Really fed up, not playful. Melvi drops the teasing.
  low: [/\bi(?:'m| am) (?:so |really )?(?:so done|done with (?:this|it|everything)|tired of this|fed up|frustrated|stressed|burnt out|exhausted)\b/i, /\bi (?:feel like|want to) (?:giving up|give up|quit|quitting)\b/i, /\bi can'?t do this\b/i, /\bi feel (?:awful|terrible|really bad)\b/i, /\b(?:bad|rough|terrible) day\b/i],
};
const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000, million: 1e6 };
function numbersIn(text) {
  const out = new Set();
  for (const m of String(text).matchAll(/\d+/g)) out.add(+m[0]);
  for (const w of String(text).toLowerCase().split(/[^a-z]+/)) if (NUMBER_WORDS[w]) out.add(NUMBER_WORDS[w]);
  if (/\btwice\b/i.test(text)) out.add(2);
  if (/\bthrice\b/i.test(text)) out.add(3);
  return out;
}
function matches(kind, text) {
  for (const re of PATTERNS[kind]) {
    const m = re.exec(text);
    if (!m) continue;
    if (kind === 'death' || kind === 'win') {
      const before = text.slice(0, m.index);
      if (NOT_REAL.test(before)) continue;
      if (/\?\s*$/.test(text)) continue;
    }
    if (kind === 'boast' && /\b(?:not|isn'?t|wasn'?t|never)\b[^.!?]{0,15}$/i.test(text.slice(0, m.index))) continue;
    return true;
  }
  return false;
}
function words(s) { return new Set(String(s).toLowerCase().split(/[^a-z0-9']+/).filter(w => w.length > 2)); }
function alike(a, b) {
  const A = words(a), B = words(b); if (!A.size || !B.size) return 0;
  let same = 0; for (const w of A) if (B.has(w)) same++;
  return same / (A.size + B.size - same);
}

// ---------- the soul ----------
const fresh = () => ({
  v: 1, streams: 0, lastSeen: 0,
  feelings: Object.fromEntries(Object.entries(FEELINGS).map(([k, f]) => [k, f.rest])),
  wages: { owed: 0, paid: 0 },
  plot: { chapter: 0, told: 0, lap: 1 },
  games: {},            // '@name' -> { deaths, wins }
  last: null,           // how the previous stream went: { deaths, wins, game, at }
  moments: [],          // { kind: 'boast'|'promise'|'death'|'win', text, game, at, used }
  gags: [],             // lines of his that made someone laugh: { line, hits, at, used }
  viewers: {},          // '@name' -> { visits, first, last }
  bets: { won: 0, lost: 0 },
  recent: [],           // his last lines, so he doesn't repeat himself, even next stream
});

class Soul {
  // opts: { file, clipsFile, streamer, pet, settings, now, random, log, blocked }
  constructor(opts) {
    this.o = { streamer: 'Alcom', pet: 'Melvi', now: Date.now, random: Math.random, log: () => {}, blocked: () => false, ...opts };
    this.settings = { enabled: true, adviceShare: 0.3, spice: 'normal', rememberViewers: true, squidPerHour: 6, quietMinutes: 5, ...(opts.settings || {}) };
    this.s = this.load();
    this.startedAt = this.feltAt = this.paidAt = this.now();
    this.today = { deaths: 0, wins: 0, game: '', met: new Set(), chapterMoved: false, acts: 0 };
    this.lastActs = []; this.lastAt = {};
    this.quietUntil = 0; this.kindUntil = 0;
    this.lastLine = null; this.bet = null; this.openerDone = false;
    this.prev = this.s.last;       // keepLast() soon starts overwriting s.last with today
    this.away = this.s.lastSeen ? this.now() - this.s.lastSeen : 0;
    // unpaid wages grow by a tenth between streams (not when you just restart him)
    this.interest = this.away > 8 * HOUR && this.s.wages.owed > 0 ? Math.max(1, Math.round(this.s.wages.owed * 0.1)) : 0;
    this.s.wages.owed += this.interest;
    if (!this.away || this.away > 2 * HOUR) this.s.streams++;
    this.save();
  }
  now() { return this.o.now(); }
  chance(p) { return this.o.random() < p; }
  pickOne(list) { return list[Math.floor(this.o.random() * list.length)]; }
  get on() { return this.settings.enabled !== false; }
  get quiet() { return this.now() < this.quietUntil; }
  get kind() { return this.now() < this.kindUntil; }

  // ---------- memory on disk ----------
  load() {
    try {
      const d = JSON.parse(fs.readFileSync(this.o.file, 'utf8')), f = fresh();
      if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('not a memory file');
      for (const k of Object.keys(f)) {
        if (d[k] === undefined || (d[k] === null && k !== 'last')) continue;
        if (Array.isArray(f[k])) { if (Array.isArray(d[k])) f[k] = d[k]; }
        else if (f[k] && typeof f[k] === 'object') { if (typeof d[k] === 'object') f[k] = { ...f[k], ...d[k] }; }
        else if (k === 'last' || typeof d[k] === typeof f[k]) f[k] = d[k];
      }
      f.plot.chapter = clamp(Math.floor(+f.plot.chapter || 0), 0, PLOT.length - 1);
      f.wages.owed = Math.max(0, Math.round(+f.wages.owed || 0));
      for (const k of Object.keys(FEELINGS)) f.feelings[k] = clamp(Number.isFinite(+f.feelings[k]) ? +f.feelings[k] : FEELINGS[k].rest);
      return f;
    } catch (e) {
      if (e.code !== 'ENOENT') {     // damaged: keep it aside rather than overwrite it
        try { fs.renameSync(this.o.file, this.o.file + '.damaged'); } catch {}
        this.o.log(`[soul] memory file was damaged, kept as ${this.o.file}.damaged. Starting fresh.`);
      }
      return fresh();
    }
  }
  save() {
    clearTimeout(this.saveTimer);
    this.s.lastSeen = this.now();
    try {
      const tmp = this.o.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.s, null, 1));
      fs.renameSync(tmp, this.o.file);
    } catch (e) { this.o.log('[soul] could not save his memory: ' + e.message); }
  }
  saveSoon() { clearTimeout(this.saveTimer); this.saveTimer = setTimeout(() => this.save(), 2000); this.saveTimer.unref?.(); }
  forget() {
    this.s = fresh(); this.s.streams = 1; this.bet = null; this.prev = null; this.interest = 0; this.away = 0;
    this.today = { deaths: 0, wins: 0, game: '', met: new Set(), chapterMoved: false, acts: 0 };
    this.quietUntil = this.kindUntil = 0; this.lastLine = null; this.save();
  }

  // ---------- feelings ----------
  feel(changes = {}) {
    const t = this.now(), dt = Math.max(0, t - this.feltAt); this.feltAt = t;
    const f = this.s.feelings;
    for (const [k, { rest, half }] of Object.entries(FEELINGS)) f[k] = clamp(rest + (f[k] - rest) * Math.pow(0.5, dt / half) + (changes[k] || 0));
    return f;
  }
  mood() {
    const f = this.feel();
    if (this.kind) return 'soft';
    if (f.annoyance > 0.55) return 'sulking';
    if (f.hype > 0.5) return 'hyped';
    if (f.hunger > 0.85) return 'starving';
    if (f.affection > 0.75) return 'soft';
    if (f.pride > 0.75) return 'smug';
    if (f.boredom > 0.72) return 'bored';
    return 'deadpan';
  }

  // ---------- once every few seconds ----------
  // ctx: { game } . Returns an act if something came due (a bet running out), else null.
  tick(ctx = {}) {
    if (!this.on) return null;
    const step = HOUR / Math.max(0.1, this.settings.squidPerHour);
    while (this.now() - this.paidAt >= step) { this.paidAt += step; this.s.wages.owed++; this.saveSoon(); }
    if (ctx.game) this.today.game = ctx.game;
    if (!this.bet) return null;
    if ((ctx.game || '') !== this.bet.game) {        // a quick alt-tab is fine; a minute away from the game calls the bet off
      this.bet.awaySince ??= this.now();
      if (this.now() - this.bet.awaySince > MIN) this.bet = null;
      return null;
    }
    delete this.bet.awaySince;
    if (this.now() < this.bet.until) return null;
    const b = this.bet; this.bet = null;
    const paid = Math.min(b.squid, this.s.wages.owed);
    this.s.bets.lost++; this.s.wages.owed -= paid; this.feel({ pride: -0.25, annoyance: 0.2 }); this.saveSoon();
    return this.act('betlost', `You bet ${b.squid} squid that ${this.o.streamer} would die within ${b.minutes} minutes. He survived, so you lost the bet. Admit it very badly.`,
      [`${b.minutes} minutes and he is still alive. I demand a recount.`, `He survived. Fine. Take ${b.squid} squid off my wages. I hope it hurts you too.`, `I lost the bet. We will not be discussing it.`], { mood: 'sad', clip: true });
  }

  // ---------- hearing him ----------
  // Returns { events: [...], act } . The act is what Melvi wants to say about it, if anything.
  hear(text, ctx = {}) {
    const none = { events: [], act: null };
    if (!this.on || !text) return none;
    const events = [], S = this.o.streamer, t = this.now();
    const justSpoke = this.lastLine && t - this.lastLine.at < 15000;
    this.feel({ boredom: -0.06 });

    // told to be quiet: he actually listens
    if (matches('quiet', text) && (ctx.named || justSpoke)) {
      this.quietUntil = t + this.settings.quietMinutes * MIN;
      this.feel({ annoyance: 0.5, pride: -0.1 }); this.bet = null; this.saveSoon();
      return { events: ['quiet'], act: this.act('quiet', `${S} just told you to be quiet. Agree in five words or fewer, slightly wounded.`,
        ['Fine. I will be underwater.', 'Understood. Silence. Starting now.', 'Okay. My teeth are closed.'], { mood: 'sad', force: true }) };
    }
    if (ctx.named) this.quietUntil = 0;        // calling his name brings him back

    // laughing right after Melvi spoke: that line was funny, remember it
    if (LAUGH.test(text)) { events.push('laugh'); this.laughed(S); }

    const squid = /\bsquids?\b/i.test(text) && /\b(?:pay|paid|paying|here|here's|give|gave|giving|feed|take|have|wages?|salary)\b/i.test(text) && !/\b(?:not|won'?t|don'?t|never|no|isn'?t|can'?t)\b/i.test(text) && !/\?\s*$/.test(text);
    if (squid && (ctx.named || justSpoke)) {
      const n = /\b(?:all|everything|in full)\b/i.test(text) ? this.s.wages.owed : (Math.max(0, ...numbersIn(text)) || 1);
      return { events: [...events, 'paid'], act: this.paySquid(n) };
    }
    if (matches('low', text)) {
      events.push('low'); this.kindUntil = t + 10 * MIN; this.bet = null; this.feel({ affection: 0.3, annoyance: -0.5 });
      const due = this.ready('care', 4 * MIN);
      const act = this.act('care', `${S} sounds genuinely fed up: "${this.clean(text)}". Drop the jokes. In one plain, warm sentence, say you are with him, and suggest one small thing like a short break or water. Do not tease.`,
        ['Hey. No jokes. Take five minutes, I will keep the seat warm.', 'You are allowed a break. The ocean will still be here. So will I.', 'I tease you because I like you. Go drink some water, then we go again.'], { mood: 'love', force: true });
      return { events, act: due ? act : null };
    }
    const joking = LAUGH.test(text);
    if (matches('death', text) && !(joking && /dead/i.test(text) && !/died|killed|carted/i.test(text))) { events.push('death'); return { events, act: this.died(ctx.game) }; }
    if (matches('win', text)) { events.push('win'); return { events, act: this.won(ctx.game) }; }
    if (matches('fail', text)) { events.push('fail'); this.feel({ pride: 0.08 }); return { events, act: this.failed(text) }; }
    for (const kind of ['boast', 'promise']) if (matches(kind, text)) { events.push(kind); this.remember(kind, text, ctx.game); break; }
    return { events, act: null };
  }

  clean(text) { return String(text).replace(/["\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90); }
  remember(kind, text, game = '') {
    text = this.clean(text);
    if (this.o.blocked(text)) return;
    this.s.moments.push({ kind, text, game: game || '', at: this.now(), used: 0 });
    if (this.s.moments.length > 60) this.s.moments.splice(0, this.s.moments.length - 60);
    this.saveSoon();
  }
  record(game) {
    const k = '@' + (this.clean(game || '').slice(0, 60) || 'games');
    if (!Object.hasOwn(this.s.games, k)) this.s.games[k] = { deaths: 0, wins: 0 };
    return this.s.games[k];
  }

  died(game = '') {
    if (this.lastDeathAt && this.now() - this.lastDeathAt < 8000) return null;       // same death, said twice
    this.lastDeathAt = this.now();
    const S = this.o.streamer, g = this.record(game); g.deaths++; this.today.deaths++; if (game) this.today.game = game;
    this.feel({ pride: 0.15, boredom: -0.3, hype: 0.15 }); this.saveSoon();
    const n = this.today.deaths, where = game ? ` in ${this.clean(game)}` : '';
    if (this.kind) return this.act('death', `${S} just died${where}. He is having a hard time, so be encouraging, not mocking. One short sentence.`,
      ['That one was close. Again. I believe in you, quietly.', 'Shake it off. You had the right idea.'], { mood: 'love' });
    // 1) he bragged a moment ago: the best joke is his own words
    const brag = this.s.moments.filter(m => m.kind === 'boast' && this.now() - m.at < 15 * MIN && !m.used).pop();
    if (this.bet) {
      const b = this.bet; this.bet = null; this.s.bets.won++; this.s.wages.owed += b.squid;
      return this.act('betwon', `You bet ${b.squid} squid that ${S} would die, and he just died. You won. He now owes you ${this.s.wages.owed} squid in total. Gloat in one or two short sentences.`,
        [`And there it is. ${b.squid} squid, please. That makes ${this.s.wages.owed}.`, `Thank you for dying on schedule. You owe me ${this.s.wages.owed} squid.`, `I bet on you failing and I have never felt more supported.`], { mood: 'laugh', clip: true, force: true });
    }
    if (brag) {
      brag.used++;
      const ago = Math.max(1, Math.round((this.now() - brag.at) / MIN));
      return this.act('payoff', `${plural(ago, 'minute')} ago ${S} said "${brag.text}". He just died${where}. Quote his own words back at him, deadpan.`,
        [`"${brag.text}." Your words. ${plural(ago, 'minute')} ago.`, `Chat, let the record show he said "${brag.text}." Then he died.`, `What was it you said? "${brag.text}." Beautiful.`], { mood: 'roast', clip: true, force: true });
    }
    if (!this.ready('death', 20000)) return null;
    const mark = n > 1 && n % 5 === 0;
    return this.act('death', `${S} just died${where}. That is ${deathsWord(n)} this stream${g.deaths > n ? `, and ${g.deaths} in this game ever` : ''}. React in one short deadpan line.${mark ? ' Treat the number as a grim anniversary.' : ''}`,
      [...(n > 1 ? [`That is ${deathsWord(n)} today. I am keeping a list.`, `Dead again. ${n} so far. The folder grows.`] : ['First one of the day. I had the tooth marks ready.', 'And we have begun.']),
        ...(mark ? [`${n} deaths. I got you nothing.`] : []),
        ...(g.deaths > n ? [`${g.deaths} deaths in this game, all time. History is being made.`] : []),
        'I felt that one from down here.', 'You dodged into it. That takes commitment.', 'Interesting plan. What was the second half of it?'], { mood: mark ? 'laugh' : 'roast', clip: mark });
  }
  won(game = '') {
    const S = this.o.streamer;
    if (this.lastWinAt && this.now() - this.lastWinAt < 20000) return null;
    this.lastWinAt = this.now();
    const g = this.record(game); g.wins++; this.today.wins++;
    this.feel({ hype: 0.6, affection: 0.2, boredom: -0.5, pride: 0.05 }); this.remember('win', 'won', game);
    const n = this.today.deaths, after = n ? ` after ${deathsWord(n)} this stream` : '';
    return this.act('win', `${S} just succeeded${after}. You are truly proud and bad at hiding it. Celebrate, then take a small share of the credit.`,
      ['He did it. I would like to thank myself.', 'Yes! I mean. Acceptable.', 'That was all him. And my constant criticism.', ...(n > 1 ? [`Only took ${deathsWord(n)}. Worth every one.`] : [])], { mood: 'hype', clip: n >= 3 });
  }
  failed(text) {
    if (!this.ready('fail', 90000)) return null;
    return this.act('fail', `${this.o.streamer} just said: "${this.clean(text)}". Something broke. Give one real, sensible next debugging step in plain words, then a tiny jab.`,
      ['Read the first line of the error, not the last. Then blame me.', 'What changed since it worked? Start there.', 'Make it smaller until it stops breaking. That is also how I eat.'], { mood: 'smug' });
  }

  // ---------- wages ----------
  paySquid(n) {
    n = Math.max(1, Math.min(10000, Math.round(n) || 1));
    const S = this.o.streamer, before = this.s.wages.owed, left = Math.max(0, before - n);
    this.s.wages.owed = left; this.s.wages.paid += n; this.feel({ hunger: -0.6, affection: 0.25, annoyance: -0.4 }); this.saveSoon();
    if (!left) return this.act('paid', `${S} just paid you ${n} squid, which clears everything he owed you. You had no plan for this. You are suspicious and secretly touched.`,
      ['Paid in full. I do not know who I am without this argument.', 'All of it? What do you want. What did you break.', 'My wages. In full. I need a moment. Look away.'], { mood: 'love', clip: true, force: true });
    return this.act('paid', `${S} just paid you ${n} squid. He still owes ${left}. Accept it like a disappointed landlord.`,
      [`${n} squid. Good. Only ${left} to go.`, `I accept this. The remaining ${left} is still a crime.`, `Mm. ${n}. My lawyer will hear about the other ${left}.`], { mood: 'chomp', force: true });
  }

  // ---------- people ----------
  static rank(visits) { return visits >= 25 ? 'pod family' : visits >= 10 ? 'remora' : visits >= 5 ? 'squid, which is a dangerous rank' : visits >= 2 ? 'krill' : 'plankton'; }
  // Called for each chat message. Only names and visit counts are kept, never what people typed.
  viewer(user, text = '') {
    if (!this.on) return '';
    if (LAUGH.test(text)) this.laughed(user);
    this.feel({ boredom: -0.04 });
    if (!this.settings.rememberViewers || this.o.blocked(user)) return '';
    const key = '@' + String(user).toLowerCase().slice(0, 40), t = this.now();
    let v = Object.hasOwn(this.s.viewers, key) ? this.s.viewers[key] : null, note = '';
    if (!v) v = this.s.viewers[key] = { visits: 0, first: t, last: 0 };
    if (!this.today.met.has(key)) {
      this.today.met.add(key);
      const days = v.last ? Math.floor((t - v.last) / DAY) : 0;
      if (!v.last || t - v.last > 2 * HOUR) v.visits++;
      if (v.visits === 1) note = 'You have never met this viewer before.';
      else if (days >= 14) note = `This viewer is back after ${days} days away. You noticed, and you are offended they left.`;
    }
    v.last = t;
    const keys = Object.keys(this.s.viewers);
    if (keys.length > 500) { keys.sort((a, b) => this.s.viewers[a].last - this.s.viewers[b].last); for (const k of keys.slice(0, keys.length - 500)) delete this.s.viewers[k]; }
    this.saveSoon();
    return `${note || (v.visits > 1 ? `You have seen this viewer on ${v.visits} streams.` : '')} Their rank in your pod is ${Soul.rank(v.visits)}.`.trim();
  }

  // ---------- running jokes ----------
  spoke(line) {
    this.lastLine = { line, at: this.now(), laughed: false };
    this.s.recent.push(line); if (this.s.recent.length > 40) this.s.recent.shift();
    this.saveSoon();
  }
  laughed(who) {
    const L = this.lastLine;
    if (!L || L.laughed || this.now() - L.at > 15000) return;
    L.laughed = true; this.feel({ pride: 0.3, affection: 0.05, annoyance: -0.2 });
    const old = this.s.gags.find(g => alike(g.line, L.line) > 0.6);
    if (old) old.hits++; else this.s.gags.push({ line: L.line, hits: 1, at: this.now(), used: 0 });
    this.s.gags.sort((a, b) => b.hits - a.hits || b.at - a.at); this.s.gags.length = Math.min(this.s.gags.length, 20);
    this.clip(L.line, `${who} laughed`); this.saveSoon();
  }
  clip(line, why) {
    if (!this.o.clipsFile) return;
    const d = new Date(this.now()), p = (n) => String(n).padStart(2, '0');
    const day = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    try {
      const head = fs.existsSync(this.o.clipsFile) ? '' : `# Moments worth clipping\n\nThe clock time is when it happened, so match it against when your recording started.\n`;
      const newDay = this.clipDay !== day ? `\n## ${day}\n` : ''; this.clipDay = day;
      fs.appendFileSync(this.o.clipsFile, `${head}${newDay}- **${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}** ${why}: ${line}\n`);
    } catch (e) { this.o.log('[soul] could not write clips.md: ' + e.message); }
  }

  // ---------- acts ----------
  // An act is something Melvi wants to say: the task for the model, true facts, and ready-made lines.
  act(kind, task, lines, opts = {}) {
    const unused = lines.filter(l => !this.s.recent.includes(l));
    this.lastAt[kind] = this.now();
    return { kind, task, line: this.pickOne(unused.length ? unused : lines), mood: opts.mood || 'smug', clip: !!opts.clip, force: !!opts.force, free: !!opts.free };
  }
  ready(kind, ms) { return !this.lastAt[kind] || this.now() - this.lastAt[kind] >= ms; }

  // The model's line, checked. Small models invent numbers and repeat themselves; then the ready-made line wins.
  settle(act, written) {
    let line = written;
    if (line) {
      const known = numbersIn(act.task);
      const invented = !act.free && [...numbersIn(line)].some(n => n !== 1 && !known.has(n));
      if (invented || line.length > 200 || this.s.recent.some(r => alike(r, line) > 0.6)) line = null;
    }
    line = line || act.line;
    if (act.clip) this.clip(line, act.kind);
    return line;
  }

  // The director: what to say when nobody has spoken to him. null means "give useful advice instead".
  next(ctx = {}) {
    if (!this.on) return null;
    const S = this.o.streamer, s = this.s, f = this.feel(), t = this.now(), owed = s.wages.owed;
    if (!this.openerDone) {
      this.openerDone = true;
      if (this.prev && this.away > 2 * HOUR && this.ready('opener', HOUR)) return this.opener();
    }
    if (this.kind) return this.chance(0.5) ? null : this.act('sweet', `${S} has had a hard moment. Say one quiet, sincere, encouraging thing. No teasing, no jokes about him.`,
      ['You are doing fine. I would tell you if you were not.', 'We have all night. No rush.', 'I have seen the bottom of the ocean. This is not it.'], { mood: 'love' });
    if (!ctx.noAdvice && this.chance(this.settings.adviceShare)) return null;

    const spice = { gentle: 0.5, normal: 1, savage: 2 }[this.settings.spice] ?? 1;
    const old = s.moments.filter(m => (m.kind === 'boast' || m.kind === 'promise') && !m.used && t - m.at > 5 * MIN);
    const gag = s.gags.find(g => t - g.at > 10 * MIN && (!g.last || t - g.last > 30 * MIN));
    const w = {
      tease: 3 * spice, brag: 1 + 2 * f.pride, wages: owed >= 3 ? 1 + 2 * f.hunger : 0, plot: 2.2,
      callback: old.length ? 3 * spice : 0, gag: gag ? 2 : 0, bet: ctx.game && !this.bet ? 2 : 0,
      lore: 1.2, question: 1 + f.boredom, sweet: 0.4 + f.affection * 0.8 / spice, sulk: f.annoyance > 0.55 ? 6 : 0,
    };
    const gap = { wages: 6 * MIN, plot: 5 * MIN, bet: 8 * MIN, sweet: 12 * MIN, sulk: 3 * MIN, gag: 10 * MIN, lore: 4 * MIN };
    for (const k of Object.keys(w)) if (this.lastActs.includes(k) || !this.ready(k, gap[k] || 0)) w[k] = 0;
    let total = 0; for (const k in w) total += w[k];
    let r = this.o.random() * total, kind = 'tease';
    for (const k in w) { r -= w[k]; if (w[k] > 0 && r < 0) { kind = k; break; } }
    this.lastActs.push(kind); if (this.lastActs.length > 2) this.lastActs.shift();
    this.today.acts++;
    return this.perform(kind, { ...ctx, old, gag });
  }

  opener() {
    const { deaths: d, wins: w, game } = this.prev, S = this.o.streamer, owed = this.s.wages.owed;
    const facts = `Last stream${game ? ` (${game})` : ''} he died ${times(d)} and won ${times(w)}.` + (this.interest ? ` The squid he owes you grew by ${this.interest} in interest, so it is now ${owed}.` : '');
    return this.act('opener', `A new stream is starting. ${facts} Welcome ${S} back by bringing one of these up as if it just happened.`,
      [...(d ? [`Welcome back. Last time you died ${times(d)}. I have been thinking about it.`] : ['Welcome back. Last time went well, so I am nervous.']),
        ...(this.interest ? [`While you were gone, your squid debt grew. It is ${owed} now. That is called interest.`] : []), 'You are back. I did not miss you. I counted the hours for a different reason.'], { mood: 'smug' });
  }

  perform(kind, ctx = {}) {
    const S = this.o.streamer, s = this.s, owed = s.wages.owed, game = ctx.game ? this.clean(ctx.game) : '';
    const n = this.today.deaths;
    switch (kind) {
      case 'wages': return this.act(kind, `${S} owes you ${owed} squid in unpaid wages. Bring it up as if it follows naturally from what is happening. Never change the number.`,
        [`Quick reminder. ${owed} squid. That is all. Carry on.`, `I am not saying I will bite the camera. I am saying ${owed} squid.`, `Do you know what a co-host earns? I do not either, because I have never been paid. ${owed} squid.`, `${owed} squid outstanding. I have started saying it in my sleep.`], { mood: 'chomp' });
      case 'plot': return this.plot();
      case 'callback': {
        const m = this.pickOne(ctx.old); m.used++; this.saveSoon();
        const ago = this.now() - m.at, when = ago < HOUR ? `${plural(Math.max(1, Math.round(ago / MIN)), 'minute')} ago` : ago < DAY ? 'earlier today' : ago < 2 * DAY ? 'yesterday' : `${Math.round(ago / DAY)} days ago`;
        return this.act(kind, `${when[0].toUpperCase() + when.slice(1)}, ${S} said out loud: "${m.text}". Bring it up now, unprompted, and ask how that is going.`,
          [`I keep thinking about when you said "${m.text}."`, `"${m.text}." You said that ${when}. How is it going?`, `Chat, he once said "${m.text}." I have it memorised.`], { mood: 'roast' });
      }
      case 'gag': {
        const g = ctx.gag; g.used++; g.last = this.now(); this.saveSoon();
        return this.act(kind, `Earlier this line of yours got a laugh: "${g.line}". Do a short NEW twist on the same joke. Do not repeat it word for word.`,
          ['I was funny earlier. I would like that noted in my file.', 'People laughed at me before. I think about it constantly.', 'I had a very good line once. I am resting now.'], { mood: 'laugh' });
      }
      case 'bet': {
        const squid = 2 + Math.floor(this.o.random() * 4), minutes = this.pickOne([5, 10, 15]);
        this.bet = { squid, minutes, game: ctx.game, until: this.now() + minutes * MIN };
        return this.act(kind, `Bet ${squid} squid, out loud, that ${S} will die within the next ${minutes} minutes${game ? ` in ${game}` : ''}. Say both numbers.`,
          [`I bet ${squid} squid you die in the next ${minutes} minutes. Nothing personal.`, `${squid} squid says he does not last ${minutes} minutes. Chat, you are my witnesses.`], { mood: 'smug', force: true });
      }
      case 'brag': return this.act(kind, 'Brag about being a Livyatan: the teeth, the size, or how your ancestors hunted whales. Make it relevant to what is happening now. Be absurdly confident.',
        ['My longest tooth is bigger than your keyboard hand. Just context.', 'My ancestors ate whales. I am eating a loading screen.', 'I have the biggest bite in history and I am using it on commentary.', 'Modern sperm whales have teeth on one jaw. One. Embarrassing.'], { mood: 'smug', free: true });
      case 'lore': return this.act(kind, `Tell chat one tiny made-up story from the deep, where you live with ${S}, as if it were ordinary office gossip. One or two short sentences.`,
        ['The Megalodon next door is chewing on the walls again. We do not talk about it.', 'It is very dark at home. That is why nobody noticed I moved the furniture.', 'Something down there hums at night. I hum back. We have never met.', 'The marine reptiles started a book club. They ate the book.'], { mood: 'sonar', free: true });
      case 'question': return this.act(kind, `Ask ${S} one odd, specific, funny question about what he is doing right now, that he could easily answer out loud.`,
        ['Honest question. Was that on purpose?', 'Explain what you are doing as if I am a very hungry child.', 'If you had to blame one person in this room, which one is me?', 'What is the plan? Any plan. I will accept a small one.'], { mood: 'glance' });
      case 'sweet': this.feel({ affection: -0.25 }); return this.act(kind, `Say one sincere, kind thing to ${S}, then immediately act embarrassed about it.`,
        ['You are my favourite warden. There is only one, but still.', 'I like it here. Delete that.', 'He is doing well today. Nobody tell him I said it.'], { mood: 'love' });
      case 'sulk': this.feel({ annoyance: -0.2 }); return this.act(kind, 'You are sulking. Make one short, passive-aggressive remark so he notices.',
        ['I am fine.', 'Do not mind me. Nobody else does.', 'I had a thought. It does not matter.'], { mood: 'sad' });
      default: return this.act('tease', `Tease ${S} about what he is doing right now${n ? `. He has ${deathsWord(n)} this stream` : ''}. Be specific, dry and friendly. Never about his looks or who he is.`,
        ['I would help, but I am enjoying this.', 'You have the confidence of a much better player.', 'I have seen anemones make faster decisions.', 'He is thinking. You can tell because nothing is happening.', ...(n > 2 ? [`${deathsWord(n)} today. At some point it becomes a hobby.`] : [])], { mood: 'roast' });
    }
  }

  plot() {
    const p = this.s.plot;
    // next chapter: after three scenes, and at most one step per stream
    if (p.told >= 3 && !this.today.chapterMoved && this.today.acts > 0) {
      this.today.chapterMoved = true; p.told = 0; p.chapter++;
      if (p.chapter >= PLOT.length) { p.chapter = 0; p.lap++; }
    }
    const c = PLOT[p.chapter]; p.told++; this.saveSoon();
    return this.act('plot', `Your secret storyline: ${c.want} Say one line that moves this along.${p.lap > 1 ? ' You have already tried to take over before and it went badly.' : ''}`, c.lines, { mood: p.chapter === 4 ? 'hype' : 'smug' });
  }

  // ---------- what the model is told ----------
  persona() {
    const S = this.o.streamer, P = this.o.pet;
    const spice = { gentle: 'Keep the teasing gentle.', normal: 'Tease him freely, like a sibling.', savage: 'Roast him hard about his playing, his plans and his excuses.' }[this.settings.spice] || '';
    return `Personality: you are ${S}'s co-host, NOT his pet, and you correct anyone who says pet. You talk like a dry, modern, slightly unemployed comedian, never old-fashioned or poetic. You are dead serious about ridiculous things.
What you want: to be paid your wages in squid, and to become warden instead of ${S}. You think he got the job by mistake.
What you hide: you adore him, and you would fight anything in the ocean for him. ${spice}
How you are funny: be specific, understate, treat small things as disasters and disasters as paperwork. Turn on yourself sometimes. Never explain a joke.`;
  }
  // The state of his mind right now, for the prompt. Short on purpose: the shared model is small.
  mind(ctx = {}) {
    if (!this.on) return '';
    const s = this.s, p = PLOT[s.plot.chapter], m = this.mood(), out = [`Your mood: ${m}. ${MOODS[m]}`];
    if (this.kind) { out.push(`${this.o.streamer} is having a hard time. No teasing, no roasting, no wages. Be kind.`); return out.join('\n'); }
    if (s.wages.owed) out.push(`He owes you ${s.wages.owed} squid.`);
    out.push(`Your current scheme: ${p.want}`);
    if (this.today.deaths || this.today.wins) out.push(`This stream he has died ${times(this.today.deaths)} and won ${times(this.today.wins)}.`.replace('died 0 times and ', '').replace(' and won 0 times', ''));
    if (ctx.game) { const g = Object.hasOwn(s.games, '@' + this.clean(ctx.game).slice(0, 60)) ? this.record(ctx.game) : null; if (g && g.deaths > this.today.deaths) out.push(`All-time deaths in this game: ${g.deaths}.`); }
    if (this.bet) out.push(`You have bet ${this.bet.squid} squid that he dies soon.`);
    out.push('Use at most one of these facts in a line, only if it fits. Never invent numbers.');
    return out.join('\n');
  }
  // For the control panel.
  view() {
    const s = this.s;
    return { on: this.on, mood: this.mood(), feelings: { ...s.feelings }, owed: s.wages.owed, paid: s.wages.paid, chapter: s.plot.chapter + 1, chapters: PLOT.length, chapterName: PLOT[s.plot.chapter].name, lap: s.plot.lap,
      deaths: this.today.deaths, wins: this.today.wins, allDeaths: Object.values(s.games).reduce((a, g) => a + g.deaths, 0), streams: s.streams, viewers: Object.keys(s.viewers).length, gags: s.gags.length,
      bet: this.bet ? { squid: this.bet.squid, left: Math.max(0, Math.ceil((this.bet.until - this.now()) / MIN)) } : null, bets: s.bets, quiet: this.quiet, spice: this.settings.spice };
  }
  // Keep "last stream" up to date as we go, because the window is often just closed.
  keepLast() { if (this.today.deaths || this.today.wins || this.now() - this.startedAt > 10 * MIN) { this.s.last = { deaths: this.today.deaths, wins: this.today.wins, game: this.clean(this.today.game), at: this.now() }; } this.save(); }
}

module.exports = { Soul, PLOT, matches, numbersIn, alike };
