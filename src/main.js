import {
  WHITE,
  BLACK,
  MAX_ENERGY,
  POWERS,
  createInitialState,
  getLegalMovesForSquare,
  applyMove,
  canUsePower,
  getValidPowerTargets,
  applyPower,
  findKing,
  sqName,
  sqKey,
} from './engine.js';
import { POWER_LIST, RECOMMENDED_LOADOUT, LOADOUT_SIZE } from './powers.js';
import { chooseAiAction } from './ai.js';
import { renderPieceSvg } from './pieces.js';
import {
  P2PSession,
  buildInviteUrl,
  getRoomIdFromUrl,
} from './net.js';
import {
  setMuted,
  isMuted,
  playMoveSound,
  playCaptureSound,
  playPowerSound,
  playCheckSound,
  playVictorySound,
} from './sound.js';

// App state
let view = 'draft'; // 'draft' | 'arena'
let mode = 'ai-hard'; // 'ai-hard' | 'ai-casual' | 'local' | 'online'
let draftedIds = [...RECOMMENDED_LOADOUT];
let activeFilter = 'all';
let searchQuery = '';

// Match state
let state = createInitialState();
let undoStack = [];
let flipped = false;
let aiThinking = false;
let aiTimer = null;

// Online 1v1 P2P state
let p2p = null;
let myOnlineColor = WHITE; // host = WHITE, guest = BLACK
let onlineConnected = false;
let invitedRoomId = getRoomIdFromUrl();
let opponentLoadout = null;

// Interactive selection
let selectedSquare = null;
let legalMoves = [];
let armedPower = null;
let powerFirstPick = null;
let pendingPromotion = null;

// DOM refs
const draftView = document.getElementById('draft-view');
const arenaView = document.getElementById('arena-view');
const draftGrid = document.getElementById('draft-grid');
const draftCounter = document.getElementById('draft-counter');
const draftSub = document.getElementById('draft-sub');
const draftSearch = document.getElementById('draft-search');
const filterTabs = document.getElementById('filter-tabs');
const btnDraftRec = document.getElementById('btn-draft-rec');
const btnDraftRand = document.getElementById('btn-draft-rand');
const btnDraftClear = document.getElementById('btn-draft-clear');
const btnStartMatch = document.getElementById('btn-start-match');

const onlineBanner = document.getElementById('online-banner');
const onlineStatus = document.getElementById('online-status');
const onlineUrl = document.getElementById('online-url');
const btnCopyLink = document.getElementById('btn-copy-link');
const btnCancelOnline = document.getElementById('btn-cancel-online');

const boardGrid = document.getElementById('board-grid');
const topPlayerBar = document.getElementById('top-player-bar');
const bottomPlayerBar = document.getElementById('bottom-player-bar');
const statusBanner = document.getElementById('status-banner');
const statusHeadline = document.getElementById('status-headline');
const statusDetail = document.getElementById('status-detail');
const powersTitle = document.getElementById('powers-title');
const powersList = document.getElementById('powers-list');
const powersHint = document.getElementById('powers-hint');
const logEmpty = document.getElementById('log-empty');
const logTable = document.getElementById('log-table');
const logBody = document.getElementById('log-body');
const logWrap = document.getElementById('log-wrap');
const turnCounter = document.getElementById('turn-counter');

const modeSelect = document.getElementById('mode-select');
const btnLoadout = document.getElementById('btn-loadout');
const btnUndo = document.getElementById('btn-undo');
const btnFlip = document.getElementById('btn-flip');
const btnSound = document.getElementById('btn-sound');
const btnNew = document.getElementById('btn-new');
const promoModal = document.getElementById('promo-modal');
const promoGrid = document.getElementById('promo-grid');

// Helpers
function isAiTurn() {
  return (mode === 'ai-hard' || mode === 'ai-casual') && state.turn === BLACK;
}

