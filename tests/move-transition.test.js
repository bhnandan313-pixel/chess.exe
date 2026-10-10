/**
 * Tests for rules-verified move transition detection in position.js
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

test('findMoveTransition identifies standard pawn push e2-e4', () => {
  const p1 = P.placementToPieces('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR');
  const p2 = P.placementToPieces('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR');

  const move = P.findMoveTransition(p1, p2, 'w');
  assert.ok(move, 'Move detected');
  assert.equal(move.from, 'e2');
  assert.equal(move.to, 'e4');
  assert.equal(move.san, 'e4');
  assert.equal(move.color, 'w');
});

test('findMoveTransition identifies black response e7-e5', () => {
  const p1 = P.placementToPieces('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR');
  const p2 = P.placementToPieces('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR');

  const move = P.findMoveTransition(p1, p2, 'b');
  assert.ok(move, 'Black move detected');
  assert.equal(move.from, 'e7');
  assert.equal(move.to, 'e5');
  assert.equal(move.san, 'e5');
  assert.equal(move.color, 'b');
});

test('findMoveTransition identifies castling move O-O', () => {
  const p1 = P.placementToPieces('r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R');
  const p2 = P.placementToPieces('r1bq1rk1/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R');

  const move = P.findMoveTransition(p1, p2, 'b');
  assert.ok(move, 'Black O-O detected');
  assert.equal(move.from, 'e8');
  assert.equal(move.to, 'g8');
  assert.equal(move.san, 'O-O');
});

test('findMoveTransition identifies capture move exd4', () => {
  const p1 = P.placementToPieces('rnbqkbnr/ppp2ppp/8/3pp3/3PP3/8/PPP2PPP/RNBQKBNR');
  const p2 = P.placementToPieces('rnbqkbnr/ppp2ppp/8/3p4/3pP3/8/PPP2PPP/RNBQKBNR');

  const move = P.findMoveTransition(p1, p2, 'b');
  assert.ok(move, 'exd4 detected');
  assert.equal(move.from, 'e5');
  assert.equal(move.to, 'd4');
  assert.equal(move.san, 'exd4');
});

test('findMoveTransition rejects arbitrary mutations and board resets', () => {
  const p1 = P.placementToPieces('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR');
  // Arbitrary impossible change: three pawns vanished and king teleported
  const p2 = P.placementToPieces('rnbqkbnr/8/8/8/8/8/PPPP1PPP/RNBQ1KNR');

  const move = P.findMoveTransition(p1, p2, 'b');
  assert.equal(move, null, 'Arbitrary mutation returns null');

  // Identical position
  const identical = P.findMoveTransition(p1, p1, 'w');
  assert.equal(identical, null, 'Identical position returns null');
});
