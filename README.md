# Voice Chess

Play chess against Stockfish by speaking your moves — "knight f3", "e2 to e4", "bishop takes pawn", "castle kingside". Everything runs in the browser: no server, no API keys, no paid services.

> **Status:** Phase 5 of 6. Speak your moves with a button or hands-free ("make move"); every spoken move is read back and only played after you say **yes**. Ask about the position by voice, hear Stockfish's moves, and play entirely from the keyboard or a screen reader. Phase 6 polish is in; what's left is testing with real voices and real screen-reader users.

| Phase | Feature | Status |
| --- | --- | --- |
| 1 | Playable board vs. Stockfish (drag / click) | ✅ |
| 2 | Typed "transcript" input + parser/matcher unit tests | ✅ |
| 3 | Web Speech API microphone input | ✅ |
| 4 | Spoken + on-screen confirmation before a move is played | ✅ |
| 5 | Screen-reader announcements, keyboard fallback, spoken queries | ✅ |
| 6 | Polish: promotion picker, keyboard-navigable board, player bars, light theme, mobile layout (hands-free mode, move sounds and "didn't catch that" feedback landed early, with Phase 4) | ✅ |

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

**Hands-free**: tick **Hands-free** and the microphone stays on. Say **"make move"** (or **"hey chess"**, which reads better before a question) — a short chime means it's listening — then your move or question. Or say it all at once: *"make move, knight f3"*, *"hey chess, where's my queen?"*. Answers to the app's questions ("yes", "no", "the one on b1") need no wake phrase, and after a mistake or a "no" you can retry for 10 seconds without repeating it. Everything else said near the microphone is ignored.

**Nothing spoken is ever played without a yes.** Typed moves are exact, so they play at once — unless the matcher had to guess (a fuzzy match), in which case you're asked too; you can type "yes" or "no". Clicking a board square or one of the "which one?" buttons plays immediately.

While the app is speaking, the microphone is paused, so it never hears — and acts on — its own voice.

**Sounds**: every move makes a synthesised wooden knock (captures, castling, checks, promotions and the end of the game each sound different; the opponent's moves are a touch lower). Stockfish's moves, check and the result are read aloud (*"Stockfish played knight g8 to f6. Check."*). Move sounds, spoken questions and read-out moves can each be switched off under **Game → Sound**. Settings are remembered in this browser.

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

- **On the board.** Tab to the board (it's the first stop on the page), then use the **arrow keys** to move an orange cursor — "up" is always towards Stockfish, whichever colour you play. **Home / End** jump to the ends of the rank, **Page Up / Page Down** to the ends of the file. **Enter** or **Space** picks up the piece under the cursor and puts it down; **Escape** lets go. Each step is announced (*"e4, empty, you can move here"*, *"Knight g1 selected. It can go to f3 or h3."*).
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
| `src/voice/queries.js` | Questions and game commands that aren't moves ("where is my queen?", "take back"): recognises them and answers from the position. Reuses the move parser for pieces and squares, so homophones work here too. |
| `src/voice/prompts.js` | What the app shows and says for each outcome, and the announcement after each move. |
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

**Real speech** *(to be filled in after Phase 3 testing with a microphone)*:

> Tested against **N** spoken commands in Chrome, **X%** correctly matched. _TODO_

## Known limitations

- **Browser support.** Speech input uses the Web Speech API (`webkitSpeechRecognition`), which is solid in **Chrome and Edge**. Firefox does not support speech recognition; Safari's support is partial and less reliable. The typed input and the board work everywhere.
- **Chrome sends audio to Google.** In Chrome the Web Speech API uses a server-side recogniser, so it needs an internet connection and audio leaves the device. This app itself has no backend.
- **English only.** The vocabulary and homophone tables are English.
- **Talking over the app.** While it's speaking, the microphone is paused, so anything said at that moment is lost. Turn off read-out moves for faster back-and-forth.
- **Dragging a pawn to promote** snaps it back while the promotion picker is open; the move is shown once a piece is chosen.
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
