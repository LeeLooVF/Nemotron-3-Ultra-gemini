// ============================================================================
// AMELIORATION SCREEN — Onglet 1 : Grandes Rénovations, Rayons & File Manu
// ============================================================================

import { UPGRADE_CATEGORIES, UPGRADES } from '../../config';
import type { SimulationEngine, StateManager } from '../../engine';
import { showToast } from '../components/Toast';
import { triggerHaptic } from '../haptics';

export class AmeliorationScreen {
  private activeCat = 'renovations';
  private stateManager: StateManager;
  private simEngine: SimulationEngine;
  private onUpdateHUD: () => void;

  constructor(
    stateManager: StateManager,
    simEngine: SimulationEngine,
    onUpdateHUD: () => void
  ) {
    this.stateManager = stateManager;
    this.simEngine = simEngine;
    this.onUpdateHUD = onUpdateHUD;
  }

  setCategory(catId: string): void {
    if (UPGRADE_CATEGORIES.some(c => c.id === catId)) {
      this.activeCat = catId;
    }
  }

  render(bodyEl: HTMLElement): void {
    const state = this.stateManager.get();

    const manuHtml = state.manuQueue.length > 0
      ? `
        <div class="item-card" style="border-color:#facc15;background:rgba(120,53,15,0.42);">
          <div class="item-icon">🔨</div>
          <div class="item-info">
            <div class="item-name">Chantiers de Manu (${state.manuQueue.length}/3)</div>
            ${state.manuQueue.map((j, idx) => `
              <div class="item-desc">${idx === 0 ? '🟢 En cours' : '⏳ File'} : <b>${j.name} → Niv. ${j.targetLevel}</b> (${Math.ceil(j.remainingTime)}s)</div>
              ${idx === 0 ? `<div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, (1 - j.remainingTime / j.totalTime) * 100)}%"></div></div>` : ''}
            `).join('')}
          </div>
        </div>
      `
      : `
        <div class="item-card" style="border-color:#38bdf8;">
          <div class="item-icon">👷</div>
          <div class="item-info">
            <div class="item-name">Manu (Homme à tout faire) disponible • Magasin Niv. ${state.storeLevel}</div>
            <div class="item-desc">Le Sol, l'Éclairage LED et le Rayonnage s'appliquent à <b>tout le magasin</b> dans <b>🏗️ Grandes Rénovations</b> (niveaux 6, 8 et 10).</div>
          </div>
        </div>
      `;

    const catsHtml = UPGRADE_CATEGORIES.map(
      c => `<button class="cat-pill ${this.activeCat === c.id ? 'active' : ''}" data-ucat="${c.id}">${c.icon} ${c.name}</button>`
    ).join('');

    const upgs = UPGRADES.filter(u => u.cat === this.activeCat);
    const listHtml = upgs.map(u => {
      const lvl = state.upgrades[u.id] || 1;
      const queued = state.manuQueue.filter(j => j.upgradeId === u.id).length;
      const effLvl = lvl + queued;
      const isMax = effLvl >= u.maxLvl;
      const isLocked = !!(u.minStoreLevel && state.storeLevel < u.minStoreLevel);
      const cost = this.stateManager.getUpgradeCost(u, effLvl);
      const dur = this.stateManager.getManuDuration(u, effLvl + 1);
      const cardCls = u.isMajor
        ? isLocked
          ? 'item-card major-renovation major-locked'
          : 'item-card major-renovation'
        : 'item-card';

      return `
        <div class="${cardCls}">
          <div class="item-icon">${u.icon}</div>
          <div class="item-info">
            <div class="item-name">
              ${u.name}
              <span class="badge ${isLocked ? 'badge-red' : 'badge-amber'}">${isLocked ? `🔒 Niv.${u.minStoreLevel}` : `Niv. ${lvl}/${u.maxLvl}`}</span>
            </div>
            <div class="item-desc">${u.desc}</div>
            <div class="item-meta">
              <span>🔨 Manu: ${dur}s</span>
              ${u.isMajor ? `<span style="color:#fde047">• 🌟 Rénovation globale</span>` : ''}
              ${queued > 0 ? `<span style="color:#4ade80">• ${queued} en chantier</span>` : ''}
            </div>
          </div>
          <button class="btn-game ${isLocked || isMax || state.money < cost ? 'muted' : ''}" data-upg-id="${u.id}">
            ${isLocked ? `🔒 Niv.${u.minStoreLevel}` : isMax ? 'MAX' : `${cost.toLocaleString('fr-FR')} €`}
          </button>
        </div>
      `;
    }).join('');

    bodyEl.innerHTML = `${manuHtml}<div class="cat-strip">${catsHtml}</div>${listHtml}`;

    bodyEl.querySelectorAll<HTMLButtonElement>('[data-ucat]').forEach(b => {
      b.onclick = () => {
        triggerHaptic('light');
        this.activeCat = b.dataset.ucat || 'renovations';
        this.render(bodyEl);
      };
    });

    bodyEl.querySelectorAll<HTMLButtonElement>('[data-upg-id]').forEach(b => {
      b.onclick = () => {
        const upgId = b.dataset.upgId;
        if (!upgId) return;
        triggerHaptic('medium');
        const res = this.simEngine.startUpgrade(upgId);
        if (!res.ok && res.msg) showToast('⚠️', res.msg);
        this.render(bodyEl);
        this.onUpdateHUD();
      };
    });
  }
}
