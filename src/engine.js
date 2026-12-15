/**
 * SuperChess Engine — Complete legal chess rules + 32 tactical superpowers.
 * Coordinates: [row, col] where row 0 = rank 8 (black home), row 7 = rank 1 (white home).
 */

import { POWERS, RECOMMENDED_LOADOUT } from './powers.js';

export { POWERS };

export const WHITE = 'w';
export const BLACK = 'b';
export const MAX_ENERGY = 6;
export const START_ENERGY = 2;

export const PIECE_VALUES = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

export function opponent(color) {
  return color === WHITE ? BLACK : WHITE;
}

export function sqName(r, c) {
  return `${String.fromCharCode(97 + c)}${8 - r}`;
}

export function sqKey(r, c) {
  return `${r},${c}`;
}

export function inBounds(r, c) {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

function makePiece(type, color) {
  return {
    type,
    color,
    frozen: 0, // turns remaining where piece cannot move
    shield: 0, // turns remaining where piece cannot be captured/erased
    phantom: false, // if true, slider can jump over 1 blocking piece this turn
  };
}

export function createInitialState(loadouts = null) {
  const board = Array.from({ length: 8 }, () => Array(8).fill(null));
  const backRank = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];

  for (let c = 0; c < 8; c++) {
    board[0][c] = makePiece(backRank[c], BLACK);
    board[1][c] = makePiece('p', BLACK);
    board[6][c] = makePiece('p', WHITE);
    board[7][c] = makePiece(backRank[c], WHITE);
  }

  const wLoadout = loadouts?.w?.length ? [...loadouts.w] : [...RECOMMENDED_LOADOUT];
  const bLoadout = loadouts?.b?.length ? [...loadouts.b] : [...RECOMMENDED_LOADOUT];

  return {
    board,
    turn: WHITE,
    castling: {
      w: { k: true, q: true },
      b: { k: true, q: true },
    },
    enPassant: null,
    energy: { w: START_ENERGY, b: START_ENERGY },
    loadouts: { w: wLoadout, b: bLoadout },
    hazards: {}, // { "r,c": { owner: 'w'|'b', turns: 4 } } for Amaterasu
    bonusUsedThisTurn: false,
    overdriveMovesLeft: 0,
    lastMove: null,
    captured: { w: [], b: [] }, // pieces captured BY w / BY b
    history: [],
    fullMoveNumber: 1,
    halfMoveClock: 0,
    status: 'playing', // 'playing' | 'check' | 'checkmate' | 'stalemate' | 'draw'
    winner: null,
  };
}

export function cloneState(state) {
  const hazards = {};
  for (const [k, v] of Object.entries(state.hazards || {})) {
    hazards[k] = { ...v };
  }
  return {
    board: state.board.map((row) =>
      row.map((cell) => (cell ? { ...cell } : null))
    ),
    turn: state.turn,
    castling: {
      w: { ...state.castling.w },
      b: { ...state.castling.b },
    },
    enPassant: state.enPassant ? { ...state.enPassant } : null,
    energy: { ...state.energy },
    loadouts: {
      w: [...state.loadouts.w],
      b: [...state.loadouts.b],
    },
    hazards,
    bonusUsedThisTurn: state.bonusUsedThisTurn,
    overdriveMovesLeft: state.overdriveMovesLeft,
    lastMove: state.lastMove
      ? {
          ...state.lastMove,
          from: state.lastMove.from ? [...state.lastMove.from] : null,
          to: state.lastMove.to ? [...state.lastMove.to] : null,
        }
      : null,
    captured: {
      w: [...state.captured.w],
      b: [...state.captured.b],
    },
    history: state.history.map((h) => ({ ...h })),
    fullMoveNumber: state.fullMoveNumber,
    halfMoveClock: state.halfMoveClock,
    status: state.status,
    winner: state.winner,
  };
}

export function findKing(board, color) {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.color === color && p.type === 'k') {
        return [r, c];
      }
    }
  }
  return null;
}

function hasAlivePiece(board, color, types) {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.color === color && types.includes(p.type)) {
        return true;
      }
    }
  }
  return false;
}

export function isSquareAttacked(board, tr, tc, byColor) {
  const pawnDir = byColor === WHITE ? 1 : -1;
  for (const dc of [-1, 1]) {
    const pr = tr + pawnDir;
    const pc = tc + dc;
    if (inBounds(pr, pc)) {
      const p = board[pr][pc];
      if (p && p.color === byColor && p.type === 'p' && p.frozen === 0) {
        return true;
      }
    }
  }

  const knightSteps = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, dc] of knightSteps) {
    const nr = tr + dr;
    const nc = tc + dc;
    if (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p && p.color === byColor && p.type === 'n' && p.frozen === 0) {
        return true;
      }
    }
  }

  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const kr = tr + dr;
      const kc = tc + dc;
      if (inBounds(kr, kc)) {
        const p = board[kr][kc];
        if (p && p.color === byColor && p.type === 'k') {
          return true;
        }
      }
    }
  }

  const ortho = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of ortho) {
    let r = tr + dr;
    let c = tc + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q') && p.frozen === 0) {
          return true;
        }
        break;
      }
      r += dr;
      c += dc;
    }
  }

  const diag = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, dc] of diag) {
    let r = tr + dr;
    let c = tc + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q') && p.frozen === 0) {
          return true;
        }
        break;
      }
      r += dr;
      c += dc;
    }
  }

  return false;
}

export function isInCheck(board, color) {
  const kingPos = findKing(board, color);
  if (!kingPos) return false;
  return isSquareAttacked(board, kingPos[0], kingPos[1], opponent(color));
}

function canCapture(target) {
  if (!target) return false;
  return target.shield === 0;
}

function isBlockedByHazard(state, r, c, moverColor) {
  const hz = state.hazards?.[sqKey(r, c)];
  return Boolean(hz && hz.owner !== moverColor);
}

