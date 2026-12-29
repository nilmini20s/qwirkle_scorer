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
 *   - Animations (subscribed via Events, decoupled from game logic)
 *
 * Everything is exposed through a single global `UI` object.
 * On page load, Game.loadSaved() runs first, then UI.init() wires
 * up all the event listeners and subscribes to Game events.
 *
 * Requires: game.js must be loaded before this file.
 */

const UI = {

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

  shuffleColors() {
    const shuffled = [...this.PLAYER_COLORS].sort(() => Math.random() - 0.5);
    return Game.roster.map((_, i) => shuffled[i % shuffled.length]);
  },

  // ---- Setup screen ----
  renderSavedPlayers() {
    const c = document.getElementById('saved-players');
    if (Game.savedPlayers.length === 0) {
      c.innerHTML = '<span class="empty-hint">No saved players yet</span>';
      document.getElementById('manage-saved-btn').classList.add('hidden');
      return;
    }
    document.getElementById('manage-saved-btn').classList.remove('hidden');
    c.innerHTML = Game.savedPlayers.map(name => {
      const inRoster = Game.roster.includes(name);
      return `<button class="saved-player-chip ${inRoster ? 'selected' : ''}" data-name="${this.esc(name)}">${this.esc(name)}</button>`;
    }).join('');

  },

  // ---- Drag-to-reorder state ----
  _drag: null,

  renderRoster() {
    const c = document.getElementById('roster');
    if (Game.roster.length === 0) {
      c.innerHTML = '<span class="empty-hint roster-hint">Add players above</span>';
      return;
    }
    c.innerHTML = Game.roster.map((name, i) => `
      <div class="roster-item" data-idx="${i}">
        <span class="num">${i + 1}</span>
        <span class="name">${this.esc(name)}</span>
        <div class="move-btns">
          <button data-dir="up" aria-label="Move ${this.esc(name)} up" ${i === 0 ? 'disabled' : ''}>▲</button>
          <button data-dir="down" aria-label="Move ${this.esc(name)} down" ${i === Game.roster.length - 1 ? 'disabled' : ''}>▼</button>
        </div>
        <button class="remove-btn" data-remove="${i}">×</button>
      </div>
    `).join('');

  },

  // ---- Drag-to-reorder methods ----

  _onDragStart(e) {
    // Only primary button (touch or left-click)
    if (e.button !== 0) return;
    if (e.target.closest('button')) return;
    const item = e.target.closest('.roster-item');
    if (!item) return;

    const roster = document.getElementById('roster');
    const rect = item.getBoundingClientRect();

    // Create a floating clone
    const ghost = item.cloneNode(true);
    ghost.classList.add('roster-ghost');
    ghost.style.width = rect.width + 'px';
    ghost.style.left = rect.left + 'px';
    ghost.style.top = rect.top + 'px';
    document.body.appendChild(ghost);

    // Mark the original as the placeholder
    item.classList.add('roster-placeholder');

    this._drag = {
      fromIdx: parseInt(item.dataset.idx),
      currentIdx: parseInt(item.dataset.idx),
      ghost: ghost,
      roster: roster,
      offsetY: e.clientY - rect.top,
      items: Array.from(roster.querySelectorAll('.roster-item')),
    };

    // Capture pointer for smooth tracking
    e.target.setPointerCapture(e.pointerId);
    e.preventDefault();

    // Bind move/end (use arrow functions to preserve `this`)
    this._boundDragMove = (ev) => this._onDragMove(ev);
    this._boundDragEnd = () => this._onDragEnd();
    document.addEventListener('pointermove', this._boundDragMove);
    document.addEventListener('pointerup', this._boundDragEnd);
    document.addEventListener('pointercancel', this._boundDragEnd);
  },

  _onDragMove(e) {
    const d = this._drag;
    if (!d) return;
    e.preventDefault();

    // Move the ghost
    d.ghost.style.top = (e.clientY - d.offsetY) + 'px';

    // Figure out which slot we're over based on midpoints of items
    const items = d.items;
    let targetIdx = d.currentIdx;
    for (let i = 0; i < items.length; i++) {
      const r = items[i].getBoundingClientRect();
      const mid = r.top + r.height / 2;
      if (e.clientY < mid) {
        targetIdx = i;
        break;
      }
      targetIdx = i + 1;
    }
    targetIdx = Math.max(0, Math.min(targetIdx, items.length - 1));

    if (targetIdx !== d.currentIdx) {
      // Move the placeholder in the DOM
      const placeholder = d.roster.querySelector('.roster-placeholder');
      if (targetIdx < d.currentIdx) {
        d.roster.insertBefore(placeholder, items[targetIdx]);
      } else {
        const ref = items[targetIdx];
        d.roster.insertBefore(placeholder, ref.nextSibling);
      }
      // Refresh items list and update current
      d.items = Array.from(d.roster.querySelectorAll('.roster-item'));
      d.currentIdx = targetIdx;
    }
  },

  _onDragEnd() {
    const d = this._drag;
    if (!d) return;

    document.removeEventListener('pointermove', this._boundDragMove);
    document.removeEventListener('pointerup', this._boundDragEnd);
    document.removeEventListener('pointercancel', this._boundDragEnd);

    // Remove ghost
    d.ghost.remove();

    // Apply the reorder in Game state
    if (d.fromIdx !== d.currentIdx) {
      Game.reorderRoster(d.fromIdx, d.currentIdx);
    }

    this._drag = null;
    this.renderRoster();
  },

  updateStartBtn() {
    document.getElementById('start-btn').disabled = !Game.canStart();
  },

  // ---- Game screen ----
  gridRenderedRound: null,
  editingCell: null,  // { playerIdx, round } when inline-editing a score cell
  gameEnded: false,
  isMuted: false,
  qwirklePromptTimer: null,
  qwirkleSound: null,
  submitTurnSound: null,
  victorySound: null,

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
    const visibleRounds = [];
    for (let r = 1; r <= Math.max(totalRounds, currentRound); r++) visibleRounds.push(r);
    const isFinishRound = r =>
      Game.state.players.some((_, pi) => {
        const turn = Game.getPlayerRoundScore(pi, r);
        return turn && turn.endBonus;
      });

    const previousScrollLeft = grid.querySelector('.grid-round-scroll')?.scrollLeft || 0;
    const shouldScrollToCurrent = this.gridRenderedRound !== currentRound;

    grid.innerHTML = `
      <div class="grid-layout">
      <table class="grid-table grid-fixed-table">
        <thead>
          <tr>
            <th class="grid-player-header">Player</th>
            <th class="grid-total-header">Total</th>
            <th class="grid-average-header">Avg</th>
            <th class="grid-qwirkles-header" title="Total Qwirkles">Q</th>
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
            </tr>`;
          }).join('')}
        </tbody>
      </table>
      <div class="grid-round-scroll">
      <table class="grid-table grid-round-table">
        <thead>
          <tr>
            ${visibleRounds.map(r => {
              const finishRound = isFinishRound(r);
              return `<th class="grid-round-header ${finishRound ? 'finish' : r === currentRound ? 'current' : ''}" ${finishRound ? 'title="Game finished"' : ''}>${finishRound ? '🏁' : `R${r}`}</th>`;
            }).join('')}
          </tr>
        </thead>
        <tbody>
          ${Game.state.players.map((p, pi) => {
            const isActive = pi === Game.state.currentPlayer;
            return `<tr class="${isActive ? 'active-row' : ''}" ${isActive ? `style="--current-player-color:${p.color}"` : ''}>
              ${visibleRounds.map(r => {
                const turn = Game.getPlayerRoundScore(pi, r);
                const isEditing = this.editingCell && this.editingCell.playerIdx === pi && this.editingCell.round === r;
                if (turn && !turn.endBonus) {
                  return `<td class="grid-score-cell tappable ${turn.qwirkle ? 'qwirkle' : ''} ${isEditing ? 'editing' : ''}" data-pi="${pi}" data-round="${r}">${turn.score}${turn.qwirkle ? '<span class="grid-q">★</span>' : ''}</td>`;
                } else if (turn && turn.endBonus) {
                  return `<td class="grid-score-cell finish-score">${turn.score}</td>`;
                } else if (r === currentRound && isActive) {
                  return `<td class="grid-score-cell tappable current-turn ${this.gameEnded ? 'disabled' : ''}" style="background:${p.color}20">▸</td>`;
                } else {
                  return `<td class="grid-score-cell empty">&nbsp;</td>`;
                }
              }).join('')}
            </tr>`;
          }).join('')}
        </tbody>
      </table>
      </div>
      </div>
    `;

    const scrollContainer = grid.querySelector('.grid-round-scroll');
    requestAnimationFrame(() => {
      scrollContainer.scrollLeft = shouldScrollToCurrent
        ? scrollContainer.scrollWidth
        : previousScrollLeft;
    });
    this.gridRenderedRound = currentRound;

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

    Game.submitTurn();
    // Animations are handled by the turnSubmitted event listener
    this.renderScoreboard();
    this.updateEntryDisplay();
  },

  // ---- Animations (subscribed to Events) ----
  animateTurnSubmitted({ playerIdx, score }) {
    const totalCell = document.querySelectorAll('.grid-total-cell')[playerIdx];
    const laneBar = document.querySelectorAll('.lane-bar')[playerIdx];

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
        scorePop.textContent = `+${score}`;
        scorePop.style.color = Game.state.players[playerIdx].color;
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
    if (this.gameEnded) return;
    if (!document.getElementById('qwirkle-prompt').hidden) return;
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
    const badge = document.getElementById('qwirkle-badge');
    badge.classList.toggle('on', Game.entryQwirkle);

    const cancelEditBtn = document.getElementById('cancel-edit-inline');
    const turnLabel = document.querySelector('.turn-label');

    if (this.editingCell) {
      const p = Game.state.players[this.editingCell.playerIdx];
      turnLabel.innerHTML = `Editing R${this.editingCell.round} for <span class="whose">${this.esc(p.name)}</span>`;
      cancelEditBtn.classList.remove('hidden');
      document.querySelector('.score-entry').classList.add('edit-mode');
    } else {
      turnLabel.innerHTML = `Turn: <span id="whose-turn" class="whose">${this.esc(Game.state.players[Game.state.currentPlayer].name)}</span>`;
      cancelEditBtn.classList.add('hidden');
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

  },

  // ---- Event subscriptions ----
  initEventSubscriptions() {
    Events.on('turnSubmitted', (data) => {
      this.animateTurnSubmitted(data);
      if (data.qwirkle) {
        this.playSound(this.qwirkleSound);
      } else {
        this.playSound(this.submitTurnSound);
      }
    });

    Events.on('turnEdited', (data) => {
      if (data.newQwirkle) {
        this.playSound(this.qwirkleSound);
      } else {
        this.playSound(this.submitTurnSound);
      }
    });

    Events.on('gameEnded', () => {
      this.gameEnded = true;
      this.renderScoreboard();
      this.renderWinnerBanner();
      this.playSound(this.victorySound);
    });
  },

  initSounds() {
    // Restore mute state from localStorage
    this.isMuted = localStorage.getItem('qwirkle_muted') === '1';
    const muteBtn = document.getElementById('mute-btn');
    if (muteBtn) {
      muteBtn.textContent = this.isMuted ? '🔇' : '🔊';
      muteBtn.setAttribute('aria-label', this.isMuted ? 'Unmute sound' : 'Mute sound');
      muteBtn.addEventListener('click', () => this.toggleMute());
    }

    // Source: mixkit.co "Modern technology select" (mixkit-modern-technology-select-3124)
    this.submitTurnSound = new Audio('__SOUND_SUBMITTURNSOUND__');
    // Source: mixkit.co "Achievement Bell" (mixkit-achievement-bell-600)
    this.qwirkleSound = new Audio('__SOUND_QWIRKLESOUND__');
    // Source: mixkit.co "Successful horns fanfare" (mixkit-successful-horns-fanfare-722)
    this.victorySound = new Audio('__SOUND_VICTORYSOUND__');
  },

  playSound(sound) {
    if (!sound || this.isMuted) return;
    sound.currentTime = 0;
    sound.play().catch(error => {
      console.warn('Unable to play sound:', error);
    });
  },

  toggleMute() {
    this.isMuted = !this.isMuted;
    const btn = document.getElementById('mute-btn');
    btn.textContent = this.isMuted ? '🔇' : '🔊';
    btn.setAttribute('aria-label', this.isMuted ? 'Unmute sound' : 'Mute sound');
    localStorage.setItem('qwirkle_muted', this.isMuted ? '1' : '0');
  },

  // ---- Delegated event listeners (set up once, never re-wired) ----
  initDelegation() {
    // Saved-player chips
    document.getElementById('saved-players').addEventListener('click', (e) => {
      const chip = e.target.closest('.saved-player-chip');
      if (!chip) return;
      Game.toggleRosterPlayer(chip.dataset.name);
      this.renderSavedPlayers();
      this.renderRoster();
      this.updateStartBtn();
    });

    // Roster: move up/down, remove, and drag-to-reorder
    const roster = document.getElementById('roster');
    roster.addEventListener('click', (e) => {
      const moveBtn = e.target.closest('.move-btns button');
      if (moveBtn) {
        const item = moveBtn.closest('.roster-item');
        const idx = parseInt(item.dataset.idx);
        const targetIdx = moveBtn.dataset.dir === 'up' ? idx - 1 : idx + 1;
        Game.reorderRoster(idx, targetIdx);
        this.renderRoster();
        return;
      }

      const removeBtn = e.target.closest('.remove-btn');
      if (removeBtn) {
        Game.removeFromRoster(parseInt(removeBtn.dataset.remove));
        this.renderRoster();
        this.renderSavedPlayers();
        this.updateStartBtn();
        return;
      }
    });

    roster.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.roster-item')) {
        this._onDragStart(e);
      }
    });

    // Score grid: tappable cells for inline editing
    document.getElementById('score-grid').addEventListener('click', (e) => {
      const cell = e.target.closest('.grid-score-cell.tappable');
      if (!cell) return;
      if (this.gameEnded && (cell.classList.contains('current-turn') || cell.classList.contains('empty'))) return;
      this.startCellEdit(parseInt(cell.dataset.pi), parseInt(cell.dataset.round));
    });

    // Manage saved players: remove buttons
    document.getElementById('manage-body').addEventListener('click', (e) => {
      const btn = e.target.closest('.ht-edit');
      if (!btn) return;
      Game.removeSavedPlayer(parseInt(btn.dataset.idx));
      this.renderManage();
      this.renderSavedPlayers();
    });
  },

  // ---- Setup screen listeners ----
  initSetup() {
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

    document.getElementById('start-btn').addEventListener('click', () => {
      const colors = this.shuffleColors();
      Game.startGame(colors);
      this.gridRenderedRound = null;
      this.editingCell = null;
      this.resetWinnerBanner();
      this.hideQwirklePrompt();
      this.showScreen('game-screen');
      this.renderScoreboard();
      this.updateEntryDisplay();
    });

    document.getElementById('manage-saved-btn').addEventListener('click', () => {
      this.renderManage();
      document.getElementById('manage-modal').classList.add('open');
    });
    document.getElementById('close-manage').addEventListener('click', () => {
      document.getElementById('manage-modal').classList.remove('open');
      this.renderSavedPlayers();
    });
  },

  // ---- Game controls listeners ----
  initGameControls() {
    // Number buttons
    document.querySelectorAll('.num-btn[data-val]').forEach(btn => {
      btn.addEventListener('click', () => {
        const score = parseInt(btn.dataset.val);
        this.enterScore(score);
      });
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

    // Qwirkle prompt
    document.getElementById('qwirkle-yes').addEventListener('click', () => {
      this.resolveQwirklePrompt(true);
    });
    document.getElementById('qwirkle-no').addEventListener('click', () => {
      this.resolveQwirklePrompt(false);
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
      // gameEnded flag and winner banner now handled by the gameEnded event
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
  },

  // ---- Modal listeners ----
  initModals() {
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          overlay.classList.remove('open');
        }
      });
    });
  },

  // ---- Master init ----
  init() {
    this.initSounds();
    this.initEventSubscriptions();
    this.initDelegation();
    this.initSetup();
    this.initGameControls();
    this.initModals();
  }
};

// ---- Bootstrap ----
document.addEventListener('DOMContentLoaded', () => {
  Game.loadSaved();
  UI.renderSavedPlayers();
  UI.renderRoster();
  UI.init();
});
