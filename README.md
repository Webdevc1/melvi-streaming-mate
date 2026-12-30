# Streaming mate: Melvi the Livyatan (and Chomp)

**Now running: Melvi**, a young Livyatan, Alcom's prehistoric killer sperm whale. Chomp the cartoon shark is still in here too (see "Switching back to Chomp" at the end).

## Melvi quick setup

- OBS browser source: `http://localhost:7777/overlay`, **Width 900, Height 420** (a whale needs a wide box).
- Bigger or smaller: add `?size=1.3` (or `0.8`) to the address. Change the size in Properties, never by stretching the box, which blurs it.
- Say **"Melvi"** to talk to it. If speech-to-text hears it differently, add that spelling to `cohost.wakeWords` in `config.json`.

What Melvi does on its own:
- swims with up-and-down fluke beats like a real whale, drifts around the box, paddles its flippers, blinks
- surfaces to **blow a spray** from its blowhole now and then (forward and to the left, like real sperm whales)
- yawns, rolls onto its side, looks around, slaps its tail, and **chases and eats a squid**
- sends out **sonar rings and clicks** while it's thinking of a reply
- **sleeps vertically, head up**, like real sperm whales do, when you've been quiet a while
- jaw moves with its voice; eyes glow cyan when it's excited; eyebrows rise or frown

The hotkeys work the same: Ctrl+Alt+3 (hype) makes it **breach** out of the top of the box, Ctrl+Alt+4 makes it lunge and snap its jaws, Ctrl+Alt+5 gives you a smug side-eye before it roasts you.

### The buttons along the top of the panel

| Button | Click it to |
|---|---|
| **Server** | Restart Melvi. He keeps his memory. |
| **Mic** | Turn listening on or off. |
| **Overlay** | Copy the OBS links, open the preview, or refresh every overlay (OBS too). |
| **Twitch** | Type your channel and connect. No login needed. |
| **Brain** | Start Ollama, choose the model, or make him say something. |
| **Eyes** | Choose what he sees: nothing, window titles, or your screen. |
| **Voice** | Pick the engine, voice, speed and effect, and hear it. |
| **Hotkeys** | Change any key combination, or pause them all. |

Everything you choose is saved in `config.json`, except pausing the hotkeys.

### Circling Alcom (front and back layers)

To swim *behind* Alcom and back out in front, Melvi uses two browser sources that cover the whole canvas:

1. Add a Browser source **Melvi (behind)**: `http://localhost:7777/overlay?layer=back`, **1920 × 1080** (your canvas size). Drag it in the source list so it sits **below** Alcom's Warudo capture.
2. Add a second Browser source **Melvi (front)**: `http://localhost:7777/overlay?layer=front`, same size, **above** Alcom. Tick *Control audio via OBS* on this one only. The back layer is silent.
3. Remove the old 900×420 Melvi source, or Melvi will show up twice.
4. In the control panel, under **Circling Alcom**, tick *Show guides*. Move the sliders until the gold ring sits around Alcom and the blue dot is where Melvi should wait. Then untick the guides. The positions are saved.

Melvi circles every 30–60 seconds after the last lap (change `orbit.everySeconds` in `config.json`). Use **Circle him now** or **Ctrl+Alt+7** for an extra lap, or untick the box to stop the automatic laps. It skips laps while asleep or hidden.

### Melvi talks on its own (like the Alcom desktop mate)

- **Brain:** Melvi uses **Ollama** on your PC, the same free setup as the desktop mate. If Ollama isn't running, it uses Claude (if `api-key.txt` has a key), and otherwise its built-in lines. The panel's **Brain** chip shows which one it's using.
- **Voice:** Melvi borrows the desktop mate's **Kokoro** voice (from `..\alcom-mate`), voice `am_fenrir`, with a deep-sea effect. If Kokoro can't load, it falls back to the Edge voice, then to whale babble. Change `voice.kokoroVoice` to any voice the desktop mate lists (for example `bm_lewis` or `am_onyx`), and `voice.effect` to `none`, `deep` or `abyss`.
- **Talking on its own:** every 60–120 s of quiet, Melvi says something unprompted about the game, chat, Alcom, the deep, its teeth... Turn it off in the panel. It also sometimes comments when it eats a squid, wakes up, yawns, blows or circles Alcom.

