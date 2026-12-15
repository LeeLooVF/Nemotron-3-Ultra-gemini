// ============================================================================
// PRODUITS SCREEN — Onglet 3 : 1 200 Produits virtualisés à 60 FPS
// ============================================================================

import type { ProductConfig, ProductFilterStatus } from '../../types';
import { DEPARTMENTS, DEPARTMENTS_BY_ID, PRODUCTS } from '../../config';
import type { SimulationEngine, StateManager } from '../../engine';
import { VirtualList } from '../components/VirtualList';
import { showToast } from '../components/Toast';
import { triggerHaptic } from '../haptics';

export class ProduitsScreen {
  private stateManager: StateManager;
  private simEngine: SimulationEngine;
  private onUpdateHUD: () => void;

  private activeDept = 'all';
  private activeStatus: ProductFilterStatus = 'all';
  private searchQuery = '';
  private searchTimer: number | null = null;
  private virtualList: VirtualList<ProductConfig> | null = null;
  private rootEl: HTMLElement | null = null;

  constructor(
    stateManager: StateManager,
    simEngine: SimulationEngine,
    onUpdateHUD: () => void
  ) {
    this.stateManager = stateManager;
    this.simEngine = simEngine;
    this.onUpdateHUD = onUpdateHUD;
  }

  mount(bodyEl: HTMLElement): void {
    this.destroy();
    this.rootEl = bodyEl;
    bodyEl.classList.add('fs-body-virtual');

    const depts = [
      { id: 'all', name: `Tous (${PRODUCTS.length})`, short: `Tous (${PRODUCTS.length})`, icon: '🛒' },
      ...DEPARTMENTS.filter(d => d.type === 'aisle' || d.type === 'trad')
    ];

    bodyEl.innerHTML = `
      <div class="prod-screen-wrap">
        <div class="prod-controls-fixed">
          <div class="item-card" style="flex-direction:column;align-items:stretch;margin-bottom:8px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <div class="item-name" id="prodStoreSummary"></div>
              <span class="badge badge-amber" id="prodXpBadge"></span>
            </div>
            <div class="progress-track"><div class="progress-fill" id="prodXpFill"></div></div>
          </div>

          <input type="search" class="search-input" id="prodSearchInput"
                 placeholder="🔍 Rechercher un produit (nom ou numéro)..."
                 value="${this.searchQuery.replaceAll('"', '&quot;')}" />

          <div class="cat-strip" id="prodStatusStrip" style="margin-bottom:4px;"></div>

          <div class="cat-strip" id="prodDeptStrip" style="margin-bottom:6px;">
            ${depts.map(d => `<button class="cat-pill ${this.activeDept === d.id ? 'active' : ''}" data-pdept="${d.id}">${d.icon} ${d.short || d.name}</button>`).join('')}
          </div>

          <div style="font-size:11px;color:#cbd5e1;margin-bottom:6px;" id="prodCountLabel"></div>
        </div>

        <div class="virtual-list-host" id="prodVirtualHost"></div>
      </div>
    `;

    const host = bodyEl.querySelector<HTMLElement>('#prodVirtualHost');
    if (host) {
      this.virtualList = new VirtualList<ProductConfig>(host, {
        itemHeight: 86,
        overscan: 6,
        getKey: p => p.id,
        emptyHtml: '<div class="item-card"><div class="item-desc">Aucun article trouvé pour ce filtre.</div></div>',
        renderItem: product => this.createProductCard(product)
      });
    }

    // Recherche débouncée (ne recrée jamais l'input -> le clavier mobile reste fluide)
    const searchInp = bodyEl.querySelector<HTMLInputElement>('#prodSearchInput');
    if (searchInp) {
      searchInp.addEventListener('input', () => {
        this.searchQuery = searchInp.value;
        if (this.searchTimer !== null) window.clearTimeout(this.searchTimer);
        this.searchTimer = window.setTimeout(() => {
          this.searchTimer = null;
          this.applyFilters(true);
        }, 150);
      });
    }

    bodyEl.querySelectorAll<HTMLButtonElement>('[data-pdept]').forEach(btn => {
      btn.onclick = () => {
        triggerHaptic('light');
        this.activeDept = btn.dataset.pdept || 'all';
        bodyEl.querySelectorAll<HTMLButtonElement>('[data-pdept]').forEach(b =>
          b.classList.toggle('active', b === btn)
        );
        this.applyFilters(true);
      };
    });

    this.updateHeaderAndStatuses();
    this.applyFilters(true);
  }

