# Voice Chess

**▶ Live demo: [speech-chess-audi.vercel.app](https://speech-chess-audi.vercel.app/)** · model: [Hugging Face](https://huggingface.co/AudiJRahardja/voice-chess-whisper-base)

Play chess against Stockfish by speaking your moves — "knight f3", "e2 to e4", "bishop takes pawn", "castle kingside". Everything runs in the browser: no server, no API keys, no paid services.

**v2 recognises speech with its own models, on your device:** a Whisper-base fine-tuned on chess commands, and a 21k-parameter wake-word detector trained from scratch ([`ml/`](ml/README.md)). On real speech the shipped in-browser model understands **96.0%** of commands, against **88.7%** for the browser's built-in (Google) recogniser it replaces — and no audio leaves the device. See [Speech models (v2)](#speech-models-v2).

> **Status:** v2. Speak your moves with a button or hands-free ("make move"); every spoken move is read back and only played after you say **yes**. Ask about the position by voice, hear Stockfish's moves, and play entirely from the keyboard or a screen reader. [v1.0.0](https://github.com/AudiJRahardja/voice-chess/releases/tag/v1.0.0) is the same app on the Web Speech API.

| Phase | Feature | Status |
| --- | --- | --- |
| 1 | Playable board vs. Stockfish (drag / click) | ✅ |
| 2 | Typed "transcript" input + parser/matcher unit tests | ✅ |
| 3 | Web Speech API microphone input | ✅ |
| 4 | Spoken + on-screen confirmation before a move is played | ✅ |
| 5 | Screen-reader announcements, keyboard fallback, spoken queries | ✅ |
| 6 | Polish: promotion picker, keyboard-navigable board, player bars, light theme, mobile layout (hands-free mode, move sounds and "didn't catch that" feedback landed early, with Phase 4) | ✅ |
| v2 | Own speech models: data pipeline, fine-tuned Whisper, wake word, evaluation, in-browser inference | ✅ |

## Getting started

Requires [Node.js](https://nodejs.org/) 20 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # voice core, conversation rules, speech adapter, sounds
npm run accuracy   # transcript accuracy benchmark
npm run build      # static site in dist/
```

**The on-device speech model** (~100 MB) isn't in git. Either build it (see [`ml/README.md`](ml/README.md) — data, training, then `python -m voicechess.export_web`), which writes `public/models/`, or point the app at a published copy with `VITE_MODEL_REPO=<hugging-face-repo>`. Without it, the app falls back to the browser's recogniser.

`npm run dev` and `npm run build` first copy the Stockfish engine out of `node_modules/stockfish` into `public/stockfish/` (see `scripts/copy-engine.js`), because the engine has to be loaded as a Web Worker from a URL rather than bundled.

**Microphone access needs a secure context.** `http://localhost` counts as secure, so local development works as is. To test on a phone or another machine on your network you need HTTPS — for example `npx vite --host` behind a tunnel, or a dev certificate via [`@vitejs/plugin-basic-ssl`](https://github.com/vitejs/vite-plugin-basic-ssl). Deployed on Vercel it's HTTPS automatically.

## Playing by voice

**Push to talk** (default): click **Speak a move** and say it — *"knight f3"*. The app reads it back (*"Knight g1 to f3, correct?"*), draws it as an arrow on the board, and listens for your answer by itself:

- **"yes"** (or *yeah, correct, okay, play it*) → the move is played.
- **"no"** (or *nope, cancel, wrong*) → nothing is played; say the move again.
- **"no, knight d2"** → a correction in one breath; the new move is read back instead.

**Hands-free**: tick **Hands-free** and the microphone stays on. Say **"make move"** (or **"hey chess"**, which reads better before a question) — a short chime means it's listening — then your move or question. Or say it all at once: *"make move, knight f3"*, *"hey chess, where's my queen?"*. Answers to the app's questions ("yes", "no", "the one on b1") need no wake phrase, and after a mistake or a "no" you can retry for 10 seconds without repeating it. Everything else said near the microphone is ignored.

**Nothing spoken is ever played without a yes.** Typed moves are exact, so they play at once — unless the matcher had to guess (a fuzzy match), in which case you're asked too; you can type "yes" or "no". Clicking a board square or one of the "which one?" buttons plays immediately.

While the app is speaking, the microphone is paused, so it never hears — and acts on — its own voice.

**Sounds**: every move makes a synthesised wooden knock (captures, castling, checks, promotions and the end of the game each sound different; the opponent's moves are a touch lower). Stockfish's moves, check and the result are read aloud (*"Stockfish played knight g8 to f6. Check."*). Move sounds, spoken questions and read-out moves can each be switched off under **Settings → Sound**. Settings are remembered in this browser.

### Asking about the game

Speak or type these at any time — even in the middle of a yes/no question, which stays open:

| Ask | Answer (example) |
| --- | --- |
| *where is my queen* · *where are your knights* · *where's the black king* | "Your queen is on d1." |
| *what's on e4* | "Stockfish's pawn is on e4." / "e4 is empty." |
| *where can my knight go* · *where can the piece on e2 go* | "Knight b1 can go to a3 or c3. Knight g1 can go to f3 or h3." |
| *what did you play* · *what was the last move* | "Stockfish's last move was knight g8 to f6." |
| *whose turn is it* · *am I in check* | "It's your turn, and you're in check." |
| *material* · *who's winning* | "You have 39 points of material, Stockfish has 36. You're ahead by 3 points." |
| *describe the board* | Every piece, grouped by side and type. |
| *repeat* · *say that again* | The last thing the app said. |
| *help* | What you can say. |
| *take back* · *new game* | Asks "Take back your last move?" / "Start a new game?" — then yes or no. |

Questions are recognised before moves, so *"what's on e4"* is never mistaken for the move e4.

### Keyboard and screen readers

Everything works without a mouse. There are two ways to move:

- **On the board.** Tab to the board (right after the game options), then use the **arrow keys** to move an orange cursor — "up" is always towards Stockfish, whichever colour you play. **Home / End** jump to the ends of the rank, **Page Up / Page Down** to the ends of the file. **Enter** or **Space** picks up the piece under the cursor and puts it down; **Escape** lets go. Each step is announced (*"e4, empty, you can move here"*, *"Knight g1 selected. It can go to f3 or h3."*).
- **In the move box.** It accepts moves, questions and yes/no answers.

When a pawn reaches the last rank — by keyboard, click or drag — a picker asks which piece to promote to. The queen is focused first, so Enter takes it; **Q / R / B / N** choose directly and **Escape** cancels.

These single-key shortcuts work whenever you're not typing in the move box:

| Key | Action |
| --- | --- |
| **M** or **Space** | Speak a move (in hands-free mode: start listening, like saying "make move") |
| **T** or **/** | Jump to the move box |
| **Y** / **N** | Answer the yes/no question on screen |
| **Escape** | Cancel the question, stop listening, stop talking (works everywhere) |
| **L** | Hear the last move |
| **R** | Repeat the last message |
| **B** | Hear where all the pieces are |

For screen readers:

- Replies to what you say or type are in a polite live region; Stockfish's moves, check and the result are announced in another.
- The drawn board is hidden from screen readers — its squares carry no useful text — and replaced by a text list of every piece, updated after each move ("Your pieces: king e1; queen d1; …"). The board is a single Tab stop (an ARIA "application"): the drag library's 32 unlabelled pieces are taken out of the Tab order, and a live region says what's under the cursor.
- Screen readers use single letters for navigation in browse mode, so the shortcuts above need focus/forms mode. The move box always works: type *"where is my queen"*, *"yes"*, *"take back"*.
- If you use a screen reader, you may want to turn off **Speak questions aloud** and **Read Stockfish's moves aloud**, since your screen reader already reads them.
- The page was checked with [axe-core](https://github.com/dequelabs/axe-core) (no violations) and driven end to end with a scripted microphone in headless Edge; it has not yet been tested with NVDA, JAWS or VoiceOver by a real screen-reader user.

### Why a wake phrase, and its limits

Always-on listening helps players who can't easily click a button, but it also hears conversation. A wake phrase plus the mandatory yes/no means stray speech can never play a move — the worst case is an unwanted question. "Make move" was chosen because both words are common (recognisers transcribe them reliably) but rarely said together by accident.

**With the on-device engine (the default),** a small wake-word model listens for the phrase in the audio itself, and only what's said after it — or an answer the app is waiting for — is ever transcribed. Everything else is dropped unheard, and nothing leaves the device.

**With the browser engine (v1),** the browser's recogniser transcribes everything and the app looks for the phrase in the text. In **Chrome that means audio is streamed to Google for as long as hands-free is on**, and it needs an internet connection. Browsers also end recognition sessions every minute or so; the app restarts them automatically, so there can be a split-second gap. If the microphone is blocked or the connection drops repeatedly, hands-free switches itself off and says why.

### Deploying to Vercel

Import the repository in Vercel; the Vite preset works unchanged (build command `npm run build`, output directory `dist`). `vercel.json` adds the cross-origin isolation headers the on-device model needs for multi-threaded WebAssembly. Since the model isn't in git, set `VITE_MODEL_REPO` to a Hugging Face repo holding the exported files (or the app uses the browser's recogniser).

## Architecture

```
            ┌────────────────────── voice core (pure JS, no DOM) ──────────────────────┐
 transcript │  parser.js            matcher.js                  interpret.js          │  result
 ──────────►│  words → candidate ─► candidate × legal moves ─►  + follow-up answers ──┼──────────►  UI
 (typed or  │  "night to f three"   → Nf3 / ambiguous /         to "which one?"       │  (matched /
  spoken)   │  → {piece:n, to:f3}     illegal                                         │   ambiguous /
            └──────────────────────────────────────────────────────────────────────────┘   illegal)
```

| Module | Responsibility |
| --- | --- |
| `src/voice/parser.js` | Raw transcript → **candidate move**: whatever the speaker said about the piece, origin, destination, capture, promotion or castling. Knows nothing about the board. |
| `src/voice/matcher.js` | Candidate + current position → **the one legal move meant**, a **disambiguation request**, or **illegal**. |
| `src/voice/interpret.js` | The single entry point: transcript in, decision out. Also resolves answers to "which one did you mean?", and picks the best of the recogniser's alternative transcripts. |
| `src/voice/conversation.js` | The rules of the spoken back-and-forth, as a pure function: what was heard + what the app is waiting for (a yes/no, a "which one?") → play, ask, cancel, or ignore. Enforces "nothing spoken plays without a yes" and the hands-free wake phrase. |
| `src/voice/replies.js` | Recognises "yes" / "no" (and "no, <correction>") and the wake phrase. |
| `src/voice/queries.js` | Questions and game commands that aren't moves ("where is my queen?", "take back"): recognises them and answers from the position. Reuses the move parser for pieces and squares, so homophones work here too. |
| `src/voice/prompts.js` | What the app shows and says for each outcome, and the announcement after each move. |
| `src/voice/recognizers.js` | The two speech engines behind one interface — on-device (v2, default where it can run) and the Web Speech API (v1) — and the fallback between them. |
| `src/voice/ondevice/` | The v2 engine: 16 kHz AudioWorklet capture, an energy endpointer (start/end of speech), and a worker running the fine-tuned Whisper (transformers.js, 8-bit ONNX) and the wake-word model (onnxruntime-web). |
| `src/voice/speechRecognition.js` | Thin adapter over the Web Speech API: one utterance (push to talk) or continuous listening with automatic restarts and pause/resume (hands-free). Returns up to 5 alternative transcripts; maps error codes to plain-English messages. |
| `src/voice/speechOutput.js` | Speaks prompts with the browser's speech synthesis. |
| `src/audio/sounds.js` | Move sounds and cues, synthesised with the Web Audio API — no audio files. |
| `src/game/useVoiceControl.js` | The microphone, the speaker and the turn-taking between them: push-to-talk vs hands-free, pausing the mic while speaking, re-listening for answers. |
| `src/game/useSettings.js` | Player preferences (sounds, spoken prompts, read-out moves, hands-free), remembered in localStorage. |
| `src/game/useKeyboardShortcuts.js` | Single-key shortcuts for mouse-free play. |
| `src/game/boardCursor.js` | The board's keyboard cursor: arrow-key movement (relative to the player's side) and what's announced for each square. |
| `src/game/material.js` | Piece values, material count and captured pieces, for the player bars and "who's winning". |
| `src/game/useChessGame.js` | chess.js game state and the player/engine turn loop. The engine waits at least 600 ms before replying so each move animates and is heard on its own. |
| `src/game/useMoveCommands.js` | Glue between the transcript sources (typed, spoken, buttons) and the game; holds the pending question. |
| `src/engine/stockfishEngine.js` | Promise-based UCI wrapper around Stockfish in a Web Worker. |

### Why parser, matcher and voice engine are separate

- **Testable without a microphone.** Speech recognition is non-deterministic and needs a person talking. Everything after the transcript is a pure function of `(string, position)`, so it's covered by fast unit tests and a benchmark that run in Node.
- **The matcher closes the world.** Free-form language understanding is hard; picking the best of ~30 legal moves is not. The parser only has to extract *hints*, and the matcher checks them against every legal move. The result is always a real legal move — never a hallucinated one — and ambiguity is detected, not guessed through.
- **Swappable input.** The typed box and the microphone produce the same thing: a string. Later inputs (switch access, eye tracking, a different recogniser) plug in at the same point.
- **UI never parses.** Components receive `matched / ambiguous / illegal / unrecognized` and render it; they never touch the language logic.

### How matching works

1. **Parse.** Homophones are resolved by context rather than a blind lookup table: "to" is the digit 2 only straight after a file letter, so *"e to e four"* is e2–e4 while *"knight to f3"* keeps "to" as a preposition. Words like "a", "see" or "for" only count as coordinates when the neighbouring word makes that plausible, and very common words ("the", "have", "eat", "half") only when an unmistakable number follows — *"the four"* is d4, but *"have to"* and *"the two knights"* stay English. Recognisers that glue a square into one word (*"before"* → be+fore → b4, *"done"* → d1) are handled by splitting unknown words.
2. **Exact match.** Every legal move is compared with every detail the speaker gave. One match → done. Several → chess conventions break the tie the way a human would (a bare *"f3"* is a pawn move, as in algebraic notation; promotion defaults to a queen). Still several → ask *"Which move did you mean: Knight b1 to d2, or Knight f3 to d2?"* and accept answers like *"b1"*, *"the one on f3"* or *"second"*.
3. **Fuzzy match.** If nothing matches exactly, a move that contradicts the speaker on exactly **one square coordinate** is accepted — only if it's the unique best (*"knight c4"* from the start → Nc3). Piece names are never forgiven: recognisers rarely confuse them, so *"bishop c4"* with no bishop able to go there is reported as illegal rather than turned into a pawn move. Fuzzy matches always go through confirmation, even when typed.
4. **Otherwise** the command is reported as illegal or not understood, and the user is asked to try again — never silently ignored.

**Spoken input uses every guess the recogniser makes.** The browser returns up to five alternative transcripts per utterance. Each is interpreted, and the best outcome wins: an exact match from any alternative, then a "which one?" question, then a fuzzy match. So a top guess of *"Knight at 3"* is rescued by the runner-up *"knight f3"*. If none of them work, the error quotes the top guess, because that's most likely what was said. Like every spoken move, the result is read back for a yes/no before it's played.

## Accuracy

Two different measurements:

**Typed transcript benchmark** (`npm run accuracy`, fixture in `src/voice/accuracy/phrasings.js`): 84 transcripts written to resemble what a speech recogniser returns — algebraic notation, spoken coordinates, captures, castling, sound-alikes, ambiguous and illegal requests.

> Tested against **84** phrasings, **84 (100%)** resolved to the intended outcome; 2 of those were recovered by fuzzy matching. The last four misses (*"eat four"*, *"the four"*, *"have three"*, *"half three"*) were fixed in Phase 6. The fixture was written alongside the parser, so 100% here says little about real speech — see below.

**Real speech:** see [Speech models (v2)](#speech-models-v2) — 150 recorded commands, scored by what the app actually does with each one.

## Speech models (v2)

v1 handed the audio to the browser's recogniser — in Chrome, Google's servers. v2 replaces it with models trained for this app, running in the browser. The full pipeline is in [`ml/`](ml/README.md); here's what it does and how well it works.

### Data — there is no public dataset of spoken chess commands

- **Text:** a generator plays random legal games and phrases moves, questions, yes/no answers, corrections and wake phrases the way players say them (`ml/text/commands.js`). Every label is checked by the app's own parser and matcher, so the model can't be taught a phrase the app would misread.
- **Synthetic speech:** 40,000 clips from [Piper](https://github.com/rhasspy/piper)'s 904-speaker LibriTTS-R voice, with varied rate and prosody, split **by speaker** into train/val/test. Three other Piper voices are never trained on — the "unseen voice" sets.
- **Real speech where it overlaps:** slices of [LibriSpeech](https://www.openslr.org/12) (ordinary English, so Whisper doesn't forget it), [Speech Commands](https://arxiv.org/abs/1804.03209) (real "yes", "no", "one"…"eight") and CMU AN4 (real spelled letters and digits).
- **Augmentation:** real and simulated room echo and noise ([OpenSLR 28](https://www.openslr.org/28/)), cheap-microphone band-limiting, gain.
- **Real test set:** 150 commands recorded with `npm run record` (a fixed script, a quarter of the moves phrased freely), with Chrome's Web Speech transcript captured on the same audio as the v1 baseline.

### Models

| | Recogniser | Wake word |
| --- | --- | --- |
| Model | Whisper-base (74M), fine-tuned | depthwise-separable CNN, **21k parameters, trained from scratch** |
| Training | 4,000 steps, fp16, RTX 2060 (~45 min) | 3,000 steps (~13 min) |
| In the browser | 8-bit ONNX, 98 MB, transformers.js (WASM) | ONNX, 0.7 MB; log-mel computed inside the network |

### Results

Scored by **what the app does** with each transcript — the commands go through the same `respond()` the app uses — not only word error rate. *Wrong move* = the app proposed a different legal move (the yes/no confirmation is the backstop).

**Real speech (150 commands, one speaker):**

| System | Commands understood | Wrong move | WER |
| --- | --- | --- | --- |
| Chrome Web Speech API (v1) | 88.7% | 0.7% | 26.2% |
| Whisper-tiny, stock | 76.7% | 0.7% | 31.4% |
| Whisper-base, stock | 81.3% | 2.0% | 20.4% |
| Whisper-small (3× larger), stock | 90.7% | 1.3% | 15.0% |
| Fine-tuned Whisper-base, round 1 | 96.0% | 2.0% | 5.8% |
| Fine-tuned Whisper-base, round 2 (full precision, 5-best) | **97.3%** | 1.3% | 4.2% |
| **Shipped: round 2, 8-bit, in-browser (greedy)** | **96.0%** | 1.3% | 5.4% |

Round 1 vs Chrome on the same clips: 13 commands right that Chrome got wrong, 2 the other way — exact McNemar *p* = 0.007. One speaker and 150 clips means roughly ±3 points; more voices would firm it up.

**Held-out voices** (synthetic, never trained on) — commands understood:

| System | held-out speakers | unseen voices (3) | "tree" set |
| --- | --- | --- | --- |
| Whisper-base, stock | 71.4% | 80.8 – 87.4% | — |
| Shipped model | 99.3% | 99.0 – 99.7% | 99.7% |

Ordinary English (LibriSpeech dev) stays at 7.5% WER after fine-tuning (stock Whisper-base: 8.2%) — the model specialised without forgetting.

### Error analysis → targeted data

Every error round 1 made on real speech involved **rank 3** — the speaker says "three" closer to *"tree"* (Chrome heard "tree" too), and every synthetic voice says a clear "th". Round 2 added 8,000 rank-3 commands voiced with "tree"/"tri" (`ml/text/accent.mjs`): on held-out voices saying "tree", accuracy went **92.3% → 99.2%**; 4 of the 5 real rank-3 errors were fixed, with no regression elsewhere. (Two other real clips flipped the wrong way, so the net gain on the real set — +2 — is within noise; the held-out "tree" set is the evidence.)

### Wake word

At the shipped threshold (0.8): misses ~1% of wake phrases from held-out speakers and ~15% from unseen voices (7 of the speaker's 8 recordings caught), with ~2 false triggers per hour of LibriSpeech. A false trigger only makes the app listen — nothing plays without a yes — but it's the weakest model here: its test sets are small, and more real recordings would help most.

### In the browser

The 8-bit model loads in ~5–8 s from a local server (first visit; cached afterwards) and recognises a command in about 1–1.5 s on a laptop CPU, using several WebAssembly threads (the page is cross-origin isolated). Verified end to end in headless Edge with a fake microphone: push-to-talk *"knight to f three"* → *"Play Knight g1 to f3?"*, hands-free *"make move … e two to e four"* → *"Play Pawn e2 to e4?"*, and speech without the wake phrase is ignored.

## Known limitations

- **The on-device model is a ~100 MB first download** (cached afterwards), and recognition takes about a second per command on a laptop CPU. The browser engine is faster to start but sends audio to Google (in Chrome) and needs a connection.
- **The real-speech test set is one speaker.** 150 recorded commands from one voice, so the 97.3% is an estimate for that speaker (±~3 points), not a guarantee for every accent. Held-out synthetic voices back it up, but more real speakers would make it stronger.
- **No beam search in the browser.** transformers.js decodes greedily, so the on-device engine gives the matcher one guess per command instead of up to five.
- **Browser engine support.** The Web Speech API is solid in **Chrome and Edge**; Firefox has none and Safari's is partial. The on-device engine needs only WebAssembly and an AudioWorklet, so it works in Firefox too. The typed input and the board work everywhere.
- **English only.** The vocabulary and homophone tables are English.
- **Talking over the app.** While it's speaking, the microphone is paused, so anything said at that moment is lost. Turn off read-out moves for faster back-and-forth.
- **Dragging a pawn to promote** snaps it back while the promotion picker is open; the move is shown once a piece is chosen.
- **Stockfish build.** The app uses the ~1.8 MB "lite" single-threaded build, so it runs without cross-origin isolation headers. It's much weaker than full Stockfish but far stronger than most humans at its top setting.

## Future work

- **Lichess Board API integration** — play rated games on Lichess by voice, using the same parser/matcher against the live game state.
- **Non-voice accessibility inputs** — switch access and eye-tracking plugging into the same move pipeline, for players who can't use a mouse *or* speak reliably.
- More languages and a user-tunable homophone list learned from corrections.
- More real speakers in the test set (the recorder at `npm run record` makes this a 10-minute job per person), and a WebGPU path for faster recognition.

## Tech stack

React 19 + Vite · [chess.js](https://github.com/jhlywa/chess.js) · [react-chessboard](https://github.com/Clariity/react-chessboard) · [Stockfish.js](https://github.com/nmrugg/stockfish.js) (WASM, Web Worker) · [transformers.js](https://github.com/huggingface/transformers.js) + [ONNX Runtime Web](https://onnxruntime.ai/) · Web Speech API · Vitest

Models: PyTorch · Hugging Face Transformers (Whisper) · [Piper](https://github.com/rhasspy/piper) TTS for synthetic data · audiomentations · ONNX / Optimum

## License note

Stockfish.js is GPLv3. The engine is served as a separate file and runs as a separate worker, but if you distribute this project, check that your chosen license is compatible with the GPL.
