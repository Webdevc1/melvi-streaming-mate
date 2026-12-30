// Melvi's eyes: which window you're in (like the Alcom desktop mate) plus a look at
// the actual screen now and then, described by a vision model.
// Screenshots stay on this PC with Ollama. They only leave it if config.json says "vision": "claude".
const { spawn, execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const light = require('./light');

const ENTERTAINMENT = /youtube|netflix|prime video|hotstar|jiocinema|instagram|reddit|twitter|\bx\.com|facebook|9gag|crunchyroll|spotify/i;
const GAMES = /eve online|^eve(?: -|$)|monster hunter|battle cats|steam|epic games|albion|valorant|minecraft|genshin|elden ring|league of legends|counter-strike|cs2|dota|fortnite|apex|overwatch/i;
const CODE = /visual studio code|vs code|pycharm|intellij|cursor|jupyter|powershell|command prompt|terminal|windows terminal|anaconda|notepad\+\+|sublime|vim/i;
const STUDY = /leetcode|codeforces|codechef|geeksforgeeks|hackerrank|atcoder|stack overflow|mdn|w3schools|kaggle|coursera|udemy|nptel|arxiv|wikipedia|docs|documentation/i;
const CREATE = /obs|warudo|davinci|resolve|blender|tripo|premiere|canva|figma|photoshop/i;
const PRIVATE = /whatsapp|telegram|discord|slack|teams|gmail|outlook|mail|bank|paytm|phonepe|google pay|gpay|upi|paypal|password|bitwarden|1password|keepass|aadhaar|pan card|login|sign in/i;
const BROWSERS = /\s[-–—]\s(google chrome|microsoft edge|mozilla firefox|brave|opera)$/i;
// our own windows: the control panel and the overlay preview
const OURS = /control panel$|streaming mate|localhost:7777/i;

function scrub(t) {
  return String(t || '').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '').replace(/\(\d+\)\s*/g, '').replace(/\b\d{5,}\b/g, '')
    .replace(/\s+/g, ' ').trim().slice(0, 90);
}
function describe(title) {
  const t = scrub(title);
  if (!t || OURS.test(t)) return null;
  const priv = PRIVATE.test(t);
  const kind = priv ? 'private' : ENTERTAINMENT.test(t) ? 'entertainment' : GAMES.test(t) ? 'game' : CODE.test(t) ? 'coding'
    : STUDY.test(t) ? 'study' : CREATE.test(t) ? 'creating' : 'other';
  // for chat, mail and banking apps, never keep the title: it can hold names or messages
  const label = priv ? 'a private app (messages, mail or banking)' : t.replace(BROWSERS, '');
  return { label, kind };
}

const WATCH_PS = `
Add-Type -TypeDefinition @"
using System; using System.Text; using System.Runtime.InteropServices;
public static class MelviEyes {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LII i);
  [StructLayout(LayoutKind.Sequential)] public struct LII { public uint cb; public uint t; }
  public static string Get() {
    var sb = new StringBuilder(256); GetWindowText(GetForegroundWindow(), sb, 256);
    var li = new LII(); li.cb = (uint)Marshal.SizeOf(typeof(LII));
    long idle = GetLastInputInfo(ref li) ? (long)(uint)(Environment.TickCount - (int)li.t) / 1000 : 0;
    return sb.ToString().Replace("\\t", " ") + "\\t" + idle;
  }
}
"@
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
while ($true) { [Console]::Out.WriteLine([MelviEyes]::Get()); [Console]::Out.Flush(); Start-Sleep -Milliseconds 2000 }
`;

const SHOT_PS = (out, width) => `
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public static class MelviDpi { [DllImport("user32.dll")] public static extern IntPtr SetProcessDpiAwarenessContext(IntPtr v); }
"@
try { [MelviDpi]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null } catch {}
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$h = [int]($b.Height * ${width} / $b.Width)
$small = New-Object System.Drawing.Bitmap $bmp, ${width}, $h
$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$ep = New-Object System.Drawing.Imaging.EncoderParameters 1
$ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), 80L
$small.Save('${out.replace(/'/g, "''")}', $codec, $ep)
$g.Dispose(); $bmp.Dispose(); $small.Dispose()
`;

class Eyes {
  constructor(cfg, log, onChange) {
    this.cfg = cfg; this.log = log; this.onChange = onChange || (() => {});
    this.current = null;        // { label, kind, start }
    this.idle = 0;
    this.seen = null;           // { text, at, label }
    this.status = 'off';
    this.visionModel = null;
    this.looking = false;
  }

  start() {
    if (process.platform !== 'win32') { this.status = 'off (not Windows)'; return; }
    if (this.cfg.watchScreen === false) { this.status = 'off'; return; }
    this.status = 'window titles';
    this.watch();
  }

