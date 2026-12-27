/**
 * game.test.js — Unit tests for the Qwirkle scoring engine
 *
 * Run with:  node --test game.test.js
 *
 * Uses Node's built-in test runner and assert module — zero dependencies.
 */

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

// ---- localStorage mock ----
const storage = {};
global.localStorage = {
  getItem(key) { return storage[key] ?? null; },
  setItem(key, value) { storage[key] = String(value); },
  removeItem(key) { delete storage[key]; },
  clear() { for (const k in storage) delete storage[k]; }
};

const { Events, Game } = require('./game.js');

// ---- Helpers ----
const COLORS = ['#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEAA7',
                '#DDA0DD', '#98D8C8', '#F7DC6F', '#BB8FCE', '#85C1E9'];

/** Reset all Game + Events state to a clean slate. */
function resetAll() {
  Events._listeners = {};
  Game.savedPlayers = [];
  Game.roster = [];
  Game.state = null;
  Game.entryScore = 0;
  Game.entryScoreSelected = false;
  Game.entryQwirkle = false;
  Game.lastPlayerIdx = -1;
  Game.gameEnded = false;
  localStorage.clear();
}

/** Set up a 2-player game (Alice & Bob) ready for turns. */
function startTwoPlayerGame() {
  Game.addPlayer('Alice');
  Game.addPlayer('Bob');
  Game.startGame(COLORS.slice(0, 2));
}

/** Submit a turn with a given score (and optional qwirkle flag). */
function submitScore(score, qwirkle = false) {
  Game.setEntryScore(score);
  Game.entryQwirkle = qwirkle;
  Game.submitTurn();
}


// ===========================================================
//  Events
// ===========================================================
describe('Events emitter', () => {
  beforeEach(resetAll);

  it('calls listeners when an event is emitted', () => {
    let called = false;
    Events.on('test', () => { called = true; });
    Events.emit('test');
    assert.equal(called, true);
  });

  it('passes data to listeners', () => {
    let received;
    Events.on('data', d => { received = d; });
    Events.emit('data', { x: 42 });
    assert.deepEqual(received, { x: 42 });
  });

  it('supports multiple listeners on the same event', () => {
    let count = 0;
    Events.on('multi', () => count++);
    Events.on('multi', () => count++);
    Events.emit('multi');
    assert.equal(count, 2);
  });

  it('removes a specific listener with off()', () => {
    let count = 0;
    const fn = () => count++;
    Events.on('x', fn);
    Events.off('x', fn);
    Events.emit('x');
    assert.equal(count, 0);
  });

  it('off() does nothing for an unregistered event', () => {
    // Should not throw
    Events.off('nonexistent', () => {});
  });

  it('emit() does nothing for an unregistered event', () => {
    // Should not throw
    Events.emit('nonexistent', { data: 1 });
  });
});


// ===========================================================
//  Roster management
// ===========================================================
describe('Roster management', () => {
  beforeEach(resetAll);

  it('adds a player to the roster', () => {
    const result = Game.addPlayer('Alice');
    assert.equal(result, true);
    assert.deepEqual(Game.roster, ['Alice']);
  });

  it('trims whitespace from player names', () => {
    Game.addPlayer('  Bob  ');
    assert.deepEqual(Game.roster, ['Bob']);
  });

  it('rejects empty names', () => {
    assert.equal(Game.addPlayer(''), false);
    assert.equal(Game.addPlayer('   '), false);
    assert.equal(Game.roster.length, 0);
  });

  it('rejects duplicate names', () => {
    Game.addPlayer('Alice');
    assert.equal(Game.addPlayer('Alice'), false);
    assert.equal(Game.roster.length, 1);
  });

  it('also saves new players to savedPlayers', () => {
    Game.addPlayer('Alice');
    assert.ok(Game.savedPlayers.includes('Alice'));
  });

  it('does not duplicate in savedPlayers if already there', () => {
    Game.savedPlayers = ['Alice'];
    Game.addPlayer('Alice');  // rejected from roster, but already in saved
    assert.equal(Game.savedPlayers.filter(n => n === 'Alice').length, 1);
  });

  it('toggleRosterPlayer adds if absent, removes if present', () => {
    Game.toggleRosterPlayer('Alice');
    assert.deepEqual(Game.roster, ['Alice']);
    Game.toggleRosterPlayer('Alice');
    assert.deepEqual(Game.roster, []);
  });

  it('removeFromRoster splices by index', () => {
    Game.roster = ['Alice', 'Bob', 'Carol'];
    Game.removeFromRoster(1);
    assert.deepEqual(Game.roster, ['Alice', 'Carol']);
  });

  it('reorderRoster moves a player up', () => {
    Game.roster = ['Alice', 'Bob', 'Carol'];
    Game.reorderRoster(1, 'up');
    assert.deepEqual(Game.roster, ['Bob', 'Alice', 'Carol']);
  });

  it('reorderRoster moves a player down', () => {
    Game.roster = ['Alice', 'Bob', 'Carol'];
    Game.reorderRoster(1, 'down');
    assert.deepEqual(Game.roster, ['Alice', 'Carol', 'Bob']);
  });

  it('reorderRoster does nothing at boundaries', () => {
    Game.roster = ['Alice', 'Bob'];
    Game.reorderRoster(0, 'up');   // already at top
    assert.deepEqual(Game.roster, ['Alice', 'Bob']);
    Game.reorderRoster(1, 'down'); // already at bottom
    assert.deepEqual(Game.roster, ['Alice', 'Bob']);
  });

  it('canStart requires at least 2 players', () => {
    assert.equal(Game.canStart(), false);
    Game.addPlayer('Alice');
    assert.equal(Game.canStart(), false);
    Game.addPlayer('Bob');
    assert.equal(Game.canStart(), true);
  });
});


