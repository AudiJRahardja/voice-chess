# Voice Chess

Play chess against Stockfish by speaking your moves — "knight f3", "e2 to e4", "bishop takes pawn", "castle kingside". Everything runs in the browser: no server, no API keys, no paid services.

> **Status:** Phase 3 of 6. Click **Speak a move** (Chrome or Edge) and say your move, or type it. Spoken + on-screen confirmation before a move is played is next.

| Phase | Feature | Status |
| --- | --- | --- |
| 1 | Playable board vs. Stockfish (drag / click) | ✅ |
| 2 | Typed "transcript" input + parser/matcher unit tests | ✅ |
| 3 | Web Speech API microphone input | ✅ |
| 4 | Spoken + on-screen confirmation before a move is played | ⏳ |
| 5 | Screen-reader announcements, keyboard fallback, spoken queries | ⏳ |
| 6 | Mic toggle, "didn't catch that" feedback, polish | ⏳ |

## Getting started

Requires [Node.js](https://nodejs.org/) 20 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # voice core + speech adapter unit tests
npm run accuracy   # transcript accuracy benchmark
npm run build      # static site in dist/
```

`npm run dev` and `npm run build` first copy the Stockfish engine out of `node_modules/stockfish` into `public/stockfish/` (see `scripts/copy-engine.js`), because the engine has to be loaded as a Web Worker from a URL rather than bundled.

**Microphone access needs a secure context.** `http://localhost` counts as secure, so local development works as is. To test on a phone or another machine on your network you need HTTPS — for example `npx vite --host` behind a tunnel, or a dev certificate via [`@vitejs/plugin-basic-ssl`](https://github.com/vitejs/vite-plugin-basic-ssl). Deployed on Vercel it's HTTPS automatically.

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
| `src/voice/speechRecognition.js` | Thin adapter over the Web Speech API: listens for one utterance and returns up to 5 alternative transcripts. Maps error codes to plain-English messages. |
| `src/game/useSpeechInput.js` | React state for the microphone: listening, live interim transcript, errors. |
| `src/game/useChessGame.js` | chess.js game state and the player/engine turn loop. |
| `src/game/useMoveCommands.js` | Glue between the transcript sources (typed or spoken) and the game; holds the pending disambiguation. |
| `src/engine/stockfishEngine.js` | Promise-based UCI wrapper around Stockfish in a Web Worker. |

### Why parser, matcher and voice engine are separate

- **Testable without a microphone.** Speech recognition is non-deterministic and needs a person talking. Everything after the transcript is a pure function of `(string, position)`, so it's covered by fast unit tests and a benchmark that run in Node.
- **The matcher closes the world.** Free-form language understanding is hard; picking the best of ~30 legal moves is not. The parser only has to extract *hints*, and the matcher checks them against every legal move. The result is always a real legal move — never a hallucinated one — and ambiguity is detected, not guessed through.
- **Swappable input.** The typed box and the microphone produce the same thing: a string. Later inputs (switch access, eye tracking, a different recogniser) plug in at the same point.
- **UI never parses.** Components receive `matched / ambiguous / illegal / unrecognized` and render it; they never touch the language logic.

### How matching works

1. **Parse.** Homophones are resolved by context rather than a blind lookup table: "to" is the digit 2 only straight after a file letter, so *"e to e four"* is e2–e4 while *"knight to f3"* keeps "to" as a preposition. Words like "a", "see" or "for" only count as coordinates when the neighbouring word makes that plausible. Recognisers that glue a square into one word (*"before"* → be+fore → b4, *"done"* → d1) are handled by splitting unknown words.
2. **Exact match.** Every legal move is compared with every detail the speaker gave. One match → done. Several → chess conventions break the tie the way a human would (a bare *"f3"* is a pawn move, as in algebraic notation; promotion defaults to a queen). Still several → ask *"Which move did you mean: Knight b1 to d2, or Knight f3 to d2?"* and accept answers like *"b1"*, *"the one on f3"* or *"second"*.
3. **Fuzzy match.** If nothing matches exactly, a move that contradicts the speaker on exactly **one square coordinate** is accepted — only if it's the unique best (*"knight c4"* from the start → Nc3). Piece names are never forgiven: recognisers rarely confuse them, so *"bishop c4"* with no bishop able to go there is reported as illegal rather than turned into a pawn move. Fuzzy matches will always go through the confirmation step (Phase 4).
4. **Otherwise** the command is reported as illegal or not understood, and the user is asked to try again — never silently ignored.

**Spoken input uses every guess the recogniser makes.** The browser returns up to five alternative transcripts per utterance. Each is interpreted, and the best outcome wins: an exact match from any alternative, then a "which one?" question, then a fuzzy match. So a top guess of *"Knight at 3"* is rescued by the runner-up *"knight f3"*. If none of them work, the error quotes the top guess, because that's most likely what was said. A move that came from a runner-up is labelled with what was heard, and (like fuzzy matches) will go through confirmation in Phase 4.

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
