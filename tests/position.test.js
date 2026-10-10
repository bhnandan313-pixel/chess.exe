/**
 * Phase 2 tests for chess-visual-assistant/position.js
 * Run with:  npm test   (node --test tests/)
 *
 * Loads the SAME vendored lib/chess.js file that the extension ships, via vm,
 * so the tests exercise the exact code that runs in the content script.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const EXT = path.join(__dirname, '..', 'chess-visual-assistant');
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(EXT, 'lib', 'chess.js'), 'utf8'), sandbox);
const P = require(path.join(EXT, 'position.js')).create(sandbox.CVAChessJS);

const sans = (list) => list.map((m) => m.san).sort();

test('White in check: king moves, capture and blocks classified without double counting', () => {
  // Black Re5 checks White Ke1 along the e-file.
  const r = P.analyzeFen('4k3/8/8/R3r3/8/2N5/8/4K3 w - - 0 1');
  assert.equal(r.valid, true);
  assert.equal(r.whiteInCheck, true);
  assert.equal(r.blackInCheck, false);
  assert.deepEqual(r.checkers, ['e5']);
  assert.equal(r.doubleCheck, false);
  assert.deepEqual(sans(r.responses.kingMoves), ['Kd1', 'Kd2', 'Kf1', 'Kf2']);
  assert.deepEqual(sans(r.responses.captures), ['Rxe5+']);
  assert.deepEqual(sans(r.responses.blocks), ['Ne2', 'Ne4']);
  assert.equal(r.responses.total, 7);
  assert.equal(r.responses.total, r.legalMoves.length, 'every legal move appears in exactly one bucket');
  assert.deepEqual(r.responses.illegalKingSquares, [{ square: 'e2', reason: 'square attacked' }]);
  assert.deepEqual(r.responses.verificationFailures, []);
});

test('Black in check: pinned queen cannot block; capture and knight blocks found', () => {
  // White Bb5 checks Black Ke8; Black Qe7 is pinned by White Re1.
  const r = P.analyzeFen('1n2k3/4q3/8/1B4r1/8/8/8/4R2K b - - 0 1');
  assert.equal(r.valid, true);
  assert.equal(r.blackInCheck, true);
  assert.equal(r.whiteInCheck, false);
  assert.deepEqual(r.checkers, ['b5']);
  assert.deepEqual(sans(r.responses.kingMoves), ['Kd8', 'Kf7', 'Kf8']);
  assert.deepEqual(sans(r.responses.captures), ['Rxb5']);
  assert.deepEqual(sans(r.responses.blocks), ['Nc6', 'Nd7']);
  assert.equal(r.legalMoves.filter((m) => m.piece === 'q').length, 0, 'pinned queen has no legal moves');
  assert.equal(r.responses.total, r.legalMoves.length);
});

test('Double check: only king moves are legal', () => {
  // Nd6 and Re1 both check Ke8. Qe2 (block) and Qxd6 (capture) are geometrically possible but illegal.
  const r = P.analyzeFen('4k3/8/q2N4/8/8/8/8/4R1K1 b - - 0 1');
  assert.equal(r.doubleCheck, true);
  assert.deepEqual([...r.checkers].sort(), ['d6', 'e1']);
  assert.deepEqual(sans(r.responses.kingMoves), ['Kd7', 'Kd8', 'Kf8']);
  assert.equal(r.responses.captures.length, 0);
  assert.equal(r.responses.blocks.length, 0);
  assert.ok(!r.legalMoves.some((m) => m.san.startsWith('Q')));
  const illegal = Object.fromEntries(r.responses.illegalKingSquares.map((x) => [x.square, x.reason]));
  assert.equal(illegal.e7, 'square attacked');
  assert.equal(illegal.f7, 'square attacked');
});

test('Checkmate: back-rank mate and Fool\'s mate report zero responses', () => {
  const backRank = P.analyzeFen('R5k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1');
  assert.equal(backRank.checkmate, true);
  assert.equal(backRank.legalMoves.length, 0);
  assert.equal(backRank.responses.total, 0);

  const fools = P.analyzeFen('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
  assert.equal(fools.checkmate, true);
  assert.equal(fools.whiteInCheck, true);
  assert.deepEqual(fools.checkers, ['h4']);
  assert.equal(fools.responses.total, 0);
});

test('Stalemate: not in check and no legal moves', () => {
  const r = P.analyzeFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  assert.equal(r.stalemate, true);
  assert.equal(r.checkmate, false);
  assert.equal(r.blackInCheck, false);
  assert.equal(r.legalMoves.length, 0);
  assert.equal(r.responses, null);
});

test('Geometrically possible king moves that are illegal (attacked squares and x-ray)', () => {
  // Ra4 checks Ke4 along the 4th rank; Bc8 covers f5. f4 is "safe" now but stays on the rook's line.
  const r = P.analyzeFen('2b4k/8/8/8/r3K3/8/8/8 w - - 0 1');
  assert.deepEqual(sans(r.responses.kingMoves), ['Kd3', 'Kd5', 'Ke3', 'Ke5', 'Kf3']);
  const illegal = Object.fromEntries(r.responses.illegalKingSquares.map((x) => [x.square, x.reason]));
  assert.deepEqual(Object.keys(illegal).sort(), ['d4', 'f4', 'f5']);
  assert.equal(illegal.d4, 'square attacked');
  assert.equal(illegal.f5, 'square attacked');
  assert.equal(illegal.f4, 'still on the checking line (x-ray through the king)');
});

test('En passant capture of the checking pawn is a capture response when the e.p. square is known', () => {
  const r = P.analyzeFen('8/8/8/3pP3/4K3/8/8/7k w - d6 0 2');
  assert.deepEqual(r.checkers, ['d5']);
  const ep = r.responses.captures.find((m) => m.isEnPassant);
  assert.ok(ep, 'exd6 e.p. must be listed');
  assert.equal(ep.san, 'exd6');
  assert.equal(ep.capturesChecker, true);
  // King capture of the checker is counted once, as a king move.
  assert.ok(r.responses.kingMoves.some((m) => m.san === 'Kxd5' && m.capturesChecker));
  assert.ok(!r.responses.captures.some((m) => m.san === 'Kxd5'));
});

test('Same position from a bare piece list (DOM-style input): side deduced from check, e.p. flagged as unknown', () => {
  const pieces = P.placementToPieces('8/8/8/3pP3/4K3/8/8/7k');
  const r = P.analyze(pieces);
  assert.equal(r.sideToMove, 'w');
  assert.equal(r.sideToMoveSource, 'deduced-from-check');
  assert.ok(!r.legalMoves.some((m) => m.isEnPassant), 'no e.p. move without known e.p. square');
  assert.ok(r.warnings.some((w) => w.includes('En-passant status unknown') && w.includes('checking pawn')));
});

test('Castling is never offered while in check', () => {
  const r = P.analyzeFen('r3k2r/8/8/8/1b6/8/8/R3K2R w KQkq - 0 1');
  assert.equal(r.whiteInCheck, true);
  assert.ok(!r.legalMoves.some((m) => m.isCastle));
  assert.deepEqual(sans(r.responses.captures), []);
  assert.deepEqual(sans(r.responses.blocks), []); // c3/d2 interpositions need a piece that can reach them; none can
});

test('Known move counts: start position = 20, Kiwipete perft(1) = 48', () => {
  assert.equal(P.analyzeFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1').legalMoves.length, 20);
  assert.equal(
    P.analyzeFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1').legalMoves.length,
    48
  );
});

test('Side to move unknown and no check: no legal moves are calculated', () => {
  const r = P.analyze(P.placementToPieces('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'));
  assert.equal(r.valid, true);
  assert.equal(r.sideToMove, 'unknown');
  assert.equal(r.legalMoves, null);
  assert.equal(r.whiteInCheck, false);
  assert.equal(r.blackInCheck, false);
});

test('Invalid positions are rejected rather than analyzed', () => {
  const twoKings = P.analyze(P.placementToPieces('4k3/8/8/8/8/8/8/K3K3'));
  assert.equal(twoKings.valid, false);
  assert.ok(twoKings.errors.some((e) => e.includes('exactly one king')));

  const bothChecked = P.analyze(P.placementToPieces('4k3/8/8/8/8/8/8/4K2r').concat([{ square: 'e5', color: 'w', type: 'r' }]));
  assert.equal(bothChecked.valid, false);

  const control = P.analyzeFen('4k3/8/8/8/8/8/8/R3K3 w - - 0 1');
  assert.equal(control.valid, true); // control: legal quiet position is accepted

  const wrongSide = P.analyze(P.placementToPieces('4k3/8/8/8/8/8/8/4K2r'), { sideToMove: 'b' });
  assert.equal(wrongSide.valid, false);
  assert.ok(wrongSide.errors[0].includes('conflicts with check status'));

  const adjacent = P.analyze(P.placementToPieces('8/8/8/8/8/8/8/3Kk3'));
  assert.equal(adjacent.valid, false);

  const duplicate = P.analyze([
    { square: 'e1', color: 'w', type: 'k' },
    { square: 'e8', color: 'b', type: 'k' },
    { square: 'd4', color: 'w', type: 'n' },
    { square: 'd4', color: 'b', type: 'p' }
  ]);
  assert.equal(duplicate.valid, false);
  assert.ok(duplicate.errors.some((e) => e.includes('Two pieces reported on d4')));
});
