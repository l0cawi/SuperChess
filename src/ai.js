/**
 * SuperChess AI — Alpha-beta minimax + dynamic superpower planner for any 10-power loadout.
 */

import {
  WHITE,
  PIECE_VALUES,
  opponent,
  getAllLegalMoves,
  applyMove,
  canUsePower,
  getValidPowerTargets,
  applyPower,
  isSquareAttacked,
} from './engine.js';

const PST = {
  p: [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [50, 50, 50, 50, 50, 50, 50, 50],
    [10, 10, 20, 30, 30, 20, 10, 10],
    [5, 5, 10, 27, 27, 10, 5, 5],
    [0, 0, 0, 24, 24, 0, 0, 0],
    [5, -5, -10, 0, 0, -10, -5, 5],
    [5, 10, 10, -20, -20, 10, 10, 5],
    [0, 0, 0, 0, 0, 0, 0, 0],
  ],
  n: [
    [-50, -40, -30, -30, -30, -30, -40, -50],
    [-40, -20, 0, 0, 0, 0, -20, -40],
    [-30, 0, 12, 16, 16, 12, 0, -30],
    [-30, 5, 16, 22, 22, 16, 5, -30],
    [-30, 0, 16, 22, 22, 16, 0, -30],
    [-30, 5, 12, 16, 16, 12, 5, -30],
    [-40, -20, 0, 5, 5, 0, -20, -40],
    [-50, -40, -30, -30, -30, -30, -40, -50],
  ],
  b: [
    [-20, -10, -10, -10, -10, -10, -10, -20],
    [-10, 0, 0, 0, 0, 0, 0, -10],
    [-10, 0, 6, 12, 12, 6, 0, -10],
    [-10, 6, 6, 12, 12, 6, 6, -10],
    [-10, 0, 12, 12, 12, 12, 0, -10],
    [-10, 10, 10, 10, 10, 10, 10, -10],
    [-10, 6, 0, 0, 0, 0, 6, -10],
    [-20, -10, -10, -10, -10, -10, -10, -20],
  ],
  r: [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [6, 12, 12, 12, 12, 12, 12, 6],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [0, 0, 0, 6, 6, 0, 0, 0],
  ],
  q: [
    [-20, -10, -10, -5, -5, -10, -10, -20],
    [-10, 0, 0, 0, 0, 0, 0, -10],
    [-10, 0, 6, 6, 6, 6, 0, -10],
    [-5, 0, 6, 6, 6, 6, 0, -5],
    [0, 0, 6, 6, 6, 6, 0, -5],
    [-10, 5, 6, 6, 6, 6, 0, -10],
    [-10, 0, 5, 0, 0, 0, 0, -10],
    [-20, -10, -10, -5, -5, -10, -10, -20],
  ],
  k: [
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-20, -30, -30, -40, -40, -30, -30, -20],
    [-10, -20, -20, -20, -20, -20, -20, -10],
    [20, 20, 0, 0, 0, 0, 20, 20],
    [20, 30, 10, 0, 0, 10, 30, 20],
  ],
};

export function evaluateBoard(state, aiColor) {
  if (state.status === 'checkmate') {
    return state.winner === aiColor ? 100000 : -100000;
  }
  if (state.status === 'stalemate' || state.status === 'draw') {
    return 0;
  }

  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (!p) continue;
      const base = PIECE_VALUES[p.type] || 0;
      const pstRow = p.color === WHITE ? r : 7 - r;
      const positional = PST[p.type] ? PST[p.type][pstRow][c] : 0;
      let statusBonus = 0;
      if (p.shield > 0) statusBonus += 45;
      if (p.frozen > 0) statusBonus -= Math.min(180, Math.floor(base * 0.25));

      const total = base + positional + statusBonus;
      score += p.color === aiColor ? total : -total;
    }
  }

  score += (state.energy[aiColor] - state.energy[opponent(aiColor)]) * 18;
  return score;
}

function orderMoves(state, moves) {
  return moves.slice().sort((a, b) => {
    const scoreMove = (m) => {
      let s = 0;
      const victim = state.board[m.to[0]][m.to[1]];
      const attacker = state.board[m.from[0]][m.from[1]];
      if (victim) {
        s += 10 * (PIECE_VALUES[victim.type] || 0) - (PIECE_VALUES[attacker?.type] || 0);
      }
      if (m.promotion) s += 800;
      if (m.castle) s += 60;
      return s;
    };
    return scoreMove(b) - scoreMove(a);
  });
}

