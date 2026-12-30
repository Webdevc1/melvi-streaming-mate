# Timeline: Melvi, the streaming mate

Times are IST. Only the final code survived, so the history below is from the build sessions and the repo starts at the current version.

| When | What changed |
|---|---|
| 19 Dec, evening | Built the **streaming mate** for OBS: a Node server on port 7777, a three.js overlay, a browser control panel, Twitch chat replies, hotkeys (Ctrl+Alt+1–6, 0), speech-to-text and reactions to your voice. The first pet was **Chomp**, a baby Megalodon. |
| 20 Dec, early morning | Chomp became **Livyatan**, the prehistoric killer sperm whale, named **Melvi**. Your 183 MB Tripo model was optimised to 5.8 MB and rigged in code (spine, hinged jaw, flippers). Added eyelids, blowhole spray, sonar, sleeping upright, breaching, chasing squid and a deeper voice. |
| 20 Dec, ~08:45 | Melvi circles Alcom every 30–60 seconds using two OBS layers (`?layer=back` and `?layer=front`), with guides in the panel. |
| 20 Dec, morning | Smoother swimming, self-talk with Ollama and Kokoro (sharing Alcom's voice code), a fix for getting stuck asleep, microphone fixes, and Kokoro moved to a low-priority worker. |
| 20 Dec, ~12:30 | Talks more often. `run.bat` opens the panel and preview by itself. |
| 20 Dec, 13:17 | Taskbar icon (white whale on purple with a red "live" dot). |
| 20 Dec, ~13:20–13:47 | Gives real advice based on what you're doing. Screenshot vision with Gemma came first, then it switched to window titles and the same Ollama model as Alcom, so the GPU isn't overloaded. |
| 20 Dec, 13:47 | State of the code when it went on GitHub. `(commit)` |
| 21 Dec, 06:24 | Put on GitHub with this timeline. `(commit)` |
| 24 Dec, 08:50-09:35 | **Light mode** for games and recording, decided by the keeper (`light.js`). In a game Melvi uses lines he wrote ahead (`lines.json`), so he keeps talking without the GPU. 30 frames a second while recording, and the preview window rests while OBS shows him. |
| 25 Dec, ~08:10 | Thinks with ServeLLM when Alcom does, so there is still only one model on the GPU. |
| 25 Dec, 08:38–08:54 | **Smarter.** He notices when you're stuck in a game and helps from 46 checked notes (`know`), without the graphics card. He remembers the session and the last 20 (`memory.json`), can talk back and forth, and catches himself when he makes up a button. EVE's own window is now recognised as a game. Tested on your three transcribed recordings and with a pretend mic, not yet live. |
| 25 Dec, ~12:30 | **Personality** (`soul.js`): moods, squid wages, a seven-chapter plot to take Alcom's job, memory of deaths and boasts, bets, running jokes, viewer ranks, and `clips.md` for Shorts. |
| 25 Dec, ~12:45 | The eight labels along the top of the panel are now **buttons**: restart, mic, overlay links, Twitch, Ollama and model, eyes, voice, and changeable hotkeys. Only Melvi's own pages can connect to the server. |
