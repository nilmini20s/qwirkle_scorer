/*
 * game.js — Qwirkle scoring engine
 *
 * Pure game logic with zero UI or DOM references. This file manages
 * all the state and rules for a Qwirkle scoring session:
 *
 *   - Saved players list (persisted in localStorage)
 *   - Roster management (add, remove, reorder players for a game)
 *   - Game lifecycle (start, submit turns, end with +6 bonus)
 *   - Score entry (keypad input, Qwirkle flag, validation)
 *   - Turn history and editing
 *   - Final results and sorting
 *
 * Everything is exposed through a single global `Game` object.
 * The UI layer (ui.js) calls Game methods and reads Game state
 * to render screens — this file never touches the page itself.
 */

const Game = {

  // ---- Color palette for player avatars ----
  PLAYER_COLORS: [
    '#6366f1', // indigo
    '#ec4899', // pink
    '#14b8a6', // teal
    '#f59e0b', // amber
    '#8b5cf6', // violet
    '#ef4444', // red
    '#06b6d4', // cyan
    '#84cc16', // lime
    '#f97316', // orange
    '#a855f7', // purple
  ],

  // ---- State ----
  savedPlayers: [],
  roster: [],
  state: null,        // { players: [{name, score, qwirkles, turns, color}], currentPlayer, round }
  entryScore: 0,
  entryQwirkle: false,
  editingTurn: null,   // { playerIdx, turnIdx } or null
  lastPlayerIdx: -1,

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
  startGame() {
    // Shuffle colors and assign one per player
    const shuffled = [...this.PLAYER_COLORS].sort(() => Math.random() - 0.5);

    this.state = {
      players: this.roster.map((name, i) => ({
        name,
        score: 0,
        qwirkles: 0,
        turns: [],
        color: shuffled[i % shuffled.length]
      })),
      currentPlayer: 0,
      round: 1
    };
    this.lastPlayerIdx = -1;
    this.resetEntry();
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
    const endIdx = this.getEndBonusPlayerIdx();
    const p = this.state.players[endIdx];
    p.score += 6;
    p.turns.push({ score: 6, qwirkle: false, endBonus: true });
  },

  resetForNewGame() {
    this.state = null;
    this.roster = [];
  },

  // ---- Score entry ----
  resetEntry() {
    this.entryScore = 0;
    this.entryQwirkle = false;
  },

  setEntryScore(value) {
    this.entryScore = value;
  },

  backspaceEntry() {
    this.entryScore = Math.floor(this.entryScore / 10);
  },

  toggleEntryQwirkle() {
    this.entryQwirkle = !this.entryQwirkle;
  },

  canSubmit() {
    return this.entryScore > 0 || this.entryQwirkle;
  },

  submitTurn() {
    if (!this.canSubmit()) return false;
    const p = this.state.players[this.state.currentPlayer];
    p.turns.push({ score: this.entryScore, qwirkle: this.entryQwirkle });
    p.score += this.entryScore;
    if (this.entryQwirkle) p.qwirkles++;

    this.lastPlayerIdx = this.state.currentPlayer;

    // advance to next player
    this.state.currentPlayer++;
    if (this.state.currentPlayer >= this.state.players.length) {
      this.state.currentPlayer = 0;
      this.state.round++;
    }

    this.resetEntry();
    return true;
  },

  // ---- Turn history ----
  getAllTurnsInOrder() {
    if (!this.state) return [];
    const allTurns = [];
    const maxTurns = Math.max(...this.state.players.map(p => p.turns.length));
    for (let t = 0; t < maxTurns; t++) {
      for (let pi = 0; pi < this.state.players.length; pi++) {
        if (t < this.state.players[pi].turns.length) {
          allTurns.push({
            playerIdx: pi,
            turnIdx: t,
            ...this.state.players[pi].turns[t]
          });
        }
      }
    }
    return allTurns;
  },

  editTurn(playerIdx, turnIdx, newScore, newQwirkle) {
    const p = this.state.players[playerIdx];
    const turn = p.turns[turnIdx];

    // adjust totals
    p.score -= turn.score;
    if (turn.qwirkle && !newQwirkle) p.qwirkles--;
    if (!turn.qwirkle && newQwirkle) p.qwirkles++;

    turn.score = newScore;
    turn.qwirkle = newQwirkle;
    p.score += newScore;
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
