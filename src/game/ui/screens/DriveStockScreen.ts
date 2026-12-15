// ============================================================================
// DRIVE & STOCK SCREEN — Onglet 4 : Réserve centrale, Camions, Drive & Stocks
// ============================================================================

import { DEPARTMENTS_BY_ID } from '../../config';
import type { SimulationEngine, StateManager } from '../../engine';
import { showToast } from '../components/Toast';
import { triggerHaptic } from '../haptics';

export class DriveStockScreen {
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

  render(bodyEl: HTMLElement): void {
    const state = this.stateManager.get();
    const resCap = this.stateManager.getReserveCapacity();
    const resPct = Math.min(100, Math.round((state.reserveStock / resCap) * 100));

    const stocksHtml = Object.keys(state.stocks).map(deptId => {
      const d = DEPARTMENTS_BY_ID[deptId];
      const cur = state.stocks[deptId];
      const cap = this.stateManager.getDeptStockCapacity(deptId);
      const pct = Math.min(100, Math.round((cur / cap) * 100));
      return `
        <div style="margin-bottom:7px;">
          <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:800;">
            <span>${d ? `${d.icon} ${d.name}` : deptId}</span>
            <span style="color:${pct < 20 ? '#f87171' : '#7dd3fc'}">${cur} / ${cap}</span>
          </div>
          <div class="progress-track"><div class="progress-fill" style="width:${pct}%;background:${pct < 20 ? '#ef4444' : ''}"></div></div>
        </div>
      `;
    }).join('');

    const driveLog = state.driveOrders.length > 0
      ? state.driveOrders
          .map(
            o =>
              `<div style="display:flex;justify-content:space-between;font-size:12px;padding:4px 0;border-bottom:1px solid rgba(255,255,255,0.08);"><span>🕒 ${o.time} • ${o.items} articles</span><b style="color:#4ade80">+${o.amount.toFixed(2)} €</b></div>`
          )
          .join('')
      : `<div style="font-size:11.5px;color:#94a3b8;">Les commandes Drive s'expédient dès l'ouverture (08:30–20:00).</div>`;

    bodyEl.innerHTML = `
      <div class="item-card" style="flex-direction:column;align-items:stretch;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div class="item-name">📦 Réserve centrale (${state.reserveStock} / ${resCap})</div>
          <span class="badge badge-amber">${resPct}%</span>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${resPct}%"></div></div>
        <div style="display:flex;gap:8px;margin-top:9px;">
          <button class="btn-game green" style="flex:1" id="btnDelSmall">🚛 Livraison +500 (150 €)</button>
          <button class="btn-game" style="flex:1" id="btnDelBig">🚚 Semi +1500 (400 €)</button>
        </div>
        ${state.pendingDeliveries.length > 0 ? `<div class="item-meta">⏳ ${state.pendingDeliveries.length} camion(s) en approche (${Math.ceil(state.pendingDeliveries[0].remaining)}s)</div>` : ''}
      </div>

      <div class="item-card" style="flex-direction:column;align-items:stretch;">
        <div class="item-name" style="margin-bottom:6px;">🚚 Activité Drive (Auj: ${state.dailyStats.driveDeliveries} • Mois: ${state.monthlyStats.driveDeliveries})</div>
        ${driveLog}
      </div>

      <div class="item-card" style="flex-direction:column;align-items:stretch;">
        <div class="item-name" style="margin-bottom:8px;">🗄️ Stocks par rayon (Réassort auto dès 03:00)</div>
        ${stocksHtml}
      </div>
    `;

    const btnSmall = bodyEl.querySelector<HTMLButtonElement>('#btnDelSmall');
    if (btnSmall) {
      btnSmall.onclick = () => {
        triggerHaptic('medium');
        const r = this.simEngine.orderReserveDelivery(500, 150);
        if (!r.ok && r.msg) showToast('⚠️', r.msg);
        this.render(bodyEl);
        this.onUpdateHUD();
      };
    }

    const btnBig = bodyEl.querySelector<HTMLButtonElement>('#btnDelBig');
    if (btnBig) {
      btnBig.onclick = () => {
        triggerHaptic('medium');
        const r = this.simEngine.orderReserveDelivery(1500, 400);
        if (!r.ok && r.msg) showToast('⚠️', r.msg);
        this.render(bodyEl);
        this.onUpdateHUD();
      };
    }
  }
}