function getPseudoMovesForSquare(state, r, c) {
  const piece = state.board[r][c];
  if (!piece || piece.frozen > 0) return [];

  const moves = [];
  const color = piece.color;
  const opp = opponent(color);
  const board = state.board;

  if (piece.type === 'p') {
    const dir = color === WHITE ? -1 : 1;
    const startRow = color === WHITE ? 6 : 1;
    const promoRow = color === WHITE ? 0 : 7;

    const r1 = r + dir;
    if (inBounds(r1, c) && !board[r1][c] && !isBlockedByHazard(state, r1, c, color)) {
      if (r1 === promoRow) {
        for (const promo of ['q', 'r', 'b', 'n']) {
          moves.push({ from: [r, c], to: [r1, c], promotion: promo });
        }
      } else {
        moves.push({ from: [r, c], to: [r1, c] });
        const r2 = r + dir * 2;
        if (
          r === startRow &&
          !board[r2][c] &&
          !isBlockedByHazard(state, r2, c, color)
        ) {
          moves.push({ from: [r, c], to: [r2, c], doublePush: true });
        }
      }
    }

    for (const dc of [-1, 1]) {
      const nc = c + dc;
      if (!inBounds(r1, nc) || isBlockedByHazard(state, r1, nc, color)) continue;
      const target = board[r1][nc];
      if (target && target.color === opp && canCapture(target)) {
        if (r1 === promoRow) {
          for (const promo of ['q', 'r', 'b', 'n']) {
            moves.push({ from: [r, c], to: [r1, nc], capture: true, promotion: promo });
          }
        } else {
          moves.push({ from: [r, c], to: [r1, nc], capture: true });
        }
      } else if (state.enPassant && state.enPassant.r === r1 && state.enPassant.c === nc) {
        const epVictim = board[r][nc];
        if (epVictim && epVictim.color === opp && canCapture(epVictim)) {
          moves.push({ from: [r, c], to: [r1, nc], capture: true, enPassant: true });
        }
      }
    }
  } else if (piece.type === 'n') {
    const steps = [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1],
    ];
    for (const [dr, dc] of steps) {
      const nr = r + dr;
      const nc = c + dc;
      if (!inBounds(nr, nc) || isBlockedByHazard(state, nr, nc, color)) continue;
      const target = board[nr][nc];
      if (!target) {
        moves.push({ from: [r, c], to: [nr, nc] });
      } else if (target.color === opp && canCapture(target)) {
        moves.push({ from: [r, c], to: [nr, nc], capture: true });
      }
    }
  } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
    const dirs = [];
    if (piece.type === 'b' || piece.type === 'q') {
      dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
    }
    if (piece.type === 'r' || piece.type === 'q') {
      dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
    }
    for (const [dr, dc] of dirs) {
      let nr = r + dr;
      let nc = c + dc;
      let jumped = 0;
      const maxJump = piece.phantom ? 1 : 0;

      while (inBounds(nr, nc)) {
        const target = board[nr][nc];
        if (!target) {
          if (!isBlockedByHazard(state, nr, nc, color)) {
            moves.push({ from: [r, c], to: [nr, nc] });
          }
        } else {
          if (target.color === opp && canCapture(target) && !isBlockedByHazard(state, nr, nc, color)) {
            moves.push({ from: [r, c], to: [nr, nc], capture: true });
          }
          if (jumped < maxJump) {
            jumped += 1;
          } else {
            break;
          }
        }
        nr += dr;
        nc += dc;
      }
    }
  } else if (piece.type === 'k') {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (!inBounds(nr, nc) || isBlockedByHazard(state, nr, nc, color)) continue;
        const target = board[nr][nc];
        if (!target) {
          moves.push({ from: [r, c], to: [nr, nc] });
        } else if (target.color === opp && canCapture(target)) {
          moves.push({ from: [r, c], to: [nr, nc], capture: true });
        }
      }
    }

    const homeRow = color === WHITE ? 7 : 0;
    if (r === homeRow && c === 4 && !isInCheck(board, color)) {
      const rights = state.castling[color];
      const kRook = board[homeRow][7];
      if (
        rights.k &&
        kRook &&
        kRook.type === 'r' &&
        kRook.color === color &&
        kRook.frozen === 0 &&
        !board[homeRow][5] &&
        !board[homeRow][6] &&
        !isBlockedByHazard(state, homeRow, 5, color) &&
        !isBlockedByHazard(state, homeRow, 6, color) &&
        !isSquareAttacked(board, homeRow, 5, opp) &&
        !isSquareAttacked(board, homeRow, 6, opp)
      ) {
        moves.push({ from: [r, c], to: [homeRow, 6], castle: 'k' });
      }
      const qRook = board[homeRow][0];
      if (
        rights.q &&
        qRook &&
        qRook.type === 'r' &&
        qRook.color === color &&
        qRook.frozen === 0 &&
        !board[homeRow][1] &&
        !board[homeRow][2] &&
        !board[homeRow][3] &&
        !isBlockedByHazard(state, homeRow, 2, color) &&
        !isBlockedByHazard(state, homeRow, 3, color) &&
        !isSquareAttacked(board, homeRow, 3, opp) &&
        !isSquareAttacked(board, homeRow, 2, opp)
      ) {
        moves.push({ from: [r, c], to: [homeRow, 2], castle: 'q' });
      }
    }
  }

  return moves;
}

function applyRawMove(board, move) {
  const [fr, fc] = move.from;
  const [tr, tc] = move.to;
  const piece = { ...board[fr][fc], phantom: false };
  board[fr][fc] = null;

  if (move.enPassant) {
    board[fr][tc] = null;
  }

  if (move.castle === 'k') {
    const rook = { ...board[fr][7] };
    board[fr][7] = null;
    board[fr][5] = rook;
  } else if (move.castle === 'q') {
    const rook = { ...board[fr][0] };
    board[fr][0] = null;
    board[fr][3] = rook;
  }

  if (move.promotion) {
    piece.type = move.promotion;
  }

  board[tr][tc] = piece;
}

