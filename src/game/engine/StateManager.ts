// ============================================================================
// STATE MANAGER — Gestion d'état, calculs économiques & double sauvegarde
// localStorage + IndexedDB (idb) avec migration automatique des saves v7
// ============================================================================

import { openDB, type IDBPDatabase } from 'idb';
import {
  DEFAULT_GAME_CONFIG,
  type AnnualCharges,
  type AnnualStats,
  type DailyStats,
  type DeptBonus,
  type EmployeeComputedStats,
  type EmployeeConfig,
  type EmployeeRarity,
  type EmployeeState,
  type GameState,
  type MonthlyExpenses,
  type MonthlyStats,
  type ProfitabilityStatus,
  type SectorManagerBonus,
  type SpecializationInfo,
  type StoreMetrics,
  type UpgradeConfig
} from '../types';
import {
  DEPARTMENTS,
  EMPLOYEES,
  EMPLOYEES_BY_ID,
  PRODUCTS,
  RARITIES,
  UPGRADES
} from '../config';
import type { EventBus } from './EventBus';

export const SAVE_KEY = 'supermarket_u_tycoon_v7';
const IDB_NAME = 'supermarket_u_tycoon_db';
const IDB_STORE = 'saves';

export class StateManager {
  private state: GameState;
  private eventBus?: EventBus;
  private db: IDBPDatabase | null = null;

  constructor(eventBus?: EventBus) {
    this.eventBus = eventBus;
    this.state = this.createDefaultState();
  }

  // --- Création d'état neuf ---

  createEmptyDailyStats(): DailyStats {
    return {
      revenue: 0,
      cogs: 0,
      profit: 0,
      cashIn: 0,
      itemsSold: 0,
      checkouts: 0,
      driveDeliveries: 0,
      wasteLoss: 0,
      byDept: {}
    };
  }

  createEmptyMonthlyStats(): MonthlyStats {
    return {
      revenue: 0,
      cogs: 0,
      suppliersPaidAuto: 0,
      suppliersPaidEarly: 0,
      grossMargin: 0,
      cashIn: 0,
      itemsSold: 0,
      checkouts: 0,
      driveDeliveries: 0,
      wasteLoss: 0,
      byDept: {}
    };
  }

  createEmptyAnnualStats(): AnnualStats {
    return {
      revenue: 0,
      fournisseurs: 0,
      electricite: 0,
      gaz: 0,
      eauEntretien: 0,
      salaires: 0,
      loyerAssurance: 0,
      netBeforeAnnualTax: 0,
      itemsSold: 0,
      checkouts: 0,
      driveDeliveries: 0,
      monthsCompleted: 0
    };
  }

  createDefaultState(): GameState {
    const upgrades: Record<string, number> = {};
    UPGRADES.forEach(u => {
      upgrades[u.id] = 1;
    });

    const employees: Record<string, EmployeeState> = {};
    EMPLOYEES.forEach(e => {
      employees[e.id] = {
        owned: !!e.starterOwned,
        level: 1,
        stars: 0,
        fragments: e.starterOwned ? 2 : 0,
        assignedDept: e.starterOwned ? e.specialty : null,
        equipLevels: [1, 1, 1, 1]
      };
    });

    const implantedProducts: Record<string, boolean> = {};
    PRODUCTS.forEach(p => {
      if (p.starter) implantedProducts[p.id] = true;
    });

    const stocks: Record<string, number> = {};
    DEPARTMENTS.forEach(d => {
      if (d.type === 'aisle' || d.type === 'trad') {
        stocks[d.id] = 240;
      }
    });

    return {
      money: 6000,
      xp: 0,
      storeLevel: 1,
      day: 1,
      month: 1,
      year: 1,
      // 03:00 (180) -> 08:30 (510) -> 20:00 (1200) | 10 min réelles = 1 journée
      timeMin: DEFAULT_GAME_CONFIG.dayStartMin,
      speedMult: 1,
      paused: false,
      reserveStock: 1800,
      pendingDeliveries: [],
      driveOrders: [],
      manuQueue: [],
      upgrades,
      employees,
      sectorManagers: {
        direction: 'm_ricateau',
        epicerie: 'isabelle_epicerie',
        boucherie: 'christophe_boucherie',
        boulangerie: 'romain_boulangerie',
        fruits_legumes: 'renaud_fl',
        frais: 'elyes_frais'
      },
      implantedProducts,
      stocks,
      dailyStats: this.createEmptyDailyStats(),
      monthlyStats: this.createEmptyMonthlyStats(),
      annualStats: this.createEmptyAnnualStats(),
      monthHistory: [],
      annualHistory: [],
      ui: {
        overlayLighting: false,
        overlayThermal: false
      }
    };
  }

