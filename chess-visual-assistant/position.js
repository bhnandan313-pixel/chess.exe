/**
 * Chess Visual Assistant - Phase 2 Position Processing Module
 *
 * Pure chess-rules layer. It has NO DOM access and does not know where the
 * piece list came from, so it can be unit-tested independently of Chess.com.
 *
 * Input:  an array of pieces [{ square: 'e4', color: 'w'|'b', type: 'p'|'n'|'b'|'r'|'q'|'k' }]
 *         plus optional context { sideToMove, castling, enPassant } when known.
 * Output: a report describing validity, check status, legal moves (only when the
 *         side to move is known) and a classification of check-resolving moves.
 *
 * Side-to-move policy (no guessing):
 *   - If the caller supplies sideToMove, it is used (and validated).
 *   - Otherwise, if exactly one king is in check, that side MUST be to move in any
 *     legal position, so it is deduced by rule.
 *   - Otherwise sideToMove is 'unknown' and no legal moves are calculated.
 *
 * Depends on chess.js (vendored at lib/chess.js, exposed as global CVAChessJS).
 */
(function (root) {
  'use strict';

  const FILES = 'abcdefgh';
  const PIECE_TYPES = ['p', 'n', 'b', 'r', 'q', 'k'];

  function create(ChessLib) {
    if (!ChessLib || typeof ChessLib.Chess !== 'function') {
      throw new Error('CVAPosition: chess.js library (Chess constructor) not available.');
    }
    const Chess = ChessLib.Chess;
    const validateFen = ChessLib.validateFen;

    const other = (c) => (c === 'w' ? 'b' : 'w');

    function isSquare(sq) {
      return typeof sq === 'string' && /^[a-h][1-8]$/.test(sq);
    }

    /** Convert a piece list into the FEN piece-placement field. */
    function piecesToPlacement(pieces) {
      const grid = Array.from({ length: 8 }, () => Array(8).fill(null));
      for (const p of pieces) {
        const f = FILES.indexOf(p.square[0]);
        const r = parseInt(p.square[1], 10) - 1;
        const ch = p.color === 'w' ? p.type.toUpperCase() : p.type;
        grid[r][f] = ch;
      }
      const rows = [];
      for (let r = 7; r >= 0; r--) {
        let row = '';
        let empty = 0;
        for (let f = 0; f < 8; f++) {
          const ch = grid[r][f];
          if (!ch) { empty++; continue; }
          if (empty) { row += empty; empty = 0; }
          row += ch;
        }
        if (empty) row += empty;
        rows.push(row);
      }
      return rows.join('/');
    }

    /** Parse a FEN placement field into a piece list (used by tests and callers holding FENs). */
    function placementToPieces(placement) {
      const pieces = [];
      const rows = placement.split('/');
      if (rows.length !== 8) throw new Error('Placement must have 8 ranks');
      rows.forEach((row, i) => {
        const rank = 8 - i;
        let f = 0;
        for (const ch of row) {
          if (/\d/.test(ch)) { f += parseInt(ch, 10); continue; }
          pieces.push({
            square: FILES[f] + rank,
            color: ch === ch.toUpperCase() ? 'w' : 'b',
            type: ch.toLowerCase()
          });
          f++;
        }
      });
      return pieces;
    }

    /**
     * Structural validation of a raw piece list, independent of chess.js.
     * Returns a list of error strings (empty when structurally sane).
     */
    function validatePieces(pieces) {
      const errors = [];
      if (!Array.isArray(pieces)) return ['Piece list is not an array.'];
      const seen = new Map();
      const count = { w: { total: 0 }, b: { total: 0 } };
      for (const p of pieces) {
        if (!p || !isSquare(p.square) || (p.color !== 'w' && p.color !== 'b') || !PIECE_TYPES.includes(p.type)) {
          errors.push(`Malformed piece entry: ${JSON.stringify(p)}`);
          continue;
        }
        if (seen.has(p.square)) {
          errors.push(`Two pieces reported on ${p.square} (${seen.get(p.square)} and ${p.color}${p.type}).`);
        }
        seen.set(p.square, p.color + p.type);
        count[p.color].total++;
        count[p.color][p.type] = (count[p.color][p.type] || 0) + 1;
        if (p.type === 'p' && (p.square[1] === '1' || p.square[1] === '8')) {
          errors.push(`Pawn on back rank at ${p.square}.`);
        }
      }
      for (const c of ['w', 'b']) {
        const name = c === 'w' ? 'White' : 'Black';
        if ((count[c].k || 0) !== 1) errors.push(`${name} must have exactly one king (found ${count[c].k || 0}).`);
        if (count[c].total > 16) errors.push(`${name} has more than 16 pieces (${count[c].total}).`);
        if ((count[c].p || 0) > 8) errors.push(`${name} has more than 8 pawns (${count[c].p}).`);
      }
      return errors;
    }

    function findKing(pieces, color) {
      const k = pieces.find((p) => p.color === color && p.type === 'k');
      return k ? k.square : null;
    }

    function squareDistance(a, b) {
      return Math.max(
        Math.abs(FILES.indexOf(a[0]) - FILES.indexOf(b[0])),
        Math.abs(parseInt(a[1], 10) - parseInt(b[1], 10))
      );
    }

    /** All on-board squares adjacent to `sq`. */
    function adjacentSquares(sq) {
      const f = FILES.indexOf(sq[0]);
      const r = parseInt(sq[1], 10);
      const out = [];
      for (let df = -1; df <= 1; df++) {
        for (let dr = -1; dr <= 1; dr++) {
          if (!df && !dr) continue;
          const nf = f + df;
          const nr = r + dr;
          if (nf >= 0 && nf < 8 && nr >= 1 && nr <= 8) out.push(FILES[nf] + nr);
        }
      }
      return out;
    }

    /** Square of the piece removed by a move (differs from `to` only for en passant). */
    function capturedSquare(move) {
      if (!move.captured) return null;
      if (move.flags.includes('e')) return move.to[0] + move.from[1];
      return move.to;
    }

    function simplifyMove(m) {
      return {
        san: m.san,
        lan: m.lan,
        from: m.from,
        to: m.to,
        piece: m.piece,
        color: m.color,
        captured: m.captured || null,
        promotion: m.promotion || null,
        isEnPassant: m.flags.includes('e'),
        isCastle: m.flags.includes('k') || m.flags.includes('q')
      };
    }

    /**
     * Cases where the DOM-derived position cannot represent moves that may exist:
     * castling rights and the en-passant square are not visible in a piece list.
     */
    function detectMissingContext(pieces, turn, ctx, inCheck, checkers, board) {
      const notes = [];
      const at = (sq) => pieces.find((p) => p.square === sq);

      if (!ctx.castlingKnown && !inCheck) {
        const homeRank = turn === 'w' ? '1' : '8';
        const king = at('e' + homeRank);
        const kingHome = king && king.color === turn && king.type === 'k';
        const rookA = at('a' + homeRank);
        const rookH = at('h' + homeRank);
        const rookHome = (r) => r && r.color === turn && r.type === 'r';
        if (kingHome && (rookHome(rookA) || rookHome(rookH))) {
          notes.push('Castling rights are unknown (not visible in the piece layout); castling moves were NOT included.');
        }
      }

      if (!ctx.enPassantKnown) {
        // An en-passant capture exists only if the opponent's last move was a double pawn push.
        // We can only flag candidates: an enemy pawn on its double-push rank with an own pawn beside it.
        const enemy = other(turn);
        const rank = enemy === 'w' ? '4' : '5';
        const startRank = enemy === 'w' ? '2' : '7';
        const passRank = enemy === 'w' ? '3' : '6';
        const candidates = [];
        for (const p of pieces) {
          if (p.color !== enemy || p.type !== 'p' || p.square[1] !== rank) continue;
          const f = FILES.indexOf(p.square[0]);
          if (at(p.square[0] + startRank) || at(p.square[0] + passRank)) continue;
          const neighbours = [f - 1, f + 1].filter((x) => x >= 0 && x < 8).map((x) => at(FILES[x] + rank));
          if (neighbours.some((n) => n && n.color === turn && n.type === 'p')) {
            candidates.push(p.square);
          }
        }
        if (candidates.length) {
          const checkerIsCandidate = inCheck && checkers.some((c) => candidates.includes(c));
          notes.push(
            `En-passant status unknown: pawn(s) on ${candidates.join(', ')} may have just double-pushed. ` +
            'En-passant captures were NOT included' +
            (checkerIsCandidate ? ' — this could hide a legal capture of the checking pawn.' : '.')
          );
        }
      }
      return notes;
    }

    /**
     * Main entry point.
     * @param {Array} pieces
     * @param {Object} [context] { sideToMove: 'w'|'b', castling: 'KQkq'|'-', enPassant: 'e3'|'-' }
     */
    function analyze(pieces, context) {
      const ctx = context || {};
      const report = {
        valid: false,
        errors: [],
        warnings: [],
        placement: null,
        fen: null,
        sideToMove: 'unknown',
        sideToMoveSource: 'unknown',
        whiteInCheck: null,
        blackInCheck: null,
        checkers: [],
        doubleCheck: false,
        checkmate: false,
        stalemate: false,
        legalMoves: null,
        responses: null
      };

      const structural = validatePieces(pieces);
      if (structural.length) {
        report.errors.push(...structural);
        return report;
      }

      report.placement = piecesToPlacement(pieces);
      const wK = findKing(pieces, 'w');
      const bK = findKing(pieces, 'b');

      if (squareDistance(wK, bK) <= 1) {
        report.errors.push(`Kings are adjacent (${wK}, ${bK}); impossible position.`);
        return report;
      }

      // Check status is independent of side to move: ask chess.js whether each king is attacked.
      const probe = new Chess(`${report.placement} w - - 0 1`, { skipValidation: true });
      report.whiteInCheck = probe.isAttacked(wK, 'b');
      report.blackInCheck = probe.isAttacked(bK, 'w');

      if (report.whiteInCheck && report.blackInCheck) {
        report.errors.push('Both kings are in check; impossible position.');
        return report;
      }

      // Determine side to move without guessing.
      let turn = null;
      if (ctx.sideToMove === 'w' || ctx.sideToMove === 'b') {
        turn = ctx.sideToMove;
        report.sideToMoveSource = 'provided';
      } else if (report.whiteInCheck) {
        turn = 'w';
        report.sideToMoveSource = 'deduced-from-check';
      } else if (report.blackInCheck) {
        turn = 'b';
        report.sideToMoveSource = 'deduced-from-check';
      }

      if (turn && ((turn === 'w' && report.blackInCheck) || (turn === 'b' && report.whiteInCheck))) {
        report.errors.push(`Side to move (${turn}) conflicts with check status: the side NOT to move is in check.`);
        return report;
      }

      if (!turn) {
        report.valid = true; // placement is structurally sound; rules analysis needs side to move
        report.warnings.push('Side to move is unknown and no king is in check; legal moves were not calculated.');
        return report;
      }

      report.sideToMove = turn;
      const castling = typeof ctx.castling === 'string' && ctx.castling ? ctx.castling : '-';
      const enPassant = typeof ctx.enPassant === 'string' && ctx.enPassant ? ctx.enPassant : '-';
      const fen = `${report.placement} ${turn} ${castling} ${enPassant} 0 1`;

      const v = validateFen(fen);
      if (!v.ok) {
        report.errors.push(v.error);
        return report;
      }

      let game;
      try {
        game = new Chess(fen);
      } catch (e) {
        report.errors.push(`chess.js rejected position: ${e.message}`);
        return report;
      }

      report.valid = true;
      report.fen = game.fen();

      const kingSq = turn === 'w' ? wK : bK;
      const inCheck = game.inCheck();
      report.checkers = inCheck ? Array.from(game.attackers(kingSq, other(turn))) : [];
      report.doubleCheck = report.checkers.length >= 2;
      report.checkmate = game.isCheckmate();
      report.stalemate = game.isStalemate();

      const moves = game.moves({ verbose: true });
      report.legalMoves = moves.map(simplifyMove);

      report.warnings.push(...detectMissingContext(pieces, turn, {
        castlingKnown: typeof ctx.castling === 'string',
        enPassantKnown: typeof ctx.enPassant === 'string'
      }, inCheck, report.checkers, game));

      if (inCheck) {
        report.responses = classifyResponses(game, moves, turn, kingSq, report.checkers, pieces);
      }

      return report;
    }

    /**
     * Classify legal moves of a side in check into exactly ONE primary bucket each:
     *   kingMoves -> the king moves (may also be a capture; tagged)
     *   captures  -> a non-king piece removes the checking piece
     *   blocks    -> a non-king piece interposes on the checking line
     * Each move is re-verified by playing it and confirming the king is no longer attacked.
     */
    function classifyResponses(game, moves, turn, kingSq, checkers, pieces) {
      const result = {
        kingMoves: [],
        captures: [],
        blocks: [],
        total: 0,
        illegalKingSquares: [],
        verificationFailures: []
      };
      const opp = other(turn);

      for (const m of moves) {
        // Engine confirmation: after the move, own king must not be attacked.
        const g = new Chess(game.fen());
        g.move({ from: m.from, to: m.to, promotion: m.promotion });
        const newKing = m.piece === 'k' ? m.to : kingSq;
        if (g.isAttacked(newKing, opp)) {
          result.verificationFailures.push(m.san);
          continue;
        }

        const entry = simplifyMove(m);
        const capSq = capturedSquare(m);
        entry.capturesChecker = !!capSq && checkers.includes(capSq);

        if (m.piece === 'k') {
          result.kingMoves.push(entry);
        } else if (entry.capturesChecker) {
          result.captures.push(entry);
        } else {
          result.blocks.push(entry);
        }
      }
      result.total = result.kingMoves.length + result.captures.length + result.blocks.length;

      // Explain geometrically possible king squares that the engine rejected.
      const legalKingTargets = new Set(result.kingMoves.map((m) => m.to));
      const probe = new Chess(game.fen());
      for (const sq of adjacentSquares(kingSq)) {
        const occ = pieces.find((p) => p.square === sq);
        if (occ && occ.color === turn) continue; // blocked by own piece, not a candidate
        if (legalKingTargets.has(sq)) continue;
        const reason = probe.isAttacked(sq, opp)
          ? 'square attacked'
          : 'still on the checking line (x-ray through the king)';
        result.illegalKingSquares.push({ square: sq, reason });
      }
      return result;
    }

    /** Convenience: analyze a full FEN (all six fields treated as known context). */
    function analyzeFen(fen) {
      const t = fen.trim().split(/\s+/);
      return analyze(placementToPieces(t[0]), {
        sideToMove: t[1],
        castling: t[2] || '-',
        enPassant: t[3] || '-'
      });
    }

    /** Stable signature of a piece list, used to detect real placement changes. */
    function signature(pieces) {
      return pieces.map((p) => `${p.color}${p.type}${p.square}`).sort().join(',');
    }

    /**
     * Deduce whether a verified legal chess move transitioned prevPieces -> currentPieces.
     * Does NOT guess or infer moves from arbitrary DOM shifts.
     * Returns { from, to, san, piece, color } or null if no single legal move explains the change.
     */
    function findMoveTransition(prevPieces, currentPieces, prevSideToMove) {
      if (!prevPieces || !currentPieces) return null;
      const prevPlacement = piecesToPlacement(prevPieces);
      const targetPlacement = piecesToPlacement(currentPieces);
      if (prevPlacement === targetPlacement) return null;

      const candidateTurns = (prevSideToMove === 'w' || prevSideToMove === 'b')
        ? [prevSideToMove]
        : ['w', 'b'];

      const candidateCastling = ['KQkq', '-'];

      for (const turn of candidateTurns) {
        for (const castling of candidateCastling) {
          let game;
          try {
            game = new Chess(`${prevPlacement} ${turn} ${castling} - 0 1`, { skipValidation: true });
          } catch (_) {
            continue;
          }

          const moves = game.moves({ verbose: true });
          for (const m of moves) {
            try {
              const clone = new Chess(game.fen(), { skipValidation: true });
              clone.move(m);
              if (clone.fen().split(' ')[0] === targetPlacement) {
                return {
                  from: m.from,
                  to: m.to,
                  san: m.san,
                  piece: m.piece,
                  color: m.color
                };
              }
            } catch (_) {}
          }
        }
      }
      return null;
    }

    return {
      analyze,
      analyzeFen,
      piecesToPlacement,
      placementToPieces,
      validatePieces,
      signature,
      findMoveTransition
    };
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { create };
  } else {
    root.CVAPosition = create(root.CVAChessJS);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