export function getLegalMovesForSquare(state, r, c) {
  const piece = state.board[r][c];
  if (!piece || piece.color !== state.turn) return [];

  const pseudo = getPseudoMovesForSquare(state, r, c);
  const legal = [];

  for (const move of pseudo) {
    const testBoard = state.board.map((row) =>
      row.map((cell) => (cell ? { ...cell } : null))
    );
    applyRawMove(testBoard, move);
    if (!isInCheck(testBoard, piece.color)) {
      legal.push(move);
    }
  }

  return legal;
}

export function getAllLegalMoves(state, color = state.turn) {
  const probe = color === state.turn ? state : { ...state, turn: color };
  const moves = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = probe.board[r][c];
      if (p && p.color === color) {
        moves.push(...getLegalMovesForSquare(probe, r, c));
      }
    }
  }
  return moves;
}

function endPlayerTurn(next, finishedColor) {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = next.board[r][c];
      if (!p || p.color !== finishedColor) continue;
      if (p.frozen > 0) p.frozen -= 1;
      if (p.shield > 0) p.shield -= 1;
      p.phantom = false;
    }
  }

  for (const key of Object.keys(next.hazards)) {
    if (next.hazards[key].owner === finishedColor) {
      next.hazards[key].turns -= 1;
      if (next.hazards[key].turns <= 0) {
        delete next.hazards[key];
      }
    }
  }

  next.turn = opponent(finishedColor);
  next.bonusUsedThisTurn = false;
  next.overdriveMovesLeft = 0;
  if (finishedColor === BLACK) {
    next.fullMoveNumber += 1;
  }
}

function isInsufficientMaterial(board) {
  const pieces = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.type !== 'k') pieces.push(p.type);
    }
  }
  if (pieces.length === 0) return true;
  if (pieces.length === 1 && (pieces[0] === 'n' || pieces[0] === 'b')) return true;
  return false;
}

function updateGameStatus(next) {
  const activeColor = next.turn;
  const inCheck = isInCheck(next.board, activeColor);
  const legalMoves = getAllLegalMoves(next, activeColor);

  if (legalMoves.length === 0) {
    if (inCheck) {
      next.status = 'checkmate';
      next.winner = opponent(activeColor);
    } else {
      next.status = 'stalemate';
      next.winner = null;
    }
  } else if (next.halfMoveClock >= 100 || isInsufficientMaterial(next.board)) {
    next.status = 'draw';
    next.winner = null;
  } else if (inCheck) {
    next.status = 'check';
    next.winner = null;
  } else {
    next.status = 'playing';
    next.winner = null;
  }
}

function formatNotation(piece, move, capturedPiece, givesCheck, isMate) {
  if (move.castle === 'k') return `O-O${isMate ? '#' : givesCheck ? '+' : ''}`;
  if (move.castle === 'q') return `O-O-O${isMate ? '#' : givesCheck ? '+' : ''}`;

  const letter = piece.type === 'p' ? '' : piece.type.toUpperCase();
  const fromFile = piece.type === 'p' && capturedPiece ? sqName(move.from[0], move.from[1])[0] : '';
  const cap = capturedPiece ? 'x' : '';
  const dest = sqName(move.to[0], move.to[1]);
  const promo = move.promotion ? `=${move.promotion.toUpperCase()}` : '';
  const suffix = isMate ? '#' : givesCheck ? '+' : '';
  return `${letter}${fromFile}${cap}${dest}${promo}${suffix}`;
}

export function applyMove(state, move) {
  const next = cloneState(state);
  const color = next.turn;
  const opp = opponent(color);
  const [fr, fc] = move.from;
  const [tr, tc] = move.to;
  const movingPiece = next.board[fr][fc];

  let capturedPiece = next.board[tr][tc];
  if (move.enPassant) {
    capturedPiece = next.board[fr][tc];
  }

  applyRawMove(next.board, move);

  let energyGain = 1;
  if (capturedPiece) {
    next.captured[color].push(capturedPiece.type);
    energyGain += capturedPiece.type === 'q' || capturedPiece.type === 'r' ? 2 : 1;
  }
  next.energy[color] = Math.min(MAX_ENERGY, next.energy[color] + energyGain);

  if (movingPiece.type === 'k') {
    next.castling[color].k = false;
    next.castling[color].q = false;
  }
  if (movingPiece.type === 'r') {
    if (fr === 7 && fc === 0) next.castling.w.q = false;
    if (fr === 7 && fc === 7) next.castling.w.k = false;
    if (fr === 0 && fc === 0) next.castling.b.q = false;
    if (fr === 0 && fc === 7) next.castling.b.k = false;
  }
  if (capturedPiece && capturedPiece.type === 'r') {
    if (tr === 7 && tc === 0) next.castling.w.q = false;
    if (tr === 7 && tc === 7) next.castling.w.k = false;
    if (tr === 0 && tc === 0) next.castling.b.q = false;
    if (tr === 0 && tc === 7) next.castling.b.k = false;
  }

  next.enPassant = move.doublePush ? { r: (fr + tr) / 2, c: fc } : null;
  next.halfMoveClock = movingPiece.type === 'p' || capturedPiece ? 0 : next.halfMoveClock + 1;

  const oppInCheck = isInCheck(next.board, opp);

  let endTurn = true;
  if (next.overdriveMovesLeft > 0) {
    next.overdriveMovesLeft -= 1;
    if (!oppInCheck) {
      endTurn = false;
    } else {
      next.overdriveMovesLeft = 0;
    }
  }

  if (endTurn) {
    endPlayerTurn(next, color);
  }

  updateGameStatus(next);

  const isMate = next.status === 'checkmate';
  const notation = formatNotation(movingPiece, move, capturedPiece, oppInCheck, isMate);
  next.lastMove = { from: [fr, fc], to: [tr, tc], notation };
  next.history.push({
    turnNum: state.fullMoveNumber,
    color,
    notation,
  });

  return next;
}

/**
 * Check whether a power is available in current player's loadout and affordable.
 */
