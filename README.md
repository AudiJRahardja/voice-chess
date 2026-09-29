# Voice Chess

Play chess against Stockfish by speaking your moves — "knight f3", "e2 to e4", "bishop takes pawn", "castle kingside". Everything runs in the browser: no server, no API keys, no paid services.

> **Status:** Phase 4 of 6. Speak your moves with a button or hands-free ("make move"); every spoken move is read back and only played after you say **yes**. Screen-reader announcements and spoken queries are next.

| Phase | Feature | Status |
| --- | --- | --- |
| 1 | Playable board vs. Stockfish (drag / click) | ✅ |
| 2 | Typed "transcript" input + parser/matcher unit tests | ✅ |
| 3 | Web Speech API microphone input | ✅ |
| 4 | Spoken + on-screen confirmation before a move is played | ✅ |
| 5 | Screen-reader announcements, keyboard fallback, spoken queries | ⏳ |
| 6 | Polish (hands-free mode, move sounds and "didn't catch that" feedback landed early, with Phase 4) | ⏳ |

## Getting started

Requires [Node.js](https://nodejs.org/) 20 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # voice core, conversation rules, speech adapter, sounds
npm run accuracy   # transcript accuracy benchmark
npm run build      # static site in dist/
```

`npm run dev` and `npm run build` first copy the Stockfish engine out of `node_modules/stockfish` into `public/stockfish/` (see `scripts/copy-engine.js`), because the engine has to be loaded as a Web Worker from a URL rather than bundled.

**Microphone access needs a secure context.** `http://localhost` counts as secure, so local development works as is. To test on a phone or another machine on your network you need HTTPS — for example `npx vite --host` behind a tunnel, or a dev certificate via [`@vitejs/plugin-basic-ssl`](https://github.com/vitejs/vite-plugin-basic-ssl). Deployed on Vercel it's HTTPS automatically.

## Playing by voice

**Push to talk** (default): click **Speak a move** and say it — *"knight f3"*. The app reads it back (*"Knight g1 to f3, correct?"*), draws it as an arrow on the board, and listens for your answer by itself:

- **"yes"** (or *yeah, correct, okay, play it*) → the move is played.
- **"no"** (or *nope, cancel, wrong*) → nothing is played; say the move again.
- **"no, knight d2"** → a correction in one breath; the new move is read back instead.

**Hands-free**: tick **Hands-free** and the microphone stays on. Say **"make move"** — a short chime means it's listening — then your move. Or say it all at once: *"make move, knight f3"*. Answers to the app's questions ("yes", "no", "the one on b1") need no wake phrase, and after a mistake or a "no" you can retry for 10 seconds without repeating it. Everything else said near the microphone is ignored.

**Nothing spoken is ever played without a yes.** Typed moves are exact, so they play at once — unless the matcher had to guess (a fuzzy match), in which case you're asked too; you can type "yes" or "no". Clicking a board square or one of the "which one?" buttons plays immediately.

While the app is speaking, the microphone is paused, so it never hears — and acts on — its own voice.

**Sounds**: every move makes a synthesised wooden knock (captures, castling, checks, promotions and the end of the game each sound different; the opponent's moves are a touch lower). Both move sounds and spoken questions can be switched off under **Game → Sound**. Settings are remembered in this browser.

### Why a wake phrase, and its limits

Always-on listening helps players who can't easily click a button, but it also hears conversation. A wake phrase plus the mandatory yes/no means stray speech can never play a move — the worst case is an unwanted question. "Make move" was chosen because both words are common (recognisers transcribe them reliably) but rarely said together by accident.

This isn't a true on-device wake-word detector (like "Hey Siri"): the browser's recogniser transcribes everything and the app looks for the phrase in the text. In **Chrome that means audio is streamed to Google for as long as hands-free is on**, and it needs an internet connection. Browsers also end recognition sessions every minute or so; the app restarts them automatically, so there can be a split-second gap. If the microphone is blocked or the connection drops repeatedly, hands-free switches itself off and says why.

### Deploying to Vercel

Import the repository in Vercel; the Vite preset works unchanged (build command `npm run build`, output directory `dist`).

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
| `src/voice/prompts.js` | What the app shows and says for each outcome. |
| `src/voice/speechRecognition.js` | Thin adapter over the Web Speech API: one utterance (push to talk) or continuous listening with automatic restarts and pause/resume (hands-free). Returns up to 5 alternative transcripts; maps error codes to plain-English messages. |
| `src/voice/speechOutput.js` | Speaks prompts with the browser's speech synthesis. |
| `src/audio/sounds.js` | Move sounds and cues, synthesised with the Web Audio API — no audio files. |
| `src/game/useVoiceControl.js` | The microphone, the speaker and the turn-taking between them: push-to-talk vs hands-free, pausing the mic while speaking, re-listening for answers. |
| `src/game/useSettings.js` | Player preferences (sounds, spoken prompts, hands-free), remembered in localStorage. |
| `src/game/useChessGame.js` | chess.js game state and the player/engine turn loop. The engine waits at least 600 ms before replying so each move animates and is heard on its own. |
| `src/game/useMoveCommands.js` | Glue between the transcript sources (typed, spoken, buttons) and the game; holds the pending question. |
| `src/engine/stockfishEngine.js` | Promise-based UCI wrapper around Stockfish in a Web Worker. |

### Why parser, matcher and voice engine are separate

- **Testable without a microphone.** Speech recognition is non-deterministic and needs a person talking. Everything after the transcript is a pure function of `(string, position)`, so it's covered by fast unit tests and a benchmark that run in Node.
- **The matcher closes the world.** Free-form language understanding is hard; picking the best of ~30 legal moves is not. The parser only has to extract *hints*, and the matcher checks them against every legal move. The result is always a real legal move — never a hallucinated one — and ambiguity is detected, not guessed through.
- **Swappable input.** The typed box and the microphone produce the same thing: a string. Later inputs (switch access, eye tracking, a different recogniser) plug in at the same point.
- **UI never parses.** Components receive `matched / ambiguous / illegal / unrecognized` and render it; they never touch the language logic.

### How matching works

1. **Parse.** Homophones are resolved by context rather than a blind lookup table: "to" is the digit 2 only straight after a file letter, so *"e to e four"* is e2–e4 while *"knight to f3"* keeps "to" as a preposition. Words like "a", "see" or "for" only count as coordinates when the neighbouring word makes that plausible. Recognisers that glue a square into one word (*"before"* → be+fore → b4, *"done"* → d1) are handled by splitting unknown words.
2. **Exact match.** Every legal move is compared with every detail the speaker gave. One match → done. Several → chess conventions break the tie the way a human would (a bare *"f3"* is a pawn move, as in algebraic notation; promotion defaults to a queen). Still several → ask *"Which move did you mean: Knight b1 to d2, or Knight f3 to d2?"* and accept answers like *"b1"*, *"the one on f3"* or *"second"*.
3. **Fuzzy match.** If nothing matches exactly, a move that contradicts the speaker on exactly **one square coordinate** is accepted — only if it's the unique best (*"knight c4"* from the start → Nc3). Piece names are never forgiven: recognisers rarely confuse them, so *"bishop c4"* with no bishop able to go there is reported as illegal rather than turned into a pawn move. Fuzzy matches always go through confirmation, even when typed.
4. **Otherwise** the command is reported as illegal or not understood, and the user is asked to try again — never silently ignored.

**Spoken input uses every guess the recogniser makes.** The browser returns up to five alternative transcripts per utterance. Each is interpreted, and the best outcome wins: an exact match from any alternative, then a "which one?" question, then a fuzzy match. So a top guess of *"Knight at 3"* is rescued by the runner-up *"knight f3"*. If none of them work, the error quotes the top guess, because that's most likely what was said. Like every spoken move, the result is read back for a yes/no before it's played.

## Accuracy

Two different measurements:

**Typed transcript benchmark** (`npm run accuracy`, fixture in `src/voice/accuracy/phrasings.js`): 84 transcripts written to resemble what a speech recogniser returns — algebraic notation, spoken coordinates, captures, castling, sound-alikes, ambiguous and illegal requests.

> Tested against **84** phrasings, **80 (95.2%)** resolved to the intended outcome; 2 of those were recovered by fuzzy matching. All 4 misses are unfamiliar homophones (*"eat four"*, *"the four"*, *"have three"*, *"half three"*). They are reported back as not understood or ambiguous, so none of them produces a wrong move.

**Real speech** *(to be filled in after Phase 3 testing with a microphone)*:

> Tested against **N** spoken commands in Chrome, **X%** correctly matched. _TODO_

## Known limitations

- **Browser support.** Speech input uses the Web Speech API (`webkitSpeechRecognition`), which is solid in **Chrome and Edge**. Firefox does not support speech recognition; Safari's support is partial and less reliable. The typed input and the board work everywhere.
- **Chrome sends audio to Google.** In Chrome the Web Speech API uses a server-side recogniser, so it needs an internet connection and audio leaves the device. This app itself has no backend.
- **English only.** The vocabulary and homophone tables are English.
- **Board promotions** (drag / click) always promote to a queen; speak or type the move to under-promote (*"e8 knight"*).
- **Stockfish build.** The app uses the ~1.8 MB "lite" single-threaded build, so it runs without cross-origin isolation headers. It's much weaker than full Stockfish but far stronger than most humans at its top setting.

## Future work

- **Lichess Board API integration** — play rated games on Lichess by voice, using the same parser/matcher against the live game state.
- **Non-voice accessibility inputs** — switch access and eye-tracking plugging into the same move pipeline, for players who can't use a mouse *or* speak reliably.
- More languages and a user-tunable homophone list learned from corrections.
- On-device speech recognition (e.g. a small Whisper model via WebGPU) to remove the Chrome/Google dependency.

## Tech stack

React 19 + Vite · [chess.js](https://github.com/jhlywa/chess.js) · [react-chessboard](https://github.com/Clariity/react-chessboard) · [Stockfish.js](https://github.com/nmrugg/stockfish.js) (WASM, Web Worker) · Web Speech API · Vitest

## License note

Stockfish.js is GPLv3. The engine is served as a separate file and runs as a separate worker, but if you distribute this project, check that your chosen license is compatible with the GPL.
