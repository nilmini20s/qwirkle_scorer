/*
 * game.js — Qwirkle scoring engine
 *
 * Pure game logic with zero UI or DOM references. This file manages
 * all the state and rules for a Qwirkle scoring session:
 *
 *   - Event emitter for decoupled communication
 *   - Saved players list (persisted in localStorage)
 *   - Roster management (add, remove, reorder players for a game)
 *   - Game lifecycle (start, submit turns, end with +6 bonus)
 *   - Score entry (keypad input, Qwirkle flag, validation)
 *   - Final results and sorting
 *
 * Everything is exposed through a single global `Game` object.
 * The UI layer (ui.js) calls Game methods and reads Game state
 * to render screens — this file never touches the page itself.
 *
 * Events emitted:
 *   - gameStarted          after startGame()
 *   - turnSubmitted         { playerIdx, score, qwirkle, round }
 *   - turnEdited            { playerIdx, turnIdx, oldScore, newScore, oldQwirkle, newQwirkle }
 *   - gameEnded             { winnerIdx, bonusPlayerIdx }
 *   - newGameReset          after resetForNewGame()
 *   - entryChanged          after any score-entry state change
 */

// ---- Simple event emitter ----
const Events = {
  _listeners: {},

  on(event, fn) {
    if (!this._listeners[event]) this._listeners[event] = [];
    this._listeners[event].push(fn);
  },

  off(event, fn) {
    const list = this._listeners[event];
    if (!list) return;
    this._listeners[event] = list.filter(f => f !== fn);
  },

  emit(event, data) {
    const list = this._listeners[event];
    if (!list) return;
    list.forEach(fn => fn(data));
  }
};

const Game = {

  // ---- State ----
  savedPlayers: [],
  roster: [],
  state: null,        // { players: [{name, score, qwirkles, turns, color}], currentPlayer, round }
  entryScore: 0,
  entryScoreSelected: false,
  entryQwirkle: false,
  lastPlayerIdx: -1,
  gameEnded: false,

  // ---- Persistence ----
  loadSaved() {
    try {
      const d = localStorage.getItem('qwirkle_saved_players');
      if (d) this.savedPlayers = JSON.parse(d);
    } catch (e) { /* silent */ }
  },

  saveSaved() {
    try {
      localStorage.setItem('qwirkle_saved_players', JSON.stringify(this.savedPlayers));
    } catch (e) { /* silent */ }
  },

  // ---- Roster management ----
  addPlayer(name) {
    name = name.trim();
    if (!name || this.roster.includes(name)) return false;
    this.roster.push(name);
    if (!this.savedPlayers.includes(name)) {
      this.savedPlayers.push(name);
      this.saveSaved();
    }
    return true;
  },

  toggleRosterPlayer(name) {
    if (this.roster.includes(name)) {
      this.roster = this.roster.filter(r => r !== name);
    } else {
      this.roster.push(name);
    }
  },

  removeFromRoster(idx) {
    this.roster.splice(idx, 1);
  },

  reorderRoster(idx, direction) {
    if (direction === 'up' && idx > 0) {
      [this.roster[idx], this.roster[idx - 1]] = [this.roster[idx - 1], this.roster[idx]];
    } else if (direction === 'down' && idx < this.roster.length - 1) {
      [this.roster[idx], this.roster[idx + 1]] = [this.roster[idx + 1], this.roster[idx]];
    }
  },

  canStart() {
    return this.roster.length >= 2;
  },

  // ---- Game lifecycle ----
  startGame(playerColors) {
    this.state = {
      players: this.roster.map((name, i) => ({
        name,
        score: 0,
        qwirkles: 0,
        turns: [],
        color: playerColors[i]
      })),
      currentPlayer: 0,
      round: 1
    };
    this.lastPlayerIdx = -1;
    this.gameEnded = false;
    this.resetEntry();
    Events.emit('gameStarted');
  },

  // ---- Score helpers for grid display ----
  TRACK_MAX: 200,  // Fixed race-track scale (points)

  getMaxScore() {
    if (!this.state) return this.TRACK_MAX;
    return this.TRACK_MAX;
  },

  getPlayerRoundScore(playerIdx, round) {
    // round is 1-based, matches turn index + 1
    const p = this.state.players[playerIdx];
    const turnIdx = round - 1;
    if (turnIdx < p.turns.length) {
      return p.turns[turnIdx];
    }
    return null;
  },

  getTotalRounds() {
    if (!this.state) return 0;
    return Math.max(...this.state.players.map(p => p.turns.length), 0);
  },

  getEndBonusPlayerIdx() {
    return this.lastPlayerIdx >= 0 ? this.lastPlayerIdx : this.state.currentPlayer;
  },

  endGame() {
    if (this.gameEnded) return false;
    const endIdx = this.getEndBonusPlayerIdx();
    const p = this.state.players[endIdx];
    p.score += 6;
    p.turns.push({ score: 6, qwirkle: false, endBonus: true });

    const sorted = this.getSortedResults();
    const winnerIdx = this.state.players.indexOf(sorted[0]);
    this.gameEnded = true;
    Events.emit('gameEnded', { winnerIdx, bonusPlayerIdx: endIdx });
    return true;
  },

  resetForNewGame() {
    this.state = null;
    this.roster = [];
    this.gameEnded = false;
    Events.emit('newGameReset');
  },

  // ---- Score entry ----
  resetEntry() {
    this.entryScore = 0;
    this.entryScoreSelected = false;
    this.entryQwirkle = false;
    Events.emit('entryChanged');
  },

  setEntryScore(value) {
    this.entryScore = value;
    this.entryScoreSelected = true;
    Events.emit('entryChanged');
  },

  canSubmit() {
    return this.entryScoreSelected || this.entryQwirkle;
  },

  submitTurn() {
    if (this.gameEnded || !this.canSubmit()) return false;
    const playerIdx = this.state.currentPlayer;
    const p = this.state.players[playerIdx];
    const score = this.entryScore;
    const qwirkle = this.entryQwirkle;
    const round = this.state.round;

    p.turns.push({ score, qwirkle });
    p.score += score;
    if (qwirkle) p.qwirkles++;

    this.lastPlayerIdx = playerIdx;

    // advance to next player
    this.state.currentPlayer++;
    if (this.state.currentPlayer >= this.state.players.length) {
      this.state.currentPlayer = 0;
      this.state.round++;
    }

    this.resetEntry();
    Events.emit('turnSubmitted', { playerIdx, score, qwirkle, round });
    return true;
  },

  // ---- Turn history ----
  editTurn(playerIdx, turnIdx, newScore, newQwirkle) {
    const p = this.state.players[playerIdx];
    const turn = p.turns[turnIdx];
    const oldScore = turn.score;
    const oldQwirkle = turn.qwirkle;

    // adjust totals
    p.score -= turn.score;
    if (turn.qwirkle && !newQwirkle) p.qwirkles--;
    if (!turn.qwirkle && newQwirkle) p.qwirkles++;

    turn.score = newScore;
    turn.qwirkle = newQwirkle;
    p.score += newScore;

    Events.emit('turnEdited', { playerIdx, turnIdx, oldScore, newScore, oldQwirkle, newQwirkle });
  },

  // ---- Results ----
  getSortedResults() {
    return [...this.state.players].sort((a, b) => b.score - a.score);
  },

  // ---- Saved player management ----
  removeSavedPlayer(idx) {
    this.savedPlayers.splice(idx, 1);
    this.saveSaved();
  }
};

// Allow Node.js require() for testing — no effect in browsers
if (typeof module !== 'undefined') module.exports = { Events, Game };