export function canUsePower(state, powerId) {
  if (state.status === 'checkmate' || state.status === 'stalemate' || state.status === 'draw') {
    return false;
  }
  const color = state.turn;
  const power = POWERS[powerId];
  if (!power) return false;
  if (!state.loadouts[color].includes(powerId)) return false;
  if (state.energy[color] < power.cost) return false;

  if (power.kind === 'bonus' && state.bonusUsedThisTurn) return false;
  if (power.kind === 'buff' && (state.overdriveMovesLeft > 0 || state.bonusUsedThisTurn)) {
    return false;
  }

  // Piece existence check for piece-restricted powers
  if (!power.pieces.includes('any')) {
    if (!hasAlivePiece(state.board, color, power.pieces)) return false;
  }

  // Extra preconditions for no-target or special powers
  if (powerId === 'soul_drain' && state.energy[opponent(color)] === 0) return false;
  if (powerId === 'necromancy') {
    const revivable = state.captured[opponent(color)].filter((t) => t !== 'q' && t !== 'k');
    if (revivable.length === 0) return false;
  }

  return true;
}

function testBoardSafe(board, color, mutator) {
  const clone = board.map((row) => row.map((c) => (c ? { ...c } : null)));
  mutator(clone);
  return !isInCheck(clone, color);
}

/**
 * Returns valid squares for step 1 (firstSelection = null) or step 2 (firstSelection = [r, c]).
 */
