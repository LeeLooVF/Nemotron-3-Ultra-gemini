// ============================================================================
// PERFORMANCE SCREEN — Onglet 5 : Rentabilité, Charges, Bilans & Sauvegarde
// ============================================================================

import type { SimulationEngine, StateManager } from '../../engine';
import { showToast } from '../components/Toast';
import { triggerHaptic } from '../haptics';

export class PerformanceScreen {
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
    const metrics = this.stateManager.getStoreMetrics();
    const exp = this.stateManager.getMonthlyExpensesBreakdown();
    const prof = this.stateManager.getProfitabilityStatus();
    const ann = this.stateManager.getAnnualChargesBreakdown();
    const dAvg = state.dailyStats.checkouts > 0 ? state.dailyStats.revenue / state.dailyStats.checkouts : 0;

    bodyEl.innerHTML = `
      <div class="profit-banner ${prof.isProfitable && prof.cashSafe ? '' : 'warn'}">
        <div class="profit-banner-title">
          ${prof.isProfitable
            ? `✅ Magasin rentable (${prof.netMonth >= 0 ? '+' : ''}${prof.netMonth.toLocaleString('fr-FR')} € net estimé ce mois)`
            : `⚠️ Début de mois : ventes en cours (${prof.netMonth.toLocaleString('fr-FR')} € net actuel)`}
        </div>
        <div class="profit-banner-sub">
          85 % des fournisseurs sont réglés automatiquement au fil des ventes • Provision à garder avant le Jour 30 :
          <b style="color:${prof.cashSafe ? '#86efac' : '#fde047'}">${prof.provisionNeeded.toLocaleString('fr-FR')} €</b>
          ${prof.cashSafe ? '(Trésorerie OK)' : '(Pensez à garder un peu de cash)'}
        </div>
      </div>

      <div class="item-card" style="flex-direction:column;align-items:stretch;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div class="item-name">📅 Journée en cours (J${state.day}/30 • M${state.month}/12 • An ${state.year})</div>
          <span class="badge badge-green">Satisf. ${metrics.satisfaction}%</span>
        </div>
        <div class="kpi-grid">
          <div class="kpi-box"><div class="kpi-lbl">Marge Brute Jour</div><div class="kpi-num" style="color:#4ade80;">+${Math.round(state.dailyStats.profit).toLocaleString('fr-FR')} €</div></div>
          <div class="kpi-box"><div class="kpi-lbl">CA du Jour</div><div class="kpi-num">${Math.round(state.dailyStats.revenue).toLocaleString('fr-FR')} €</div></div>
          <div class="kpi-box"><div class="kpi-lbl">Articles / Caisses</div><div class="kpi-num">${state.dailyStats.itemsSold} / ${state.dailyStats.checkouts}</div></div>
          <div class="kpi-box"><div class="kpi-lbl">Panier moyen</div><div class="kpi-num">${dAvg.toFixed(2)} €</div></div>
        </div>
      </div>

      <div class="item-card" style="flex-direction:column;align-items:stretch;border-color:#60a5fa;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <div class="item-name">🧾 Factures Fin de Mois (Jour 30 — M${state.month})</div>
          <button class="btn-game blue" style="min-width:auto;padding:5px 9px;font-size:11px;" id="btnPreviewMonth">Bilan Mois</button>
        </div>
        <div class="ledger-list">
          <div class="ledger-row"><span>💰 Marge brute cumulée du mois</span><b style="color:#4ade80;">+${prof.grossMarginMonth.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row"><span>📦 Solde Fournisseurs (15% différés)</span><b class="neg-money">-${exp.fournisseurs.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row"><span>⚡ Électricité (Frigos, LED, Clim)</span><b class="neg-money">-${exp.electricite.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row"><span>🔥 Gaz & Chauffage (Magasin & Fours)</span><b class="neg-money">-${exp.gaz.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row"><span>💧 Eau, Entretien & Déchets</span><b class="neg-money">-${exp.eauEntretien.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row"><span>👥 Salaires & Charges Sociales</span><b class="neg-money">-${exp.salaires.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row"><span>🏢 Loyer, Assurance & Frais généraux</span><b class="neg-money">-${exp.loyerAssurance.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row total"><span>TOTAL PRÉLEVÉ AU JOUR 30</span><b class="neg-money">-${exp.totalCharges.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row ${prof.netMonth >= 0 ? 'net-pos' : 'total'}">
            <span>🏆 BÉNÉFICE NET DU MOIS</span>
            <b style="color:${prof.netMonth >= 0 ? '#4ade80' : '#f87171'}">${prof.netMonth >= 0 ? '+' : ''}${prof.netMonth.toLocaleString('fr-FR')} €</b>
          </div>
        </div>
        ${exp.fournisseurs > 0 ? `<button class="btn-game" style="width:100%;margin-top:8px;" id="btnPaySuppliers">🧾 Solder les 15% fournisseurs en avance (-${exp.fournisseurs.toLocaleString('fr-FR')} €)</button>` : ''}
      </div>

      <div class="item-card" style="flex-direction:column;align-items:stretch;border-color:#fbbf24;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <div class="item-name">🏛️ Charges d'Entreprise Annuelles (An ${state.year} • M${state.month}/12)</div>
          <button class="btn-game" style="min-width:auto;padding:5px 9px;font-size:11px;" id="btnPreviewYear">Bilan Annuel</button>
        </div>
        <div class="item-desc">Plafonnées et proportionnelles à votre bénéfice annuel (fin Mois 12) :</div>
        <div class="ledger-list">
          <div class="ledger-row"><span>🏛️ Impôt sur les Sociétés (IS PME 10%)</span><b class="neg-money">-${ann.impotSocietes.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row"><span>🏪 CFE & TASCOM (plafonnées)</span><b class="neg-money">-${ann.cfeTascom.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row"><span>📑 Cotisations & Bilan annuel</span><b class="neg-money">-${ann.cotisationsEntreprise.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row total"><span>PROVISION ANNUELLE ESTIMÉE</span><b class="neg-money">-${ann.totalAnnuel.toLocaleString('fr-FR')} €</b></div>
        </div>
      </div>

      <div class="item-card" style="flex-direction:column;align-items:stretch;">
        <div class="item-name" style="margin-bottom:8px;">🧪 Outils de test local & Sauvegarde</div>
        <div style="display:flex;flex-wrap:wrap;gap:7px;">
          <button class="btn-game green" id="btnTestCash">+15 000 € & +1 200 XP</button>
          <button class="btn-game blue" id="btnExportSave">Exporter JSON</button>
          <button class="btn-game blue" id="btnImportSave">Importer JSON</button>
          <button class="btn-game" style="background:#dc2626;color:#fff;border-color:#fca5a5;" id="btnResetGame">Réinitialiser</button>
        </div>
      </div>
    `;