  private updateHeaderAndStatuses(): void {
    if (!this.rootEl) return;
    const state = this.stateManager.get();
    const nextXp = this.stateManager.getXPForNextLevel(state.storeLevel);
    const implantedTotal = this.stateManager.getImplantedCount();
    const unlockedTotal = PRODUCTS.filter(p => p.unlockLvl <= state.storeLevel).length;

    const summaryEl = this.rootEl.querySelector<HTMLElement>('#prodStoreSummary');
    if (summaryEl) {
      summaryEl.textContent = `⭐ Magasin Niv. ${state.storeLevel}/50 • ${implantedTotal} / ${PRODUCTS.length} implantés`;
    }
    const xpBadge = this.rootEl.querySelector<HTMLElement>('#prodXpBadge');
    if (xpBadge) {
      xpBadge.textContent = `XP ${Math.round(state.xp)}/${nextXp}`;
    }
    const xpFill = this.rootEl.querySelector<HTMLElement>('#prodXpFill');
    if (xpFill) {
      xpFill.style.width = `${Math.min(100, (state.xp / nextXp) * 100)}%`;
    }

    const fsTitle = document.getElementById('fsTitle');
    if (fsTitle) {
      fsTitle.textContent = `📦 Produits (${implantedTotal}/${PRODUCTS.length})`;
    }

    const statuses: { id: ProductFilterStatus; label: string }[] = [
      { id: 'all', label: `Tous (${PRODUCTS.length})` },
      { id: 'implanted', label: `En rayon (${implantedTotal})` },
      { id: 'unlocked', label: `Débloqués (${Math.max(0, unlockedTotal - implantedTotal)})` },
      { id: 'locked', label: `Verrouillés (${PRODUCTS.length - unlockedTotal})` }
    ];

    const strip = this.rootEl.querySelector<HTMLElement>('#prodStatusStrip');
    if (strip) {
      strip.innerHTML = statuses
        .map(s => `<button class="cat-pill ${this.activeStatus === s.id ? 'active' : ''}" data-pstat="${s.id}">${s.label}</button>`)
        .join('');
      strip.querySelectorAll<HTMLButtonElement>('[data-pstat]').forEach(btn => {
        btn.onclick = () => {
          triggerHaptic('light');
          this.activeStatus = (btn.dataset.pstat as ProductFilterStatus) || 'all';
          this.updateHeaderAndStatuses();
          this.applyFilters(true);
        };
      });
    }
  }

  private getFilteredProducts(): ProductConfig[] {
    const state = this.stateManager.get();
    const q = this.searchQuery.trim().toLowerCase();

    const filtered = PRODUCTS.filter(p => {
      if (this.activeDept !== 'all' && p.dept !== this.activeDept) return false;
      const isImp = !!state.implantedProducts[p.id];
      const isLocked = state.storeLevel < p.unlockLvl;
      if (this.activeStatus === 'implanted' && !isImp) return false;
      if (this.activeStatus === 'unlocked' && (isLocked || isImp)) return false;
      if (this.activeStatus === 'locked' && !isLocked) return false;
      if (q && !p.name.toLowerCase().includes(q) && !String(p.num).includes(q)) return false;
      return true;
    });

    filtered.sort((a, b) => {
      const aImp = state.implantedProducts[a.id] ? 0 : state.storeLevel >= a.unlockLvl ? 1 : 2;
      const bImp = state.implantedProducts[b.id] ? 0 : state.storeLevel >= b.unlockLvl ? 1 : 2;
      if (aImp !== bImp) return aImp - bImp;
      if (a.unlockLvl !== b.unlockLvl) return a.unlockLvl - b.unlockLvl;
      return a.num - b.num;
    });

    return filtered;
  }

  private applyFilters(resetScroll: boolean): void {
    const filtered = this.getFilteredProducts();
    const countEl = this.rootEl?.querySelector<HTMLElement>('#prodCountLabel');
    if (countEl) {
      countEl.innerHTML = `Catalogue virtualisé : <b>${filtered.length}</b> article(s) — défilement fluide 60 FPS`;
    }
    this.virtualList?.setItems(filtered, resetScroll);
  }

  private createProductCard(p: ProductConfig): HTMLElement {
    const state = this.stateManager.get();
    const implanted = !!state.implantedProducts[p.id];
    const locked = state.storeLevel < p.unlockLvl;
    const margin = p.sellPrice - p.buyPrice;
    const dept = DEPARTMENTS_BY_ID[p.dept];

    const card = document.createElement('div');
    card.className = 'item-card';
    if (locked) card.style.opacity = '0.65';

    card.innerHTML = `
      <div class="prod-item-thumb">
        <img src="assets/items/p_${p.num}.webp" alt="${p.name}" loading="lazy" decoding="async" />
        <span class="prod-emoji-fb" style="display:none;">${p.icon}</span>
      </div>
      <div class="item-info">
        <div class="item-name">
          <span style="color:#94a3b8;font-size:11px;">#${p.num}</span> ${p.name}
          <span class="badge ${implanted ? 'badge-green' : locked ? 'badge-muted' : 'badge-amber'}">${implanted ? 'En rayon' : `Niv. ${p.unlockLvl}`}</span>
        </div>
        <div class="item-meta">
          <span>${dept ? dept.short : p.dept}</span>
          <span>• Vente: ${p.sellPrice.toFixed(2)} €</span>
          <span style="color:#4ade80">• Marge ${p.marginPct}% (+${margin.toFixed(2)} €)</span>
        </div>
      </div>
      <button class="btn-game ${locked ? 'muted' : implanted ? 'blue' : 'green'}">
        ${locked ? `🔒 Niv.${p.unlockLvl}` : implanted ? 'Retirer' : p.implantCost > 0 ? `Implanter\n${p.implantCost} €` : 'Implanter'}
      </button>
    `;

    const img = card.querySelector<HTMLImageElement>('img');
    const fb = card.querySelector<HTMLElement>('.prod-emoji-fb');
    if (img && fb) {
      img.onerror = () => {
        img.style.display = 'none';
        fb.style.display = 'inline';
      };
    }

    const btn = card.querySelector<HTMLButtonElement>('button');
    if (btn) {
      btn.onclick = () => {
        triggerHaptic('medium');
        const res = this.simEngine.toggleProduct(p.id);
        if (!res.ok && res.msg) showToast('⚠️', res.msg);
        this.updateHeaderAndStatuses();
        this.applyFilters(false);
        this.onUpdateHUD();
      };
    }

    return card;
  }

  updateStatsOnly(): void {
    this.updateHeaderAndStatuses();
  }

  destroy(): void {
    if (this.searchTimer !== null) {
      window.clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    this.virtualList?.destroy();
    this.virtualList = null;
    this.rootEl?.classList.remove('fs-body-virtual');
    this.rootEl = null;
  }
}