export function getValidPowerTargets(state, powerId, firstSelection = null) {
  if (!canUsePower(state, powerId)) return [];
  const power = POWERS[powerId];
  if (power.targeting === 'none') return [];

  const color = state.turn;
  const opp = opponent(color);
  const board = state.board;
  const targets = [];

  const pushIf = (r, c, cond) => {
    if (cond) targets.push([r, c]);
  };

  switch (powerId) {
    case 'limitless_infinity': {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = board[r][c];
          pushIf(r, c, p && p.color === color && p.type !== 'k' && p.shield === 0);
        }
      }
      break;
    }

    case 'frost_nova': {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = board[r][c];
          pushIf(r, c, p && p.color === opp && p.type !== 'k' && p.frozen === 0);
        }
      }
      break;
    }

    case 'amaterasu': {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          pushIf(r, c, !board[r][c] && !state.hazards[sqKey(r, c)]);
        }
      }
      break;
    }

    case 'almighty_push': {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = board[r][c];
          if (!p || p.color !== color || (p.type !== 'k' && p.type !== 'q')) continue;
          // Must have at least one adjacent enemy non-king
          let hasAdj = false;
          for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              if (dr === 0 && dc === 0) continue;
              const nr = r + dr;
              const nc = c + dc;
              if (inBounds(nr, nc) && board[nr][nc]?.color === opp && board[nr][nc].type !== 'k') {
                hasAdj = true;
              }
            }
          }
          pushIf(r, c, hasAdj);
        }
      }
      break;
    }

    case 'instant_transmission': {
      const kp = findKing(board, color);
      if (!kp) break;
      const [kr, kc] = kp;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = kr + dr;
          const nc = kc + dc;
          if (!inBounds(nr, nc) || board[nr][nc]) continue;
          const safe = testBoardSafe(board, color, (b) => {
            b[nr][nc] = b[kr][kc];
            b[kr][kc] = null;
          });
          pushIf(nr, nc, safe);
        }
      }
      break;
    }

    case 'bankai_senbonzakura': {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = board[r][c];
          if (!p || p.color !== color || p.type !== 'b' || p.frozen > 0) continue;
          let found = false;
          for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
            for (let step = 1; step <= 3; step++) {
              const nr = r + dr * step;
              const nc = c + dc * step;
              if (!inBounds(nr, nc)) break;
              const t = board[nr][nc];
              if (t && t.color === opp && t.type !== 'k' && t.shield === 0) {
                found = true;
              }
            }
          }
          pushIf(r, c, found);
        }
      }
      break;
    }

    case 'portal_gun': {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = board[r][c];
          if (!p || p.color !== color || (p.type !== 'r' && p.type !== 'b') || p.frozen > 0) continue;
          const mc = 7 - c;
          if (mc === c || board[r][mc]) continue;
          const safe = testBoardSafe(board, color, (b) => {
            b[r][mc] = b[r][c];
            b[r][c] = null;
          });
          pushIf(r, c, safe);
        }
      }
      break;
    }

    case 'royal_decree': {
      const dir = color === WHITE ? -1 : 1;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = board[r][c];
          if (!p || p.color !== color || p.type !== 'p' || p.frozen > 0) continue;
          const r1 = r + dir;
          const r2 = r + dir * 2;
          if (!inBounds(r2, c) || r2 === 0 || r2 === 7) continue;
          if (board[r1][c] || board[r2][c]) continue;
          const safe = testBoardSafe(board, color, (b) => {
            b[r2][c] = b[r][c];
            b[r][c] = null;
          });
          pushIf(r, c, safe);
        }
      }
      break;
    }

    case 'necromancy': {
      const homeRows = color === WHITE ? [7, 6] : [0, 1];
      for (const r of homeRows) {
        for (let c = 0; c < 8; c++) {
          if (board[r][c]) continue;
          const safe = testBoardSafe(board, color, (b) => {
            b[r][c] = makePiece('p', color);
          });
          pushIf(r, c, safe);
        }
      }
      break;
    }

    case 'midas_touch': {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = board[r][c];
          if (!p || p.color !== color || p.type !== 'p') continue;
          const safe = testBoardSafe(board, color, (b) => {
            b[r][c] = null;
          });
          pushIf(r, c, safe);
        }
      }
      break;
    }

    case 'gravity_well': {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = board[r][c];
          pushIf(r, c, p && p.color === opp && p.type === 'p');
        }
      }
      break;
    }

    case 'berserk': {
      const dir = color === WHITE ? -1 : 1;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = board[r][c];
          if (!p || p.color !== color || p.type !== 'p' || p.frozen > 0) continue;
          const nr = r + dir;
          if (!inBounds(nr, c)) continue;
          const victim = board[nr][c];
          if (!victim || victim.color !== opp || victim.type === 'k' || victim.shield > 0) continue;
          const safe = testBoardSafe(board, color, (b) => {
            b[nr][c] = b[r][c];
            b[r][c] = null;
          });
          pushIf(r, c, safe);
        }
      }
      break;
    }

    case 'phantom_step': {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = board[r][c];
          pushIf(
            r,
            c,
            p && p.color === color && ['q', 'r', 'b'].includes(p.type) && p.frozen === 0 && !p.phantom
          );
        }
      }
      break;
    }

    case 'fortify': {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = board[r][c];
          pushIf(r, c, p && p.color === color && p.type === 'r');
        }
      }
      break;
    }

    case 'ascension': {
      const validRows = color === WHITE ? [1, 2, 3] : [4, 5, 6];
      for (const r of validRows) {
        for (let c = 0; c < 8; c++) {
          const p = board[r][c];
          pushIf(r, c, p && p.color === color && p.type === 'p');
        }
      }
      break;
    }

    case 'meteor_strike': {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          // Valid if at least one enemy non-king unshielded piece sits in the 3x3 cross
          const cross = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];
          let hits = false;
          for (const [dr, dc] of cross) {
            const nr = r + dr;
            const nc = c + dc;
            const t = inBounds(nr, nc) ? board[nr][nc] : null;
            if (t && t.color === opp && t.type !== 'k' && t.shield === 0) {
              hits = true;
              break;
            }
          }
          pushIf(r, c, hits);
        }
      }
      break;
    }

    // === PAIR TARGETING POWERS ===
    case 'hollow_purple': {
      if (!firstSelection) {
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            pushIf(r, c, p && p.color === color && (p.type === 'q' || p.type === 'r') && p.frozen === 0);
          }
        }
      } else {
        const [r1, c1] = firstSelection;
        const p = board[r1][c1];
        const dirs = p.type === 'q'
          ? [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]]
          : [[-1, 0], [1, 0], [0, -1], [0, 1]];
        for (const [dr, dc] of dirs) {
          let r = r1 + dr;
          let c = c1 + dc;
          let hasTargetOnRay = false;
          const raySquares = [];
          while (inBounds(r, c)) {
            raySquares.push([r, c]);
            const cell = board[r][c];
            if (cell && cell.color === opp && cell.type !== 'k' && cell.shield === 0) {
              hasTargetOnRay = true;
            }
            r += dr;
            c += dc;
          }
          if (hasTargetOnRay) {
            for (const sq of raySquares) targets.push(sq);
          }
        }
      }
      break;
    }

    case 'flying_raijin': {
      if (!firstSelection) {
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            pushIf(r, c, p && p.color === color && p.type !== 'k' && p.frozen === 0);
          }
        }
      } else {
        const [r1, c1] = firstSelection;
        const moving = board[r1][c1];
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            if (board[r][c]) continue;
            if (moving.type === 'p' && (r === 0 || r === 7)) continue;
            const safe = testBoardSafe(board, color, (b) => {
              b[r][c] = b[r1][c1];
              b[r1][c1] = null;
            });
            pushIf(r, c, safe);
          }
        }
      }
      break;
    }

    case 'boogie_woogie': {
      if (!firstSelection) {
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            pushIf(r, c, p && p.color === color && p.frozen === 0);
          }
        }
      } else {
        const [r1, c1] = firstSelection;
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            if (r === r1 && c === c1) continue;
            const p = board[r][c];
            if (!p || p.color !== color || p.frozen > 0) continue;
            const safe = testBoardSafe(board, color, (b) => {
              const tmp = b[r1][c1];
              b[r1][c1] = b[r][c];
              b[r][c] = tmp;
            });
            pushIf(r, c, safe);
          }
        }
      }
      break;
    }

    case 'shadow_clone': {
      if (!firstSelection) {
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            pushIf(r, c, p && p.color === color && p.type === 'p');
          }
        }
      } else {
        const [r1, c1] = firstSelection;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = r1 + dr;
            const nc = c1 + dc;
            if (!inBounds(nr, nc) || nr === 0 || nr === 7 || board[nr][nc]) continue;
            const safe = testBoardSafe(board, color, (b) => {
              b[nr][nc] = makePiece('p', color);
            });
            pushIf(nr, nc, safe);
          }
        }
      }
      break;
    }

    case 'shambles': {
      if (!firstSelection) {
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            pushIf(r, c, p && p.color === color && p.type !== 'k' && p.frozen === 0);
          }
        }
      } else {
        const [r1, c1] = firstSelection;
        const p1 = board[r1][c1];
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const p2 = board[r][c];
            if (!p2 || p2.color !== opp || p2.type === 'k' || p2.shield > 0) continue;
            if (p1.type === 'p' && (r === 0 || r === 7)) continue;
            if (p2.type === 'p' && (r1 === 0 || r1 === 7)) continue;
            const safe = testBoardSafe(board, color, (b) => {
              const tmp = b[r1][c1];
              b[r1][c1] = b[r][c];
              b[r][c] = tmp;
            });
            pushIf(r, c, safe);
          }
        }
      }
      break;
    }

    case 'force_pull': {
      if (!firstSelection) {
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            pushIf(r, c, p && p.color === color && p.frozen === 0);
          }
        }
      } else {
        const [r1, c1] = firstSelection;
        const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
        for (const [dr, dc] of dirs) {
          let r = r1 + dr;
          let c = c1 + dc;
          let dist = 1;
          while (inBounds(r, c)) {
            const cell = board[r][c];
            if (cell) {
              if (cell.color === opp && cell.type !== 'k' && dist >= 2) {
                targets.push([r, c]);
              }
              break;
            }
            r += dr;
            c += dc;
            dist += 1;
          }
        }
      }
      break;
    }

    case 'pegasus_leap': {
      if (!firstSelection) {
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            pushIf(r, c, p && p.color === color && p.type === 'n' && p.frozen === 0);
          }
        }
      } else {
        const [r1, c1] = firstSelection;
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            if (board[r][c]) continue;
            if (Math.max(Math.abs(r - r1), Math.abs(c - c1)) > 3) continue;
            const safe = testBoardSafe(board, color, (b) => {
              b[r][c] = b[r1][c1];
              b[r1][c1] = null;
            });
            pushIf(r, c, safe);
          }
        }
      }
      break;
    }

    case 'sniper_shot': {
      if (!firstSelection) {
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            pushIf(r, c, p && p.color === color && p.type === 'r' && p.frozen === 0);
          }
        }
      } else {
        const [r1, c1] = firstSelection;
        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          let r = r1 + dr;
          let c = c1 + dc;
          while (inBounds(r, c)) {
            const cell = board[r][c];
            if (cell) {
              if (
                cell.color === opp &&
                cell.type !== 'k' &&
                cell.type !== 'q' &&
                cell.shield === 0
              ) {
                targets.push([r, c]);
              }
              break;
            }
            r += dr;
            c += dc;
          }
        }
      }
      break;
    }

    case 'mirror_image': {
      if (!firstSelection) {
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            pushIf(r, c, p && p.color === color && (p.type === 'n' || p.type === 'b'));
          }
        }
      } else {
        const [r1, c1] = firstSelection;
        const orig = board[r1][c1];
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = r1 + dr;
            const nc = c1 + dc;
            if (!inBounds(nr, nc) || board[nr][nc]) continue;
            const safe = testBoardSafe(board, color, (b) => {
              b[nr][nc] = makePiece(orig.type, color);
            });
            pushIf(nr, nc, safe);
          }
        }
      }
      break;
    }

    case 'lightning_bolt': {
      if (!firstSelection) {
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            pushIf(r, c, p && p.color === color && p.type === 'b' && p.frozen === 0);
          }
        }
      } else {
        const [r1, c1] = firstSelection;
        const sqColor = (r1 + c1) % 2;
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            if ((r + c) % 2 !== sqColor) continue;
            const cell = board[r][c];
            pushIf(
              r,
              c,
              cell &&
                cell.color === opp &&
                ['p', 'n', 'b'].includes(cell.type) &&
                cell.shield === 0
            );
          }
        }
      }
      break;
    }

    case 'trojan_horse': {
      if (!firstSelection) {
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            pushIf(r, c, p && p.color === color && p.type === 'n' && p.frozen === 0);
          }
        }
      } else {
        const [r1, c1] = firstSelection;
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            if (Math.max(Math.abs(r - r1), Math.abs(c - c1)) > 2) continue;
            const cell = board[r][c];
            if (
              !cell ||
              cell.color !== opp ||
              !['p', 'n', 'b'].includes(cell.type) ||
              cell.shield > 0
            ) {
              continue;
            }
            const safe = testBoardSafe(board, color, (b) => {
              b[r][c] = b[r1][c1];
              b[r1][c1] = null;
            });
            pushIf(r, c, safe);
          }
        }
      }
      break;
    }

    default:
      break;
  }

  return targets;
}

