// ============================================================================
// SIMULATION ENGINE — Boucle de simulation complète & actions joueur
// ============================================================================

import {
  DEFAULT_GAME_CONFIG,
  type ActionResult,
  type AnnualSummary,
  type GamePhase,
  type GameState,
  type MonthSummary,
  type ProductConfig,
  type StoreMetrics
} from '../types';
import {
  EMPLOYEES,
  EMPLOYEES_BY_ID,
  PRODUCTS,
  PRODUCTS_BY_ID,
  RARITIES,
  UPGRADES_BY_ID
} from '../config';
import type { EventBus } from './EventBus';
import type { StateManager } from './StateManager';

// 10 min réelles (600s) = 17h en jeu (03:00 -> 20:00)
const INGAME_MIN_PER_REAL_SEC =
  (DEFAULT_GAME_CONFIG.dayCloseMin - DEFAULT_GAME_CONFIG.dayStartMin) /
  DEFAULT_GAME_CONFIG.realSecondsPerGameDay;

const SUPPLIER_AUTO_PAY_RATIO = DEFAULT_GAME_CONFIG.supplierAutoPayRatio;

const FRESH_DEPTS: readonly string[] = [
  'frais',
  'fruits_legumes',
  'boucherie',
  'fromagerie',
  'poissonnerie',
  'charcuterie',
  'boulangerie'
];

export class SimulationEngine {
  private stateManager: StateManager;
  private eventBus: EventBus;

  private saleAccum = 0;
  private restockAccum = 0;
  private driveAccum = 0;
  private saveAccum = 0;
  private uiAccum = 0;

  constructor(stateManager: StateManager, eventBus: EventBus) {
    this.stateManager = stateManager;
    this.eventBus = eventBus;
  }

  // --- Utilitaires temps ---

  getPhase(timeMin: number): GamePhase {
    if (timeMin < DEFAULT_GAME_CONFIG.dayOpenMin) return 'PREP';
    if (timeMin < DEFAULT_GAME_CONFIG.dayCloseMin) return 'OPEN';
    return 'CLOSED';
  }