// ===========================================================
//  Saved player persistence
// ===========================================================
describe('Saved player persistence', () => {
  beforeEach(resetAll);

  it('saveSaved stores to localStorage', () => {
    Game.savedPlayers = ['Alice', 'Bob'];
    Game.saveSaved();
    const stored = JSON.parse(localStorage.getItem('qwirkle_saved_players'));
    assert.deepEqual(stored, ['Alice', 'Bob']);
  });

  it('loadSaved restores from localStorage', () => {
    localStorage.setItem('qwirkle_saved_players', JSON.stringify(['X', 'Y']));
    Game.loadSaved();
    assert.deepEqual(Game.savedPlayers, ['X', 'Y']);
  });

  it('loadSaved handles missing data gracefully', () => {
    Game.savedPlayers = ['Z'];
    Game.loadSaved();
    // Should keep existing since there's nothing stored
    assert.deepEqual(Game.savedPlayers, ['Z']);
  });

  it('removeSavedPlayer removes and persists', () => {
    Game.savedPlayers = ['Alice', 'Bob', 'Carol'];
    Game.removeSavedPlayer(1);
    assert.deepEqual(Game.savedPlayers, ['Alice', 'Carol']);
    const stored = JSON.parse(localStorage.getItem('qwirkle_saved_players'));
    assert.deepEqual(stored, ['Alice', 'Carol']);
  });
});


// ===========================================================
//  Game lifecycle
// ===========================================================
describe('Game lifecycle', () => {
  beforeEach(resetAll);

  it('startGame initialises state correctly', () => {
    startTwoPlayerGame();
    assert.equal(Game.state.players.length, 2);
    assert.equal(Game.state.players[0].name, 'Alice');
    assert.equal(Game.state.players[1].name, 'Bob');
    assert.equal(Game.state.currentPlayer, 0);
    assert.equal(Game.state.round, 1);
    Game.state.players.forEach(p => {
      assert.equal(p.score, 0);
      assert.equal(p.qwirkles, 0);
      assert.deepEqual(p.turns, []);
    });
  });

  it('startGame assigns colors', () => {
    startTwoPlayerGame();
    assert.equal(Game.state.players[0].color, COLORS[0]);
    assert.equal(Game.state.players[1].color, COLORS[1]);
  });

  it('startGame resets entry state', () => {
    Game.entryScore = 10;
    Game.entryScoreSelected = true;
    Game.entryQwirkle = true;
    startTwoPlayerGame();
    assert.equal(Game.entryScore, 0);
    assert.equal(Game.entryScoreSelected, false);
    assert.equal(Game.entryQwirkle, false);
  });

  it('startGame emits gameStarted', () => {
    let fired = false;
    Events.on('gameStarted', () => { fired = true; });
    startTwoPlayerGame();
    assert.equal(fired, true);
  });

  it('resetForNewGame clears state and roster', () => {
    startTwoPlayerGame();
    let fired = false;
    Events.on('newGameReset', () => { fired = true; });
    Game.resetForNewGame();
    assert.equal(Game.state, null);
    assert.deepEqual(Game.roster, []);
    assert.equal(fired, true);
  });
});


