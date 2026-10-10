/**
 * Tests for the pure class-parsing part of board-reader.js.
 * NOTE: these only prove the parser handles the ASSUMED class format.
 * They do not prove Chess.com actually uses that format (see README).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { parsePieceClasses } = require(path.join(__dirname, '..', 'chess-visual-assistant', 'board-reader.js'));

test('parses piece code and square-FR class (file digit, rank digit)', () => {
  assert.deepEqual(parsePieceClasses(['piece', 'wp', 'square-52']), { color: 'w', type: 'p', square: 'e2' });
  assert.deepEqual(parsePieceClasses(['piece', 'square-18', 'br']), { color: 'b', type: 'r', square: 'a8' });
  assert.deepEqual(parsePieceClasses(['piece', 'bk', 'square-85', 'dragging']), { color: 'b', type: 'k', square: 'h5' });
});

test('rejects incomplete or ambiguous class lists', () => {
  assert.equal(parsePieceClasses(['piece', 'wp']), null);
  assert.equal(parsePieceClasses(['piece', 'square-52']), null);
  assert.equal(parsePieceClasses(['piece', 'wp', 'square-52', 'square-54']), null);
  assert.equal(parsePieceClasses(['piece', 'wp', 'bq', 'square-52']), null);
  assert.equal(parsePieceClasses(['piece', 'wp', 'square-92']), null);
});