    const btnPrevM = bodyEl.querySelector<HTMLButtonElement>('#btnPreviewMonth');
    if (btnPrevM) btnPrevM.onclick = () => this.simEngine.triggerTestMonthSummary();

    const btnPrevY = bodyEl.querySelector<HTMLButtonElement>('#btnPreviewYear');
    if (btnPrevY) btnPrevY.onclick = () => this.simEngine.triggerTestYearSummary();

    const btnPaySup = bodyEl.querySelector<HTMLButtonElement>('#btnPaySuppliers');
    if (btnPaySup) {
      btnPaySup.onclick = () => {
        triggerHaptic('medium');
        const res = this.simEngine.paySuppliersEarly();
        if (!res.ok && res.msg) showToast('⚠️', res.msg);
        this.render(bodyEl);
        this.onUpdateHUD();
      };
    }

    const btnTest = bodyEl.querySelector<HTMLButtonElement>('#btnTestCash');
    if (btnTest) {
      btnTest.onclick = () => {
        triggerHaptic('success');
        state.money += 15000;
        this.stateManager.addXP(1200);
        this.stateManager.save();
        showToast('🧪', `+15 000 € et +1 200 XP ajoutés (Niv. ${state.storeLevel}) !`);
        this.onUpdateHUD();
        this.render(bodyEl);
      };
    }

    const btnExp = bodyEl.querySelector<HTMLButtonElement>('#btnExportSave');
    if (btnExp) {
      btnExp.onclick = () => {
        const blob = new Blob([this.stateManager.exportJSON()], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'supermarket-u-save-v26.json';
        a.click();
      };
    }

    const btnImp = bodyEl.querySelector<HTMLButtonElement>('#btnImportSave');
    if (btnImp) {
      btnImp.onclick = () => {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = '.json';
        inp.onchange = () => {
          const file = inp.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = ev => {
            try {
              const raw = typeof ev.target?.result === 'string' ? ev.target.result : '';
              this.stateManager.importJSON(raw);
              showToast('✅', 'Sauvegarde importée !');
              this.onUpdateHUD();
              this.render(bodyEl);
            } catch {
              showToast('⚠️', 'Fichier JSON invalide.');
            }
          };
          reader.readAsText(file);
        };
        inp.click();
      };
    }

    const btnReset = bodyEl.querySelector<HTMLButtonElement>('#btnResetGame');
    if (btnReset) {
      btnReset.onclick = () => {
        if (window.confirm('Réinitialiser toute la partie locale ?')) {
          this.stateManager.reset();
          showToast('🔄', 'Partie réinitialisée.');
          this.onUpdateHUD();
          this.render(bodyEl);
        }
      };
    }
  }
}
