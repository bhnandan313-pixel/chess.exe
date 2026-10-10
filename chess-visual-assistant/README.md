# Chess Visual Assistant

A lightweight, secure, and fair-play compliant **Manifest V3 Chrome Extension** for [Chess.com](https://www.chess.com).

The extension combines verified board detection, isolated rules processing via a vendored copy of `chess.js`, and non-intrusive CSS visual overlays to provide check awareness, move history visibility, and legal response visualization during analysis.

---

## 1. Project Structure

```
chess.exe/                              (Repository Root - development & tests)
├── package.json                        Test runner scripts & dev dependencies (chess.js, esbuild, jsdom)
├── scripts/
│   └── vendor-chess.js                 Vendors chess.js into a clean IIFE build
├── tests/
│   ├── position.test.js                Pure chess-rules tests (known check/escape/mate positions)
│   ├── board-reader.test.js            DOM class parser unit tests
│   ├── overlay.test.js                 Geometry mapping, mode detection, and priority tests
│   ├── move-transition.test.js         Rules-verified move transition tests
│   └── content-integration.test.js     Full content-script integration tests inside JSDOM
└── chess-visual-assistant/             (Chrome Extension - load THIS directory into Chrome)
    ├── manifest.json                   Manifest V3 configuration
    ├── lib/
    │   ├── chess.js                    chess.js 1.4.0 (vendored IIFE, exposes global CVAChessJS)
    │   └── chess.js.LICENSE.txt        BSD-2-Clause license
    ├── position.js                     Pure chess-rules engine & transition deduction (no DOM)
    ├── board-reader.js                 DOM piece reader (strict class parser, fails loudly on error)
    ├── overlay.js                      Percentage-based geometry, fair-play mode detection & rendering
    ├── content.js                      Board detection, throttled observer, messaging & diagnostics
    ├── styles.css                      Visual overlay styles, accessible glyphs & indicator badge
    ├── popup.html                      Popup controls & diagnostics interface
    ├── popup.css                       Dark-theme popup styling with toggle switches
    ├── popup.js                        Settings persistence & live diagnostic controller
    └── README.md                       Documentation, test report, limitations & instructions
```

---

## 2. Completed Features Summary

### A. Visual Highlights (Phase 3)
1. **Red (King in Check):**
   - Highlights the exact square of the checked king (White or Black).
   - Rendered with luminous red border and radial gradient.
   - Automatically removed the instant check is resolved.
2. **Amber (Last-Move Highlight):**
   - Highlights the source (`from`) and destination (`to`) squares of the latest move.
   - Deduces moves using rules verification between successive positions.
   - Styled with a warm amber dashed border and subtle glow, distinct from check.
3. **Green (Legal King Escapes):**
   - In Analysis or Review mode, highlights all destination squares where the king can legally escape check.
   - Equipped with an accessible centered dot marker.
4. **Blue (Other Legal Responses):**
   - In Analysis or Review mode, highlights all destination squares where a non-king piece can capture the checking piece or interpose to block the check ray.
   - Equipped with an accessible diamond glyph marker.
5. **Dual Conflict Resolution:**
   - When a square is both a legal king escape and a piece capture/block target, it displays a dual indicator (`.cva-square-dual`: diagonal green/blue gradient, green border, blue dashed outline, and dual-tone glyph).
   - Priority hierarchy: `Red (Check) > Green (King Escape) > Blue (Other Response) > Amber (Last Move)`.

### B. Board Mapping & Geometry
- **Percentage-Based Coordinates:** Squares are mapped via exact `12.5%` CSS coordinates (`left`, `top`, `width`, `height`).
- **Zero Layout Thrashing:** Sub-pixel alignment is handled natively by the browser rendering engine across any board size, window resize, or CSS zoom.
- **Non-Intrusive:** The overlay (`#cva-overlay`) and all child squares use `pointer-events: none`. No Chess.com clicks, drags, or arrow drawings are intercepted.
- **Orientation Sensing:** Dynamically flips coordinates between White perspective (a1 bottom-left) and Black perspective (a1 top-right).

### C. Fair-Play & Mode Protection
- **Fail-Closed Mode Detection:**
  - Live competitive games (`/play/online`, `/game/live`, active player clocks, resign buttons) **strictly suppress** Green and Blue legal response suggestions.
  - Green and Blue highlights are **only** enabled in confirmed study environments (`/analysis`, `/review`, `/classroom`).
  - Any unverified or ambiguous page state fails closed (assistance suppressed).
- **No Move Automation:** The extension never automates moves, clicks, or recommends best moves.

### D. User Controls & Settings Persistence
- **Master Switch:** Instantly enables or disables all visual overlays.
- **Individual Toggles:** Independent switches for King in Check, Last Move, and Legal Responses.
- **Persistence:** User settings are saved via `chrome.storage.sync` (with local fallback) and broadcast immediately to active tabs.

---

## 3. Installation Instructions

1. Open Google Chrome and navigate to:
   ```
   chrome://extensions/
   ```
2. Enable **Developer mode** using the toggle in the top-right corner.
3. Click the **Load unpacked** button in the top-left corner.
4. In the folder picker, select the `chess-visual-assistant` folder:
   ```
   c:\Users\Nandan B H\chess.exe\chess.exe\chess-visual-assistant
   ```
5. Pin **Chess Visual Assistant** to your toolbar for quick access.
6. Refresh any Chess.com tabs that were open prior to installation.

---

## 4. Automated Test Results

The project includes 31 automated tests spanning unit and integration coverage.

Run tests:
```bash
npm test
```

### Actual Test Execution Output:
```
> chess.exe@1.0.0 test
> node --test tests/position.test.js tests/board-reader.test.js tests/overlay.test.js tests/move-transition.test.js tests/content-integration.test.js

TAP version 13
# Subtest: parses piece code and square-FR class (file digit, rank digit)
ok 1 - parses piece code and square-FR class (file digit, rank digit)
# Subtest: rejects incomplete or ambiguous class lists
ok 2 - rejects incomplete or ambiguous class lists
# Subtest: scripts load in manifest order and analyse a synthetic check position
ok 3 - scripts load in manifest order and analyse a synthetic check position
# Subtest: observer does not re-trigger itself (no self-mutation loop) when idle
ok 4 - observer does not re-trigger itself (no self-mutation loop) when idle
# Subtest: a piece change inside the board triggers one re-analysis; unchanged placement does not
ok 5 - a piece change inside the board triggers one re-analysis; unchanged placement does not
# Subtest: an unrecognized .piece element makes the read fail instead of being skipped
ok 6 - an unrecognized .piece element makes the read fail instead of being skipped
# Subtest: visual highlights render into #cva-overlay on check, and respond to UPDATE_SETTINGS
ok 7 - visual highlights render into #cva-overlay on check, and respond to UPDATE_SETTINGS
# Subtest: findMoveTransition identifies standard pawn push e2-e4
ok 8 - findMoveTransition identifies standard pawn push e2-e4
# Subtest: findMoveTransition identifies black response e7-e5
ok 9 - findMoveTransition identifies black response e7-e5
# Subtest: findMoveTransition identifies castling move O-O
ok 10 - findMoveTransition identifies castling move O-O
# Subtest: findMoveTransition identifies capture move exd4
ok 11 - findMoveTransition identifies capture move exd4
# Subtest: findMoveTransition rejects arbitrary mutations and board resets
ok 12 - findMoveTransition rejects arbitrary mutations and board resets
# Subtest: squareToCoordinates calculates exact percentage coordinates in White orientation
ok 13 - squareToCoordinates calculates exact percentage coordinates in White orientation
# Subtest: squareToCoordinates calculates exact percentage coordinates in Black orientation
ok 14 - squareToCoordinates calculates exact percentage coordinates in Black orientation
# Subtest: detectGameMode identifies analysis and review environments
ok 15 - detectGameMode identifies analysis and review environments
# Subtest: detectGameMode strictly fails closed on live play URLs and active game clocks
ok 16 - detectGameMode strictly fails closed on live play URLs and active game clocks
# Subtest: renderHighlights renders Red check, Green escapes, Blue responses, and Amber last moves
ok 17 - renderHighlights renders Red check, Green escapes, Blue responses, and Amber last moves
# Subtest: renderHighlights enforces fair-play suppression during competitive games
ok 18 - renderHighlights enforces fair-play suppression during competitive games
# Subtest: renderHighlights dual conflict resolution and master disable
ok 19 - renderHighlights dual conflict resolution and master disable
# Subtest: White in check: king moves, capture and blocks classified without double counting
ok 20 - White in check: king moves, capture and blocks classified without double counting
# Subtest: Black in check: pinned queen cannot block; capture and knight blocks found
ok 21 - Black in check: pinned queen cannot block; capture and knight blocks found
# Subtest: Double check: only king moves are legal
ok 22 - Double check: only king moves are legal
# Subtest: Checkmate: back-rank mate and Fool's mate report zero responses
ok 23 - Checkmate: back-rank mate and Fool's mate report zero responses
# Subtest: Stalemate: not in check and no legal moves
ok 24 - Stalemate: not in check and no legal moves
# Subtest: Geometrically possible king moves that are illegal (attacked squares and x-ray)
ok 25 - Geometrically possible king moves that are illegal (attacked squares and x-ray)
# Subtest: En passant capture of the checking pawn is a capture response when the e.p. square is known
ok 26 - En passant capture of the checking pawn is a capture response when the e.p. square is known
# Subtest: Same position from a bare piece list (DOM-style input): side deduced from check, e.p. flagged as unknown
ok 27 - Same position from a bare piece list (DOM-style input): side deduced from check, e.p. flagged as unknown
# Subtest: Castling is never offered while in check
ok 28 - Castling is never offered while in check
# Subtest: Known move counts: start position = 20, Kiwipete perft(1) = 48
ok 29 - Known move counts: start position = 20, Kiwipete perft(1) = 48
# Subtest: Side to move unknown and no check: no legal moves are calculated
ok 30 - Side to move unknown and no check: no legal moves are calculated
# Subtest: Invalid positions are rejected rather than analyzed
ok 31 - Invalid positions are rejected rather than analyzed
1..31
# tests 31
# pass 31
# fail 0
```

---

## 5. Known Limitations

1. **DOM Class Dependency:**
   Piece recognition depends on Chess.com rendering pieces with classes matching `piece {code} square-{FR}`. If Chess.com changes its DOM class schema, `board-reader.js` fails safely (`readOk: false`) and reports sample unrecognized classes rather than calculating inaccurate positions.
2. **Move History Independence:**
   Static DOM layouts do not record whether a king or rook previously moved (castling rights) or whether a pawn just made a double step (en passant). The engine issues warnings when candidate en-passant captures or uncastled home-rank pieces are encountered.
3. **Turn Detection in Quiet Positions:**
   Static piece layouts without a clock or move list do not declare whose turn it is in quiet positions. Side to move is deduced strictly when a king is in check; in quiet positions, move suggestions are withheld by design.
4. **WebGL / Canvas Boards:**
   If a user enables an experimental 3D canvas board in Chess.com settings, individual piece DOM elements may not be present.

---

## 6. Manual Verification Checklist

1. **Normal Position (No Check):**
   - Open `https://www.chess.com/analysis`.
   - In the starting position: no red or response highlights appear.
   - Open popup: check state shows `Quiet (No Check)`.
2. **White King in Check:**
   - In analysis mode, play an opening leading to check against White (e.g. `1. e4 e5 2. Qh5 Nc6 3. Bc4 d6` or set up a test check).
   - White king on e1 glows **Red**.
   - Destination squares for king escapes highlight in **Green**.
   - Capture/block targets highlight in **Blue**.
3. **Black King in Check:**
   - Play `1. e4 f6 2. Qh5+`.
   - Black king on e8 glows **Red**.
   - The blocking square `g6` highlights in **Blue**.
4. **Last-Move Highlight:**
   - Make any move (e.g. `1. e4`).
   - The `e2` (from) and `e4` (to) squares display an **Amber** dashed border.
   - Popup reflects `Last Move: e2 → e4 (e4)`.
5. **Double Check & Checkmate:**
   - Play Fool's Mate: `1. f3 e5 2. g4 Qh4#`.
   - White king glows **Red**.
   - Zero escape or response squares appear.
   - Popup reflects `Position State: Checkmate!`.
6. **Board Orientation (Flip):**
   - Press `x` to flip the board to Black perspective.
   - All highlights immediately flip to match the rotated perspective.
7. **Window & Board Resize:**
   - Resize your browser window or drag the board resize handle.
   - Percentage-based highlights remain aligned with zero jitter.
8. **Master Enable / Disable:**
   - Open the popup and toggle **Master Overlay** off.
   - All highlights on the board vanish immediately.
   - Toggle back on: highlights are restored.
9. **Competitive Game Restriction (Fair Play):**
   - Navigate to a live game (`https://www.chess.com/play/online`).
   - Open the popup: banner shows `LIVE_GAME — Fair Play Protection Active`.
   - Only Red check and Amber last-move highlights are permitted; Green and Blue suggestions are suppressed.