/**
 * Execute any of the 32 superpowers.
 */
export function applyPower(state, powerId, payload = {}) {
  if (!canUsePower(state, powerId)) return null;
  const next = cloneState(state);
  const color = next.turn;
  const opp = opponent(color);
  const power = POWERS[powerId];

  next.energy[color] -= power.cost;
  let notation = power.name;
  let lastFrom = payload.from || null;
  let lastTo = payload.to || payload.target || null;

  switch (powerId) {
    case 'limitless_infinity': {
      const [tr, tc] = payload.target;
      const p = next.board[tr][tc];
      if (!p || p.color !== color || p.type === 'k') return null;
      p.shield = 3;
      notation = `Infinity ${sqName(tr, tc)}`;
      break;
    }

    case 'frost_nova': {
      const [tr, tc] = payload.target;
      const p = next.board[tr][tc];
      if (!p || p.color !== opp || p.type === 'k') return null;
      p.frozen = 2;
      notation = `Frost ${sqName(tr, tc)}`;
      break;
    }

    case 'za_warudo': {
      next.overdriveMovesLeft = 1;
      notation = 'Za Warudo x2';
      break;
    }

    case 'amaterasu': {
      const [tr, tc] = payload.target;
      if (next.board[tr][tc]) return null;
      next.hazards[sqKey(tr, tc)] = { owner: color, turns: 4 };
      notation = `Amaterasu ${sqName(tr, tc)}`;
      break;
    }

    case 'domain_expansion': {
      const kp = findKing(next.board, color);
      if (!kp) return null;
      const [kr, kc] = kp;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = next.board[r][c];
          if (
            p &&
            p.color === opp &&
            p.type !== 'k' &&
            Math.max(Math.abs(r - kr), Math.abs(c - kc)) <= 2
          ) {
            p.frozen = Math.max(p.frozen, 2);
          }
        }
      }
      notation = 'Domain Expansion';
      break;
    }

    case 'emp_pulse': {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = next.board[r][c];
          if (!p) continue;
          if (p.color === opp) p.shield = 0;
          if (p.color === color) p.frozen = 0;
        }
      }
      notation = 'EMP Pulse';
      break;
    }

    case 'time_rewind': {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = next.board[r][c];
          if (p && p.color === color) {
            p.frozen = 0;
            if (p.shield > 0) p.shield += 1;
          }
        }
      }
      notation = 'Time Rewind';
      break;
    }

    case 'soul_drain': {
      const stolen = Math.min(2, next.energy[opp]);
      next.energy[opp] -= stolen;
      next.energy[color] = Math.min(MAX_ENERGY, next.energy[color] + stolen);
      notation = `Soul Drain +${stolen}`;
      break;
    }

    case 'gravity_well': {
      const [tr, tc] = payload.target;
      for (let r = 0; r < 8; r++) {
        const p = next.board[r][tc];
        if (p && p.color === opp && p.type === 'p') {
          p.frozen = Math.max(p.frozen, 2);
        }
      }
      notation = `Gravity ${String.fromCharCode(97 + tc)}-file`;
      break;
    }

    case 'phantom_step': {
      const [tr, tc] = payload.target;
      const p = next.board[tr][tc];
      if (!p || p.color !== color) return null;
      p.phantom = true;
      notation = `Phantom ${sqName(tr, tc)}`;
      break;
    }

    case 'fortify': {
      const [tr, tc] = payload.target;
      const rook = next.board[tr][tc];
      if (!rook || rook.color !== color || rook.type !== 'r') return null;
      rook.shield = Math.max(rook.shield, 2);
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = tr + dr;
          const nc = tc + dc;
          if (!inBounds(nr, nc)) continue;
          const ally = next.board[nr][nc];
          if (ally && ally.color === color && ally.type === 'p') {
            ally.shield = Math.max(ally.shield, 2);
          }
        }
      }
      notation = `Fortify ${sqName(tr, tc)}`;
      break;
    }

    case 'hollow_purple': {
      const [r1, c1] = payload.from;
      const [r2, c2] = payload.to;
      const dr = Math.sign(r2 - r1);
      const dc = Math.sign(c2 - c1);
      if (dr === 0 && dc === 0) return null;
      let r = r1 + dr;
      let c = c1 + dc;
      let erased = 0;
      while (inBounds(r, c) && erased < 2) {
        const cell = next.board[r][c];
        if (cell && cell.color === opp && cell.type !== 'k' && cell.shield === 0) {
          next.captured[color].push(cell.type);
          next.board[r][c] = null;
          erased += 1;
        }
        r += dr;
        c += dc;
      }
      if (erased === 0) return null;
      notation = `Hollow Purple (${erased})`;
      break;
    }

    case 'flying_raijin': {
      const [r1, c1] = payload.from;
      const [r2, c2] = payload.to;
      const p = next.board[r1][c1];
      if (!p || p.color !== color || p.type === 'k' || next.board[r2][c2]) return null;
      next.board[r2][c2] = p;
      next.board[r1][c1] = null;
      if (isInCheck(next.board, color)) return null;
      notation = `Raijin ${sqName(r1, c1)}>${sqName(r2, c2)}`;
      break;
    }

    case 'boogie_woogie': {
      const [r1, c1] = payload.from;
      const [r2, c2] = payload.to;
      const p1 = next.board[r1][c1];
      const p2 = next.board[r2][c2];
      if (!p1 || !p2 || p1.color !== color || p2.color !== color) return null;
      next.board[r1][c1] = p2;
      next.board[r2][c2] = p1;
      if (isInCheck(next.board, color)) return null;
      if (p1.type === 'k' || p2.type === 'k') {
        next.castling[color].k = false;
        next.castling[color].q = false;
      }
      notation = `Boogie ${sqName(r1, c1)}↔${sqName(r2, c2)}`;
      break;
    }

    case 'shadow_clone': {
      const [r1, c1] = payload.from;
      const [r2, c2] = payload.to;
      if (!next.board[r1][c1] || next.board[r2][c2] || r2 === 0 || r2 === 7) return null;
      next.board[r2][c2] = makePiece('p', color);
      if (isInCheck(next.board, color)) return null;
      notation = `Clone ${sqName(r2, c2)}`;
      break;
    }

    case 'shambles': {
      const [r1, c1] = payload.from;
      const [r2, c2] = payload.to;
      const p1 = next.board[r1][c1];
      const p2 = next.board[r2][c2];
      if (!p1 || !p2 || p1.color !== color || p2.color !== opp || p2.shield > 0) return null;
      next.board[r1][c1] = p2;
      next.board[r2][c2] = p1;
      if (isInCheck(next.board, color)) return null;
      notation = `Shambles ${sqName(r1, c1)}↔${sqName(r2, c2)}`;
      break;
    }

    case 'almighty_push': {
      const [cr, cc] = payload.target;
      const dirs = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
      for (const [dr, dc] of dirs) {
        const er = cr + dr;
        const ec = cc + dc;
        if (!inBounds(er, ec)) continue;
        const enemy = next.board[er][ec];
        if (!enemy || enemy.color !== opp || enemy.type === 'k') continue;
        const pr = er + dr;
        const pc = ec + dc;
        if (inBounds(pr, pc) && !next.board[pr][pc]) {
          next.board[pr][pc] = enemy;
          next.board[er][ec] = null;
        }
      }
      notation = `Push ${sqName(cr, cc)}`;
      break;
    }

    case 'instant_transmission': {
      const kp = findKing(next.board, color);
      if (!kp) return null;
      const [kr, kc] = kp;
      const [tr, tc] = payload.target;
      if (next.board[tr][tc]) return null;
      next.board[tr][tc] = next.board[kr][kc];
      next.board[kr][kc] = null;
      if (isInCheck(next.board, color)) return null;
      next.castling[color].k = false;
      next.castling[color].q = false;
      lastFrom = [kr, kc];
      notation = `IT K>${sqName(tr, tc)}`;
      break;
    }

    case 'bankai_senbonzakura': {
      const [br, bc] = payload.target;
      let hits = 0;
      for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        for (let step = 1; step <= 3 && hits < 2; step++) {
          const nr = br + dr * step;
          const nc = bc + dc * step;
          if (!inBounds(nr, nc)) break;
          const t = next.board[nr][nc];
          if (t && t.color === opp && t.type !== 'k' && t.shield === 0) {
            next.captured[color].push(t.type);
            next.board[nr][nc] = null;
            hits += 1;
          }
        }
      }
      if (hits === 0) return null;
      notation = `Bankai (${hits})`;
      break;
    }

    case 'force_pull': {
      const [r1, c1] = payload.from;
      const [r2, c2] = payload.to;
      const enemy = next.board[r2][c2];
      if (!enemy || enemy.color !== opp || enemy.type === 'k') return null;
      const dr = Math.sign(r1 - r2);
      const dc = Math.sign(c1 - c2);
      let destR = r2;
      let destC = c2;
      for (let step = 1; step <= 2; step++) {
        const nr = r2 + dr * step;
        const nc = c2 + dc * step;
        if (!inBounds(nr, nc) || next.board[nr][nc]) break;
        destR = nr;
        destC = nc;
      }
      if (destR === r2 && destC === c2) return null;
      next.board[destR][destC] = enemy;
      next.board[r2][c2] = null;
      notation = `Pull ${sqName(r2, c2)}>${sqName(destR, destC)}`;
      break;
    }

    case 'portal_gun': {
      const [r, c] = payload.target;
      const mc = 7 - c;
      if (next.board[r][mc]) return null;
      next.board[r][mc] = next.board[r][c];
      next.board[r][c] = null;
      if (isInCheck(next.board, color)) return null;
      lastFrom = [r, c];
      lastTo = [r, mc];
      notation = `Portal ${sqName(r, c)}>${sqName(r, mc)}`;
      break;
    }

    case 'pegasus_leap': {
      const [r1, c1] = payload.from;
      const [r2, c2] = payload.to;
      if (next.board[r2][c2]) return null;
      next.board[r2][c2] = next.board[r1][c1];
      next.board[r1][c1] = null;
      if (isInCheck(next.board, color)) return null;
      notation = `Pegasus ${sqName(r1, c1)}>${sqName(r2, c2)}`;
      break;
    }

    case 'royal_decree': {
      const [r, c] = payload.target;
      const dir = color === WHITE ? -1 : 1;
      const r2 = r + dir * 2;
      if (!inBounds(r2, c) || next.board[r2][c]) return null;
      next.board[r2][c] = next.board[r][c];
      next.board[r][c] = null;
      if (isInCheck(next.board, color)) return null;
      lastFrom = [r, c];
      lastTo = [r2, c];
      notation = `Decree ${sqName(r, c)}>${sqName(r2, c)}`;
      break;
    }

    case 'necromancy': {
      const [tr, tc] = payload.target;
      if (next.board[tr][tc]) return null;
      const pool = next.captured[opp];
      let reviveIdx = -1;
      for (let i = pool.length - 1; i >= 0; i--) {
        if (pool[i] !== 'q' && pool[i] !== 'k') {
          reviveIdx = i;
          break;
        }
      }
      if (reviveIdx === -1) return null;
      const revivedType = pool.splice(reviveIdx, 1)[0];
      next.board[tr][tc] = makePiece(revivedType, color);
      if (isInCheck(next.board, color)) return null;
      notation = `Revive ${revivedType.toUpperCase()}@${sqName(tr, tc)}`;
      break;
    }

    case 'midas_touch': {
      const [tr, tc] = payload.target;
      const p = next.board[tr][tc];
      if (!p || p.color !== color || p.type !== 'p') return null;
      next.board[tr][tc] = null;
      if (isInCheck(next.board, color)) return null;
      next.energy[color] = Math.min(MAX_ENERGY, next.energy[color] + 4);
      notation = `Midas ${sqName(tr, tc)} +4E`;
      break;
    }

    case 'sniper_shot': {
      const [r2, c2] = payload.to;
      const victim = next.board[r2][c2];
      if (!victim || victim.color !== opp || victim.shield > 0) return null;
      next.captured[color].push(victim.type);
      next.board[r2][c2] = null;
      notation = `Snipe ${sqName(r2, c2)}`;
      break;
    }

    case 'mirror_image': {
      const [r1, c1] = payload.from;
      const [r2, c2] = payload.to;
      const orig = next.board[r1][c1];
      if (!orig || next.board[r2][c2]) return null;
      next.board[r2][c2] = makePiece(orig.type, color);
      if (isInCheck(next.board, color)) return null;
      notation = `Mirror ${orig.type.toUpperCase()}@${sqName(r2, c2)}`;
      break;
    }

    case 'berserk': {
      const [r, c] = payload.target;
      const dir = color === WHITE ? -1 : 1;
      const nr = r + dir;
      const victim = next.board[nr][c];
      if (!victim || victim.color !== opp || victim.shield > 0) return null;
      next.captured[color].push(victim.type);
      next.board[nr][c] = next.board[r][c];
      next.board[r][c] = null;
      if (nr === 0 || nr === 7) next.board[nr][c].type = 'q';
      if (isInCheck(next.board, color)) return null;
      lastFrom = [r, c];
      lastTo = [nr, c];
      notation = `Berserk ${sqName(nr, c)}`;
      break;
    }

    case 'lightning_bolt': {
      const [r2, c2] = payload.to;
      const victim = next.board[r2][c2];
      if (!victim || victim.color !== opp || victim.shield > 0) return null;
      next.captured[color].push(victim.type);
      next.board[r2][c2] = null;
      notation = `Bolt ${sqName(r2, c2)}`;
      break;
    }

    case 'trojan_horse': {
      const [r1, c1] = payload.from;
      const [r2, c2] = payload.to;
      const victim = next.board[r2][c2];
      if (!victim || victim.color !== opp || victim.shield > 0) return null;
      next.captured[color].push(victim.type);
      next.board[r2][c2] = next.board[r1][c1];
      next.board[r2][c2].shield = Math.max(next.board[r2][c2].shield, 2);
      next.board[r1][c1] = null;
      if (isInCheck(next.board, color)) return null;
      notation = `Trojan ${sqName(r2, c2)}`;
      break;
    }

    case 'ascension': {
      const [r, c] = payload.target;
      const p = next.board[r][c];
      if (!p || p.color !== color || p.type !== 'p') return null;
      p.type = 'n';
      notation = `Ascend ${sqName(r, c)}=N`;
      break;
    }

    case 'meteor_strike': {
      const [tr, tc] = payload.target;
      const cross = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];
      let hits = 0;
      for (const [dr, dc] of cross) {
        const nr = tr + dr;
        const nc = tc + dc;
        if (!inBounds(nr, nc)) continue;
        const t = next.board[nr][nc];
        if (t && t.color === opp && t.type !== 'k' && t.shield === 0) {
          next.captured[color].push(t.type);
          next.board[nr][nc] = null;
          hits += 1;
        }
      }
      if (hits === 0) return null;
      notation = `Meteor ${sqName(tr, tc)} (${hits})`;
      break;
    }

    default:
      return null;
  }

  if (power.kind === 'bonus' || power.kind === 'buff') {
    next.bonusUsedThisTurn = true;
  } else {
    next.enPassant = null;
    endPlayerTurn(next, color);
  }

  updateGameStatus(next);
  next.lastMove = { from: lastFrom, to: lastTo, notation, power: powerId };
  next.history.push({
    turnNum: state.fullMoveNumber,
    color,
    notation,
  });

  return next;
}