  get(): GameState {
    return this.state;
  }

  // --- Persistance (localStorage + miroir IndexedDB via idb) ---

  async initPersistence(): Promise<void> {
    if (typeof indexedDB === 'undefined') return;
    try {
      this.db = await openDB(IDB_NAME, 1, {
        upgrade(db) {
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        }
      });

      // Si localStorage a été vidé par la WebView Android, restaurer depuis IndexedDB
      const hasLocal = typeof localStorage !== 'undefined' && !!localStorage.getItem(SAVE_KEY);
      if (!hasLocal && this.db) {
        const backup = await this.db.get(IDB_STORE, 'main');
        if (typeof backup === 'string' && backup.length > 2) {
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem(SAVE_KEY, backup);
          }
          this.loadFromParsed(JSON.parse(backup));
          this.eventBus?.emit('stateChanged');
        }
      }
    } catch (e) {
      console.warn('[StateManager] IndexedDB indisponible, mode localStorage uniquement:', e);
    }
  }

  private mirrorSaveToIDB(jsonStr: string): void {
    if (!this.db) return;
    this.db.put(IDB_STORE, jsonStr, 'main').catch(() => {
      // Ignore silent storage quota errors
    });
  }

  private loadFromParsed(parsed: Partial<GameState>): GameState {
    const def = this.createDefaultState();
    const merged: GameState = Object.assign(def, parsed);

    merged.upgrades = Object.assign(def.upgrades, parsed.upgrades || {});

    const loadedEmps: Record<string, EmployeeState> = Object.assign({}, parsed.employees || {});
    const legacyParsed = loadedEmps as Record<string, EmployeeState | undefined>;
    if (legacyParsed.m_ricoteau && !legacyParsed.m_ricateau) {
      loadedEmps.m_ricateau = legacyParsed.m_ricoteau;
    }

    const validIds = new Set(EMPLOYEES.map(e => e.id));
    merged.employees = Object.assign({}, def.employees);
    Object.keys(loadedEmps).forEach(id => {
      if (validIds.has(id) && loadedEmps[id]) {
        const rawEmp = loadedEmps[id];
        merged.employees[id] = {
          owned: !!rawEmp.owned,
          level: Math.max(1, rawEmp.level || 1),
          stars: Math.max(0, Math.min(5, rawEmp.stars || 0)),
          fragments: Math.max(0, rawEmp.fragments || 0),
          assignedDept: rawEmp.assignedDept ?? null,
          equipLevels: Array.isArray(rawEmp.equipLevels) && rawEmp.equipLevels.length === 4
            ? [
                rawEmp.equipLevels[0] || 1,
                rawEmp.equipLevels[1] || 1,
                rawEmp.equipLevels[2] || 1,
                rawEmp.equipLevels[3] || 1
              ]
            : [1, 1, 1, 1]
        };
      }
    });

    merged.sectorManagers = Object.assign({}, def.sectorManagers, parsed.sectorManagers || {});
    Object.keys(merged.sectorManagers).forEach(dept => {
      if (merged.sectorManagers[dept] === 'm_ricoteau') {
        merged.sectorManagers[dept] = 'm_ricateau';
      }
      if (!validIds.has(merged.sectorManagers[dept])) {
        delete merged.sectorManagers[dept];
      }
    });

    (['m_ricateau', 'roco', 'isabelle_epicerie', 'christophe_boucherie'] as const).forEach(id => {
      if (merged.employees[id] && !merged.employees[id].owned) {
        const empDef = EMPLOYEES_BY_ID[id];
        merged.employees[id].owned = true;
        if (!merged.employees[id].assignedDept && empDef) {
          merged.employees[id].assignedDept = empDef.specialty;
        }
      }
    });

    merged.implantedProducts = parsed.implantedProducts || def.implantedProducts;
    merged.stocks = Object.assign(def.stocks, parsed.stocks || {});
    merged.dailyStats = Object.assign(def.dailyStats, parsed.dailyStats || {});
    merged.monthlyStats = Object.assign(def.monthlyStats, parsed.monthlyStats || {});
    merged.annualStats = Object.assign(def.annualStats, parsed.annualStats || {});
    merged.monthHistory = Array.isArray(parsed.monthHistory) ? parsed.monthHistory : [];
    merged.annualHistory = Array.isArray(parsed.annualHistory) ? parsed.annualHistory : [];
    merged.pendingDeliveries = Array.isArray(parsed.pendingDeliveries) ? parsed.pendingDeliveries : [];
    merged.driveOrders = Array.isArray(parsed.driveOrders) ? parsed.driveOrders : [];
    merged.manuQueue = Array.isArray(parsed.manuQueue) ? parsed.manuQueue : [];
    merged.ui = Object.assign(def.ui, parsed.ui || {});

    this.state = merged;
    return this.state;
  }

  load(): GameState {
    try {
      if (typeof localStorage === 'undefined') return this.state;
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return this.state;
      const parsed = JSON.parse(raw) as Partial<GameState>;
      return this.loadFromParsed(parsed);
    } catch (e) {
      console.warn('[StateManager] Reset state after load error:', e);
      this.state = this.createDefaultState();
      return this.state;
    }
  }

  save(): void {
    try {
      const raw = JSON.stringify(this.state);
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(SAVE_KEY, raw);
      }
      this.mirrorSaveToIDB(raw);
    } catch (e) {
      console.warn('[StateManager] Save failed:', e);
    }
  }

  reset(): GameState {
    this.state = this.createDefaultState();
    this.save();
    this.eventBus?.emit('stateChanged');
    return this.state;
  }

  exportJSON(): string {
    return JSON.stringify(this.state, null, 2);
  }

  importJSON(str: string): GameState {
    const parsed = JSON.parse(str) as Partial<GameState>;
    this.loadFromParsed(parsed);
    this.save();
    this.eventBus?.emit('stateChanged');
    return this.state;
  }

  // --- Produits & Progression ---

  isProductImplanted(prodId: string): boolean {
    return !!this.state.implantedProducts[prodId];
  }

  getImplantedCount(): number {
    return Object.keys(this.state.implantedProducts).length;
  }

  getXPForNextLevel(lvl: number): number {
    return Math.round(320 + (lvl - 1) * 210 + Math.pow(lvl, 1.55) * 45);
  }

  addXP(amount: number): boolean {
    if (this.state.storeLevel >= DEFAULT_GAME_CONFIG.maxStoreLevel) return false;
    this.state.xp += amount;
    let leveledUp = false;
    while (
      this.state.storeLevel < DEFAULT_GAME_CONFIG.maxStoreLevel &&
      this.state.xp >= this.getXPForNextLevel(this.state.storeLevel)
    ) {
      this.state.xp -= this.getXPForNextLevel(this.state.storeLevel);
      this.state.storeLevel++;
      leveledUp = true;
    }
    return leveledUp;
  }

  // --- Améliorations & Chantiers Manu ---

  getUpgradeCost(upgDef: UpgradeConfig, currentLvl: number): number {
    const mult = upgDef.costMult || 1.42;
    return Math.round(upgDef.baseCost * Math.pow(mult, currentLvl - 1));
  }

  getManuDuration(upgDef: UpgradeConfig, targetLvl: number): number {
    const ordBonus = 1 - Math.min(0.35, ((this.state.upgrades.emp_ordinateur || 1) - 1) * 0.04);
    const raw = upgDef.baseTime * (1 + (targetLvl - 2) * 0.52);
    return Math.max(8, Math.round(raw * ordBonus));
  }

  // --- Économie : Salaires, Charges Mensuelles, Rentabilité & Impôts Annuels ---

  getEmployeeMonthlySalary(empDef: EmployeeConfig, empState: EmployeeState): number {
    const baseByRarity: Record<EmployeeRarity, number> = {
      COMMUN: 110,
      RARE: 155,
      EPIQUE: 220,
      LEGENDAIRE: 310
    };
    const base = baseByRarity[empDef.rarity] || 140;
    return Math.round(base + (empState.level - 1) * 4 + empState.stars * 25);
  }

  getMonthlyExpensesBreakdown(): MonthlyExpenses {
    const u = this.state.upgrades;

    // 1. Solde Fournisseurs fin de mois (15% différés — 85% réglés automatiquement au fil des ventes)
    const fournisseursTotal = Math.round(this.state.monthlyStats.cogs || 0);
    const fournisseursAuto = Math.round(this.state.monthlyStats.suppliersPaidAuto || 0);
    const fournisseursDejaPayes = Math.round(this.state.monthlyStats.suppliersPaidEarly || 0);
    const fournisseurs = Math.max(0, fournisseursTotal - fournisseursAuto - fournisseursDejaPayes);

    // 2. Électricité (réduite par la rénovation LED globale)
    const ledDiscount = 1 - Math.min(0.35, ((u.ren_eclairage_global || 1) - 1) * 0.08);
    const elecRaw = 140
      + ((u.frais_frigo || 1) - 1) * 18
      + ((u.frais_congelateur || 1) - 1) * 20
      + ((u.gen_clim || 1) - 1) * 15
      + ((u.ext_enseigne || 1) - 1) * 14
      + ((u.drv_equipement || 1) - 1) * 10
      + this.state.storeLevel * 8;
    const electricite = Math.round(elecRaw * ledDiscount);

    // 3. Gaz & Chauffage (réduit par isolation murs & portes automatiques)
    const gasDiscount = 1 - Math.min(0.35, ((u.gen_murs || 1) - 1) * 0.04 + ((u.gen_porte || 1) - 1) * 0.03);
    const gazRaw = 85
      + ((u.gen_chauffage || 1) - 1) * 18
      + ((u.trad_boulangerie_equipement || 1) - 1) * 14
      + this.state.storeLevel * 5;
    const gaz = Math.round(gazRaw * gasDiscount);

    // 4. Eau, Entretien & Déchets
    const eauEntretien = Math.round(
      65
      + ((u.ext_parking_clients || 1) - 1) * 8
      + ((u.trad_poissonnerie_vitrine || 1) - 1) * 10
      + ((u.emp_toilettes || 1) - 1) * 6
      + this.state.storeLevel * 4
    );

    // 5. Salaires & Charges Sociales Mensuelles
    let salaires = 0;
    EMPLOYEES.forEach(empDef => {
      const es = this.state.employees[empDef.id];
      if (es && es.owned) salaires += this.getEmployeeMonthlySalary(empDef, es);
    });

    // 6. Loyer, Assurance & Frais Généraux
    const loyerAssurance = Math.round(
      220
      + ((u.res_agrandissement || 1) - 1) * 26
      + ((u.drv_surface || 1) - 1) * 20
      + this.state.storeLevel * 12
    );

    const totalFixes = electricite + gaz + eauEntretien + salaires + loyerAssurance;
    const totalCharges = fournisseurs + totalFixes;

    return {
      fournisseurs,
      fournisseursTotal,
      fournisseursAuto,
      fournisseursDejaPayes,
      electricite,
      gaz,
      eauEntretien,
      salaires,
      loyerAssurance,
      totalFixes,
      totalCharges
    };
  }

  getProfitabilityStatus(): ProfitabilityStatus {
    const exp = this.getMonthlyExpensesBreakdown();
    const cashInMonth = Math.round(this.state.monthlyStats.cashIn || 0);
    const revMonth = Math.round(this.state.monthlyStats.revenue || 0);
    const grossMarginMonth = Math.round(this.state.monthlyStats.grossMargin || 0);
    const netMonth = Math.round(grossMarginMonth - exp.totalFixes);
    const marginRate = revMonth > 0 ? Math.round((netMonth / revMonth) * 100) : 0;
    const isProfitable = netMonth >= 0;
    const provisionNeeded = exp.totalCharges;
    const cashSafe = this.state.money >= provisionNeeded;

    return {
      isProfitable,
      cashSafe,
      netMonth,
      marginRate,
      provisionNeeded,
      cashInMonth,
      grossMarginMonth
    };
  }

  getAnnualChargesBreakdown(): AnnualCharges {
    const a = this.state.annualStats;
    const prof = this.getProfitabilityStatus();
    const projectedNetBeforeTax = Math.round(
      (a.netBeforeAnnualTax || 0) + (a.monthsCompleted < 12 ? prof.netMonth : 0)
    );

    const impotSocietes = projectedNetBeforeTax > 0 ? Math.round(projectedNetBeforeTax * 0.10) : 0;

    const rawCfe = Math.round(
      650 + this.state.storeLevel * 95 + ((this.state.upgrades.res_agrandissement || 1) - 1) * 110
    );
    const rawCotis = Math.round(
      450 + this.getOwnedEmployeeCount() * 75 + this.state.storeLevel * 50
    );

    const maxNonIs = projectedNetBeforeTax > 0 ? Math.round(projectedNetBeforeTax * 0.15) : 350;
    const rawNonIs = rawCfe + rawCotis;
    const scale = rawNonIs > maxNonIs && rawNonIs > 0 ? maxNonIs / rawNonIs : 1;
    const cfeTascom = Math.round(rawCfe * scale);
    const cotisationsEntreprise = Math.round(rawCotis * scale);

    const totalAnnuel = impotSocietes + cfeTascom + cotisationsEntreprise;
    return {
      year: this.state.year,
      monthsCompleted: a.monthsCompleted,
      annualRevenue: Math.round(
        (a.revenue || 0) + (a.monthsCompleted < 12 ? (this.state.monthlyStats.revenue || 0) : 0)
      ),
      projectedNetBeforeTax,
      impotSocietes,
      cfeTascom,
      cotisationsEntreprise,
      totalAnnuel,
      netAfterAnnualTax: projectedNetBeforeTax - totalAnnuel
    };
  }

  // --- Employés & Spécialisation ---

  getSpecializationInfo(empDef: EmployeeConfig, empState: EmployeeState): SpecializationInfo {
    if (!empState.assignedDept) {
      return { mult: 0, status: 'unassigned', label: 'Non affecté', badgeClass: 'badge-muted' };
    }
    if (empDef.specialty === 'direction' && empState.assignedDept === 'direction') {
      return { mult: 1.25, status: 'specialty', label: 'Spécialiste (+25%)', badgeClass: 'badge-green' };
    }
    if (empState.assignedDept === empDef.specialty) {
      return { mult: 1.25, status: 'specialty', label: 'Spécialité (+25%)', badgeClass: 'badge-green' };
    }
    const specDept = DEPARTMENTS.find(d => d.id === empDef.specialty);
    const polyvalenceMitigation = Math.min(0.20, (empState.level - 1) * 0.002 + empState.stars * 0.02);
    if (specDept && specDept.related && specDept.related.includes(empState.assignedDept)) {
      const m = Math.min(1.0, 0.85 + polyvalenceMitigation);
      const pct = Math.round((m - 1) * 100);
      return { mult: m, status: 'related', label: `Poste proche (${pct}%)`, badgeClass: 'badge-amber' };
    }
    const m = Math.min(0.95, 0.65 + polyvalenceMitigation);
    const pct = Math.round((m - 1) * 100);
    return { mult: m, status: 'offpost', label: `Hors poste (${pct}%)`, badgeClass: 'badge-red' };
  }

  getEmployeePower(empDef: EmployeeConfig, empState: EmployeeState): number {
    const equipSum = (empState.equipLevels || [1, 1, 1, 1]).reduce((a, b) => a + b, 0) - 4;
    return Math.round(
      empDef.basePower +
      (empState.level - 1) * (empDef.basePower * 0.045) +
      empState.stars * empDef.powerPerStar +
      equipSum * 38
    );
  }

  getTeamTotalPower(): number {
    let sum = 0;
    EMPLOYEES.forEach(e => {
      const es = this.state.employees[e.id];
      if (es && es.owned) sum += this.getEmployeePower(e, es);
    });
    return sum;
  }

  getEmployeeComputedStats(empDef: EmployeeConfig, empState: EmployeeState): EmployeeComputedStats {
    const lvlScale = 1 + (empState.level - 1) * 0.04;
    const eq = empState.equipLevels || [1, 1, 1, 1];
    const stars = empState.stars;
    const spec = this.getSpecializationInfo(empDef, empState);
    const skillTierIdx = Math.min(empDef.skill.tiers.length - 1, stars);
    const skillBonusPct = empDef.skill.tiers[skillTierIdx];

    return {
      vitesse: Math.round((empDef.stats.vitesse * lvlScale + stars * empDef.statGrowth.vitesse + (eq[0] - 1) * 5) * (spec.mult || 1)),
      qualite: Math.round((empDef.stats.qualite * lvlScale + stars * empDef.statGrowth.qualite + (eq[1] - 1) * 5) * (spec.mult || 1)),
      endurance: Math.round((empDef.stats.endurance * lvlScale + stars * empDef.statGrowth.endurance + (eq[2] - 1) * 20) * (spec.mult || 1)),
      efficacite: Math.round((empDef.stats.efficacite * lvlScale + stars * empDef.statGrowth.efficacite) * (spec.mult || 1)),
      satisfaction: Math.round((empDef.stats.satisfaction * lvlScale + stars * empDef.statGrowth.satisfaction + (eq[3] - 1) * 3) * (spec.mult || 1)),
      moral: Math.round(empDef.stats.moral * lvlScale + stars * empDef.statGrowth.moral),
      salesBonus: (empDef.bonusSales + stars * empDef.bonusSalesGrowth) * (spec.mult || 0),
      marginBonus: (empDef.bonusMargin + stars * empDef.bonusMarginGrowth) * (spec.mult || 0),
      skillBonusPct,
      spec
    };
  }

  getOwnedEmployeeCount(): number {
    return Object.values(this.state.employees).filter(e => e.owned).length;
  }

  getEmployeeLevelCap(empDef: EmployeeConfig, empState: EmployeeState): number {
    const r = RARITIES[empDef.rarity];
    return Math.min(r.maxLevel, 20 + empState.stars * 20);
  }

  getEmployeeLevelUpCost(empDef: EmployeeConfig, empState: EmployeeState): number {
    const r = RARITIES[empDef.rarity];
    return Math.round(95 * r.mult * Math.pow(1.16, empState.level - 1));
  }

  // --- Capacités Stock ---

  getReserveCapacity(): number {
    let cap = 2000;
    UPGRADES.forEach(u => {
      if (u.effect && u.effect.reserveCap) {
        cap += ((this.state.upgrades[u.id] || 1) - 1) * u.effect.reserveCap;
      }
    });
    return cap;
  }

  getDeptStockCapacity(deptId: string): number {
    let cap = 320;
    cap += ((this.state.upgrades.ren_rayonnage_global || 1) - 1) * 350;
    UPGRADES.forEach(u => {
      if (u.dept === deptId && u.effect && u.effect.stockCap) {
        cap += ((this.state.upgrades[u.id] || 1) - 1) * u.effect.stockCap;
      }
    });
    return cap;
  }

  // --- Responsables de secteur ---

  setSectorManager(deptId: string, empId: string | null): boolean {
    if (!this.state.sectorManagers) this.state.sectorManagers = {};
    if (!empId) {
      delete this.state.sectorManagers[deptId];
      this.save();
      this.eventBus?.emit('stateChanged');
      return true;
    }
    const es = this.state.employees[empId];
    if (!es || !es.owned) return false;
    Object.keys(this.state.sectorManagers).forEach(k => {
      if (this.state.sectorManagers[k] === empId) delete this.state.sectorManagers[k];
    });
    this.state.sectorManagers[deptId] = empId;
    es.assignedDept = deptId;
    this.save();
    this.eventBus?.emit('stateChanged');
    return true;
  }

  getSectorManager(deptId: string): string | null {
    if (!this.state.sectorManagers) return null;
    const empId = this.state.sectorManagers[deptId];
    if (!empId || !this.state.employees[empId] || !this.state.employees[empId].owned) return null;
    return empId;
  }

  isSectorManager(empId: string): string | null {
    if (!this.state.sectorManagers) return null;
    for (const deptId of Object.keys(this.state.sectorManagers)) {
      if (this.state.sectorManagers[deptId] === empId) return deptId;
    }
    return null;
  }

  getSectorManagerBonus(deptId: string): SectorManagerBonus {
    const empId = this.getSectorManager(deptId);
    if (!empId) return { mult: 1.0, pct: 0, empName: null, isSpec: false };
    const empDef = EMPLOYEES_BY_ID[empId];
    const es = this.state.employees[empId];
    if (!empDef || !es) return { mult: 1.0, pct: 0, empName: null, isSpec: false };
    const isSpec = empDef.specialty === deptId || empDef.specialty === 'direction';
    const starBonus = (es.stars || 0) * 0.04;
    const bonus = (isSpec ? 0.30 : 0.18) + starBonus;
    return { mult: 1 + bonus, pct: Math.round(bonus * 100), empName: empDef.name, isSpec };
  }

  // --- Métriques globales du magasin ---

  getStoreMetrics(): StoreMetrics {
    let customerFlow = 1.08;
    let attractiveness = 55;
    let satisfaction = 70;
    let morale = 75;
    let basketSize = 1.05;
    let checkoutSpeed = 1.08;
    let checkoutCap = 4;
    let driveSpeed = 1.1;
    let driveCap = 3;
    let driveValue = 1.05;
    let globalRestock = 1.1;
    let globalSalesMult = 1.0;
    let globalMarginBonus = 0;

    UPGRADES.forEach(u => {
      const lvl = (this.state.upgrades[u.id] || 1) - 1;
      if (lvl <= 0 || !u.effect) return;
      if (u.effect.customerFlow) customerFlow += lvl * u.effect.customerFlow;
      if (u.effect.attractiveness) attractiveness += lvl * u.effect.attractiveness;
      if (u.effect.satisfaction) satisfaction += lvl * u.effect.satisfaction;
      if (u.effect.morale) morale += lvl * u.effect.morale;
      if (u.effect.basketSize) basketSize += lvl * u.effect.basketSize;
      if (u.effect.checkoutSpeed) checkoutSpeed += lvl * u.effect.checkoutSpeed;
      if (u.effect.checkoutCap) checkoutCap += lvl * u.effect.checkoutCap;
      if (u.effect.driveSpeed) driveSpeed += lvl * u.effect.driveSpeed;
      if (u.effect.driveCap) driveCap += lvl * u.effect.driveCap;
      if (u.effect.driveValue) driveValue += lvl * u.effect.driveValue;
      if (u.effect.globalSalesMult) globalSalesMult += lvl * u.effect.globalSalesMult;
      if (u.dept === 'direction' && u.effect.restockSpeed) globalRestock += lvl * u.effect.restockSpeed;
    });

    const deptBonuses: Record<string, DeptBonus> = {};
    DEPARTMENTS.forEach(d => {
      deptBonuses[d.id] = {
        salesMult: 1.0,
        marginBonus: 0,
        restockSpeed: globalRestock,
        wasteRed: 0,
        staffCount: 0
      };
    });

    UPGRADES.forEach(u => {
      const lvl = (this.state.upgrades[u.id] || 1) - 1;
      if (lvl <= 0 || !u.effect || !deptBonuses[u.dept]) return;
      if (u.effect.salesMult) deptBonuses[u.dept].salesMult += lvl * u.effect.salesMult;
      if (u.effect.marginBonus) deptBonuses[u.dept].marginBonus += lvl * u.effect.marginBonus;
      if (u.effect.restockSpeed && u.dept !== 'direction') {
        deptBonuses[u.dept].restockSpeed += lvl * u.effect.restockSpeed;
      }
      if (u.effect.wasteRed) deptBonuses[u.dept].wasteRed += lvl * u.effect.wasteRed;
    });

    EMPLOYEES.forEach(empDef => {
      const es = this.state.employees[empDef.id];
      if (!es || !es.owned || !es.assignedDept) return;
      const stats = this.getEmployeeComputedStats(empDef, es);
      const d = es.assignedDept;
      if (deptBonuses[d]) deptBonuses[d].staffCount++;
      satisfaction += stats.satisfaction * 0.25;
      morale += stats.moral * 0.05;

      if (d === 'direction') {
        globalSalesMult += stats.salesBonus + stats.skillBonusPct / 400;
        globalMarginBonus += stats.marginBonus;
      } else if (d === 'caisses') {
        checkoutSpeed += stats.vitesse / 110 + stats.salesBonus;
      } else if (d === 'drive') {
        driveSpeed += stats.vitesse / 100 + stats.salesBonus;
        driveValue += stats.marginBonus;
      } else if (d === 'reserve') {
        globalRestock += stats.vitesse / 120;
      } else if (deptBonuses[d]) {
        deptBonuses[d].salesMult += stats.salesBonus + stats.skillBonusPct / 450;
        deptBonuses[d].marginBonus += stats.marginBonus;
        deptBonuses[d].restockSpeed += stats.vitesse / 95;
        deptBonuses[d].wasteRed += Math.min(0.45, stats.qualite / 300);
      }
    });

    // Application réelle des bonus des Responsables de secteur
    const dirMgr = this.getSectorManagerBonus('direction');
    if (dirMgr.pct > 0) {
      globalSalesMult *= 1 + (dirMgr.mult - 1) * 0.5;
      globalMarginBonus += (dirMgr.mult - 1) * 0.15;
    }
    const caisseMgr = this.getSectorManagerBonus('caisses');
    if (caisseMgr.pct > 0) checkoutSpeed *= caisseMgr.mult;
    const driveMgr = this.getSectorManagerBonus('drive');
    if (driveMgr.pct > 0) {
      driveSpeed *= driveMgr.mult;
      driveValue += (driveMgr.mult - 1) * 0.25;
    }
    Object.keys(deptBonuses).forEach(deptId => {
      if (deptId === 'direction' || deptId === 'caisses' || deptId === 'drive') return;
      const mb = this.getSectorManagerBonus(deptId);
      if (mb.pct > 0) {
        deptBonuses[deptId].salesMult *= mb.mult;
        deptBonuses[deptId].restockSpeed *= 1 + (mb.mult - 1) * 0.5;
      }
    });

    const moraleMult = 0.88 + Math.min(0.35, (morale - 50) / 230);
    return {
      customerFlow: customerFlow * moraleMult,
      attractiveness: Math.min(999, Math.round(attractiveness)),
      satisfaction: Math.min(100, Math.round(satisfaction)),
      morale: Math.min(100, Math.round(morale)),
      basketSize,
      checkoutSpeed: checkoutSpeed * moraleMult,
      checkoutCap,
      driveSpeed: driveSpeed * moraleMult,
      driveCap,
      driveValue,
      globalRestock: globalRestock * moraleMult,
      globalSalesMult,
      globalMarginBonus,
      deptBonuses
    };
  }
}
