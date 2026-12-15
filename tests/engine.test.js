import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WHITE,
  BLACK,
  createInitialState,
  getAllLegalMoves,
  getLegalMovesForSquare,
  applyMove,
  applyPower,
  canUsePower,
  getValidPowerTargets,
} from '../src/engine.js';
import { POWER_LIST, LOADOUT_SIZE } from '../src/powers.js';
import { chooseAiAction } from '../src/ai.js';

test('catalog contains at least 30 distinct superpowers and loadout size is 10', () => {
  assert.ok(POWER_LIST.length >= 30, `Expected >=30 powers, got ${POWER_LIST.length}`);
  assert.equal(LOADOUT_SIZE, 10);
});

test('initial position has 20 legal moves and 10 drafted powers per player', () => {
  const state = createInitialState();
  assert.equal(getAllLegalMoves(state, WHITE).length, 20);
  assert.equal(state.loadouts.w.length, 10);
  assert.equal(state.loadouts.b.length, 10);
});

test('Hollow Purple erases up to 2 enemy non-King pieces along a ray and requires Queen/Rook', () => {
  const allIds = POWER_LIST.map((p) => p.id);
  let state = createInitialState({ w: allIds, b: allIds });
  state.energy.w = 6;
  // Clear d2 pawn so White Queen at d1 (7, 3) has clear ray up d-file; Black pawn at d7 (1, 3) and Queen at d8 (0, 3)
  state.board[6][3] = null;
  const origins = getValidPowerTargets(state, 'hollow_purple');
  assert.ok(origins.some(([r, c]) => r === 7 && c === 3));
  const rayTargets = getValidPowerTargets(state, 'hollow_purple', [7, 3]);
  assert.ok(rayTargets.some(([r, c]) => r === 1 && c === 3));

  state = applyPower(state, 'hollow_purple', { from: [7, 3], to: [1, 3] });
  assert.equal(state.turn, BLACK);
  assert.equal(state.board[1][3], null); // Black pawn erased
  assert.equal(state.board[0][3], null); // Black queen erased
  assert.equal(state.captured.w.length, 2);
});

test('piece-locked power becomes unavailable when required piece is gone', () => {
  const allIds = POWER_LIST.map((p) => p.id);
  const state = createInitialState({ w: allIds, b: allIds });
  state.energy.w = 6;
  assert.equal(canUsePower(state, 'meteor_strike'), true); // Queen alive
  state.board[7][3] = null; // Remove White Queen
  assert.equal(canUsePower(state, 'meteor_strike'), false);
});

test('Limitless: Infinity blocks capture and Frost Nova locks enemy piece', () => {
  const allIds = POWER_LIST.map((p) => p.id);
  let state = createInitialState({ w: allIds, b: allIds });
  state = applyMove(state, getLegalMovesForSquare(state, 6, 4).find((m) => m.to[0] === 4));
  state = applyMove(state, getLegalMovesForSquare(state, 1, 3).find((m) => m.to[0] === 3));

  // White casts Limitless: Infinity on e4 pawn (4, 4)
  state = applyPower(state, 'limitless_infinity', { target: [4, 4] });
  assert.equal(state.board[4][4].shield, 3);
  state = applyMove(state, getLegalMovesForSquare(state, 6, 0).find((m) => m.to[0] === 5));

  // Black d5 pawn cannot capture shielded e4 pawn
  const d5Moves = getLegalMovesForSquare(state, 3, 3);
  assert.equal(d5Moves.some((m) => m.to[0] === 4 && m.to[1] === 4), false);

  // Black casts Frost Nova on White knight b1 (7, 1)
  state = applyPower(state, 'frost_nova', { target: [7, 1] });
  assert.equal(state.board[7][1].frozen, 2);
});

test('Amaterasu blocks enemy entry onto ignited square', () => {
  const allIds = POWER_LIST.map((p) => p.id);
  let state = createInitialState({ w: allIds, b: allIds });
  state.energy.w = 4;
  // Ignite e6 (2, 4)
  state = applyPower(state, 'amaterasu', { target: [2, 4] });
  state = applyMove(state, getLegalMovesForSquare(state, 6, 0).find((m) => m.to[0] === 5));
  // Black e7 pawn (1, 4) cannot move to e6 (2, 4)
  const e7Moves = getLegalMovesForSquare(state, 1, 4);
  assert.equal(e7Moves.some((m) => m.to[0] === 2 && m.to[1] === 4), false);
});

test('Za Warudo grants 2 consecutive moves', () => {
  const allIds = POWER_LIST.map((p) => p.id);
  let state = createInitialState({ w: allIds, b: allIds });
  state.energy.w = 5;
  state = applyPower(state, 'za_warudo');
  state = applyMove(state, getLegalMovesForSquare(state, 6, 4).find((m) => m.to[0] === 4));
  assert.equal(state.turn, WHITE);
  state = applyMove(state, getLegalMovesForSquare(state, 6, 3).find((m) => m.to[0] === 4));
  assert.equal(state.turn, BLACK);
});

test('Soul Drain siphons energy and Phantom Step lets Rook jump 1 piece', () => {
  const allIds = POWER_LIST.map((p) => p.id);
  let state = createInitialState({ w: allIds, b: allIds });
  state.energy.w = 3;
  state.energy.b = 4;
  state = applyPower(state, 'soul_drain');
  assert.equal(state.energy.w, 3); // 3 - 2 + 2
  assert.equal(state.energy.b, 2);

  state.bonusUsedThisTurn = false;
  state.energy.w = 3;
  // Cast Phantom Step on White Rook a1 (7, 0) behind a2 pawn (6, 0)
  state = applyPower(state, 'phantom_step', { target: [7, 0] });
  const rookMoves = getLegalMovesForSquare(state, 7, 0);
  assert.ok(rookMoves.some((m) => m.to[0] === 5 && m.to[1] === 0));
});

test('AI chooses a valid action with new 32-power engine', () => {
  let state = createInitialState();
  state = applyMove(state, getLegalMovesForSquare(state, 6, 4).find((m) => m.to[0] === 4));
  const action = chooseAiAction(state, 'hard');
  assert.ok(action);
  assert.ok(action.type === 'move' || action.type === 'power');
});