function minimax(state, depth, alpha, beta, maximizing, aiColor) {
  if (
    depth === 0 ||
    state.status === 'checkmate' ||
    state.status === 'stalemate' ||
    state.status === 'draw'
  ) {
    return evaluateBoard(state, aiColor);
  }

  const moves = orderMoves(state, getAllLegalMoves(state));
  if (moves.length === 0) return evaluateBoard(state, aiColor);

  if (maximizing) {
    let best = -Infinity;
    for (const move of moves) {
      const next = applyMove(state, move);
      const val = minimax(next, depth - 1, alpha, beta, next.turn === aiColor, aiColor);
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const move of moves) {
      const next = applyMove(state, move);
      const val = minimax(next, depth - 1, alpha, beta, next.turn === aiColor, aiColor);
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}

function pickAiPower(state, aiColor, difficulty) {
  const opp = opponent(aiColor);

  // 1. Limitless: Infinity on a threatened high-value friendly piece
  if (canUsePower(state, 'limitless_infinity')) {
    const targets = getValidPowerTargets(state, 'limitless_infinity');
    let best = null;
    let bestVal = 290;
    for (const [r, c] of targets) {
      const p = state.board[r][c];
      if (PIECE_VALUES[p.type] > bestVal && isSquareAttacked(state.board, r, c, opp)) {
        bestVal = PIECE_VALUES[p.type];
        best = [r, c];
      }
    }
    if (best) return { powerId: 'limitless_infinity', payload: { target: best } };
  }

  // 2. Soul Drain when opponent has >= 2 energy
  if (canUsePower(state, 'soul_drain') && state.energy[opp] >= 2 && Math.random() < 0.6) {
    return { powerId: 'soul_drain', payload: {} };
  }

  // 3. Frost Nova on enemy Queen/Rook
  if (canUsePower(state, 'frost_nova') && state.energy[aiColor] >= (difficulty === 'hard' ? 2 : 3)) {
    const targets = getValidPowerTargets(state, 'frost_nova');
    let best = null;
    let bestVal = 450;
    for (const [r, c] of targets) {
      const p = state.board[r][c];
      if (PIECE_VALUES[p.type] > bestVal) {
        bestVal = PIECE_VALUES[p.type];
        best = [r, c];
      }
    }
    if (best && Math.random() < 0.65) {
      return { powerId: 'frost_nova', payload: { target: best } };
    }
  }

  // 4. Hollow Purple if it erases a Rook/Queen or 2 pieces
  if (canUsePower(state, 'hollow_purple')) {
    const origins = getValidPowerTargets(state, 'hollow_purple');
    for (const from of origins) {
      const rayTargets = getValidPowerTargets(state, 'hollow_purple', from);
      if (rayTargets.length > 0) {
        // Pick a square on a ray that contains a high-value enemy
        const high = rayTargets.find(([r, c]) => {
          const cell = state.board[r][c];
          return cell && cell.color === opp && PIECE_VALUES[cell.type] >= 320;
        });
        if (high) {
          return { powerId: 'hollow_purple', payload: { from, to: high } };
        }
      }
    }
  }

  // 5. Sniper Shot on a valuable enemy piece
  if (canUsePower(state, 'sniper_shot')) {
    const origins = getValidPowerTargets(state, 'sniper_shot');
    for (const from of origins) {
      const victims = getValidPowerTargets(state, 'sniper_shot', from);
      const best = victims.find(([r, c]) => PIECE_VALUES[state.board[r][c].type] >= 320);
      if (best) return { powerId: 'sniper_shot', payload: { from, to: best } };
    }
  }

  // 6. Za Warudo when stocked on energy
  if (
    canUsePower(state, 'za_warudo') &&
    state.energy[aiColor] >= 5 &&
    state.status !== 'check' &&
    Math.random() < 0.55
  ) {
    return { powerId: 'za_warudo', payload: {} };
  }

  return null;
}

export function chooseAiAction(state, difficulty = 'hard') {
  const aiColor = state.turn;
  if (
    state.status === 'checkmate' ||
    state.status === 'stalemate' ||
    state.status === 'draw'
  ) {
    return null;
  }

  const powerPick = pickAiPower(state, aiColor, difficulty);
  if (powerPick) {
    return { type: 'power', ...powerPick };
  }

  const moves = orderMoves(state, getAllLegalMoves(state));
  if (moves.length === 0) return null;

  const depth = difficulty === 'hard' ? 2 : 1;
  let bestScore = -Infinity;
  let bestMoves = [];

  for (const move of moves) {
    const next = applyMove(state, move);
    const score = minimax(
      next,
      depth - 1,
      -Infinity,
      Infinity,
      next.turn === aiColor,
      aiColor
    );

    const jitter = difficulty === 'casual' ? (Math.random() - 0.5) * 40 : (Math.random() - 0.5) * 6;
    const adjusted = score + jitter;

    if (adjusted > bestScore) {
      bestScore = adjusted;
      bestMoves = [move];
    } else if (Math.abs(adjusted - bestScore) < 0.01) {
      bestMoves.push(move);
    }
  }

  const chosen = bestMoves[Math.floor(Math.random() * bestMoves.length)];
  return { type: 'move', move: chosen };
}