// ===========================================================
//  Score entry
// ===========================================================
describe('Score entry', () => {
  beforeEach(resetAll);

  it('setEntryScore updates score and marks selected', () => {
    Game.setEntryScore(7);
    assert.equal(Game.entryScore, 7);
    assert.equal(Game.entryScoreSelected, true);
  });

  it('setEntryScore emits entryChanged', () => {
    let count = 0;
    Events.on('entryChanged', () => count++);
    Game.setEntryScore(5);
    assert.equal(count, 1);
  });

  it('resetEntry clears everything', () => {
    Game.setEntryScore(10);
    Game.entryQwirkle = true;
    Game.resetEntry();
    assert.equal(Game.entryScore, 0);
    assert.equal(Game.entryScoreSelected, false);
    assert.equal(Game.entryQwirkle, false);
  });

  it('canSubmit is false when nothing selected', () => {
    assert.equal(Game.canSubmit(), false);
  });

  it('canSubmit is true when score is selected', () => {
    Game.setEntryScore(5);
    assert.equal(Game.canSubmit(), true);
  });

  it('canSubmit is true when qwirkle is flagged (even without score selection)', () => {
    Game.entryQwirkle = true;
    assert.equal(Game.canSubmit(), true);
  });
});


// ===========================================================
//  Turn submission
// ===========================================================
describe('Turn submission', () => {
  beforeEach(() => {
    resetAll();
    startTwoPlayerGame();
  });

  it('rejects submission when nothing is selected', () => {
    assert.equal(Game.submitTurn(), false);
  });

  it('rejects submissions after the game ends', () => {
    Game.endGame();
    const turnsAfterEnd = Game.state.players[0].turns.length;
    Game.setEntryScore(8);

    assert.equal(Game.submitTurn(), false);
    assert.equal(Game.state.players[0].turns.length, turnsAfterEnd);
    assert.equal(Game.state.round, 1);
  });

  it('records a basic turn', () => {
    submitScore(8);
    const alice = Game.state.players[0];
    assert.equal(alice.score, 8);
    assert.equal(alice.turns.length, 1);
    assert.deepEqual(alice.turns[0], { score: 8, qwirkle: false });
  });

  it('advances to the next player after a turn', () => {
    submitScore(5);
    assert.equal(Game.state.currentPlayer, 1); // Now Bob's turn
  });

  it('wraps around to player 0 and increments round', () => {
    submitScore(5);  // Alice, round 1
    submitScore(3);  // Bob, round 1
    assert.equal(Game.state.currentPlayer, 0); // Back to Alice
    assert.equal(Game.state.round, 2);
  });

  it('accumulates scores correctly over multiple rounds', () => {
    submitScore(5);   // Alice: 5
    submitScore(3);   // Bob: 3
    submitScore(10);  // Alice: 15
    submitScore(7);   // Bob: 10
    assert.equal(Game.state.players[0].score, 15);
    assert.equal(Game.state.players[1].score, 10);
  });

  it('records qwirkles', () => {
    submitScore(12, true);  // Alice with qwirkle
    assert.equal(Game.state.players[0].qwirkles, 1);
    assert.equal(Game.state.players[0].turns[0].qwirkle, true);
  });

  it('tracks lastPlayerIdx', () => {
    assert.equal(Game.lastPlayerIdx, -1);
    submitScore(5);
    assert.equal(Game.lastPlayerIdx, 0);  // Alice just went
    submitScore(3);
    assert.equal(Game.lastPlayerIdx, 1);  // Bob just went
  });

  it('resets entry after submitting', () => {
    submitScore(8);
    assert.equal(Game.entryScore, 0);
    assert.equal(Game.entryScoreSelected, false);
    assert.equal(Game.entryQwirkle, false);
  });

  it('emits turnSubmitted with correct data', () => {
    let eventData;
    Events.on('turnSubmitted', d => { eventData = d; });
    submitScore(9, true);
    assert.deepEqual(eventData, { playerIdx: 0, score: 9, qwirkle: true, round: 1 });
  });

  it('handles a pass turn (score 0)', () => {
    Game.setEntryScore(0);
    Game.submitTurn();
    assert.equal(Game.state.players[0].score, 0);
    assert.equal(Game.state.players[0].turns.length, 1);
  });
});