  watch() {
    if (this.proc) return;
    const encoded = Buffer.from(WATCH_PS, 'utf16le').toString('base64');
    this.proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], { windowsHide: true });
    let buf = '';
    this.proc.stdout.on('data', (d) => {
      buf += d.toString('utf8');
      let i; while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        const [title, idle] = line.split('\t');
        this.idle = +idle || 0;
        const d2 = this.idle > 300 ? { label: 'away from the PC', kind: 'away' } : describe(title);
        if (d2 && (!this.current || this.current.label !== d2.label)) { this.current = { ...d2, start: Date.now() }; this.onChange(); }
      }
    });
    this.proc.on('exit', () => { this.proc = null; if (this.cfg.watchScreen !== false) setTimeout(() => this.watch(), 5000); });
  }

  stop() { try { this.proc && this.proc.kill(); } catch {} this.proc = null; this.status = 'off'; }

  // A short text summary for Melvi's prompts.
  note() {
    if (this.cfg.watchScreen === false) return '';
    const lines = [];
    if (this.current) lines.push(`Active window: ${this.current.label} (${this.current.kind}), for ${Math.round((Date.now() - this.current.start) / 60000)} min.`);
    if (this.seen && Date.now() - this.seen.at < 3 * 60000) lines.push(`What you saw on his screen ${Math.round((Date.now() - this.seen.at) / 1000)} s ago: ${this.seen.text}`);
    return lines.join('\n');
  }

  async screenshot() {
    const out = path.join(os.tmpdir(), `melvi-look-${process.pid}.jpg`);
    const script = SHOT_PS(out, this.cfg.visionWidth || 1024);
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    await new Promise((resolve, reject) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true, timeout: 15000 }, (e) => (e ? reject(e) : resolve())));
    const b = fs.readFileSync(out);
    try { fs.unlinkSync(out); } catch {}
    return b.toString('base64');
  }

  // Find an Ollama model that can see images.
  async findVisionModel(base) {
    if (this.cfg.visionModel) return this.cfg.visionModel;
    if (this.visionModel !== null) return this.visionModel;
    try {
      const tags = await (await fetch(base + '/api/tags', { signal: AbortSignal.timeout(4000) })).json();
      const names = (tags.models || []).map(m => m.name);
      for (const name of names) {
        try {
          const info = await (await fetch(base + '/api/show', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: name }), signal: AbortSignal.timeout(5000) })).json();
          if ((info.capabilities || []).includes('vision')) { this.visionModel = name; return name; }
        } catch {}
      }
      this.visionModel = names.find(n => /llava|vision|moondream|minicpm-v|qwen2\.5vl|qwen2-vl|gemma3(?!:1b)|llama4|granite3\.2-vision/i.test(n)) || '';
      return this.visionModel;
    } catch { return ''; }
  }

  // Take a screenshot and have a vision model describe it. Returns the description or null.
  async look({ streamer, apiKey, ollamaUrl, claudeModel }) {
    if (this.cfg.watchScreen === false || process.platform !== 'win32' || this.looking) return null;
    if (!light.now.ai.gpu) { this.status = 'window titles (game mode)'; return null; }   // no picture model while a game needs the GPU
    if (this.cfg.vision === 'off') { this.status = 'window titles'; return null; }   // titles only, no screenshots, no extra model
    if (this.current && (this.current.kind === 'private' || this.current.kind === 'away')) return null;   // never look at private apps
    this.looking = true;
    try {
      const base = (ollamaUrl || 'http://127.0.0.1:11434').replace(/\/$/, '');
      const useClaude = this.cfg.vision === 'claude' && apiKey;
      const model = useClaude ? null : await this.findVisionModel(base);
      if (!useClaude && !model) { this.status = 'window titles (no vision model)'; return null; }
      const img = await this.screenshot();
      const prompt = `This is a screenshot of ${streamer}'s screen while he records or streams. Ignore any VTuber avatar, a whale overlay, chat boxes and stream overlays. ` +
        `In 2 to 3 short factual sentences, say which app or game is on screen and what is happening right now: for a game, the situation (health, enemies, objective, menus, map); for code or a website, the language or page, what he is working on, and any error message. Only describe what is visible.`;
      let text = '';
      if (useClaude) {
        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST', signal: AbortSignal.timeout(30000),
          headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
          body: JSON.stringify({ model: claudeModel || 'claude-haiku-5-5', max_tokens: 200, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: img } }, { type: 'text', text: prompt }] }] }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
        text = (data.content || []).filter(c => c.type === 'text').map(c => c.text).join(' ');
        this.status = 'screen (Claude)';
      } else {
        const res = await fetch(base + '/api/chat', {
          method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(60000),
          body: JSON.stringify({ model, stream: false, keep_alive: '30m', options: { temperature: 0.2, num_predict: 140 }, messages: [{ role: 'user', content: prompt, images: [img] }] }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        text = data.message?.content || '';
        this.status = `screen (${model})`;
      }
      text = text.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/\s+/g, ' ').trim().slice(0, 500);
      if (!text) return null;
      this.seen = { text, at: Date.now(), label: this.current?.label };
      this.log(`[eyes] ${text}`);
      return text;
    } catch (e) {
      this.log('[eyes] could not look at the screen: ' + (e.message || e));
      return null;
    } finally { this.looking = false; }
  }
}

module.exports = { Eyes };
