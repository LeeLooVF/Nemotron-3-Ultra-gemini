import { describe, it, expect, beforeEach } from 'vitest';
import { PRODUCTS } from '../src/game/config';
import { EventBus, SimulationEngine, StateManager } from '../src/game/engine';

describe('SimulationEngine — Horloge, Manu, Employés & Produits', () => {
  let bus: EventBus;
  let sm: StateManager;
  let sim: SimulationEngine;

  beforeEach(() => {
    localStorage.clear();
    bus = new EventBus();
    sm = new StateManager(bus);
    sim = new SimulationEngine(sm, bus);
  });

  it('identifie correctement les phases PREP, OPEN et CLOSED et formate les heures', () => {
    expect(sim.getPhase(180)).toBe('PREP');
    expect(sim.getPhase(510)).toBe('OPEN');
    expect(sim.getPhase(1200)).toBe('CLOSED');
    expect(sim.formatTime(180)).toBe('03:00');
    expect(sim.formatTime(510)).toBe('08:30');
    expect(sim.formatTime(1199)).toBe('19:59');
  });

  it('gère un chantier Manu de bout en bout (lancement + fin de travaux)', () => {
    const state = sm.get();
    state.money = 10000;
    const res = sim.startUpgrade('gen_paniers');
    expect(res.ok).toBe(true);
    expect(state.manuQueue.length).toBe(1);

    // Avancer jusqu'à la fin du chantier
    for (let i = 0; i < 200 && state.manuQueue.length > 0; i++) {
      sim.step(0.25);
    }
    expect(state.manuQueue.length).toBe(0);
    expect(state.upgrades.gen_paniers).toBe(2);
  });

  it('bloque les grandes rénovations si le niveau magasin est insuffisant', () => {
    const state = sm.get();
    state.money = 100000;
    state.storeLevel = 2;
    const res = sim.startUpgrade('ren_eclairage_global');
    expect(res.ok).toBe(false);
  });

  it('gère les commandes camion quai, le recrutement et la promotion employé', () => {
    const state = sm.get();
    state.money = 25000;
    state.storeLevel = 15;
    state.reserveStock = 100;

    const delRes = sim.orderReserveDelivery(500, 150);
    expect(delRes.ok).toBe(true);
    expect(state.pendingDeliveries.length).toBe(1);

    // Recrutement d'un employé non possédé au départ (Pierre Boucherie)
    const recRes = sim.recruitEmployee('pierre_boucherie');
    expect(recRes.ok).toBe(true);
    expect(state.employees.pierre_boucherie.owned).toBe(true);

    // Montée de niveau + promotion 1 étoile
    const lvlRes = sim.levelUpEmployee('pierre_boucherie');
    expect(lvlRes.ok).toBe(true);
    expect(state.employees.pierre_boucherie.level).toBe(2);

    state.employees.pierre_boucherie.fragments = 10;
    const promRes = sim.promoteEmployee('pierre_boucherie');
    expect(promRes.ok).toBe(true);
    expect(state.employees.pierre_boucherie.stars).toBe(1);
  });

  it('permet d implanter puis retirer un produit débloqué', () => {
    const state = sm.get();
    state.money = 5000;
    state.storeLevel = 5;

    const candidate = PRODUCTS.find(p => !p.starter && p.unlockLvl <= state.storeLevel);
    expect(candidate).toBeDefined();
    if (!candidate) return;

    const r1 = sim.toggleProduct(candidate.id);
    expect(r1.ok).toBe(true);
    expect(!!state.implantedProducts[candidate.id]).toBe(true);

    const r2 = sim.toggleProduct(candidate.id);
    expect(r2.ok).toBe(true);
    expect(!!state.implantedProducts[candidate.id]).toBe(false);
  });
});