// ===========================================================
//  Turn editing
// ===========================================================
describe('Turn editing', () => {
  beforeEach(() => {
    resetAll();
    startTwoPlayerGame();
  });

  it('updates score and total when editing a turn', () => {
    submitScore(10);  // Alice turn 0
    submitScore(5);   // Bob turn 0

    Game.editTurn(0, 0, 7, false);  // Change Alice's first turn from 10 to 7
    assert.equal(Game.state.players[0].turns[0].score, 7);
    assert.equal(Game.state.players[0].score, 7);
  });

  it('adjusts qwirkle count when adding a qwirkle via edit', () => {
    submitScore(10);  // Alice, no qwirkle
    assert.equal(Game.state.players[0].qwirkles, 0);

    Game.editTurn(0, 0, 10, true);  // Add qwirkle flag
    assert.equal(Game.state.players[0].qwirkles, 1);
  });

  it('adjusts qwirkle count when removing a qwirkle via edit', () => {
    submitScore(12, true);  // Alice with qwirkle
    assert.equal(Game.state.players[0].qwirkles, 1);

    Game.editTurn(0, 0, 12, false);  // Remove qwirkle flag
    assert.equal(Game.state.players[0].qwirkles, 0);
  });

  it('emits turnEdited with old and new values', () => {
    submitScore(10, true);
    let eventData;
    Events.on('turnEdited', d => { eventData = d; });

    Game.editTurn(0, 0, 8, false);
    assert.deepEqual(eventData, {
      playerIdx: 0,
      turnIdx: 0,
      oldScore: 10,
      newScore: 8,
      oldQwirkle: true,
      newQwirkle: false
    });
  });

  it('handles editing a mid-game turn correctly', () => {
    submitScore(5);   // Alice turn 0
    submitScore(3);   // Bob turn 0
    submitScore(10);  // Alice turn 1
    submitScore(7);   // Bob turn 1

    // Alice total is 15, change turn 0 from 5 to 2
    Game.editTurn(0, 0, 2, false);
    assert.equal(Game.state.players[0].score, 12);  // 2 + 10
  });
});


// ===========================================================
//  End game (+6 bonus)
// ===========================================================
describe('End game', () => {
  beforeEach(() => {
    resetAll();
    startTwoPlayerGame();
  });

  it('awards +6 to the last player who submitted a turn', () => {
    submitScore(10);  // Alice
    submitScore(8);   // Bob  (lastPlayerIdx = 1)
    submitScore(5);   // Alice (lastPlayerIdx = 0)

    Game.endGame();
    // Alice submitted last, so she gets +6
    assert.equal(Game.state.players[0].score, 15 + 6);  // 10 + 5 + 6
  });

  it('adds a bonus turn entry with endBonus flag', () => {
    submitScore(10);
    submitScore(8);
    Game.endGame();

    const bonusPlayer = Game.state.players[1]; // Bob submitted last
    const lastTurn = bonusPlayer.turns[bonusPlayer.turns.length - 1];
    assert.deepEqual(lastTurn, { score: 6, qwirkle: false, endBonus: true });
  });

  it('emits gameEnded with winner and bonus player', () => {
    let eventData;
    Events.on('gameEnded', d => { eventData = d; });

    submitScore(20);  // Alice: 20
    submitScore(8);   // Bob: 8
    Game.endGame();   // Bob gets +6 = 14. Alice still wins.

    assert.equal(eventData.winnerIdx, 0);       // Alice wins
    assert.equal(eventData.bonusPlayerIdx, 1);   // Bob got the bonus
  });

  it('bonus can change the winner', () => {
    let eventData;
    Events.on('gameEnded', d => { eventData = d; });

    submitScore(10);  // Alice: 10
    submitScore(12);  // Bob: 12 (lastPlayerIdx = 1)
    submitScore(9);   // Alice: 19 (lastPlayerIdx = 0)

    // Alice submitted last, Alice gets +6 → Alice: 25, Bob: 12
    Game.endGame();
    assert.equal(Game.state.players[0].score, 25);
    assert.equal(eventData.winnerIdx, 0);
  });

  it('getEndBonusPlayerIdx falls back to currentPlayer when no turns submitted', () => {
    // No turns submitted yet
    assert.equal(Game.getEndBonusPlayerIdx(), 0);  // currentPlayer is 0
  });
});