function isRemoteTurn() {
  return mode === 'online' && state.turn !== myOnlineColor;
}

function isGameOver() {
  return state.status === 'checkmate' || state.status === 'stalemate' || state.status === 'draw';
}

function clearSelection() {
  selectedSquare = null;
  legalMoves = [];
  armedPower = null;
  powerFirstPick = null;
}

function randomLoadout() {
  const pool = POWER_LIST.map((p) => p.id);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, LOADOUT_SIZE);
}

function announceAudio(nextState, wasCapture, wasPower) {
  if (nextState.status === 'checkmate') {
    playVictorySound();
  } else if (nextState.status === 'check') {
    playCheckSound();
  } else if (wasPower) {
    playPowerSound();
  } else if (wasCapture) {
    playCaptureSound();
  } else {
    playMoveSound();
  }
}

function switchView(nextView) {
  view = nextView;
  draftView.hidden = view !== 'draft';
  arenaView.hidden = view !== 'arena';
  btnLoadout.hidden = view !== 'arena';
  btnUndo.hidden = view !== 'arena' || mode === 'online';
  btnFlip.hidden = view !== 'arena';
  btnNew.hidden = view !== 'arena';
  if (view === 'draft') {
    renderDraft();
  } else {
    renderArena();
  }
}

// === DRAFT SCREEN ===
function renderDraft() {
  const count = draftedIds.length;
  draftCounter.textContent = `${count} / ${LOADOUT_SIZE}`;
  draftCounter.classList.toggle('is-ready', count === LOADOUT_SIZE);
  btnStartMatch.disabled = count !== LOADOUT_SIZE;

  if (mode === 'online') {
    if (invitedRoomId) {
      btnStartMatch.textContent = 'Join 1v1 match';
      draftSub.textContent = `Invited to room ${invitedRoomId} as Black. Pick your 10 superpowers and join.`;
    } else {
      btnStartMatch.textContent = 'Create 1v1 link';
      draftSub.textContent = 'Pick your 10 superpowers, then generate an invite link for your opponent.';
    }
  } else {
    btnStartMatch.textContent = 'Start match';
    draftSub.textContent = 'Pick 10 abilities from 32 before the match starts. Piece-locked powers require that piece alive.';
  }

  const q = searchQuery.trim().toLowerCase();
  const filtered = POWER_LIST.filter((p) => {
    if (activeFilter !== 'all') {
      if (activeFilter === 'any') {
        if (!p.pieces.includes('any')) return false;
      } else if (!p.pieces.includes(activeFilter)) {
        return false;
      }
    }
    if (q) {
      const hay = `${p.name} ${p.description} ${p.pieceLabel}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  draftGrid.innerHTML = filtered
    .map((p) => {
      const picked = draftedIds.includes(p.id);
      return `
        <button
          type="button"
          class="draft-card${picked ? ' is-picked' : ''}"
          data-draft-id="${p.id}"
          aria-pressed="${picked}"
        >
          <div>
            <div class="draft-card-top">
              <p class="draft-card-name">${p.name}</p>
              <span class="draft-card-cost measure">${p.cost}E</span>
            </div>
            <p class="draft-card-desc">${p.description}</p>
          </div>
          <div class="draft-card-foot">
            <span class="draft-card-piece">${p.pieceLabel}</span>
            <span>${p.kind === 'bonus' ? 'Bonus' : p.kind === 'buff' ? 'Buff' : 'Uses turn'}</span>
          </div>
        </button>
      `;
    })
    .join('');
}

function toggleDraftPower(id) {
  const idx = draftedIds.indexOf(id);
  if (idx >= 0) {
    draftedIds.splice(idx, 1);
  } else if (draftedIds.length < LOADOUT_SIZE) {
    draftedIds.push(id);
  }
  renderDraft();
}

// === ONLINE 1v1 P2P ===
function teardownOnline() {
  if (p2p) {
    p2p.destroy();
    p2p = null;
  }
  onlineConnected = false;
  opponentLoadout = null;
  onlineBanner.hidden = true;
  btnCopyLink.hidden = true;
}

function startOnlineMatch(whiteLoadout, blackLoadout) {
  onlineBanner.hidden = true;
  state = createInitialState({ w: whiteLoadout, b: blackLoadout });
  undoStack = [];
  flipped = myOnlineColor === BLACK;
  clearSelection();
  closePromotionModal();
  switchView('arena');
}

function handleP2PMessage(msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'hello') {
    opponentLoadout = msg.loadout;
    if (myOnlineColor === WHITE) {
      // Host received guest's loadout -> send host loadout & start!
      p2p.send({ type: 'start', whiteLoadout: draftedIds, blackLoadout: opponentLoadout });
      startOnlineMatch(draftedIds, opponentLoadout);
    }
  } else if (msg.type === 'start') {
    startOnlineMatch(msg.whiteLoadout, msg.blackLoadout);
  } else if (msg.type === 'move') {
    commitMove(msg.move, true);
  } else if (msg.type === 'power') {
    commitPower(msg.powerId, msg.payload, true);
  } else if (msg.type === 'rematch') {
    startOnlineMatch(state.loadouts.w, state.loadouts.b);
  }
}

async function beginOnlineFlow() {
  teardownOnline();
  onlineBanner.hidden = false;

  p2p = new P2PSession({
    onOpen: (id) => {
      if (myOnlineColor === WHITE) {
        const link = buildInviteUrl(id);
        onlineStatus.textContent = 'Room ready — send this link to your opponent (you play White)';
        onlineUrl.textContent = link;
        btnCopyLink.hidden = false;
      }
    },
    onConnected: () => {
      onlineConnected = true;
      if (myOnlineColor === BLACK) {
        onlineStatus.textContent = 'Connected to host! Syncing loadouts...';
        p2p.send({ type: 'hello', loadout: draftedIds });
      }
    },
    onMessage: handleP2PMessage,
    onClose: () => {
      onlineConnected = false;
      if (view === 'arena') {
        statusHeadline.textContent = 'Opponent disconnected';
        statusDetail.textContent = 'The P2P link was closed. Return to Loadout to start a new match.';
      } else {
        onlineStatus.textContent = 'Connection closed.';
      }
    },
    onError: (errMsg) => {
      onlineStatus.textContent = `Connection error: ${errMsg}`;
    },
  });

  if (invitedRoomId) {
    myOnlineColor = BLACK;
    onlineStatus.textContent = `Connecting to room ${invitedRoomId}...`;
    onlineUrl.textContent = '';
    await p2p.joinRoom(invitedRoomId);
  } else {
    myOnlineColor = WHITE;
    onlineStatus.textContent = 'Creating 1v1 room...';
    onlineUrl.textContent = '';
    await p2p.hostRoom();
  }
}

function startLocalOrAiMatch() {
  teardownOnline();
  if (aiTimer) clearTimeout(aiTimer);
  aiThinking = false;
  const aiOrP2Loadout = mode === 'local' ? [...draftedIds] : randomLoadout();
  state = createInitialState({ w: [...draftedIds], b: aiOrP2Loadout });
  undoStack = [];
  flipped = false;
  clearSelection();
  closePromotionModal();
  switchView('arena');
}

// === MATCH LOGIC ===
function commitMove(move, fromRemote = false) {
  const prev = state;
  const wasCapture = Boolean(move.capture);
  if (mode !== 'online') {
    undoStack.push(prev);
    if (undoStack.length > 80) undoStack.shift();
  }
  state = applyMove(state, move);
  clearSelection();
  announceAudio(state, wasCapture, false);
  if (mode === 'online' && !fromRemote && onlineConnected) {
    p2p.send({ type: 'move', move });
  }
  renderArena();
  scheduleAiIfNeeded();
}

function commitPower(powerId, payload = {}, fromRemote = false) {
  const prev = state;
  const next = applyPower(state, powerId, payload);
  if (!next) return;
  if (mode !== 'online') {
    undoStack.push(prev);
    if (undoStack.length > 80) undoStack.shift();
  }
  state = next;
  clearSelection();
  announceAudio(state, false, true);
  if (mode === 'online' && !fromRemote && onlineConnected) {
    p2p.send({ type: 'power', powerId, payload });
  }
  renderArena();
  scheduleAiIfNeeded();
}

function scheduleAiIfNeeded() {
  if (aiTimer) {
    clearTimeout(aiTimer);
    aiTimer = null;
  }
  if (!isAiTurn() || isGameOver()) {
    aiThinking = false;
    return;
  }
  aiThinking = true;
  renderStatus();
  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (!isAiTurn() || isGameOver()) {
      aiThinking = false;
      renderArena();
      return;
    }
    const difficulty = mode === 'ai-hard' ? 'hard' : 'casual';
    const action = chooseAiAction(state, difficulty);
    aiThinking = false;
    if (!action) {
      renderArena();
      return;
    }
    if (action.type === 'power') {
      commitPower(action.powerId, action.payload);
    } else if (action.type === 'move') {
      commitMove(action.move);
    }
  }, 320);
}

function openPromotionModal(moves) {
  pendingPromotion = moves;
  const color = state.turn;
  const labels = { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' };
  promoGrid.innerHTML = ['q', 'r', 'b', 'n']
    .map(
      (type) => `
      <button type="button" class="promo-btn" data-promo="${type}">
        ${renderPieceSvg(type, color)}
        <span>${labels[type]}</span>
      </button>
    `
    )
    .join('');
  promoModal.hidden = false;
}

function closePromotionModal() {
  pendingPromotion = null;
  promoModal.hidden = true;
}

function handleSquareClick(r, c) {
  if (aiThinking || isAiTurn() || isRemoteTurn() || isGameOver()) return;

  if (armedPower) {
    const power = POWERS[armedPower];
    const validTargets = getValidPowerTargets(state, armedPower, powerFirstPick);
    const isValid = validTargets.some(([tr, tc]) => tr === r && tc === c);

    if (power.targeting === 'single') {
      if (isValid) {
        commitPower(armedPower, { target: [r, c] });
      } else {
        clearSelection();
        renderArena();
      }
      return;
    }

    if (power.targeting === 'pair') {
      if (!powerFirstPick) {
        if (isValid) {
          powerFirstPick = [r, c];
          renderArena();
        } else {
          clearSelection();
          renderArena();
        }
        return;
      } else {
        if (powerFirstPick[0] === r && powerFirstPick[1] === c) {
          powerFirstPick = null;
          renderArena();
          return;
        }
        if (isValid) {
          commitPower(armedPower, { from: powerFirstPick, to: [r, c] });
        } else {
          clearSelection();
          renderArena();
        }
        return;
      }
    }
  }

  if (selectedSquare) {
    const matching = legalMoves.filter((m) => m.to[0] === r && m.to[1] === c);
    if (matching.length > 0) {
      if (matching.length > 1 && matching[0].promotion) {
        openPromotionModal(matching);
      } else {
        commitMove(matching[0]);
      }
      return;
    }
  }

  const piece = state.board[r][c];
  if (piece && piece.color === state.turn) {
    if (selectedSquare && selectedSquare[0] === r && selectedSquare[1] === c) {
      clearSelection();
    } else {
      selectedSquare = [r, c];
      legalMoves = getLegalMovesForSquare(state, r, c);
    }
  } else {
    clearSelection();
  }
  renderArena();
}

function handlePowerClick(powerId) {
  if (aiThinking || isAiTurn() || isRemoteTurn() || isGameOver()) return;
  if (!canUsePower(state, powerId)) return;

  const power = POWERS[powerId];
  if (power.targeting === 'none') {
    commitPower(powerId, {});
    return;
  }

  if (armedPower === powerId) {
    clearSelection();
    renderArena();
    return;
  }

  selectedSquare = null;
  legalMoves = [];
  armedPower = powerId;
  powerFirstPick = null;
  renderArena();
}

// === RENDER ARENA ===
function renderPlayerBar(el, color) {
  const isWhite = color === WHITE;
  let label = isWhite ? 'White' : 'Black';
  if (mode === 'online') {
    label += color === myOnlineColor ? ' (You)' : ' (Opponent)';
  } else if (!isWhite && mode === 'ai-hard') {
    label = 'Black (AI Tactician)';
  } else if (!isWhite && mode === 'ai-casual') {
    label = 'Black (AI Casual)';
  }

  el.className = `player-bar player-bar--${isWhite ? 'white' : 'black'}${
    state.turn === color && !isGameOver() ? ' is-turn' : ''
  }`;

  const energy = state.energy[color];
  const pips = Array.from({ length: MAX_ENERGY }, (_, i) =>
    `<span class="energy-pip${i < energy ? ' is-filled' : ''}" aria-hidden="true"></span>`
  ).join('');

  const capturedColor = isWhite ? BLACK : WHITE;
  const capturedIcons = state.captured[color]
    .map((type) => `<span class="captured-icon">${renderPieceSvg(type, capturedColor)}</span>`)
    .join('');

  el.innerHTML = `
    <div class="player-identity">
      <span class="player-swatch player-swatch--${isWhite ? 'white' : 'black'}" aria-hidden="true"></span>
      <div>
        <p class="player-name">${label}</p>
        <div class="player-captured" aria-label="Captured pieces">${capturedIcons}</div>
      </div>
    </div>
    <div class="energy-meter" aria-label="Energy ${energy} of ${MAX_ENERGY}">
      <div class="energy-pips">${pips}</div>
      <span class="energy-count measure">${energy}/${MAX_ENERGY}</span>
    </div>
  `;
}

function renderBoard() {
  const kingInCheckPos =
    state.status === 'check' || state.status === 'checkmate'
      ? findKing(state.board, state.turn)
      : null;

  const powerTargets = armedPower
    ? getValidPowerTargets(state, armedPower, powerFirstPick)
    : [];

  const rows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const cols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  const html = [];
  for (let vi = 0; vi < 8; vi++) {
    const r = rows[vi];
    for (let vj = 0; vj < 8; vj++) {
      const c = cols[vj];
      const piece = state.board[r][c];
      const hazard = state.hazards?.[sqKey(r, c)];
      const isDark = (r + c) % 2 === 1;
      const isSelected = selectedSquare && selectedSquare[0] === r && selectedSquare[1] === c;
      const isLast =
        state.lastMove &&
        ((state.lastMove.from && state.lastMove.from[0] === r && state.lastMove.from[1] === c) ||
          (state.lastMove.to && state.lastMove.to[0] === r && state.lastMove.to[1] === c));
      const isCheckSq = kingInCheckPos && kingInCheckPos[0] === r && kingInCheckPos[1] === c;
      const isPowerTarget = powerTargets.some(([tr, tc]) => tr === r && tc === c);
      const isPowerOrigin = powerFirstPick && powerFirstPick[0] === r && powerFirstPick[1] === c;
      const legalTarget = legalMoves.find((m) => m.to[0] === r && m.to[1] === c);

      const classes = ['square'];
      if (isDark) classes.push('square--dark');
      if (isLast) classes.push('square--last');
      if (isSelected) classes.push('square--selected');
      if (isCheckSq) classes.push('square--check');
      if (isPowerTarget) classes.push('square--power-target');
      if (isPowerOrigin) classes.push('square--power-origin');
      if (piece && piece.frozen > 0) classes.push('square--frozen');
      if (hazard) classes.push('square--fire');

      const rankLabel = vj === 0 ? `<span class="square-coord-rank">${8 - r}</span>` : '';
      const fileLabel =
        vi === 7 ? `<span class="square-coord-file">${String.fromCharCode(97 + c)}</span>` : '';

      let indicator = '';
      if (legalTarget) {
        indicator = legalTarget.capture
          ? '<span class="capture-ring" aria-hidden="true"></span>'
          : '<span class="move-dot" aria-hidden="true"></span>';
      }

      let statusBadge = '';
      if (hazard) {
        statusBadge = `<span class="piece-status piece-status--fire" title="Amaterasu (${hazard.turns} turns)">A${hazard.turns}</span>`;
      } else if (piece && piece.frozen > 0) {
        statusBadge = `<span class="piece-status piece-status--frozen" title="Frozen (${piece.frozen} turns)">F${piece.frozen}</span>`;
      } else if (piece && piece.shield > 0) {
        statusBadge = `<span class="piece-status piece-status--shield" title="Shield (${piece.shield} turns)">S${piece.shield}</span>`;
      } else if (piece && piece.phantom) {
        statusBadge = `<span class="piece-status piece-status--phantom" title="Phantom Step active">PH</span>`;
      }

      const pieceMarkup = piece
        ? `<span class="piece-wrap">${renderPieceSvg(piece.type, piece.color)}</span>`
        : '';

      const ariaDesc = `${sqName(r, c)}${
        piece ? `, ${piece.color === WHITE ? 'White' : 'Black'} ${piece.type.toUpperCase()}` : ', empty'
      }`;

      html.push(
        `<button type="button" class="${classes.join(' ')}" data-r="${r}" data-c="${c}" aria-label="${ariaDesc}">
          ${rankLabel}${fileLabel}${pieceMarkup}${indicator}${statusBadge}
        </button>`
      );
    }
  }

  boardGrid.innerHTML = html.join('');
}

function renderStatus() {
  const turnName = state.turn === WHITE ? 'White' : 'Black';
  let headline = `${turnName} to move`;
  let detail = '+1 energy per move, +1 bonus on capture (+2 for Rook/Queen).';
  let alert = false;

  if (state.status === 'checkmate') {
    const winName = state.winner === WHITE ? 'White' : 'Black';
    headline = `Checkmate — ${winName} wins`;
    detail = 'Press New match or Loadout to play again.';
    alert = true;
  } else if (state.status === 'stalemate') {
    headline = 'Stalemate — Draw';
    detail = 'No legal moves remaining.';
    alert = true;
  } else if (state.status === 'draw') {
    headline = 'Draw';
    detail = 'Insufficient material or 50-move rule.';
    alert = true;
  } else if (aiThinking) {
    headline = 'Black (AI) is thinking';
    detail = 'Evaluating board and drafted superpowers...';
  } else if (isRemoteTurn()) {
    headline = `Waiting for ${turnName} (Opponent)`;
    detail = '1v1 WebRTC link active.';
  } else if (armedPower) {
    const p = POWERS[armedPower];
    headline = `Targeting: ${p.name}`;
    if (p.targeting === 'single') {
      detail = `Select a highlighted square (${p.pieceLabel}). Press Esc to cancel.`;
    } else if (!powerFirstPick) {
      detail = `Step 1/2: Pick source piece (${p.pieceLabel}).`;
    } else {
      detail = `Step 2/2: Selected ${sqName(powerFirstPick[0], powerFirstPick[1])}. Pick target square.`;
    }
    alert = true;
  } else if (state.overdriveMovesLeft > 0) {
    headline = `${turnName} — Za Warudo active`;
    detail = 'Take 2 consecutive moves this turn (ends early on check).';
    alert = true;
  } else if (state.status === 'check') {
    headline = `${turnName} is in check`;
    detail = 'Defend your King, block, or use a mobility superpower.';
    alert = true;
  }

  statusBanner.className = `well status-banner${alert ? ' status-banner--alert' : ''}`;
  statusHeadline.textContent = headline;
  statusDetail.textContent = detail;
}

function renderPowers() {
  // Show active player's 10 powers (in online mode always show YOUR 10 powers)
  const displayColor = mode === 'online' ? myOnlineColor : state.turn;
  const activeDeck = state.loadouts[displayColor];
  const locked = aiThinking || isAiTurn() || isRemoteTurn() || isGameOver();

  powersTitle.textContent = `${displayColor === WHITE ? 'White' : 'Black'} deck (${activeDeck.length})`;
  powersHint.textContent = armedPower
    ? 'Click again or Esc to cancel'
    : state.bonusUsedThisTurn && state.turn === displayColor
      ? 'Bonus used this turn'
      : 'Click to arm';

  powersList.innerHTML = activeDeck
    .map((id) => {
      const p = POWERS[id];
      const usable = !locked && state.turn === displayColor && canUsePower(state, id);
      const hasTargets =
        !usable
          ? false
          : p.targeting === 'none'
            ? true
            : getValidPowerTargets(state, id).length > 0;
      const isArmed = armedPower === id;

      return `
        <button
          type="button"
          class="power-btn${isArmed ? ' is-selected' : ''}"
          data-power="${id}"
          ${hasTargets ? '' : 'disabled'}
          aria-pressed="${isArmed}"
        >
          <span class="power-meta">
            <span class="power-title-row">
              <span class="power-name">${p.name}</span>
              <span class="power-tag">${p.pieceLabel}</span>
            </span>
            <p class="power-desc">${p.description}</p>
          </span>
          <span class="power-cost">${p.cost}E</span>
        </button>
      `;
    })
    .join('');
}

function renderLog() {
  turnCounter.textContent = `Turn ${state.fullMoveNumber}`;
  if (state.history.length === 0) {
    logEmpty.hidden = false;
    logTable.hidden = true;
    return;
  }
  logEmpty.hidden = true;
  logTable.hidden = false;

  const rowsMap = new Map();
  for (const item of state.history) {
    if (!rowsMap.has(item.turnNum)) {
      rowsMap.set(item.turnNum, { w: [], b: [] });
    }
    rowsMap.get(item.turnNum)[item.color].push(item.notation);
  }

  const rowsHtml = [];
  for (const [turnNum, entry] of rowsMap.entries()) {
    rowsHtml.push(`
      <tr>
        <td class="log-turn-num measure">${turnNum}.</td>
        <td class="measure">${entry.w.join(', ')}</td>
        <td class="measure">${entry.b.join(', ')}</td>
      </tr>
    `);
  }
  logBody.innerHTML = rowsHtml.join('');
  logWrap.scrollTop = logWrap.scrollHeight;
}

function renderArena() {
  const topColor = flipped ? WHITE : BLACK;
  const bottomColor = flipped ? BLACK : WHITE;
  renderPlayerBar(topPlayerBar, topColor);
  renderPlayerBar(bottomPlayerBar, bottomColor);
  renderBoard();
  renderStatus();
  renderPowers();
  renderLog();
  btnUndo.disabled = undoStack.length === 0 || aiThinking || mode === 'online';
}

// === EVENT LISTENERS ===
draftGrid.addEventListener('click', (e) => {
  const btn = e.target.closest('button.draft-card');
  if (!btn) return;
  toggleDraftPower(btn.dataset.draftId);
});

filterTabs.addEventListener('click', (e) => {
  const tab = e.target.closest('button.filter-tab');
  if (!tab) return;
  activeFilter = tab.dataset.filter;
  for (const el of filterTabs.querySelectorAll('.filter-tab')) {
    el.classList.toggle('is-active', el === tab);
  }
  renderDraft();
});

draftSearch.addEventListener('input', () => {
  searchQuery = draftSearch.value;
  renderDraft();
});

btnDraftRec.addEventListener('click', () => {
  draftedIds = [...RECOMMENDED_LOADOUT];
  renderDraft();
});

btnDraftRand.addEventListener('click', () => {
  draftedIds = randomLoadout();
  renderDraft();
});

btnDraftClear.addEventListener('click', () => {
  draftedIds = [];
  renderDraft();
});

btnStartMatch.addEventListener('click', () => {
  if (draftedIds.length !== LOADOUT_SIZE) return;
  if (mode === 'online') {
    beginOnlineFlow();
  } else {
    startLocalOrAiMatch();
  }
});

btnCopyLink.addEventListener('click', async () => {
  const url = onlineUrl.textContent;
  if (!url) return;
  try {
    await navigator.clipboard.writeText(url);
    btnCopyLink.textContent = 'Copied';
    setTimeout(() => {
      btnCopyLink.textContent = 'Copy link';
    }, 1800);
  } catch {
    btnCopyLink.textContent = 'Select URL';
  }
});

btnCancelOnline.addEventListener('click', () => {
  teardownOnline();
  invitedRoomId = null;
  const cleanUrl = new URL(window.location.href);
  cleanUrl.searchParams.delete('room');
  window.history.replaceState({}, '', cleanUrl.toString());
  renderDraft();
});

boardGrid.addEventListener('click', (e) => {
  const btn = e.target.closest('button.square');
  if (!btn) return;
  handleSquareClick(Number(btn.dataset.r), Number(btn.dataset.c));
});

powersList.addEventListener('click', (e) => {
  const btn = e.target.closest('button.power-btn');
  if (!btn || btn.disabled) return;
  handlePowerClick(btn.dataset.power);
});

promoGrid.addEventListener('click', (e) => {
  const btn = e.target.closest('button.promo-btn');
  if (!btn || !pendingPromotion) return;
  const chosen = pendingPromotion.find((m) => m.promotion === btn.dataset.promo);
  closePromotionModal();
  if (chosen) commitMove(chosen);
});

btnLoadout.addEventListener('click', () => {
  if (aiTimer) clearTimeout(aiTimer);
  aiThinking = false;
  teardownOnline();
  clearSelection();
  closePromotionModal();
  switchView('draft');
});

btnNew.addEventListener('click', () => {
  if (mode === 'online' && onlineConnected) {
    p2p.send({ type: 'rematch' });
    startOnlineMatch(state.loadouts.w, state.loadouts.b);
    return;
  }
  startLocalOrAiMatch();
});

btnUndo.addEventListener('click', () => {
  if (undoStack.length === 0 || aiThinking || mode === 'online') return;
  if (aiTimer) clearTimeout(aiTimer);
  clearSelection();
  closePromotionModal();
  if (mode === 'ai-hard' || mode === 'ai-casual') {
    while (undoStack.length > 0) {
      state = undoStack.pop();
      if (state.turn === WHITE) break;
    }
  } else {
    state = undoStack.pop();
  }
  renderArena();
});

btnFlip.addEventListener('click', () => {
  flipped = !flipped;
  renderArena();
});

btnSound.addEventListener('click', () => {
  const nextMuted = !isMuted();
  setMuted(nextMuted);
  btnSound.textContent = nextMuted ? 'Sound off' : 'Sound on';
  btnSound.setAttribute('aria-pressed', String(!nextMuted));
});

modeSelect.addEventListener('change', () => {
  if (aiTimer) clearTimeout(aiTimer);
  aiThinking = false;
  teardownOnline();
  mode = modeSelect.value;
  switchView('draft');
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!promoModal.hidden) {
      closePromotionModal();
    } else if (armedPower || selectedSquare) {
      clearSelection();
      renderArena();
    }
  }
});

// Boot: if opened via ?room=..., jump straight into Online 1v1 draft
if (invitedRoomId) {
  mode = 'online';
  modeSelect.value = 'online';
}
switchView('draft');