### Melvi's personality (`soul.js`)

Melvi is a co-host, not a pet, and he wants two things: his **wages in squid**, and **your job**.

| What | How it works |
|---|---|
| **Moods** | Hunger, pride, affection, annoyance, boredom and hype rise and fall. They change how he talks: sulking, smug, starving, bored, hyped, soft or deadpan. |
| **Wages** | You owe him 6 squid per hour. Unpaid squid grows 10% between streams. Say *"Melvi, here's five squid"* or press **Pay all squid**. |
| **The takeover** | A seven-chapter plot to become warden. It moves at most one chapter per stream. |
| **Grudges** | He counts deaths and wins per game, and remembers when you say things like "this is easy" or "one more try". Die within 15 minutes and he quotes you. |
| **Bets** | He bets squid that you'll die within a few minutes. The bet settles itself. |
| **Running jokes** | If you or chat laugh within 15 seconds of a line, he remembers it and does a new twist later. |
| **Viewers** | He knows who is new and who came back, and ranks them from plankton to pod family. |
| **Knowing when to stop** | *"Melvi, shut up"* silences him for 5 minutes, or until you say his name. If you sound really fed up, he drops the jokes for 10 minutes. |

- He hears you die from what you **say** ("I died", "I carted"). If you die silently, press **Ctrl+Alt+8** (died) or **Ctrl+Alt+9** (won), or use the panel buttons.
- Every choice is made in code, and the shared Ollama model only words the line. If it invents a number or repeats itself, a ready-made line is used. In game mode, when the model rests, ready-made lines keep the personality going.
- His memory is in `soul.json` and good moments are listed in `clips.md`. Both stay on this PC. For viewers he stores names, dates and visit counts, never their messages.
- Optional settings in `config.json`: `"soul": { "adviceShare": 0.3, "spice": "normal", "squidPerHour": 6, "quietMinutes": 5, "rememberViewers": true, "enabled": true }`

### Melvi helps when you're stuck

He listens to what you say while you play. When you sound stuck ("where is my ship?", "why is it not firing?") and he has a note that fits, he waits three seconds, and tells you if you haven't found it yourself. This needs no AI model, so it works in the middle of a game.

- **His notes** are in the `know` folder: EVE Online, Monster Hunter Wilds and Battle Cats. 46 notes, each with the web page it came from. They cover buttons and how things work, never the story, because you play blind.
- **Add your own** in Notepad. `know\HOW-THIS-WORKS.txt` explains it. Restart Melvi after.
- **Which game** he takes from the window title, then *Now playing* in the panel, then the keeper.
- He doesn't repeat the same note within four minutes, and stays quiet when you explain something to your viewers.
- Ask him directly too: "Melvi, how do I warp?" If a note fits, he uses it. If not, the model answers, and during a game he says he doesn't know.
- Turn it off with *Chime in on its own* in the panel. `"helpAfterSeconds": 3` in `config.json` changes how long he waits.

### Melvi remembers

- **This session:** every few minutes he sums up what you said in one sentence, so he still knows what happened half an hour ago.
- **Earlier sessions:** the last 20, with the game, what you got stuck on and how it ended. He mentions it once when you come back to a game. Ask "Melvi, what did we do last time?"
- It's all in `memory.json` on this PC, and not on GitHub. Delete the file and he forgets. `"memory": false` in `config.json` turns it off.
- **Talking back and forth:** after he answers, you have nine seconds to go on without saying his name.
- **He reads his own line before he says it.** If he repeats himself, or names a button or number that isn't in his notes, he tries again. If that fails too, he says he's not sure.

Check him with `node test\fresh.js` (does he pick the right note?), `node test\live.js` (a whole pretend session) and `node test\replay.js "..\video-transcriber\output\<video>" "EVE Online"` (plays one of your recordings back to him).

### Melvi watches your screen and gives advice

