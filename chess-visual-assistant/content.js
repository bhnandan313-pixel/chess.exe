/**
 * Chess Visual Assistant - Content Script
 * 
 * Objectives:
 * - Detect active Chess.com chessboard element (<wc-chess-board>, etc.)
 * - Inspect DOM for square representations and orientation
 * - Reconstruct position and calculate legal check responses
 * - Render non-intrusive percentage-based visual highlights (Check, Last Move, Escapes, Responses)
 * - Enforce fair-play mode restrictions: fail-closed suppression in live competitive games
 * - Prevent duplicate observers and feedback loops
 */

(function () {
  'use strict';

  // Prevent duplicate observers and repeated initialization
  if (window.__CHESS_VISUAL_ASSISTANT_INITIALIZED__) {
    console.debug('[ChessVisualAssistant] Already initialized in this context. Skipping duplicate setup.');
    return;
  }
  window.__CHESS_VISUAL_ASSISTANT_INITIALIZED__ = true;

  console.info('[ChessVisualAssistant] Visual Assistant loaded on:', window.location.href);

  // Core detection configuration and state
  const CVA = {
    observer: null,
    debounceTimer: null,
    lastReport: null,
    onPageBadge: null,
    boardEl: null,

    // Position & move tracking
    lastSignature: null,
    lastPosition: null,
    lastPieces: null,
    lastMove: null,

    // Settings (master switch & individual toggles)
    settings: {
      enabled: true,
      showCheck: true,
      showLastMove: true,
      showResponses: true
    },

    // Selectors tested against Chess.com DOM architecture
    SELECTORS: [
      'wc-chess-board',
      'chess-board',
      '#board-layout-chessboard wc-chess-board',
      '#board-layout-main wc-chess-board',
      '#board-single',
      '#board-analysis-board',
      '.board'
    ]
  };

  /**
   * Scan the document for the active chessboard element.
   * @returns {HTMLElement|null}
   */
  function findBoardElement() {
    for (const selector of CVA.SELECTORS) {
      const el = document.querySelector(selector);
      if (el && el.isConnected) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 || el.tagName.toLowerCase() === 'wc-chess-board') {
          return el;
        }
      }
    }
    return null;
  }

  /**
   * Determine orientation based on board element classes and attributes.
   * @param {HTMLElement} board
   * @returns {'white' | 'black' | 'unknown'}
   */
  function detectOrientation(board) {
    if (!board) return 'unknown';

    // 1. Direct class check on the board element
    if (board.classList.contains('flipped')) {
      return 'black';
    }

    // 2. Check parent container classes
    const layout = board.closest('#board-layout-chessboard, .board-layout');
    if (layout && layout.classList.contains('flipped')) {
      return 'black';
    }

    // 3. Fallback check: Inspect SVG coordinate markers if available
    const coordsSvg = board.querySelector('svg.coordinates');
    if (coordsSvg) {
      const texts = Array.from(coordsSvg.querySelectorAll('text'));
      const bottomRankText = texts.find(t => t.textContent.trim() === '1' && parseFloat(t.getAttribute('y') || '0') > 50);
      if (bottomRankText) return 'white';
      const flippedBottomRankText = texts.find(t => t.textContent.trim() === '8' && parseFloat(t.getAttribute('y') || '0') > 50);
      if (flippedBottomRankText) return 'black';
    }

    return 'white';
  }

  /**
   * Inspect square representations in the DOM.
   * @param {HTMLElement} board
   * @returns {Object}
   */
  function inspectSquares(board) {
    if (!board) {
      return {
        domSquareCount: 0,
        geometricSquareCount: 0,
        activePieceCount: 0,
        activeHighlightCount: 0,
        representation: 'None (Board not found)',
        squareElementsFound: false
      };
    }

    const directSquareElements = board.querySelectorAll('.square:not(.piece):not(.highlight)');
    const anySquareElements = board.querySelectorAll('[class*="square-"]:not(.piece):not(.highlight)');

    const pieces = board.querySelectorAll('.piece');
    const highlights = board.querySelectorAll('.highlight:not(.cva-square)');

    const domSquareCount = directSquareElements.length || anySquareElements.length;

    let representation = '';
    if (domSquareCount >= 64) {
      representation = 'Direct DOM square elements (64 elements)';
    } else if (domSquareCount > 0) {
      representation = `Partial DOM square elements (${domSquareCount} found)`;
    } else {
      representation = 'No standalone square elements found (empty squares are not individual DOM nodes on this page).';
    }

    return {
      domSquareCount: domSquareCount,
      geometricSquareCount: 64,
      activePieceCount: pieces.length,
      activeHighlightCount: highlights.length,
      representation: representation,
      squareElementsFound: domSquareCount > 0
    };
  }

  /**
   * Run the complete board detection diagnostic and update visual highlights.
   * @returns {Object} Diagnostic report
   */
  function runDiagnostics() {
    const isChessCom = window.location.hostname.endsWith('chess.com');
    const errors = [];

    if (!isChessCom) {
      errors.push('Not currently on a Chess.com domain.');
    }

    const board = findBoardElement();
    let boardDetected = false;
    let bounds = null;
    let orientation = 'unknown';
    let squareInfo = inspectSquares(null);
    let boardTag = null;
    let boardId = null;
    let boardClasses = [];

    if (board) {
      boardDetected = true;
      boardTag = board.tagName.toLowerCase();
      boardId = board.id || null;
      boardClasses = Array.from(board.classList);

      const rect = board.getBoundingClientRect();
      bounds = {
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        top: Math.round(rect.top),
        bottom: Math.round(rect.bottom),
        left: Math.round(rect.left),
        right: Math.round(rect.right),
        isVisible: rect.width > 0 && rect.height > 0
      };

      if (!bounds.isVisible) {
        errors.push('Board element found in DOM but has 0 width or height (hidden/unrendered).');
      }

      orientation = detectOrientation(board);
      squareInfo = inspectSquares(board);
    } else {
      errors.push('No active chessboard element found with registered selectors.');
    }
    CVA.boardEl = board;

    // Detect game mode (fair play restrictions)
    const mode = globalThis.CVAOverlay
      ? globalThis.CVAOverlay.detectGameMode()
      : { mode: 'unverified', isAnalysisOrReview: false, allowAssistance: false, reason: 'Overlay module uninitialized' };

    const position = processPosition(board);

    // Apply visual highlights to the board
    if (globalThis.CVAOverlay) {
      if (board && CVA.settings.enabled && (!bounds || bounds.isVisible || bounds.width === 0)) {
        globalThis.CVAOverlay.renderHighlights({
          boardEl: board,
          orientation: orientation === 'unknown' ? 'white' : orientation,
          checkSquare: position ? position.checkSquare : null,
          lastMove: CVA.lastMove,
          kingEscapes: position && position.responses ? position.responses.kingEscapeSquares : [],
          otherResponses: position && position.responses ? position.responses.otherResponseSquares : [],
          mode: mode,
          settings: CVA.settings
        });
      } else {
        globalThis.CVAOverlay.clear(board);
      }
    }

    const report = {
      extensionLoaded: true,
      isChessCom: isChessCom,
      currentUrl: window.location.href,
      boardDetected: boardDetected,
      boardTag: boardTag,
      boardId: boardId,
      boardClasses: boardClasses,
      bounds: bounds,
      orientation: orientation,
      squareInfo: squareInfo,
      position: position,
      lastMove: CVA.lastMove,
      mode: mode,
      settings: CVA.settings,
      errors: errors,
      timestamp: Date.now()
    };

    CVA.lastReport = report;
    updateOnPageIndicator(report);

    return report;
  }

  /**
   * Phase 2 & 3: read piece placement, detect move transition, and compute check responses.
   * @param {Element|null} board
   * @returns {Object} compact position summary
   */
  function processPosition(board) {
    const base = { source: 'DOM .piece classes', readOk: false };
    if (!board) return Object.assign(base, { reason: 'No board.' });
    if (!globalThis.CVABoardReader || !globalThis.CVAPosition) {
      return Object.assign(base, { reason: 'Position modules failed to load.' });
    }

    const read = globalThis.CVABoardReader.readPieces(board);
    if (!read.ok) {
      CVA.lastSignature = null;
      CVA.lastPosition = null;
      CVA.lastPieces = null;
      return Object.assign(base, { reason: read.reason, elementCount: read.elementCount, samples: read.samples || [] });
    }

    // Rules-verified move transition detection
    if (CVA.lastPieces && globalThis.CVAPosition.findMoveTransition) {
      const transition = globalThis.CVAPosition.findMoveTransition(
        CVA.lastPieces,
        read.pieces,
        CVA.lastPosition ? CVA.lastPosition.sideToMove : null
      );
      if (transition) {
        CVA.lastMove = transition;
      } else {
        // Not a single legal move transition (e.g. board flipped, game reset, or manual setup)
        const prevSig = globalThis.CVAPosition.signature(CVA.lastPieces);
        const curSig = globalThis.CVAPosition.signature(read.pieces);
        if (prevSig !== curSig) {
          CVA.lastMove = null;
        }
      }
    }
    CVA.lastPieces = read.pieces;

    const sig = globalThis.CVAPosition.signature(read.pieces);
    if (sig === CVA.lastSignature && CVA.lastPosition) return CVA.lastPosition;

    let a;
    try {
      a = globalThis.CVAPosition.analyze(read.pieces);
    } catch (e) {
      return Object.assign(base, { readOk: true, reason: `Analysis error: ${e.message}` });
    }

    // Determine square of checked king
    let checkSquare = null;
    if (a.whiteInCheck) {
      const wK = read.pieces.find(p => p.color === 'w' && p.type === 'k');
      if (wK) checkSquare = wK.square;
    } else if (a.blackInCheck) {
      const bK = read.pieces.find(p => p.color === 'b' && p.type === 'k');
      if (bK) checkSquare = bK.square;
    }

    const r = a.responses;
    const summary = Object.assign(base, {
      readOk: true,
      pieceCount: read.pieces.length,
      valid: a.valid,
      placement: a.placement,
      fen: a.fen,
      sideToMove: a.sideToMove,
      sideToMoveSource: a.sideToMoveSource,
      whiteInCheck: a.whiteInCheck,
      blackInCheck: a.blackInCheck,
      checkSquare: checkSquare,
      checkers: a.checkers,
      doubleCheck: a.doubleCheck,
      checkmate: a.checkmate,
      stalemate: a.stalemate,
      legalMoveCount: a.legalMoves ? a.legalMoves.length : null,
      responses: r ? {
        kingMoves: r.kingMoves.map((m) => m.san),
        kingEscapeSquares: r.kingMoves.map((m) => m.to),
        captures: r.captures.map((m) => m.san),
        blocks: r.blocks.map((m) => m.san),
        otherResponseSquares: [...r.captures, ...r.blocks].map((m) => m.to),
        total: r.total,
        illegalKingSquares: r.illegalKingSquares
      } : null,
      warnings: a.warnings,
      errors: a.errors
    });

    CVA.lastSignature = sig;
    CVA.lastPosition = summary;
    console.info('[ChessVisualAssistant] Placement changed; analysis:', summary);
    return summary;
  }

  /**
   * Create or update on-page diagnostic badge.
   * @param {Object} report
   */
  function updateOnPageIndicator(report) {
    let badge = document.getElementById('cva-indicator');
    if (!badge) {
      badge = document.createElement('div');
      badge.id = 'cva-indicator';
      badge.className = 'cva-indicator cva-minimized';
      badge.innerHTML = `
        <div class="cva-indicator-header" id="cva-indicator-toggle">
          <span class="cva-indicator-dot"></span>
          <span class="cva-indicator-title">CVA Diagnostics</span>
          <button class="cva-indicator-btn" aria-label="Toggle">▼</button>
        </div>
        <div class="cva-indicator-body">
          <div class="cva-row">
            <span class="cva-label">Board:</span>
            <span class="cva-val" id="cva-board-status">Scanning...</span>
          </div>
          <div class="cva-row">
            <span class="cva-label">Orientation:</span>
            <span class="cva-val" id="cva-orientation">-</span>
          </div>
          <div class="cva-row">
            <span class="cva-label">Mode:</span>
            <span class="cva-val" id="cva-mode">-</span>
          </div>
          <div class="cva-row">
            <span class="cva-label">Check State:</span>
            <span class="cva-val" id="cva-check-status">-</span>
          </div>
          <div class="cva-footer">
            <span id="cva-footer-state">Phase 3 Integrated</span>
            <span id="cva-footer-toggle">Master: ON</span>
          </div>
        </div>
      `;
      document.body.appendChild(badge);

      const header = badge.querySelector('#cva-indicator-toggle');
      header.addEventListener('click', (e) => {
        e.stopPropagation();
        badge.classList.toggle('cva-minimized');
      });

      CVA.onPageBadge = badge;
    }

    const set = (sel, text) => {
      const el = badge.querySelector(sel);
      if (el && el.textContent !== text) el.textContent = text;
    };
    const dot = badge.querySelector('.cva-indicator-dot');
    const setDot = (cls) => {
      const c = 'cva-indicator-dot ' + cls;
      if (dot.className !== c) dot.className = c;
    };

    if (!CVA.settings.enabled) {
      setDot('cva-dot-disabled');
      set('#cva-board-status', 'Overlays Disabled');
      set('#cva-orientation', '-');
      set('#cva-mode', report.mode ? report.mode.mode : '-');
      set('#cva-check-status', 'Disabled');
      set('#cva-footer-toggle', 'Master: OFF');
      return;
    }

    set('#cva-footer-toggle', 'Master: ON');

    if (report.boardDetected && report.bounds && report.bounds.isVisible) {
      setDot('cva-dot-success');
      set('#cva-board-status', `${report.boardTag}${report.boardId ? '#' + report.boardId : ''} (${report.bounds.width}×${report.bounds.height})`);
      set('#cva-orientation', report.orientation.toUpperCase());
      set('#cva-mode', report.mode ? (report.mode.allowAssistance ? 'ANALYSIS' : 'LIVE (FAIR-PLAY)') : '-');

      const pos = report.position;
      if (pos && pos.readOk) {
        if (pos.checkmate) set('#cva-check-status', 'CHECKMATE');
        else if (pos.stalemate) set('#cva-check-status', 'STALEMATE');
        else if (pos.whiteInCheck) set('#cva-check-status', `White Check (${pos.checkSquare || ''})`);
        else if (pos.blackInCheck) set('#cva-check-status', `Black Check (${pos.checkSquare || ''})`);
        else set('#cva-check-status', 'None');
      } else {
        set('#cva-check-status', '-');
      }
    } else {
      setDot('cva-dot-warning');
      set('#cva-board-status', report.boardDetected ? 'Hidden/0px' : 'Not detected');
      set('#cva-orientation', '-');
      set('#cva-mode', '-');
      set('#cva-check-status', '-');
    }
  }

  /**
   * Throttled observer callback to detect board appearance/modifications without starvation.
   */
  function handleDomMutation() {
    if (CVA.debounceTimer) return;
    CVA.debounceTimer = setTimeout(() => {
      CVA.debounceTimer = null;
      runDiagnostics();
    }, 150);
  }

  const BOARD_SELECTOR = CVA.SELECTORS.join(',');

  function nodeHasBoard(node) {
    if (!node || node.nodeType !== 1) return false;
    return (node.matches && node.matches(BOARD_SELECTOR)) ||
      (node.querySelector && !!node.querySelector(BOARD_SELECTOR));
  }

  function isRelevantMutation(mutation) {
    const target = mutation.target;
    // Exclude extension's own badge and overlay mutations
    if (CVA.onPageBadge && CVA.onPageBadge.contains(target)) return false;
    if (target.id === 'cva-overlay' || (target.classList && target.classList.contains('cva-square'))) return false;

    const board = CVA.boardEl;
    if (board && !board.isConnected) return true;
    if (board && board.contains(target)) return true;

    if (mutation.type === 'childList') {
      for (const n of mutation.addedNodes) if (nodeHasBoard(n)) return true;
      for (const n of mutation.removedNodes) if (nodeHasBoard(n)) return true;
    }
    return false;
  }

  /**
   * Set up MutationObserver to monitor dynamic board changes.
   */
  function setupObserver() {
    if (CVA.observer) {
      CVA.observer.disconnect();
      CVA.observer = null;
    }

    CVA.observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (isRelevantMutation(mutation)) {
          handleDomMutation();
          return;
        }
      }
    });

    CVA.observer.observe(document.body || document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'id']
    });

    window.addEventListener('resize', handleDomMutation, { passive: true });
  }

  /**
   * Setup Chrome runtime messaging for communication with extension popup.
   */
  function setupMessageListener() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message && message.action === 'GET_DIAGNOSTICS') {
        const report = runDiagnostics();
        sendResponse({ success: true, report: report });
        return true;
      }

      if (message && message.action === 'TRIGGER_REDETECT') {
        const report = runDiagnostics();
        sendResponse({ success: true, report: report });
        return true;
      }

      if (message && message.action === 'UPDATE_SETTINGS') {
        if (message.settings) {
          CVA.settings = Object.assign({}, CVA.settings, message.settings);
        }
        const report = runDiagnostics();
        sendResponse({ success: true, report: report });
        return true;
      }
    });
  }

  /**
   * Load persisted settings from Chrome storage
   */
  function loadStoredSettings() {
    if (typeof chrome !== 'undefined' && chrome.storage && (chrome.storage.sync || chrome.storage.local)) {
      const storage = chrome.storage.sync || chrome.storage.local;
      storage.get(['cva_settings'], (result) => {
        if (result && result.cva_settings) {
          CVA.settings = Object.assign({}, CVA.settings, result.cva_settings);
          runDiagnostics();
        }
      });
    }
  }

  // Initial execution
  loadStoredSettings();
  runDiagnostics();
  setupObserver();
  setupMessageListener();

})();