// ===========================================================
//  Score helpers
// ===========================================================
describe('Score helpers', () => {
  beforeEach(() => {
    resetAll();
    startTwoPlayerGame();
  });

  it('TRACK_MAX is 200', () => {
    assert.equal(Game.TRACK_MAX, 200);
  });

  it('getMaxScore returns TRACK_MAX', () => {
    assert.equal(Game.getMaxScore(), 200);
  });

  it('getMaxScore returns TRACK_MAX even without a game', () => {
    resetAll();
    assert.equal(Game.getMaxScore(), 200);
  });

  it('getPlayerRoundScore returns a turn object', () => {
    submitScore(7, true);
    const turn = Game.getPlayerRoundScore(0, 1);
    assert.deepEqual(turn, { score: 7, qwirkle: true });
  });

  it('getPlayerRoundScore returns null for a future round', () => {
    assert.equal(Game.getPlayerRoundScore(0, 1), null);
  });

  it('getTotalRounds returns 0 before any turns', () => {
    assert.equal(Game.getTotalRounds(), 0);
  });

  it('getTotalRounds reflects the max turns across players', () => {
    submitScore(5);  // Alice round 1
    assert.equal(Game.getTotalRounds(), 1);  // Alice has 1, Bob has 0
    submitScore(3);  // Bob round 1
    assert.equal(Game.getTotalRounds(), 1);  // Both have 1
    submitScore(8);  // Alice round 2
    assert.equal(Game.getTotalRounds(), 2);  // Alice has 2, Bob has 1
  });

  it('getTotalRounds returns 0 without a game', () => {
    resetAll();
    assert.equal(Game.getTotalRounds(), 0);
  });
});


// ===========================================================
//  Results sorting
// ===========================================================
describe('Results sorting', () => {
  beforeEach(() => {
    resetAll();
    startTwoPlayerGame();
  });

  it('sorts players by score descending', () => {
    submitScore(5);   // Alice: 5
    submitScore(10);  // Bob: 10

    const sorted = Game.getSortedResults();
    assert.equal(sorted[0].name, 'Bob');
    assert.equal(sorted[1].name, 'Alice');
  });

  it('does not mutate the original players array', () => {
    submitScore(5);
    submitScore(10);

    Game.getSortedResults();
    assert.equal(Game.state.players[0].name, 'Alice');
    assert.equal(Game.state.players[1].name, 'Bob');
  });

  it('handles tied scores', () => {
    submitScore(7);  // Alice: 7
    submitScore(7);  // Bob: 7

    const sorted = Game.getSortedResults();
    assert.equal(sorted.length, 2);
    // Both have 7, order is stable (Alice first since Array.sort is stable in modern Node)
    assert.equal(sorted[0].score, 7);
    assert.equal(sorted[1].score, 7);
  });
});


// ===========================================================
//  Multi-player game (3+ players)
// ===========================================================
describe('Multi-player game', () => {
  beforeEach(() => {
    resetAll();
    Game.addPlayer('Alice');
    Game.addPlayer('Bob');
    Game.addPlayer('Carol');
    Game.startGame(COLORS.slice(0, 3));
  });

  it('cycles through 3 players correctly', () => {
    assert.equal(Game.state.currentPlayer, 0);
    submitScore(5);  // Alice
    assert.equal(Game.state.currentPlayer, 1);
    submitScore(3);  // Bob
    assert.equal(Game.state.currentPlayer, 2);
    submitScore(8);  // Carol
    assert.equal(Game.state.currentPlayer, 0); // Back to Alice
    assert.equal(Game.state.round, 2);
  });

  it('endGame awards bonus to the correct player in a 3-player game', () => {
    submitScore(10);  // Alice
    submitScore(8);   // Bob
    submitScore(12);  // Carol (lastPlayerIdx = 2)
    submitScore(5);   // Alice (lastPlayerIdx = 0)

    Game.endGame();
    // Alice submitted last, gets +6
    assert.equal(Game.state.players[0].score, 15 + 6); // 10 + 5 + 6
  });

  it('sorts 3 players correctly', () => {
    submitScore(5);   // Alice
    submitScore(15);  // Bob
    submitScore(10);  // Carol

    const sorted = Game.getSortedResults();
    assert.equal(sorted[0].name, 'Bob');
    assert.equal(sorted[1].name, 'Carol');
    assert.equal(sorted[2].name, 'Alice');
  });
});
