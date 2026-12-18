/*
 * ui.js — Qwirkle scorer UI layer
 *
 * All DOM manipulation and event handling lives here. This file
 * renders every screen and wires up every button, input, and modal.
 * It never calculates scores or manages game state directly —
 * it calls methods on the `Game` object (from game.js) for that.
 *
 * Key responsibilities:
 *   - Rendering the setup screen (saved players, roster, reordering)
 *   - Rendering the in-game scoreboard and score entry keypad
 *   - Turn history modal and turn editing modal
 *   - End-of-game results screen
 *   - Managing saved players (delete from storage)
 *   - All event listeners (buttons, inputs, modals, drag-reorder)
 *
 * Everything is exposed through a single global `UI` object.
 * On page load, Game.loadSaved() runs first, then UI.init() wires
 * up all the event listeners.
 *
 * Requires: game.js must be loaded before this file.
 */

const UI = {

  // ---- Helpers ----
  esc(s) {
    const d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
  },

  showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById(id).classList.add('active');
  },

  // ---- Setup screen ----
  renderSavedPlayers() {
    const c = document.getElementById('saved-players');
    if (Game.savedPlayers.length === 0) {
      c.innerHTML = '<span style="font-size:14px;color:var(--text-muted)">No saved players yet</span>';
      document.getElementById('manage-saved-btn').style.display = 'none';
      return;
    }
    document.getElementById('manage-saved-btn').style.display = 'inline';
    c.innerHTML = Game.savedPlayers.map(name => {
      const inRoster = Game.roster.includes(name);
      return `<button class="saved-player-chip ${inRoster ? 'selected' : ''}" data-name="${this.esc(name)}">${this.esc(name)}</button>`;
    }).join('');

    c.querySelectorAll('.saved-player-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        Game.toggleRosterPlayer(btn.dataset.name);
        this.renderSavedPlayers();
        this.renderRoster();
        this.updateStartBtn();
      });
    });
  },

  renderRoster() {
    const c = document.getElementById('roster');
    if (Game.roster.length === 0) {
      c.innerHTML = '<span style="font-size:14px;color:var(--text-muted);padding:8px 0">Add players above</span>';
      return;
    }
    c.innerHTML = Game.roster.map((name, i) => `
      <div class="roster-item" data-idx="${i}">
        <span class="num">${i + 1}</span>
        <span class="name">${this.esc(name)}</span>
        <div class="move-btns">
          <button data-dir="up" ${i === 0 ? 'disabled style="opacity:0.3"' : ''}>▲</button>
          <button data-dir="down" ${i === Game.roster.length - 1 ? 'disabled style="opacity:0.3"' : ''}>▼</button>
        </div>
        <button class="remove-btn" data-remove="${i}">×</button>
      </div>
    `).join('');

    c.querySelectorAll('.move-btns button').forEach(btn => {
      btn.addEventListener('click', () => {
        const item = btn.closest('.roster-item');
        const idx = parseInt(item.dataset.idx);
        Game.reorderRoster(idx, btn.dataset.dir);
        this.renderRoster();
      });
    });

    c.querySelectorAll('.remove-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        Game.removeFromRoster(parseInt(btn.dataset.remove));
        this.renderRoster();
        this.renderSavedPlayers();
        this.updateStartBtn();
      });
    });
  },

  updateStartBtn() {
    document.getElementById('start-btn').disabled = !Game.canStart();
  },

  // ---- Game screen ----
  gridExpanded: false,
  editingCell: null,  // { playerIdx, round } when inline-editing a score cell

  renderScoreboard() {
    this.renderRaceTrack();
    this.renderScoreGrid();
    document.getElementById('whose-turn').textContent = Game.state.players[Game.state.currentPlayer].name;
    document.getElementById('turn-count').textContent = `Round ${Game.state.round}`;
  },

  renderRaceTrack() {
    const track = document.getElementById('race-track');
    const maxScale = Game.TRACK_MAX;

    // Build tick marks at every 50-point interval
    const ticks = [];
    for (let t = 0; t <= maxScale; t += 50) {
      ticks.push(`<span class="track-tick" style="left:${(t / maxScale) * 100}%">${t}</span>`);
    }

    track.innerHTML = `
      <div class="track-header">
        <span class="track-title">Racetrack</span>
      </div>
      ${Game.state.players.map((p, i) => {
        const pct = maxScale > 0 ? (p.score / maxScale) * 100 : 0;
        const isActive = i === Game.state.currentPlayer;
        const initials = p.name.charAt(0).toUpperCase();
        return `<div class="track-lane ${isActive ? 'active' : ''}">
          <div class="lane-label">
            <span class="lane-avatar" style="background:${p.color}">${this.esc(initials)}</span>
            <span class="lane-name">${this.esc(p.name)}</span>
          </div>
          <div class="lane-bar-wrap">
            <div class="lane-bar" style="width:${Math.min(pct, 100)}%;background:${p.color}"></div>
          </div>
          <span class="lane-score">${p.score}</span>
        </div>`;
      }).join('')}
      <div class="track-scale">${ticks.join('')}</div>
    `;
  },

  renderScoreGrid() {
    const grid = document.getElementById('score-grid');
    const totalRounds = Game.getTotalRounds();
    const currentRound = Game.state.round;

    // Determine which rounds to show
    let visibleRounds = [];
    if (this.gridExpanded || totalRounds <= 3) {
      // Show all rounds
      for (let r = 1; r <= Math.max(totalRounds, currentRound); r++) visibleRounds.push(r);
    } else {
      // Show last 2 completed + current round
      const startRound = Math.max(1, currentRound - 2);
      for (let r = startRound; r <= Math.max(totalRounds, currentRound); r++) visibleRounds.push(r);
    }

    const showToggle = totalRounds > 3 && !this.gridExpanded;
    const showCollapse = this.gridExpanded && totalRounds > 3;

    grid.innerHTML = `
      <table class="grid-table">
        <thead>
          <tr>
            <th class="grid-player-header">Player</th>
            <th class="grid-total-header">Total</th>
            <th class="grid-average-header">Avg</th>
            <th class="grid-qwirkles-header" title="Total Qwirkles">Q</th>
            ${visibleRounds.map(r => `<th class="grid-round-header ${r === currentRound ? 'current' : ''}">R${r}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${Game.state.players.map((p, pi) => {
            const isActive = pi === Game.state.currentPlayer;
            const avg = p.turns.length > 0 ? (p.score / p.turns.length).toFixed(1) : '—';
            return `<tr class="${isActive ? 'active-row' : ''}">
              <td class="grid-player-cell">
                <span class="grid-avatar" style="background:${p.color}">${this.esc(p.name.charAt(0).toUpperCase())}</span>
                <span class="grid-name">${this.esc(p.name)}</span>
              </td>
              <td class="grid-total-cell">${p.score}</td>
              <td class="grid-average-cell">${avg}</td>
              <td class="grid-qwirkles-cell">${p.qwirkles}</td>
              ${visibleRounds.map(r => {
                const turn = Game.getPlayerRoundScore(pi, r);
                const isEditing = this.editingCell && this.editingCell.playerIdx === pi && this.editingCell.round === r;
                if (turn && !turn.endBonus) {
                  return `<td class="grid-score-cell tappable ${turn.qwirkle ? 'qwirkle' : ''} ${isEditing ? 'editing' : ''}" data-pi="${pi}" data-round="${r}">${turn.score}${turn.qwirkle ? '<span class="grid-q">Q</span>' : ''}</td>`;
                } else if (turn && turn.endBonus) {
                  return `<td class="grid-score-cell ${turn.qwirkle ? 'qwirkle' : ''}">${turn.score}<span class="grid-q">+6</span></td>`;
                } else if (r === currentRound && isActive) {
                  return `<td class="grid-score-cell current-turn">▸</td>`;
                } else {
                  return `<td class="grid-score-cell empty">—</td>`;
                }
              }).join('')}
            </tr>`;
          }).join('')}
        </tbody>
      </table>
      ${showToggle ? '<button class="grid-toggle" id="grid-show-all">Show all rounds ▾</button>' : ''}
      ${showCollapse ? '<button class="grid-toggle" id="grid-collapse">Show recent ▴</button>' : ''}
    `;

    // Wire up toggle
    const showAllBtn = document.getElementById('grid-show-all');
    if (showAllBtn) {
      showAllBtn.addEventListener('click', () => {
        this.gridExpanded = true;
        this.renderScoreGrid();
      });
    }
    const collapseBtn = document.getElementById('grid-collapse');
    if (collapseBtn) {
      collapseBtn.addEventListener('click', () => {
        this.gridExpanded = false;
        this.renderScoreGrid();
      });
    }

    // Wire up tappable score cells for inline editing
    grid.querySelectorAll('.grid-score-cell.tappable').forEach(cell => {
      cell.addEventListener('click', () => {
        this.startCellEdit(parseInt(cell.dataset.pi), parseInt(cell.dataset.round));
      });
    });
  },

  // ---- Inline cell editing ----
  startCellEdit(playerIdx, round) {
    const turn = Game.getPlayerRoundScore(playerIdx, round);
    if (!turn || turn.endBonus) return;

    this.editingCell = { playerIdx, round };
    Game.setEntryScore(turn.score);
    Game.entryQwirkle = turn.qwirkle;

    this.renderScoreGrid();   // highlight the cell
    this.updateEntryDisplay();
  },

  cancelCellEdit() {
    this.editingCell = null;
    Game.resetEntry();
    this.renderScoreGrid();
    this.updateEntryDisplay();
  },

  saveCellEdit() {
    if (!this.editingCell) return;
    const { playerIdx, round } = this.editingCell;
    const turnIdx = round - 1;
    Game.editTurn(playerIdx, turnIdx, Game.entryScore, Game.entryQwirkle);

    this.editingCell = null;
    Game.resetEntry();
    this.renderScoreboard();
    this.updateEntryDisplay();
  },

  updateEntryDisplay() {
    document.getElementById('current-score').textContent = Game.entryScore;
    const badge = document.getElementById('qwirkle-badge');
    badge.classList.toggle('on', Game.entryQwirkle);
    const toggle = document.getElementById('qwirkle-toggle');
    toggle.classList.toggle('on', Game.entryQwirkle);

    const confirmBtn = document.getElementById('confirm-btn');
    const cancelEditBtn = document.getElementById('cancel-edit-inline');
    const turnLabel = document.querySelector('.turn-label');

    if (this.editingCell) {
      const p = Game.state.players[this.editingCell.playerIdx];
      turnLabel.innerHTML = `Editing R${this.editingCell.round} for <span class="whose">${this.esc(p.name)}</span>`;
      confirmBtn.textContent = 'Save Edit';
      confirmBtn.disabled = false;
      cancelEditBtn.style.display = 'inline';
      document.querySelector('.score-entry').classList.add('edit-mode');
    } else {
      turnLabel.innerHTML = `Turn: <span id="whose-turn" class="whose">${this.esc(Game.state.players[Game.state.currentPlayer].name)}</span>`;
      confirmBtn.textContent = 'Submit Turn';
      confirmBtn.disabled = !Game.canSubmit();
      cancelEditBtn.style.display = 'none';
      document.querySelector('.score-entry').classList.remove('edit-mode');
    }
  },

  // ---- History ----
  renderHistory() {
    const body = document.getElementById('history-body');
    const allTurns = Game.getAllTurnsInOrder();

    if (allTurns.length === 0) {
      body.innerHTML = '<div class="history-empty">No turns yet</div>';
      return;
    }

    body.innerHTML = allTurns.map(turn => {
      const p = Game.state.players[turn.playerIdx];
      const roundNum = turn.turnIdx + 1;
      return `<div class="history-turn">
        <span class="ht-round">R${roundNum}</span>
        <span class="ht-name">${this.esc(p.name)}</span>
        ${turn.qwirkle ? '<span class="ht-q">Q!</span>' : ''}
        ${turn.endBonus ? '<span class="ht-q">+6 end</span>' : ''}
        <span class="ht-score">${turn.score}</span>
        <button class="ht-edit" data-pi="${turn.playerIdx}" data-ti="${turn.turnIdx}">Edit</button>
      </div>`;
    }).join('');

    body.querySelectorAll('.ht-edit').forEach(btn => {
      btn.addEventListener('click', () => {
        this.openEditModal(parseInt(btn.dataset.pi), parseInt(btn.dataset.ti));
      });
    });
  },

  openEditModal(playerIdx, turnIdx) {
    Game.editingTurn = { playerIdx, turnIdx };
    const turn = Game.state.players[playerIdx].turns[turnIdx];
    document.getElementById('edit-title').textContent =
      `Edit: ${Game.state.players[playerIdx].name} — Round ${turnIdx + 1}`;
    document.getElementById('edit-score-input').value = turn.score;
    const qBtn = document.getElementById('edit-qwirkle');
    qBtn.classList.toggle('on', turn.qwirkle);
    document.getElementById('edit-modal').classList.add('open');
  },

  saveEdit() {
    if (!Game.editingTurn) return;
    const { playerIdx, turnIdx } = Game.editingTurn;
    const newScore = Math.max(0, parseInt(document.getElementById('edit-score-input').value) || 0);
    const newQwirkle = document.getElementById('edit-qwirkle').classList.contains('on');

    Game.editTurn(playerIdx, turnIdx, newScore, newQwirkle);

    document.getElementById('edit-modal').classList.remove('open');
    Game.editingTurn = null;
    this.renderHistory();
    this.renderScoreboard();
  },

  // ---- End screen ----
  renderEndScreen() {
    const sorted = Game.getSortedResults();
    const winScore = sorted[0].score;
    const winners = sorted.filter(p => p.score === winScore);
    const winText = winners.length > 1
      ? winners.map(w => w.name).join(' & ') + ' tie!'
      : sorted[0].name + ' wins!';
    document.getElementById('winner-display').textContent = winText;

    document.getElementById('final-scores').innerHTML = sorted.map((p, i) => {
      const avg = p.turns.length > 0 ? (p.score / p.turns.length).toFixed(1) : '0';
      const qStr = p.qwirkles > 0 ? `Q×${p.qwirkles}` : '';
      return `<div class="final-row ${p.score === winScore ? 'winner' : ''}">
        <span class="fr-rank">#${i + 1}</span>
        <span class="fr-name">${this.esc(p.name)}</span>
        <div class="fr-stats">
          ${qStr ? `<span class="fr-q">${qStr}</span>` : ''}
          <span class="fr-avg">${avg}/t</span>
          <span class="fr-score">${p.score}</span>
        </div>
      </div>`;
    }).join('');
  },

  // ---- Manage saved players ----
  renderManage() {
    const body = document.getElementById('manage-body');
    if (Game.savedPlayers.length === 0) {
      body.innerHTML = '<div class="history-empty">No saved players</div>';
      return;
    }
    body.innerHTML = Game.savedPlayers.map((name, i) => `
      <div class="history-turn">
        <span class="ht-name">${this.esc(name)}</span>
        <button class="ht-edit" data-idx="${i}" style="color:var(--danger)">Remove</button>
      </div>
    `).join('');

    body.querySelectorAll('.ht-edit').forEach(btn => {
      btn.addEventListener('click', () => {
        Game.removeSavedPlayer(parseInt(btn.dataset.idx));
        this.renderManage();
        this.renderSavedPlayers();
      });
    });
  },

  // ---- Wire up all event listeners ----
  init() {
    // Add player
    document.getElementById('add-player-btn').addEventListener('click', () => {
      const input = document.getElementById('new-player-input');
      if (Game.addPlayer(input.value)) {
        this.renderSavedPlayers();
        this.renderRoster();
        this.updateStartBtn();
      }
      input.value = '';
      input.focus();
    });

    document.getElementById('new-player-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const input = document.getElementById('new-player-input');
        if (Game.addPlayer(input.value)) {
          this.renderSavedPlayers();
          this.renderRoster();
          this.updateStartBtn();
        }
        input.value = '';
      }
    });

    // Start game
    document.getElementById('start-btn').addEventListener('click', () => {
      Game.startGame();
      this.gridExpanded = false;
      this.editingCell = null;
      this.showScreen('game-screen');
      this.renderScoreboard();
      this.updateEntryDisplay();
    });

    // Number buttons
    document.querySelectorAll('.num-btn[data-val]').forEach(btn => {
      btn.addEventListener('click', () => {
        Game.setEntryScore(parseInt(btn.dataset.val));
        this.updateEntryDisplay();
      });
    });

    // Backspace
    document.getElementById('backspace-btn').addEventListener('click', () => {
      Game.backspaceEntry();
      this.updateEntryDisplay();
    });

    // Qwirkle toggle
    document.getElementById('qwirkle-toggle').addEventListener('click', () => {
      Game.toggleEntryQwirkle();
      this.updateEntryDisplay();
    });

    // Keypad modal
    document.getElementById('keypad-btn').addEventListener('click', () => {
      document.getElementById('keypad-input').value = Game.entryScore || '';
      document.getElementById('keypad-modal').classList.add('open');
      setTimeout(() => document.getElementById('keypad-input').focus(), 100);
    });
    document.getElementById('close-keypad').addEventListener('click', () => {
      document.getElementById('keypad-modal').classList.remove('open');
    });
    document.getElementById('keypad-confirm').addEventListener('click', () => {
      const v = parseInt(document.getElementById('keypad-input').value) || 0;
      Game.setEntryScore(Math.max(0, v));
      this.updateEntryDisplay();
      document.getElementById('keypad-modal').classList.remove('open');
    });

    // Clear & submit
    document.getElementById('clear-btn').addEventListener('click', () => {
      Game.resetEntry();
      this.updateEntryDisplay();
    });
    document.getElementById('confirm-btn').addEventListener('click', () => {
      if (this.editingCell) {
        this.saveCellEdit();
      } else {
        Game.submitTurn();
        this.renderScoreboard();
        this.updateEntryDisplay();
      }
    });

    // Cancel inline edit
    document.getElementById('cancel-edit-inline').addEventListener('click', () => {
      this.cancelCellEdit();
    });

    // History
    document.getElementById('history-btn').addEventListener('click', () => {
      this.renderHistory();
      document.getElementById('history-modal').classList.add('open');
    });
    document.getElementById('close-history').addEventListener('click', () => {
      document.getElementById('history-modal').classList.remove('open');
    });

    // Edit modal
    document.getElementById('edit-qwirkle').addEventListener('click', () => {
      document.getElementById('edit-qwirkle').classList.toggle('on');
    });
    document.getElementById('close-edit').addEventListener('click', () => {
      document.getElementById('edit-modal').classList.remove('open');
      Game.editingTurn = null;
    });
    document.getElementById('edit-cancel-btn').addEventListener('click', () => {
      document.getElementById('edit-modal').classList.remove('open');
      Game.editingTurn = null;
    });
    document.getElementById('edit-save-btn').addEventListener('click', () => {
      this.saveEdit();
    });

    // End game
    document.getElementById('end-game-btn').addEventListener('click', () => {
      const endIdx = Game.getEndBonusPlayerIdx();
      document.getElementById('end-game-msg').textContent =
        'End the game? +6 will be added to ' + Game.state.players[endIdx].name + ' (last player to score).';
      document.getElementById('confirm-end-modal').classList.add('open');
    });
    document.getElementById('cancel-end').addEventListener('click', () => {
      document.getElementById('confirm-end-modal').classList.remove('open');
    });
    document.getElementById('cancel-end-btn').addEventListener('click', () => {
      document.getElementById('confirm-end-modal').classList.remove('open');
    });
    document.getElementById('confirm-end-btn').addEventListener('click', () => {
      document.getElementById('confirm-end-modal').classList.remove('open');
      Game.endGame();
      this.showScreen('end-screen');
      this.renderEndScreen();
    });

    // New game
    document.getElementById('new-game-btn').addEventListener('click', () => {
      Game.resetForNewGame();
      this.showScreen('setup-screen');
      this.renderSavedPlayers();
      this.renderRoster();
      this.updateStartBtn();
    });

    // Manage saved players
    document.getElementById('manage-saved-btn').addEventListener('click', () => {
      this.renderManage();
      document.getElementById('manage-modal').classList.add('open');
    });
    document.getElementById('close-manage').addEventListener('click', () => {
      document.getElementById('manage-modal').classList.remove('open');
      this.renderSavedPlayers();
    });

    // Close modals on overlay click
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          overlay.classList.remove('open');
          Game.editingTurn = null;
        }
      });
    });
  }
};

// ---- Bootstrap ----
document.addEventListener('DOMContentLoaded', () => {
  Game.loadSaved();
  UI.renderSavedPlayers();
  UI.renderRoster();
  UI.init();
});
