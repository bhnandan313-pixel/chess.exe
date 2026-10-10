/**
 * Chess Visual Assistant - Phase 2 Board Reader (DOM layer)
 *
 * Reads piece placement from the Chess.com board DOM and returns a plain piece
 * list for position.js. Contains NO chess rules.
 *
 * ASSUMED DOM FORMAT — NOT VERIFIED IN A LIVE SESSION BY THIS PROJECT:
 *   Each piece is an element with class "piece", a two-letter piece code class
 *   ("wp","wn","wb","wr","wq","wk","bp",...), and a "square-FR" class where
 *   F = file digit 1..8 (a..h) and R = rank digit 1..8.
 *   Example: <div class="piece wp square-52"> = white pawn on e2.
 * This format is widely reported by third-party scripts but could not be
 * confirmed here (live browser inspection was unavailable). The reader is
 * therefore strict: any `.piece` element it cannot parse makes the whole read
 * fail instead of being silently skipped.
 */
(function (root) {
  'use strict';

  const FILES = 'abcdefgh';
  const CODE_RE = /^([wb])([pnbrqk])$/;
  const SQUARE_RE = /^square-([1-8])([1-8])$/;

  /**
   * Parse one element's class list. Pure function (testable without a DOM).
   * @param {string[]} classes
   * @returns {{color:string,type:string,square:string}|null}
   */
  function parsePieceClasses(classes) {
    let code = null;
    let square = null;
    for (const c of classes) {
      const cm = CODE_RE.exec(c);
      if (cm) {
        if (code) return null; // ambiguous: two piece codes
        code = cm;
        continue;
      }
      const sm = SQUARE_RE.exec(c);
      if (sm) {
        if (square) return null; // ambiguous: two squares
        square = FILES[parseInt(sm[1], 10) - 1] + sm[2];
      }
    }
    if (!code || !square) return null;
    return { color: code[1], type: code[2], square };
  }

  /**
   * Read all pieces from a board element.
   * @param {Element} boardEl
   * @returns {{ok:boolean, pieces?:Array, elementCount:number, reason?:string, samples?:string[]}}
   */
  function readPieces(boardEl) {
    if (!boardEl) return { ok: false, elementCount: 0, reason: 'No board element.' };

    // Light DOM first; include shadow DOM only if the element actually has an open shadow root.
    let els = Array.from(boardEl.querySelectorAll('.piece'));
    if (boardEl.shadowRoot) {
      els = els.concat(Array.from(boardEl.shadowRoot.querySelectorAll('.piece')));
    }

    if (!els.length) {
      return { ok: false, elementCount: 0, reason: 'No ".piece" elements found inside the board element.' };
    }

    const pieces = [];
    const unrecognized = [];
    for (const el of els) {
      const parsed = parsePieceClasses(Array.from(el.classList));
      if (parsed) pieces.push(parsed);
      else unrecognized.push(el.className && el.className.baseVal !== undefined ? el.className.baseVal : String(el.className));
    }

    if (unrecognized.length) {
      return {
        ok: false,
        elementCount: els.length,
        reason: `${unrecognized.length} ".piece" element(s) did not match the expected "piece <wp|bn|...> square-FR" format.`,
        samples: unrecognized.slice(0, 5)
      };
    }
    return { ok: true, elementCount: els.length, pieces };
  }

  const api = { parsePieceClasses, readPieces };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CVABoardReader = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
