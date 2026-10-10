/**
 * Phase 3 automated tests for overlay.js
 * Tests square geometry, fair-play mode detection, highlight priority, and fair-play suppression.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { JSDOM } = require('jsdom');

const {
  squareToCoordinates,
  detectGameMode,
  renderHighlights,
  clear,
  destroy
} = require(path.join(__dirname, '..', 'chess-visual-assistant', 'overlay.js'));

test('squareToCoordinates calculates exact percentage coordinates in White orientation', () => {
  // In White orientation:
  // a1 = col 0, rank 1 -> row = 8 - 1 = 7 -> left: 0%, top: 87.5%
  // h8 = col 7, rank 8 -> row = 8 - 8 = 0 -> left: 87.5%, top: 0%
  // e4 = col 4, rank 4 -> row = 8 - 4 = 4 -> left: 50%, top: 50%
  const a1 = squareToCoordinates('a1', 'white');
  assert.deepEqual(a1, { left: '0%', top: '87.5%', width: '12.5%', height: '12.5%', col: 0, row: 7 });

  const h8 = squareToCoordinates('h8', 'white');
  assert.deepEqual(h8, { left: '87.5%', top: '0%', width: '12.5%', height: '12.5%', col: 7, row: 0 });

  const e4 = squareToCoordinates('e4', 'white');
  assert.deepEqual(e4, { left: '50%', top: '50%', width: '12.5%', height: '12.5%', col: 4, row: 4 });
});

test('squareToCoordinates calculates exact percentage coordinates in Black orientation', () => {
  // In Black orientation (flipped):
  // a1 = col = 7 - 0 = 7, row = 1 - 1 = 0 -> left: 87.5%, top: 0%
  // h8 = col = 7 - 7 = 0, row = 8 - 1 = 7 -> left: 0%, top: 87.5%
  // e4 = col = 7 - 4 = 3, row = 4 - 1 = 3 -> left: 37.5%, top: 37.5%
  const a1 = squareToCoordinates('a1', 'black');
  assert.deepEqual(a1, { left: '87.5%', top: '0%', width: '12.5%', height: '12.5%', col: 7, row: 0 });

  const h8 = squareToCoordinates('h8', 'black');
  assert.deepEqual(h8, { left: '0%', top: '87.5%', width: '12.5%', height: '12.5%', col: 0, row: 7 });

  const e4 = squareToCoordinates('e4', 'black');
  assert.deepEqual(e4, { left: '37.5%', top: '37.5%', width: '12.5%', height: '12.5%', col: 3, row: 3 });
});

test('detectGameMode identifies analysis and review environments', () => {
  const analysisMode = detectGameMode({ pathname: '/analysis' }, { querySelector: () => null });
  assert.equal(analysisMode.allowAssistance, true);
  assert.equal(analysisMode.mode, 'analysis');

  const reviewMode = detectGameMode({ pathname: '/game/review/12345' }, { querySelector: () => null });
  assert.equal(reviewMode.allowAssistance, true);
  assert.equal(reviewMode.mode, 'review');

  const classroomMode = detectGameMode({ pathname: '/classroom/lesson-1' }, { querySelector: () => null });
  assert.equal(classroomMode.allowAssistance, true);
  assert.equal(classroomMode.mode, 'classroom');
});

test('detectGameMode strictly fails closed on live play URLs and active game clocks', () => {
  // 1. Live play URL
  const liveUrlMode = detectGameMode({ pathname: '/play/online' }, { querySelector: () => null });
  assert.equal(liveUrlMode.allowAssistance, false);
  assert.equal(liveUrlMode.mode, 'live_game');

  // 2. Active player clock present in DOM
  const clockMockDoc = {
    querySelector: (sel) => (sel.includes('clock') ? {} : null)
  };
  const liveClockMode = detectGameMode({ pathname: '/analysis' }, clockMockDoc);
  assert.equal(liveClockMode.allowAssistance, false);
  assert.equal(liveClockMode.mode, 'live_game');

  // 3. Resign button present in DOM
  const resignMockDoc = {
    querySelector: (sel) => (sel.includes('resign') ? {} : null)
  };
  const liveResignMode = detectGameMode({ pathname: '/analysis' }, resignMockDoc);
  assert.equal(liveResignMode.allowAssistance, false);
  assert.equal(liveResignMode.mode, 'live_game');

  // 4. Ambiguous / unknown URL fails closed
  const unknownMode = detectGameMode({ pathname: '/forum/general' }, { querySelector: () => null });
  assert.equal(unknownMode.allowAssistance, false);
  assert.equal(unknownMode.mode, 'unverified');
});

test('renderHighlights renders Red check, Green escapes, Blue responses, and Amber last moves', () => {
  const dom = new JSDOM('<!DOCTYPE html><wc-chess-board></wc-chess-board>');
  const boardEl = dom.window.document.querySelector('wc-chess-board');

  renderHighlights({
    boardEl: boardEl,
    orientation: 'white',
    checkSquare: 'e1',
    lastMove: { from: 'e7', to: 'e5' },
    kingEscapes: ['d2', 'f2'],
    otherResponses: ['e2'],
    mode: { allowAssistance: true },
    settings: { enabled: true, showCheck: true, showLastMove: true, showResponses: true }
  });

  const overlay = boardEl.querySelector('#cva-overlay');
  assert.ok(overlay, 'Overlay container created');

  const checkSq = overlay.querySelector('[data-square="e1"]');
  assert.ok(checkSq && checkSq.classList.contains('cva-square-check'), 'e1 has Red check highlight');

  const lastFrom = overlay.querySelector('[data-square="e7"]');
  assert.ok(lastFrom && lastFrom.classList.contains('cva-square-last-move') && lastFrom.classList.contains('cva-last-from'));

  const lastTo = overlay.querySelector('[data-square="e5"]');
  assert.ok(lastTo && lastTo.classList.contains('cva-square-last-move') && lastTo.classList.contains('cva-last-to'));

  const escapeSq = overlay.querySelector('[data-square="d2"]');
  assert.ok(escapeSq && escapeSq.classList.contains('cva-square-escape'), 'd2 has Green escape highlight');

  const responseSq = overlay.querySelector('[data-square="e2"]');
  assert.ok(responseSq && responseSq.classList.contains('cva-square-response'), 'e2 has Blue response highlight');
});

test('renderHighlights enforces fair-play suppression during competitive games', () => {
  const dom = new JSDOM('<!DOCTYPE html><wc-chess-board></wc-chess-board>');
  const boardEl = dom.window.document.querySelector('wc-chess-board');

  renderHighlights({
    boardEl: boardEl,
    orientation: 'white',
    checkSquare: 'e1',
    lastMove: { from: 'e7', to: 'e5' },
    kingEscapes: ['d2', 'f2'],
    otherResponses: ['e2'],
    mode: { allowAssistance: false }, // Competitive Live Game!
    settings: { enabled: true, showCheck: true, showLastMove: true, showResponses: true }
  });

  const overlay = boardEl.querySelector('#cva-overlay');
  // Red check and Amber last-move allowed
  assert.ok(overlay.querySelector('[data-square="e1"]'), 'Red check preserved');
  assert.ok(overlay.querySelector('[data-square="e7"]'), 'Last-move from preserved');
  assert.ok(overlay.querySelector('[data-square="e5"]'), 'Last-move to preserved');

  // Green escapes and Blue responses MUST BE SUPPRESSED
  assert.equal(overlay.querySelector('[data-square="d2"]'), null, 'Escape d2 suppressed in competitive mode');
  assert.equal(overlay.querySelector('[data-square="f2"]'), null, 'Escape f2 suppressed in competitive mode');
  assert.equal(overlay.querySelector('[data-square="e2"]'), null, 'Response e2 suppressed in competitive mode');
});

test('renderHighlights dual conflict resolution and master disable', () => {
  const dom = new JSDOM('<!DOCTYPE html><wc-chess-board></wc-chess-board>');
  const boardEl = dom.window.document.querySelector('wc-chess-board');

  // Dual target square (both king escape and piece capture)
  renderHighlights({
    boardEl: boardEl,
    orientation: 'white',
    kingEscapes: ['d5'],
    otherResponses: ['d5'],
    mode: { allowAssistance: true },
    settings: { enabled: true, showCheck: true, showLastMove: true, showResponses: true }
  });

  const overlay = boardEl.querySelector('#cva-overlay');
  const dualSq = overlay.querySelector('[data-square="d5"]');
  assert.ok(dualSq && dualSq.classList.contains('cva-square-dual'), 'd5 has dual response styling');

  // Master disable
  renderHighlights({
    boardEl: boardEl,
    settings: { enabled: false }
  });
  assert.equal(overlay.children.length, 0, 'Disabling extension removes all visual highlights');
});
