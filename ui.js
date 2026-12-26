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
  gameEnded: false,
  qwirklePromptTimer: null,

  renderScoreboard() {
    this.renderRaceTrack();
    this.renderScoreGrid();
    const whoseTurn = document.getElementById('whose-turn');
    if (whoseTurn) {
      whoseTurn.textContent = Game.state.players[Game.state.currentPlayer].name;
    }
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
            <div class="lane-bar" style="width:${Math.min(pct, 100)}%;background-color:${p.color}"></div>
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
            return `<tr class="${isActive ? 'active-row' : ''}" ${isActive ? `style="--current-player-color:${p.color}"` : ''}>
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
                  return `<td class="grid-score-cell tappable current-turn ${this.gameEnded ? 'disabled' : ''}" style="background:${p.color}20">▸</td>`;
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
        if (this.gameEnded && (cell.classList.contains('current-turn') || cell.classList.contains('empty'))) return;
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
    this.hideQwirklePrompt();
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

  commitEntry() {
    if (this.editingCell) {
      this.saveCellEdit();
      return;
    }

    const submittedScore = Game.entryScore;
    Game.submitTurn();
    this.renderScoreboard();
    const totalCell = document.querySelectorAll('.grid-total-cell')[Game.lastPlayerIdx];
    const laneBar = document.querySelectorAll('.lane-bar')[Game.lastPlayerIdx];
    if (totalCell) {
      totalCell.classList.add('score-pulse');
      totalCell.addEventListener('animationend', () => totalCell.classList.remove('score-pulse'), { once: true });
    }
    if (laneBar) {
      laneBar.classList.add('bar-flash');
      laneBar.addEventListener('animationend', () => laneBar.classList.remove('bar-flash'), { once: true });

      const trackLane = laneBar.closest('.track-lane');
      if (trackLane) {
        const scorePop = document.createElement('span');
        scorePop.className = 'score-pop';
        scorePop.textContent = `+${submittedScore}`;
        scorePop.style.color = Game.state.players[Game.lastPlayerIdx].color;
        trackLane.appendChild(scorePop);

        const laneRect = trackLane.getBoundingClientRect();
        const barRect = laneBar.getBoundingClientRect();
        scorePop.style.left = `${barRect.right - laneRect.left}px`;
        scorePop.style.top = `${barRect.top - laneRect.top + barRect.height / 2}px`;

        const removePop = () => scorePop.remove();
        scorePop.addEventListener('animationend', removePop, { once: true });
        setTimeout(removePop, 2000);
      }
    }
    this.updateEntryDisplay();
  },

  hideQwirklePrompt() {
    clearTimeout(this.qwirklePromptTimer);
    this.qwirklePromptTimer = null;
    document.getElementById('qwirkle-prompt').hidden = true;
  },

  resolveQwirklePrompt(isQwirkle) {
    const prompt = document.getElementById('qwirkle-prompt');
    if (prompt.hidden) return;
    this.hideQwirklePrompt();
    Game.entryQwirkle = isQwirkle;
    this.commitEntry();
  },

  askQwirkle(score) {
    Game.setEntryScore(score);
    Game.entryQwirkle = false;
    this.updateEntryDisplay();

    const prompt = document.getElementById('qwirkle-prompt');
    document.getElementById('qwirkle-prompt-text').textContent = `Qwirkle for ${score}?`;
    prompt.hidden = false;
    clearTimeout(this.qwirklePromptTimer);
    this.qwirklePromptTimer = setTimeout(() => this.resolveQwirklePrompt(false), 7000);
  },

  enterScore(score) {
    this.hideQwirklePrompt();
    if (score >= 12) {
      this.askQwirkle(score);
    } else {
      Game.setEntryScore(score);
      Game.entryQwirkle = false;
      this.commitEntry();
    }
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

  // ---- Winner banner ----
  renderConfetti() {
    const colors = ['#d97706', '#6366f1', '#16a34a', '#dc2626', '#f59e0b', '#3b82f6'];
    const pieces = [];

    for (let i = 0; i < 24; i++) {
      const left = (i * 37) % 100;
      const drift = ((i * 29) % 70) - 35;
      const delay = (i % 6) * 0.06;
      const duration = 1.1 + (i % 5) * 0.12;
      pieces.push(
        `<span class="confetti-piece" style="--x:${left}%;--drift:${drift}px;--delay:${delay}s;--duration:${duration}s;--confetti-color:${colors[i % colors.length]}"></span>`
      );
    }

    document.getElementById('winner-confetti').innerHTML = pieces.join('');
  },

  renderWinnerBanner() {
    const sorted = Game.getSortedResults();
    const winScore = sorted[0].score;
    const winners = sorted.filter(p => p.score === winScore);
    const winText = winners.length > 1
      ? winners.map(w => w.name).join(' & ') + ' tie!'
      : sorted[0].name + ' wins!';
    document.getElementById('winner-display').textContent = winText;
    const banner = document.getElementById('winner-banner');
    banner.hidden = false;
    this.renderConfetti();
    banner.classList.add('celebrate');
    document.querySelector('.score-entry').classList.add('finished');
    document.getElementById('end-game-btn').disabled = true;
  },

  resetWinnerBanner() {
    this.gameEnded = false;
    const banner = document.getElementById('winner-banner');
    banner.hidden = true;
    banner.classList.remove('celebrate');
    document.querySelector('.score-entry').classList.remove('finished');
    document.getElementById('end-game-btn').disabled = false;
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
      this.resetWinnerBanner();
      this.hideQwirklePrompt();
      this.showScreen('game-screen');
      this.renderScoreboard();
      this.updateEntryDisplay();
    });

    // Number buttons
    document.querySelectorAll('.num-btn[data-val]').forEach(btn => {
      btn.addEventListener('click', () => {
        const score = parseInt(btn.dataset.val);
        this.enterScore(score);
      });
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
      document.getElementById('keypad-modal').classList.remove('open');
      this.enterScore(Math.max(0, v));
    });
    document.getElementById('keypad-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        document.getElementById('keypad-confirm').click();
      }
    });

    document.getElementById('qwirkle-yes').addEventListener('click', () => {
      this.resolveQwirklePrompt(true);
    });
    document.getElementById('qwirkle-no').addEventListener('click', () => {
      this.resolveQwirklePrompt(false);
    });

    // Submit
    document.getElementById('confirm-btn').addEventListener('click', () => {
      this.commitEntry();
    });

    // Cancel inline edit
    document.getElementById('cancel-edit-inline').addEventListener('click', () => {
      this.cancelCellEdit();
    });

    // End game
    document.getElementById('end-game-btn').addEventListener('click', () => {
      if (this.gameEnded) return;
      const endIdx = Game.getEndBonusPlayerIdx();
      document.getElementById('end-game-msg').textContent =
        'End the game? +6 will be added to ' + Game.state.players[endIdx].name + '.';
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
      this.gameEnded = true;
      this.renderScoreboard();
      this.renderWinnerBanner();
    });

    // New game
    document.getElementById('new-game-btn').addEventListener('click', () => {
      Game.resetForNewGame();
      this.resetWinnerBanner();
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
