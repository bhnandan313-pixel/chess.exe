# Chess Visual Assistant (chess.exe)

A lightweight, fair-play-friendly **Manifest V3 Chrome extension** for Chess.com. It detects the board position from the screen, processes rules locally with a vendored copy of `chess.js`, and draws non-intrusive visual overlays: check awareness, move-history visibility, and legal response visualization (for analysis).

## âœ¨ Features

- Board position detection from the page (`board-reader.js`, `position.js`)
- Legal-move / check-response computation with `chess.js`
- Visual overlays on the board (`overlay.js`, `styles.css`)
- Popup UI (`popup.html` / `popup.js`)
- Test suite: position, board-reader, overlay, move-transition, content-integration

## ðŸ› ï¸ Tech Stack

- Vanilla JS (Chrome Extension Manifest V3)
- `chess.js` (vendored via `scripts/vendor-chess.js`)
- Node test runner + jsdom

## ðŸš€ Setup Guide

### Install the extension (no build step)

1. Clone the repository:

   ```powershell
   git clone https://github.com/bhnandan313-pixel/chess.exe.git
   cd chess.exe
   ```

2. Open `chrome://extensions` in Chrome and enable **Developer mode** (top-right).

3. Click **Load unpacked** and select the `chess-visual-assistant/` folder.

4. Open [chess.com](https://www.chess.com) â€” the extension activates on `https://www.chess.com/*` pages.

### Development & tests (repo root)

```powershell
npm install
npm run vendor   # rebuild the vendored chess.js bundle into chess-visual-assistant/lib/
npm test         # runs tests/position, board-reader, overlay, move-transition, content-integration
```

## ðŸ“ Project Structure

```
chess-visual-assistant/
â”œâ”€â”€ manifest.json        # MV3 manifest (name: Chess Visual Assistant)
â”œâ”€â”€ content.js           # Content-script entry
â”œâ”€â”€ board-reader.js      # Reads board state
â”œâ”€â”€ position.js          # Position parsing
â”œâ”€â”€ overlay.js           # Visual overlays
â”œâ”€â”€ popup.html/.js/.css  # Toolbar popup
â””â”€â”€ lib/chess.js         # Vendored chess.js (IIFE build)
scripts/vendor-chess.js  # Rebuilds lib/chess.js
tests/                   # Node test suite
```

---

*Made by [Nandan B H](https://github.com/bhnandan313-pixel)*
