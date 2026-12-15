import { describe, it, expect, beforeEach } from 'vitest';
import {
  DEPARTMENTS,
  EMPLOYEES,
  PRODUCTS,
  UPGRADES,
  CUSTOM_LAYOUT,
  SPRITE_KEYS
} from '../src/game/config';
import { EventBus, StateManager, SAVE_KEY } from '../src/game/engine';

describe('Données & Configuration SuperMarket U v26', () => {
  it('contient exactement 16 rayons, 21 employés, 1 200 produits et 73 sprites', () => {
    expect(DEPARTMENTS.length).toBe(16);
    expect(EMPLOYEES.length).toBe(21);
    expect(PRODUCTS.length).toBe(1200);
    expect(SPRITE_KEYS.length).toBe(73);
    expect(CUSTOM_LAYOUT.version).toBe(26);
    expect(CUSTOM_LAYOUT.objects.length).toBe(65);
  });

  it('calcule des prix d achat inférieurs aux prix de vente sur les 1 200 produits', () => {
    for (const p of PRODUCTS) {
      expect(p.sellPrice).toBeGreaterThan(0);
      expect(p.buyPrice).toBeGreaterThan(0);
      expect(p.buyPrice).toBeLessThan(p.sellPrice);
    }
  });
});

describe('StateManager — Économie, XP, Responsables & Migration', () => {
  let bus: EventBus;
  let sm: StateManager;

  beforeEach(() => {
    localStorage.clear();
    bus = new EventBus();
    sm = new StateManager(bus);
  });

  it('initialise un état cohérent avec trésorerie de départ, 7 employés et produits starter', () => {
    const s = sm.get();
    expect(s.money).toBe(6000);
    expect(s.storeLevel).toBe(1);
    expect(s.timeMin).toBe(180);
    expect(sm.getOwnedEmployeeCount()).toBe(7);
    expect(sm.getImplantedCount()).toBeGreaterThan(0);
    expect(Object.keys(s.upgrades).length).toBe(UPGRADES.length);
  });

  it('fait monter le niveau magasin correctement avec addXP', () => {
    const req1 = sm.getXPForNextLevel(1);
    const leveled = sm.addXP(req1 + 50);
    expect(leveled).toBe(true);
    expect(sm.get().storeLevel).toBe(2);
    expect(sm.get().xp).toBe(50);
  });

  it('plafonne les charges annuelles non-IS à 15 % du bénéfice positif (total <= 25 %)', () => {
    const s = sm.get();
    s.annualStats.netBeforeAnnualTax = 50000;
    s.annualStats.monthsCompleted = 12;
    const ch = sm.getAnnualChargesBreakdown();
    expect(ch.impotSocietes).toBe(5000);
    expect(ch.cfeTascom + ch.cotisationsEntreprise).toBeLessThanOrEqual(7500);
    expect(ch.totalAnnuel).toBeLessThanOrEqual(12500);
    expect(ch.netAfterAnnualTax).toBeGreaterThan(37000);
  });

  it('applique les bonus des responsables de secteur dans getStoreMetrics', () => {
    const mgrBonus = sm.getSectorManagerBonus('epicerie');
    expect(mgrBonus.empName).toBe('Isabelle');
    expect(mgrBonus.isSpec).toBe(true);
    expect(mgrBonus.pct).toBeGreaterThanOrEqual(30);

    const metrics = sm.getStoreMetrics();
    expect(metrics.deptBonuses.epicerie.salesMult).toBeGreaterThan(1.3);
  });

  it('migre automatiquement une ancienne sauvegarde v7 avec m_ricoteau vers m_ricateau', () => {
    const legacySave = {
      money: 12345,
      storeLevel: 4,
      employees: {
        m_ricoteau: { owned: true, level: 9, stars: 2, fragments: 4, assignedDept: 'direction', equipLevels: [2, 2, 1, 1] }
      },
      sectorManagers: {
        direction: 'm_ricoteau'
      }
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(legacySave));

    const loaded = sm.load();
    expect(loaded.money).toBe(12345);
    expect(loaded.storeLevel).toBe(4);
    expect(loaded.employees.m_ricateau.level).toBe(9);
    expect(loaded.employees.m_ricateau.stars).toBe(2);
    expect(loaded.sectorManagers.direction).toBe('m_ricateau');
  });
});
