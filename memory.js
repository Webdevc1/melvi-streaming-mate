// What Melvi remembers: this session in short, and the last twenty sessions (memory.json, only on this PC).
// Delete memory.json and he forgets everything. "memory": false in config.json turns it off.
const fs = require('fs');

const KEEP = 20;
function ago(ms) {
  const d = Math.round(ms / 86400000);
  return d < 1 ? 'earlier today' : d === 1 ? 'yesterday' : d < 14 ? `${d} days ago` : `${Math.round(d / 7)} weeks ago`;
}

class Memory {
  constructor(file, { now = Date.now, on = true } = {}) {
    this.file = file; this.now = now; this.on = on;
    this.past = [];
    if (on) try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); if (Array.isArray(d.sessions)) this.past = d.sessions.slice(-KEEP); } catch {}
    this.fresh();
  }

  fresh() { this.spoke = false; this.cur = { at: this.now(), end: this.now(), games: [], stuck: {}, story: [] }; this.dirty = false; this.greeted = false; }
  // A new session starts after three quiet hours, even if Melvi was never closed.
  alive() {
    if (this.spoke && this.now() - this.cur.end > 3 * 3600000) { this.save(); this.fresh(); }
    if (!this.spoke) { this.spoke = true; this.cur.at = this.now(); }         // it starts when you start talking, not when Melvi was opened
    this.cur.end = this.now();
  }

  game(name) { if (name && !this.cur.games.includes(name)) { this.cur.games.push(name); this.dirty = true; } }
  stuck(title) { this.cur.stuck[title] = (this.cur.stuck[title] || 0) + 1; this.dirty = true; }
  tell(line) { if (line) { this.cur.story.push(line.slice(0, 220)); if (this.cur.story.length > 8) this.cur.story.shift(); this.dirty = true; } }

  save() {
    const c = this.cur;
    if (!this.on || !this.dirty || c.end - c.at < 60000) return;
    const all = [...this.past.filter(s => s.at !== c.at), c].slice(-KEEP);
    try { fs.writeFileSync(this.file + '.tmp', JSON.stringify({ sessions: all }, null, 1)); fs.renameSync(this.file + '.tmp', this.file); this.dirty = false; } catch {}
  }

  last(game) { return [...this.past].reverse().find(s => s.at !== this.cur.at && (!game || (s.games || []).includes(game))) || null; }
  worst(s) { const e = Object.entries(s?.stuck || {}).sort((a, b) => b[1] - a[1])[0]; return e ? e[0] : ''; }

  // For his thinking.
  note(game) {
    const out = [], s = this.last(game);
    if (this.cur.story.length) out.push(`Earlier this session:\n${this.cur.story.map(x => '- ' + x).join('\n')}`);
    if (s) {
      const mins = Math.max(1, Math.round((s.end - s.at) / 60000)), where = Object.keys(s.stuck || {}).slice(0, 3).join(', ');
      out.push(`Last time${game ? ` with ${game}` : ''} (${ago(this.now() - s.end)}, ${mins} min).${where ? ` He got stuck on: ${where}.` : ''}${s.story?.length ? ` It ended with: ${s.story[s.story.length - 1]}` : ''}`);
    }
    return out.join('\n');
  }

  // One line when he comes back to a game Melvi has seen before. Once a session.
  hello(game) {
    if (this.greeted || !game) return '';
    const s = this.last(game);
    if (!s || this.now() - s.end > 30 * 86400000) return '';
    this.greeted = true;
    const w = this.worst(s);
    return w ? `Back in ${game}. Last time it was ${w} that got you. I took notes.` : `Back in ${game}. I remember where we left off. Do you?`;
  }

  // "What did we do last time?"
  recall(game) {
    const s = this.last(game) || this.last();
    if (!s) return 'This is the first one I remember. Make it a good one.';
    const mins = Math.max(1, Math.round((s.end - s.at) / 60000)), g = (s.games || [])[0], w = this.worst(s);
    return `${ago(this.now() - s.end).replace(/^./, c => c.toUpperCase())}, ${mins} minutes${g ? ` of ${g}` : ''}.${w ? ` You had trouble with ${w}.` : ''}${s.story?.length ? ' ' + s.story[s.story.length - 1] : ''}`;
  }
}

module.exports = { Memory, ago };