  formatTime(timeMin: number): string {
    const h = Math.floor(timeMin / 60);
    const m = Math.floor(timeMin % 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  getDayProgress(timeMin: number): number {
    return Math.max(0, Math.min(1, (timeMin - DEFAULT_GAME_CONFIG.dayStartMin) / 1020));
  }

  getRemainingRealSeconds(timeMin: number): number {
    const remMin = Math.max(0, DEFAULT_GAME_CONFIG.dayCloseMin - timeMin);
    return Math.ceil(remMin / INGAME_MIN_PER_REAL_SEC);
  }

  // --- Boucle principale (dtRealSec en secondes réelles) ---

  step(dtRealSec: number): void {
    const state = this.stateManager.get();
    if (state.paused) return;

    const dt = Math.min(dtRealSec, 0.25) * state.speedMult;
    const metrics = this.stateManager.getStoreMetrics();

    const prevPhase = this.getPhase(state.timeMin);
    state.timeMin += dt * INGAME_MIN_PER_REAL_SEC;
    const newPhase = this.getPhase(state.timeMin);

    if (prevPhase === 'PREP' && newPhase === 'OPEN') {
      this.eventBus.emit('toast', {
        icon: '🔔',
        text: '08:30 — Ouverture du magasin aux clients !'
      });
    }

    // File de chantiers Manu
    if (state.manuQueue.length > 0) {
      const job = state.manuQueue[0];
      job.remainingTime -= dt;
      if (job.remainingTime <= 0) {
        state.upgrades[job.upgradeId] = job.targetLevel;
        state.manuQueue.shift();
        const xpGain = job.isMajor ? 260 + job.targetLevel * 90 : 65 + job.targetLevel * 20;
        const lvUp = this.stateManager.addXP(xpGain);
        this.eventBus.emit('toast', {
          icon: '🔨',
          text: `Manu a terminé : ${job.name} (Niv. ${job.targetLevel}) !`
        });
        if (lvUp) {
          this.eventBus.emit('toast', {
            icon: '🎉',
            text: `Magasin Niveau ${state.storeLevel} atteint ! Nouveaux produits débloqués.`
          });
        }
        this.eventBus.emit('stateChanged');
      }
    }

    // Livraisons camions quai
    for (let i = state.pendingDeliveries.length - 1; i >= 0; i--) {
      const del = state.pendingDeliveries[i];
      del.remaining -= dt;
      if (del.remaining <= 0) {
        const cap = this.stateManager.getReserveCapacity();
        state.reserveStock = Math.min(cap, state.reserveStock + del.qty);
        state.pendingDeliveries.splice(i, 1);
        this.eventBus.emit('toast', {
          icon: '🚛',
          text: `Livraison quai reçue : +${del.qty} unités en réserve !`
        });
        this.eventBus.emit('stateChanged');
      }
    }

    // Réassort (plus rapide en phase PREP 03:00-08:30)
    this.restockAccum += dt;
    const restockInterval = newPhase === 'PREP' ? 0.95 : 1.9;
    if (this.restockAccum >= restockInterval) {
      this.restockAccum = 0;
      this.performRestock(state, metrics, newPhase === 'PREP');
    }

    // Ventes Caisses + Commandes Drive (uniquement OPEN 08:30-20:00)
    if (newPhase === 'OPEN') {
      this.saleAccum += dt;
      const isRush =
        (state.timeMin >= 660 && state.timeMin <= 780) ||
        (state.timeMin >= 1020 && state.timeMin <= 1155);
      const baseCadence = Math.max(0.42, 1.85 / (metrics.customerFlow * (isRush ? 1.48 : 1.0)));
      if (this.saleAccum >= baseCadence) {
        this.saleAccum = 0;
        this.processCustomerCheckout(state, metrics);
      }

      this.driveAccum += dt;
      const driveCadence = Math.max(1.8, 7.2 / metrics.driveSpeed);
      if (this.driveAccum >= driveCadence) {
        this.driveAccum = 0;
        this.processDriveOrder(state, metrics);
      }
    }

    if (state.timeMin >= DEFAULT_GAME_CONFIG.dayCloseMin) {
      this.finishDay(state, metrics);
    }

    this.saveAccum += dtRealSec;
    if (this.saveAccum >= 5) {
      this.saveAccum = 0;
      this.stateManager.save();
    }

    this.uiAccum += dtRealSec;
    if (this.uiAccum >= 0.35) {
      this.uiAccum = 0;
      this.eventBus.emit('stateChanged');
    }
  }

  private performRestock(state: GameState, metrics: StoreMetrics, isPrep: boolean): void {
    if (state.reserveStock <= 0) return;
    const prepBoost = isPrep ? 2.0 : 1.1;
    Object.keys(state.stocks).forEach(deptId => {
      const cap = this.stateManager.getDeptStockCapacity(deptId);
      const cur = state.stocks[deptId];
      if (cur < cap && state.reserveStock > 0) {
        const db = metrics.deptBonuses[deptId] || { restockSpeed: 1 };
        const qty = Math.min(
          cap - cur,
          state.reserveStock,
          Math.max(6, Math.round(10 * db.restockSpeed * prepBoost))
        );
        state.stocks[deptId] += qty;
        state.reserveStock -= qty;
      }
    });
  }

  private getActiveImplantedProducts(state: GameState): ProductConfig[] {
    const out: ProductConfig[] = [];
    for (let i = 0; i < PRODUCTS.length; i++) {
      const p = PRODUCTS[i];
      if (state.implantedProducts[p.id] && (state.stocks[p.dept] || 0) > 0) {
        out.push(p);
      }
    }
    return out;
  }

  private processCustomerCheckout(state: GameState, metrics: StoreMetrics): void {
    const activeProducts = this.getActiveImplantedProducts(state);
    if (activeProducts.length === 0) return;

    const itemTarget = Math.max(
      3,
      Math.min(14, Math.round((3.2 + Math.random() * 5.2) * metrics.basketSize))
    );
    let basketRev = 0;
    let basketCogs = 0;
    let itemsCount = 0;

    for (let i = 0; i < itemTarget; i++) {
      const prod = activeProducts[Math.floor(Math.random() * activeProducts.length)];
      if ((state.stocks[prod.dept] || 0) <= 0) continue;

      const db = metrics.deptBonuses[prod.dept] || { salesMult: 1, marginBonus: 0 };
      const sellMult = db.salesMult * metrics.globalSalesMult;
      const rev = prod.sellPrice * sellMult * (1 + db.marginBonus + metrics.globalMarginBonus);
      const cogs = prod.buyPrice;

      state.stocks[prod.dept] -= 1;
      basketRev += rev;
      basketCogs += cogs;
      itemsCount++;

      state.dailyStats.byDept[prod.dept] = (state.dailyStats.byDept[prod.dept] || 0) + rev;
      state.monthlyStats.byDept[prod.dept] = (state.monthlyStats.byDept[prod.dept] || 0) + rev;
    }

    if (itemsCount === 0) return;

    const speedBonus = 1 + Math.min(0.28, (metrics.checkoutSpeed - 1) * 0.14);
    const finalRev = Math.round(basketRev * speedBonus * 100) / 100;
    const finalCogs = Math.round(basketCogs * 100) / 100;
    const autoSupplier = Math.round(finalCogs * SUPPLIER_AUTO_PAY_RATIO * 100) / 100;
    const cashGain = Math.max(0.5, Math.round((finalRev - autoSupplier) * 100) / 100);
    const grossMargin = Math.max(0.5, Math.round((finalRev - finalCogs) * 100) / 100);

    state.money = Math.round((state.money + cashGain) * 100) / 100;
    state.dailyStats.revenue += finalRev;
    state.dailyStats.cogs += finalCogs;
    state.dailyStats.profit += grossMargin;
    state.dailyStats.cashIn += cashGain;
    state.dailyStats.itemsSold += itemsCount;
    state.dailyStats.checkouts += 1;

    state.monthlyStats.revenue += finalRev;
    state.monthlyStats.cogs += finalCogs;
    state.monthlyStats.suppliersPaidAuto += autoSupplier;
    state.monthlyStats.grossMargin += grossMargin;
    state.monthlyStats.cashIn += cashGain;
    state.monthlyStats.itemsSold += itemsCount;
    state.monthlyStats.checkouts += 1;

    const lvUp = this.stateManager.addXP(Math.max(2, Math.round(itemsCount * 1.4)));
    if (lvUp) {
      this.eventBus.emit('toast', {
        icon: '🎉',
        text: `Magasin Niveau ${state.storeLevel} atteint !`
      });
    }
    this.eventBus.emit('floatText', {
      zone: 'caisses',
      text: `+${grossMargin.toFixed(0)} €`,
      color: '#fde047'
    });
  }

  private processDriveOrder(state: GameState, metrics: StoreMetrics): void {
    const activeProducts = this.getActiveImplantedProducts(state);
    if (activeProducts.length === 0) return;

    const count = Math.min(14, Math.round(5 + Math.random() * 6));
    let rev = 0;
    let cogs = 0;
    let actualItems = 0;

    for (let i = 0; i < count; i++) {
      const p = activeProducts[Math.floor(Math.random() * activeProducts.length)];
      if ((state.stocks[p.dept] || 0) <= 0) continue;
      state.stocks[p.dept]--;
      rev += p.sellPrice * metrics.driveValue * metrics.globalSalesMult * (1 + metrics.globalMarginBonus);
      cogs += p.buyPrice;
      actualItems++;
    }
    if (actualItems === 0) return;

    const finalRev = Math.round(rev * 100) / 100;
    const finalCogs = Math.round(cogs * 100) / 100;
    const autoSupplier = Math.round(finalCogs * SUPPLIER_AUTO_PAY_RATIO * 100) / 100;
    const cashGain = Math.max(0.5, Math.round((finalRev - autoSupplier) * 100) / 100);
    const grossMargin = Math.max(0.5, Math.round((finalRev - finalCogs) * 100) / 100);

    state.money = Math.round((state.money + cashGain) * 100) / 100;
    state.dailyStats.revenue += finalRev;
    state.dailyStats.cogs += finalCogs;
    state.dailyStats.profit += grossMargin;
    state.dailyStats.cashIn += cashGain;
    state.dailyStats.itemsSold += actualItems;
    state.dailyStats.driveDeliveries += 1;

    state.monthlyStats.revenue += finalRev;
    state.monthlyStats.cogs += finalCogs;
    state.monthlyStats.suppliersPaidAuto += autoSupplier;
    state.monthlyStats.grossMargin += grossMargin;
    state.monthlyStats.cashIn += cashGain;
    state.monthlyStats.itemsSold += actualItems;
    state.monthlyStats.driveDeliveries += 1;

    state.driveOrders.unshift({
      time: this.formatTime(state.timeMin),
      items: actualItems,
      amount: finalRev
    });
    if (state.driveOrders.length > 8) state.driveOrders.pop();

    this.stateManager.addXP(12);
    this.eventBus.emit('floatText', {
      zone: 'drive',
      text: `Drive +${grossMargin.toFixed(0)} €`,
      color: '#4ade80'
    });
  }

  private finishDay(state: GameState, metrics: StoreMetrics): void {
    let wasteItems = 0;
    FRESH_DEPTS.forEach(d => {
      const db = metrics.deptBonuses[d] || { wasteRed: 0 };
      const rate = Math.max(0.01, 0.045 - db.wasteRed * 0.08);
      const lost = Math.floor((state.stocks[d] || 0) * rate);
      state.stocks[d] = Math.max(0, (state.stocks[d] || 0) - lost);
      wasteItems += lost;
    });

    const wasteEuro = Math.round(wasteItems * 1.2);
    state.dailyStats.wasteLoss += wasteEuro;
    state.monthlyStats.wasteLoss += wasteEuro;

    // Réapprovisionnement matinal automatique de la réserve
    const cap = this.stateManager.getReserveCapacity();
    if (state.reserveStock < cap * 0.65) {
      state.reserveStock = Math.min(cap, state.reserveStock + Math.round(cap * 0.50));
    }

    // Drop quotidien d'un fragment d'employé
    const unlockedEmps = EMPLOYEES.filter(e => e.unlockLevel <= state.storeLevel);
    if (unlockedEmps.length > 0) {
      const pick = unlockedEmps[Math.floor(Math.random() * unlockedEmps.length)];
      if (state.employees[pick.id]) {
        state.employees[pick.id].fragments += 1;
      }
    }

    this.eventBus.emit('dayEnd', { day: state.day, stats: { ...state.dailyStats } });

    // Fin de mois (Jour 30)
    if (state.day >= 30) {
      const expenses = this.stateManager.getMonthlyExpensesBreakdown();
      const monthRevenue = Math.round(state.monthlyStats.revenue);
      const monthGrossMargin = Math.round(state.monthlyStats.grossMargin);
      const netMonthResult = Math.round(monthGrossMargin - expenses.totalFixes);

      state.money = Math.round((state.money - expenses.totalCharges) * 100) / 100;

      state.annualStats.revenue += monthRevenue;
      state.annualStats.fournisseurs += expenses.fournisseursTotal;
      state.annualStats.electricite += expenses.electricite;
      state.annualStats.gaz += expenses.gaz;
      state.annualStats.eauEntretien += expenses.eauEntretien;
      state.annualStats.salaires += expenses.salaires;
      state.annualStats.loyerAssurance += expenses.loyerAssurance;
      state.annualStats.netBeforeAnnualTax += netMonthResult;
      state.annualStats.itemsSold += state.monthlyStats.itemsSold;
      state.annualStats.checkouts += state.monthlyStats.checkouts;
      state.annualStats.driveDeliveries += state.monthlyStats.driveDeliveries;
      state.annualStats.monthsCompleted += 1;

      const summary: MonthSummary = {
        ...JSON.parse(JSON.stringify(state.monthlyStats)),
        year: state.year,
        month: state.month,
        expenses,
        netResult: netMonthResult,
        overdraft: state.money < 0
      };
      state.monthHistory.unshift(summary);
      if (state.monthHistory.length > 12) state.monthHistory.pop();

      const completedMonth = state.month;
      state.monthlyStats = this.stateManager.createEmptyMonthlyStats();
      state.day = 1;

      if (completedMonth >= 12) {
        const annualBreak = this.stateManager.getAnnualChargesBreakdown();
        state.money = Math.round((state.money - annualBreak.totalAnnuel) * 100) / 100;

        const yearReport: AnnualSummary = {
          ...JSON.parse(JSON.stringify(state.annualStats)),
          charges: annualBreak,
          year: state.year,
          overdraft: state.money < 0
        };
        state.annualHistory.unshift(yearReport);
        if (state.annualHistory.length > 10) state.annualHistory.pop();

        state.year += 1;
        state.month = 1;
        state.annualStats = this.stateManager.createEmptyAnnualStats();

        this.eventBus.emit('monthEnd', summary);
        setTimeout(() => this.eventBus.emit('yearEnd', yearReport), 450);
      } else {
        state.month += 1;
        this.eventBus.emit('monthEnd', summary);
      }
    } else {
      state.day += 1;
    }

    state.timeMin = DEFAULT_GAME_CONFIG.dayStartMin;
    state.dailyStats = this.stateManager.createEmptyDailyStats();
    this.stateManager.save();
    this.eventBus.emit('stateChanged');
  }

  // ==================== ACTIONS JOUEUR ====================

  startUpgrade(upgradeId: string): ActionResult {
    const state = this.stateManager.get();
    const upg = UPGRADES_BY_ID[upgradeId];
    if (!upg) return { ok: false, msg: 'Amélioration introuvable.' };

    if (upg.minStoreLevel && state.storeLevel < upg.minStoreLevel) {
      return {
        ok: false,
        msg: `Grande rénovation verrouillée : Niveau magasin ${upg.minStoreLevel} requis !`
      };
    }

    const curLvl = state.upgrades[upgradeId] || 1;
    const queuedCount = state.manuQueue.filter(j => j.upgradeId === upgradeId).length;
    const targetLvl = curLvl + queuedCount + 1;
    if (targetLvl > upg.maxLvl) return { ok: false, msg: 'Niveau maximum déjà atteint !' };
    if (state.manuQueue.length >= 3) return { ok: false, msg: 'Manu a déjà 3 chantiers en file !' };

    const cost = this.stateManager.getUpgradeCost(upg, curLvl + queuedCount);
    if (state.money < cost) {
      return { ok: false, msg: `Fonds insuffisants (${cost.toLocaleString('fr-FR')} € requis).` };
    }

    const duration = this.stateManager.getManuDuration(upg, targetLvl);
    state.money -= cost;
    state.manuQueue.push({
      upgradeId: upg.id,
      name: upg.name,
      dept: upg.dept,
      isMajor: !!upg.isMajor,
      targetLevel: targetLvl,
      totalTime: duration,
      remainingTime: duration
    });
    this.stateManager.save();
    this.eventBus.emit('toast', { icon: '👷', text: `Manu démarre : ${upg.name} (${duration}s)` });
    this.eventBus.emit('stateChanged');
    return { ok: true };
  }

  paySuppliersEarly(): ActionResult {
    const state = this.stateManager.get();
    const exp = this.stateManager.getMonthlyExpensesBreakdown();
    if (exp.fournisseurs <= 0) return { ok: false, msg: 'Solde fournisseurs déjà réglé.' };
    if (state.money < exp.fournisseurs) {
      return {
        ok: false,
        msg: `Trésorerie insuffisante (${exp.fournisseurs.toLocaleString('fr-FR')} €).`
      };
    }
    state.money = Math.round((state.money - exp.fournisseurs) * 100) / 100;
    state.monthlyStats.suppliersPaidEarly =
      (state.monthlyStats.suppliersPaidEarly || 0) + exp.fournisseurs;
    this.stateManager.save();
    this.eventBus.emit('toast', {
      icon: '🧾',
      text: `Solde fournisseurs réglé en avance (-${exp.fournisseurs.toLocaleString('fr-FR')} €).`
    });
    this.eventBus.emit('stateChanged');
    return { ok: true };
  }

  orderReserveDelivery(qty: number, cost: number): ActionResult {
    const state = this.stateManager.get();
    if (state.money < cost) return { ok: false, msg: 'Trésorerie insuffisante.' };
    const quaiLvl = state.upgrades.gen_quai || 1;
    const time = Math.max(5, Math.round(22 / (1 + (quaiLvl - 1) * 0.12)));
    state.money -= cost;
    state.pendingDeliveries.push({ qty, remaining: time, total: time });
    this.stateManager.save();
    this.eventBus.emit('toast', {
      icon: '🚛',
      text: `Camion commandé (+${qty} stock dans ${time}s)`
    });
    this.eventBus.emit('stateChanged');
    return { ok: true };
  }

  recruitEmployee(empId: string): ActionResult {
    const state = this.stateManager.get();
    const empDef = EMPLOYEES_BY_ID[empId];
    const es = state.employees[empId];
    if (!empDef || !es || es.owned) return { ok: false, msg: 'Déjà recruté.' };
    if (state.storeLevel < empDef.unlockLevel) {
      return { ok: false, msg: `Débloqué au Niveau magasin ${empDef.unlockLevel}.` };
    }
    const cost = RARITIES[empDef.rarity].recruitCost;
    if (state.money < cost) {
      return { ok: false, msg: `${cost.toLocaleString('fr-FR')} € requis.` };
    }
    state.money -= cost;
    es.owned = true;
    es.assignedDept = empDef.specialty;
    this.stateManager.addXP(80);
    this.stateManager.save();
    this.eventBus.emit('toast', { icon: '🤝', text: `${empDef.name} a rejoint l'équipe !` });
    this.eventBus.emit('stateChanged');
    return { ok: true };
  }

  levelUpEmployee(empId: string): ActionResult {
    const state = this.stateManager.get();
    const empDef = EMPLOYEES_BY_ID[empId];
    const es = state.employees[empId];
    if (!empDef || !es || !es.owned) return { ok: false, msg: 'Employé non recruté.' };
    const cap = this.stateManager.getEmployeeLevelCap(empDef, es);
    if (es.level >= cap) {
      return { ok: false, msg: `Palier atteint (${cap}). Faites une Promotion (Étoile) !` };
    }
    const cost = this.stateManager.getEmployeeLevelUpCost(empDef, es);
    if (state.money < cost) {
      return { ok: false, msg: `${cost.toLocaleString('fr-FR')} € requis.` };
    }
    state.money -= cost;
    es.level += 1;
    this.stateManager.addXP(15);
    this.stateManager.save();
    this.eventBus.emit('stateChanged');
    return { ok: true };
  }

  exchangeFragments(empId: string): ActionResult {
    const state = this.stateManager.get();
    const empDef = EMPLOYEES_BY_ID[empId];
    const es = state.employees[empId];
    if (!empDef || !es) return { ok: false, msg: 'Erreur employé.' };
    const r = RARITIES[empDef.rarity];
    const cost = Math.round(280 * r.mult);
    if (state.money < cost) {
      return { ok: false, msg: `${cost.toLocaleString('fr-FR')} € requis pour 1 pièce.` };
    }
    state.money -= cost;
    es.fragments += 1;
    this.stateManager.save();
    this.eventBus.emit('stateChanged');
    return { ok: true };
  }

  promoteEmployee(empId: string): ActionResult {
    const state = this.stateManager.get();
    const empDef = EMPLOYEES_BY_ID[empId];
    const es = state.employees[empId];
    if (!empDef || !es || !es.owned) return { ok: false, msg: 'Employé non recruté.' };
    if (es.stars >= 5) return { ok: false, msg: '5 Étoiles maximum atteintes !' };
    const req = empDef.fragReq * (es.stars + 1);
    if (es.fragments < req) {
      return { ok: false, msg: `Il manque ${req - es.fragments} pièce(s).` };
    }
    es.fragments -= req;
    es.stars += 1;
    this.stateManager.addXP(120);
    this.stateManager.save();
    this.eventBus.emit('toast', {
      icon: '⭐',
      text: `Promotion ! ${empDef.name} passe à ${es.stars} Étoile(s) !`
    });
    this.eventBus.emit('stateChanged');
    return { ok: true };
  }

  upgradeEmployeeEquipment(empId: string, slotIdx: number): ActionResult {
    const state = this.stateManager.get();
    const empDef = EMPLOYEES_BY_ID[empId];
    const es = state.employees[empId];
    if (!empDef || !es || !es.owned) return { ok: false, msg: 'Employé non recruté.' };
    const cur = es.equipLevels[slotIdx] || 1;
    if (cur >= 10) return { ok: false, msg: 'Équipement niveau max (10).' };
    const cost = Math.round(180 * Math.pow(1.45, cur - 1));
    if (state.money < cost) {
      return { ok: false, msg: `${cost.toLocaleString('fr-FR')} € requis.` };
    }
    state.money -= cost;
    es.equipLevels[slotIdx] = cur + 1;
    this.stateManager.save();
    this.eventBus.emit('stateChanged');
    return { ok: true };
  }

  assignEmployee(empId: string, deptId: string | null): void {
    const state = this.stateManager.get();
    const es = state.employees[empId];
    if (!es || !es.owned) return;
    es.assignedDept = deptId || null;
    this.stateManager.save();
    this.eventBus.emit('stateChanged');
  }

  toggleProduct(prodId: string): ActionResult {
    const state = this.stateManager.get();
    const p = PRODUCTS_BY_ID[prodId];
    if (!p) return { ok: false, msg: 'Produit introuvable.' };
    if (state.storeLevel < p.unlockLvl) {
      return { ok: false, msg: `Débloqué au Niveau ${p.unlockLvl}.` };
    }
    const isImp = !!state.implantedProducts[prodId];
    if (!isImp) {
      if (state.money < p.implantCost) {
        return {
          ok: false,
          msg: `${p.implantCost.toLocaleString('fr-FR')} € requis pour implanter.`
        };
      }
      state.money -= p.implantCost;
      state.implantedProducts[prodId] = true;
      this.stateManager.addXP(20);
      this.eventBus.emit('toast', { icon: '🛒', text: `${p.name} implanté en rayon !` });
    } else {
      delete state.implantedProducts[prodId];
      this.eventBus.emit('toast', { icon: '📦', text: `${p.name} retiré du rayon.` });
    }
    this.stateManager.save();
    this.eventBus.emit('stateChanged');
    return { ok: true };
  }

  triggerTestMonthSummary(): void {
    const state = this.stateManager.get();
    const expenses = this.stateManager.getMonthlyExpensesBreakdown();
    const prof = this.stateManager.getProfitabilityStatus();
    const summary: MonthSummary = {
      ...JSON.parse(JSON.stringify(state.monthlyStats)),
      year: state.year,
      month: state.month,
      expenses,
      netResult: prof.netMonth,
      isPreview: true
    };
    this.eventBus.emit('monthEnd', summary);
  }

  triggerTestYearSummary(): void {
    const state = this.stateManager.get();
    const charges = this.stateManager.getAnnualChargesBreakdown();
    const yearReport: AnnualSummary = {
      ...JSON.parse(JSON.stringify(state.annualStats)),
      charges,
      year: state.year,
      isPreview: true
    };
    this.eventBus.emit('yearEnd', yearReport);
  }
}