Like Alcom's desktop mate, Melvi knows which window you're in. It also takes a quick look at your screen now and then (at most every 40 s, just before it gives advice) and asks a vision model what's happening. About 30% of what it says on its own is advice (the rest is his personality, above): a tip for the fight you're in, the next step for the error on screen, or a streaming nudge. If you go quiet for a minute while recording, it suggests what to talk about. If chat asks something and you don't answer, it reminds you.

- **Default: same brain as Alcom, window titles only.** Melvi uses the exact Ollama model the Alcom desktop mate uses (it reads Alcom's settings), so only one model is ever loaded on your GPU. `"vision": "off"` in `config.json` means no screenshots and no extra model: it gives advice from your window title, what you say and chat, just like Alcom.
- **Optional, heavier:** set `"vision": "auto"`, and to let it actually see the screen that can see *and* talk: open a terminal and run `ollama pull gemma3:4b`. Melvi finds it by itself and uses it for both, so only one model sits on your GPU. Without a vision model, Melvi only knows your window titles.
- **Privacy:** screenshots go only to Ollama on your PC. Melvi never looks while WhatsApp, Discord, mail, banking or password apps are in front. To use Claude's vision instead (sent to Anthropic, needs a key), set `"vision": "claude"` in `config.json`.
- **Turn it off** with *Watch my screen* in the panel. The **Eyes** chip shows what it's using. The activity feed shows what it saw each time.
- Some games in exclusive full-screen mode capture as a black screen. Use borderless/windowed mode if Melvi says it can't see anything.
- How much is advice: `soul.adviceShare` (0.3 = 30%). With the personality off, `selfTalk.adviceShare` is used instead.

### If you can't hear Melvi in OBS

With **Control audio via OBS** ticked, the sound goes to your stream and recording, *not* to your speakers. To hear it yourself too: in OBS's audio mixer, click ⋮ (or the gear) and choose **Advanced Audio Properties**. Find the **Melvi (front)** row and set **Audio Monitoring** to **Monitor and Output**. Only the front layer makes sound.

### If you can't see Melvi in OBS

The panel lists every connected overlay under **Behaviour**, with its layer, fps and any error. Use that first:
- **"No overlay connected":** the browser source address is wrong, or `run.bat` isn't open. Right-click the source, choose **Refresh**.
- **"no 3D":** OBS Settings, Advanced, tick **Browser Source Hardware Acceleration**, then restart OBS.
- **Low fps or jerky motion:** in each Melvi source's Properties, tick **Use custom frame rate** and set **60**.
- **Connected and loaded, but still invisible:** the *back* layer must be **below** Alcom and the *front* layer **above** him in the Sources list. Both must be 1920×1080, not cropped or scaled down to nothing. Also check Melvi isn't hidden (Ctrl+Alt+0) or asleep.

**New model from Tripo** (retextured or rigged): save it as `assets\livyatan-realistic.glb` (replace the old one) and restart. A rigged model from Tripo's Aquatic rig is picked up automatically; Melvi adds its own jaw bone.

---

# Chomp, the original baby Megalodon

A little shark that lives in the corner of your stream. It:

- **talks back** when you say its name, and now and then chimes in by itself (Claude writes the line, a neural voice says it)
- **reads Twitch chat**, answers some messages, and thanks subs, gifted subs, bits and raids
- **reacts to your voice**: hyped when you shout, falls asleep (with Zzz) when you go quiet, startles awake when you're back
- **hotkey reactions** that work while a game is focused

It works in plain recordings too, with no chat. Voice reactions and talking to it work the same.

The shark you see now is a placeholder built in code. Drop your Tripo model in later (see the end).

---

## 1. Start it

Double-click **`run.bat`**. A black window opens (keep it open), then the control panel opens in Edge.

Want to see it before going live? **`test-mode.bat`** fakes chat messages and a sub so you can watch it react.

## 2. Add it to OBS

1. In OBS, add a source: **Browser**.
2. URL: `http://localhost:7777/overlay`
3. Width **600**, height **600**. Resize and move it to a corner on top of everything.
4. Tick **Control audio via OBS**, otherwise its voice won't be in your stream or recording.
5. Optional: `http://localhost:7777/overlay?side=right` (or `left`) pushes it to one side of the box.

## 3. In the control panel

- Click **Start listening** once and allow the mic. Keep the panel open behind your game; minimised is fine.
- Drag **Shout level** so the gold line sits a bit above your normal talking.
- Type what you're doing in **Now playing** if the window title doesn't say it.
- **Say it** makes it say your exact line. **Ask** (or Shift+Enter) sends your line to Claude as if you'd said it out loud.

Speech-to-text needs internet and works in Edge or Chrome, not inside OBS. That's why the panel opens in Edge.

## 4. Give it a brain (Claude API key)

Without a key, it uses a small set of built-in lines. With a key, every reply is fresh.

1. Make a key at https://console.anthropic.com (API usage is billed separately from your Claude subscription).
2. Paste the key into **`api-key.txt`** (just the key, nothing else) and restart `run.bat`.

It uses `claude-haiku-5-5`, the fast, cheap model, and replies are capped at about 25 words. You can change `"model"` in `config.json`.

## 5. Connect Twitch chat

In `config.json`, set `"twitchChannel": "yourchannelname"` and restart. Reading chat needs no login.

Follows aren't included, because Twitch only sends those through a logged-in API. Subs, resubs, gifted subs, bits and raids all work.

## Hotkeys (work while gaming)

| Keys | Reaction |
|---|---|
| Ctrl+Alt+1 | Laugh |
| Ctrl+Alt+2 | Gasp |
| Ctrl+Alt+3 | Hype (barrel roll and bubbles) |
| Ctrl+Alt+4 | Chomp! (lunges at the camera and bites) |
| Ctrl+Alt+5 | Roast me (Claude roasts what you said recently) |
| Ctrl+Alt+6 | Sleep / wake |
| Ctrl+Alt+0 | Hide / show (dives out of frame) |

These don't clash with Alcom's Warudo keys (Alt+5, Alt+6). Change them in `config.json` under `"hotkeys"`.

**Stream Deck or other tools:** open a URL like `http://localhost:7777/api/react/hype` or `http://localhost:7777/api/say?text=hello`.

## Settings in `config.json`

| Setting | What it does |
|---|---|
| `petName` | Its name, and the word it answers to |
| `cohost.wakeWords` | Extra names it answers to. Add whatever speech-to-text mishears it as |
| `cohost.chimeInChance` | How often it comments without being asked (0.12 = 12% of your sentences, max once a minute) |
| `chat.replyChance` | How often it answers chat (0.35 = 35%, max once every 20 s). It always answers when named |
| `voice.name` | The Edge neural voice. `en-US-AnaNeural` is a child voice. Try `en-IN-NeerjaNeural` or `en-US-AriaNeural` |
| `voice.mode` | `"blub"` switches to cute Animal Crossing-style babble instead of a real voice |
| `mic.sleepAfterSeconds` | How long you can stay quiet before it dozes off |
| `blockedWords` | It ignores chat messages with these words and never says them |

## Swapping in your Tripo pet

1. Make the model in Tripo with the prompt in `TRIPO-PROMPT.md`, and export a **GLB**.
2. Save it as **`assets\pet.glb`** and restart.
3. If it faces the wrong way, add `?yaw=1.2` (any number, in radians) to the OBS URL.

The overlay still does the bobbing, spins, lunges, bubbles and Zzz for the model. If the model has an animation named *idle* or *swim*, that plays too. It can't open its mouth unless you rig a jaw, so instead it squashes and stretches while talking.

## If something's off

- **No voice in OBS:** tick *Control audio via OBS* on the browser source, and check its volume in the audio mixer.
- **Panel says "Voice blub (no neural)":** the neural voice needs internet. It falls back to babble and tries again after 5 minutes.
- **It doesn't hear its name:** check the *Heard:* line in the panel, and add the misheard spelling to `wakeWords`.
- **"Port 7777 is busy":** it's already running in another window.

## Switching back to Chomp

In `config.json`, set `"creature": "shark"`, `"petName": "Chomp"`, a higher voice such as `"en-US-AnaNeural"` with `"pitch": "+8%"`, and wake words `["chomp", "chompy"]`. Restart.
