/**
 * Chess Visual Assistant - Phase 3 Visual Highlights Overlay Module
 *
 * Responsibilities:
 * - Geometric mapping of algebraic squares (a1..h8) to board coordinates via CSS percentages.
 * - Non-intrusive rendering (pointer-events: none) inside <wc-chess-board>.
 * - Automatic, lag-free scaling during window resize and board size adjustments.
 * - Strict fair-play enforcement: fail-closed mode detection suppresses move responses in live games.
 * - Priority-based overlay rendering (Red check, Green escapes, Blue responses, Amber last moves).
 * - Complete teardown and removal when extension is disabled.
 */
(function (root) {
  'use strict';

  const FILES = 'abcdefgh';

  /**
   * Convert an algebraic square (e.g. 'e4') into percentage-based CSS coordinates.
   * Percentages ensure instantaneous and exact alignment across all board sizes, zooms,
   * and responsive viewport adjustments without layout thrashing.
   *
   * @param {string} square e.g. 'e4'
   * @param {'white' | 'black'} orientation
   * @returns {{ left: string, top: string, width: string, height: string, col: number, row: number }}
   */
  function squareToCoordinates(square, orientation) {
    if (!square || square.length !== 2) return null;
    const fileChar = square[0].toLowerCase();
    const rankNum = parseInt(square[1], 10);
    const fileIdx = FILES.indexOf(fileChar);
    if (fileIdx < 0 || rankNum < 1 || rankNum > 8) return null;

    let col, row;
    if (orientation === 'black') {
      col = 7 - fileIdx;
      row = rankNum - 1;
    } else {
      col = fileIdx;
      row = 8 - rankNum;
    }

    return {
      left: `${col * 12.5}%`,
      top: `${row * 12.5}%`,
      width: '12.5%',
      height: '12.5%',
      col: col,
      row: row
    };
  }

  /**
   * Fail-closed mode detection for Chess.com fair play compliance.
   *
   * Rules:
   * 1. Live competitive play (/play/online, /game/live, live clocks, resign buttons):
   *    -> allowAssistance: FALSE (legal response suggestions strictly suppressed).
   * 2. Confirmed analysis (/analysis, /review, /game/review, /classroom) with NO active live clocks:
   *    -> allowAssistance: TRUE.
   * 3. Any ambiguous, unverified, or unrecognized page state:
   *    -> FAIL CLOSED: allowAssistance: FALSE.
   *
   * @param {Location} [loc]
   * @param {Document} [doc]
   * @returns {{ mode: string, isAnalysisOrReview: boolean, allowAssistance: boolean, reason: string }}
   */
  function detectGameMode(loc, doc) {
    const l = loc || (typeof window !== 'undefined' ? window.location : { pathname: '', href: '' });
    const d = doc || (typeof document !== 'undefined' ? document : null);
    const path = (l.pathname || '').toLowerCase();

    // 1. Check for live competitive game indicators
    const isLiveUrl = path.startsWith('/play/online') ||
                      path.startsWith('/game/live') ||
                      (path.startsWith('/play') && !path.includes('/analysis'));

    let hasLiveClock = false;
    let hasResignBtn = false;
    if (d && d.querySelector) {
      hasLiveClock = !!d.querySelector('.player-clock, .clock-component, [class*="clock-bottom"], [class*="clock-top"]');
      hasResignBtn = !!d.querySelector('[data-cy*="resign"], .resign-button-component, button[aria-label*="Resign"]');
    }

    if (hasLiveClock || hasResignBtn || isLiveUrl) {
      return {
        mode: 'live_game',
        isAnalysisOrReview: false,
        allowAssistance: false,
        reason: hasLiveClock || hasResignBtn
          ? 'Live game indicators detected (clock/resign controls active). Assistance suppressed.'
          : 'Live play URL detected. Legal response assistance suppressed for fair play.'
      };
    }

    // 2. Confirmed analysis / review environments
    const isAnalysis = path.startsWith('/analysis');
    const isReview = path.startsWith('/game/review') || path.startsWith('/review');
    const isClassroom = path.startsWith('/classroom');

    if (isAnalysis || isReview || isClassroom) {
      const modeName = isAnalysis ? 'analysis' : (isReview ? 'review' : 'classroom');
      return {
        mode: modeName,
        isAnalysisOrReview: true,
        allowAssistance: true,
        reason: `Confirmed ${modeName.charAt(0).toUpperCase() + modeName.slice(1)} environment. Visual assistance enabled.`
      };
    }

    // 3. Fallback: FAIL CLOSED on any unrecognized path
    return {
      mode: 'unverified',
      isAnalysisOrReview: false,
      allowAssistance: false,
      reason: 'Game environment could not be verified with certainty. Fails closed to protect fair play.'
    };
  }

  /**
   * Retrieve or create the dedicated highlight overlay element inside the board container.
   * @param {HTMLElement} boardEl
   * @returns {HTMLElement|null}
   */
  function getOrCreateOverlay(boardEl) {
    if (!boardEl) return null;
    const doc = boardEl.ownerDocument || (typeof document !== 'undefined' ? document : null);
    if (!doc) return null;

    let overlay = boardEl.querySelector('#cva-overlay');
    if (!overlay) {
      overlay = doc.createElement('div');
      overlay.id = 'cva-overlay';
      overlay.className = 'cva-overlay';
      overlay.setAttribute('aria-hidden', 'true');

      // Ensure container has positioning context for absolute percentage children
      const computedPos = (typeof window !== 'undefined' && window.getComputedStyle)
        ? window.getComputedStyle(boardEl).position
        : '';
      if (!computedPos || computedPos === 'static') {
        boardEl.style.position = 'relative';
      }

      boardEl.appendChild(overlay);
    }
    return overlay;
  }

  /**
   * Render all active visual highlights onto the chessboard.
   *
   * Priority and Conflict Resolution:
   * 1. Red (King in Check): Highest priority fill & pulse on the checked king's square.
   * 2. Green (Legal King Escape): Primary green fill on escape target squares.
   * 3. Blue (Other Legal Responses): Cyan/blue fill on capture/block destination squares.
   * 4. Dual Target (King Escape AND Other Response): Green escape with blue secondary indicator (.cva-square-dual).
   * 5. Amber (Last-Move Highlight): Amber border & underlay on source and destination squares (.cva-square-last-move).
   *    If a last-move square is also under check or a response, the check/response style dictates the fill
   *    while the last-move dashed border/accent is preserved.
   *
   * @param {Object} params
   * @param {HTMLElement} params.boardEl
   * @param {'white' | 'black'} params.orientation
   * @param {string|null} params.checkSquare e.g. 'e1'
   * @param {{ from: string, to: string }|null} params.lastMove
   * @param {string[]} params.kingEscapes destination squares
   * @param {string[]} params.otherResponses destination squares
   * @param {Object} params.mode result from detectGameMode()
   * @param {Object} params.settings { enabled, showCheck, showLastMove, showResponses }
   */
  function renderHighlights(params) {
    const {
      boardEl,
      orientation = 'white',
      checkSquare = null,
      lastMove = null,
      kingEscapes = [],
      otherResponses = [],
      mode = { allowAssistance: false },
      settings = { enabled: true, showCheck: true, showLastMove: true, showResponses: true }
    } = params || {};

    if (!boardEl) return;

    const overlay = getOrCreateOverlay(boardEl);
    if (!overlay) return;

    // Master disable switch: clean and exit immediately
    if (!settings.enabled) {
      overlay.innerHTML = '';
      return;
    }

    // Collect highlight requirements per square to resolve conflicts cleanly
    const squareMap = new Map();

    const getEntry = (sq) => {
      if (!squareMap.has(sq)) {
        squareMap.set(sq, {
          isCheck: false,
          isKingEscape: false,
          isOtherResponse: false,
          isLastMove: false,
          lastMoveRole: null
        });
      }
      return squareMap.get(sq);
    };

    // 1. King in Check (Red)
    if (settings.showCheck && checkSquare) {
      const entry = getEntry(checkSquare);
      entry.isCheck = true;
    }

    // 2. Last-Move Highlight (Amber)
    if (settings.showLastMove && lastMove) {
      if (lastMove.from) {
        const fromEntry = getEntry(lastMove.from);
        fromEntry.isLastMove = true;
        fromEntry.lastMoveRole = 'from';
      }
      if (lastMove.to) {
        const toEntry = getEntry(lastMove.to);
        toEntry.isLastMove = true;
        toEntry.lastMoveRole = 'to';
      }
    }

    // 3. Legal Responses (Green / Blue) - STRICTLY only in analysis/review mode
    if (settings.showResponses && mode.allowAssistance) {
      if (Array.isArray(kingEscapes)) {
        for (const sq of kingEscapes) {
          if (sq) getEntry(sq).isKingEscape = true;
        }
      }
      if (Array.isArray(otherResponses)) {
        for (const sq of otherResponses) {
          if (sq) getEntry(sq).isOtherResponse = true;
        }
      }
    }

    // Build DOM elements for each highlighted square
    const doc = boardEl.ownerDocument || (typeof document !== 'undefined' ? document : null);
    if (!doc) return;
    const fragment = doc.createDocumentFragment();

    squareMap.forEach((entry, sq) => {
      const coords = squareToCoordinates(sq, orientation);
      if (!coords) return;

      const el = doc.createElement('div');
      el.dataset.square = sq;
      el.style.left = coords.left;
      el.style.top = coords.top;
      el.style.width = coords.width;
      el.style.height = coords.height;

      const classes = ['cva-square'];

      // Apply styles by priority
      if (entry.isCheck) {
        classes.push('cva-square-check');
      } else if (entry.isKingEscape && entry.isOtherResponse) {
        // Dual response square
        classes.push('cva-square-dual');
      } else if (entry.isKingEscape) {
        classes.push('cva-square-escape');
      } else if (entry.isOtherResponse) {
        classes.push('cva-square-response');
      }

      if (entry.isLastMove) {
        classes.push('cva-square-last-move');
        classes.push(entry.lastMoveRole === 'from' ? 'cva-last-from' : 'cva-last-to');
      }

      el.className = classes.join(' ');

      // Add accessible glyph indicators
      if (entry.isKingEscape && entry.isOtherResponse) {
        const dot = doc.createElement('span');
        dot.className = 'cva-glyph cva-glyph-dual';
        el.appendChild(dot);
      } else if (entry.isKingEscape) {
        const dot = doc.createElement('span');
        dot.className = 'cva-glyph cva-glyph-escape';
        el.appendChild(dot);
      } else if (entry.isOtherResponse) {
        const dot = doc.createElement('span');
        dot.className = 'cva-glyph cva-glyph-response';
        el.appendChild(dot);
      }

      fragment.appendChild(el);
    });

    overlay.replaceChildren(fragment);
  }

  /**
   * Clear all active visual highlights from the board overlay.
   * @param {HTMLElement} [boardEl]
   */
  function clear(boardEl) {
    const overlay = boardEl ? boardEl.querySelector('#cva-overlay') : document.getElementById('cva-overlay');
    if (overlay) {
      overlay.innerHTML = '';
    }
  }

  /**
   * Completely remove the overlay element from the DOM.
   * @param {HTMLElement} [boardEl]
   */
  function destroy(boardEl) {
    const overlay = boardEl ? boardEl.querySelector('#cva-overlay') : document.getElementById('cva-overlay');
    if (overlay && overlay.parentNode) {
      overlay.parentNode.removeChild(overlay);
    }
  }

  const api = {
    squareToCoordinates,
    detectGameMode,
    getOrCreateOverlay,
    renderHighlights,
    clear,
    destroy
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.CVAOverlay = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
