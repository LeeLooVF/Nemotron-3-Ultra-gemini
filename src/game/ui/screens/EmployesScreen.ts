// ============================================================================
// EMPLOYES SCREEN & SHEET MODALS — Vue d'ensemble, Responsables, Fiches RPG,
// Affectation de poste, Bilan Mensuel & Bilan Annuel
// ============================================================================

import type {
  AnnualSummary,
  EmployeeConfig,
  EmployeeRarity,
  MonthSummary
} from '../../types';
import {
  DEPARTMENTS,
  DEPARTMENTS_BY_ID,
  EMPLOYEES,
  EMPLOYEES_BY_ID,
  RARITIES,
  ROLE_EQUIPMENTS
} from '../../config';
import type { SimulationEngine, StateManager } from '../../engine';
import { showToast } from '../components/Toast';
import { triggerHaptic } from '../haptics';

const CUSTOM_PHOTOS_KEY = 'supermarket_u_custom_emp_photos_v1';

type EmpTab = 'stats' | 'skills' | 'equip';
type EquipSubMode = 'promo' | 'tools';

interface SkillNodeDef {
  pos: string;
  icon: string;
  lvl: number;
  name: string;
  desc: string;
  tiers: number[];
}

export class EmployesScreen {
  private stateManager: StateManager;
  private simEngine: SimulationEngine;
  private onClearNav: () => void;

  private overviewOpen = false;
  private empOpen = false;
  private overviewFilter = 'all';
  private activeEmpId = 'aurore_fl';
  private activeEmpTab: EmpTab = 'stats';
  private selectedSkillIdx = 0;
  private equipSubMode: EquipSubMode = 'promo';
  private touchStartX = 0;

  constructor(
    stateManager: StateManager,
    simEngine: SimulationEngine,
    onClearNav: () => void
  ) {
    this.stateManager = stateManager;
    this.simEngine = simEngine;
    this.onClearNav = onClearNav;
  }

  isEmployeeScreenOpen(): boolean {
    return this.empOpen;
  }

  isEmployeeOverviewOpen(): boolean {
    return this.overviewOpen;
  }

  // --- Portraits personnalisés ---

  private getCustomPhotos(): Record<string, string> {
    try {
      return JSON.parse(localStorage.getItem(CUSTOM_PHOTOS_KEY) || '{}') as Record<string, string>;
    } catch {
      return {};
    }
  }

  private saveCustomPhoto(empId: string, dataUrl: string): void {
    try {
      const map = this.getCustomPhotos();
      map[empId] = dataUrl;
      localStorage.setItem(CUSTOM_PHOTOS_KEY, JSON.stringify(map));
    } catch {
      showToast('⚠️', 'Image trop lourde pour le stockage local.');
    }
  }

  private hydratePortraitImg(imgEl: HTMLImageElement | null, empDef: EmployeeConfig): void {
    if (!imgEl || !empDef) return;
    const custom = this.getCustomPhotos()[empDef.id];
    imgEl.src = custom || `assets/employees/${empDef.id}_portrait.webp`;
    imgEl.classList.add('emp-isolated-portrait');
  }

  private preloadNeighbors(list: EmployeeConfig[], curIdx: number): void {
    [-1, 1, 2].forEach(offset => {
      const e = list[(curIdx + offset + list.length) % list.length];
      if (!e) return;
      const im = new Image();
      im.src = `assets/employees/${e.id}_portrait.webp`;
    });
  }

  private getOrderedEmployees(): EmployeeConfig[] {
    const list = [...EMPLOYEES];
    const auroreIdx = list.findIndex(e => e.id === 'aurore_fl');
    if (auroreIdx > 0) {
      const [au] = list.splice(auroreIdx, 1);
      list.unshift(au);
    }
    return list;
  }

  private buildRarityCrestSVG(rarityId: EmployeeRarity): string {
    const map: Record<EmployeeRarity, { c1: string; c2: string; c3: string; lbl: string }> = {
      LEGENDAIRE: { c1: '#fff3a1', c2: '#f59e0b', c3: '#9a3412', lbl: 'LÉGENDAIRE' },
      EPIQUE:     { c1: '#f0abfc', c2: '#9333ea', c3: '#4c1d95', lbl: 'ÉPIQUE' },
      RARE:       { c1: '#bae6fd', c2: '#0284c7', c3: '#1e3a8a', lbl: 'RARE' },
      COMMUN:     { c1: '#e2e8f0', c2: '#64748b', c3: '#1e293b', lbl: 'COMMUN' }
    };
    const r = map[rarityId] || map.RARE;
    return `
      <div class="rarity-gem">
        <svg viewBox="0 0 80 80" width="70" height="70">
          <defs><linearGradient id="rg_${rarityId}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${r.c1}"/><stop offset="50%" stop-color="${r.c2}"/><stop offset="100%" stop-color="${r.c3}"/></linearGradient></defs>
          <polygon points="40,4 52,16 68,14 66,30 76,40 66,50 68,66 52,64 40,76 28,64 12,66 14,50 4,40 14,30 12,14 28,16" fill="url(#rg_${rarityId})" stroke="#fef08a" stroke-width="2.5"/>
          <polygon points="40,14 62,40 40,66 18,40" fill="${r.c2}" stroke="#fff8db" stroke-width="2"/>
        </svg>
        <span class="rarity-gem-label">${r.lbl}</span>
      </div>
    `;
  }

  private buildHaloSVG(rarityId: EmployeeRarity): string {
    const stroke =
      rarityId === 'LEGENDAIRE'
        ? '#f5c25b'
        : rarityId === 'EPIQUE'
          ? '#d8b4fe'
          : rarityId === 'RARE'
            ? '#7dd3fc'
            : '#cbd5e1';
    return `
      <svg class="emp-halo-svg" viewBox="0 0 320 320">
        <defs><radialGradient id="haloBg" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#fff8d6" stop-opacity="0.9"/><stop offset="72%" stop-color="${stroke}" stop-opacity="0.22"/><stop offset="100%" stop-color="${stroke}" stop-opacity="0"/></radialGradient></defs>
        <circle cx="160" cy="160" r="152" fill="url(#haloBg)"/>
        <circle cx="160" cy="160" r="142" fill="none" stroke="${stroke}" stroke-width="3.5" opacity="0.88"/>
        <circle cx="160" cy="160" r="126" fill="none" stroke="${stroke}" stroke-width="2" stroke-dasharray="12 6" opacity="0.8"/>
        <circle cx="160" cy="160" r="110" fill="none" stroke="#fff7d6" stroke-width="1.5" opacity="0.7"/>
        <polygon points="160,12 174,38 146,38" fill="${stroke}" opacity="0.85"/>
        <polygon points="160,308 174,282 146,282" fill="${stroke}" opacity="0.85"/>
        <polygon points="12,160 38,146 38,174" fill="${stroke}" opacity="0.85"/>
        <polygon points="308,160 282,146 282,174" fill="${stroke}" opacity="0.85"/>
      </svg>
    `;
  }

  private getSpecialtyBg(spec: string): string {
    if (spec === 'boulangerie') return 'bg_boulangerie';
    if (spec === 'boucherie' || spec === 'charcuterie') return 'bg_boucherie';
    if (spec === 'fruits_legumes') return 'bg_fl';
    if (spec === 'frais' || spec === 'fromagerie' || spec === 'poissonnerie') return 'bg_frais';
    if (spec === 'direction' || spec === 'caisses' || spec === 'drive') return 'bg_direction';
    return 'bg_epicerie';
  }

  // ==================== VUE D'ENSEMBLE DES EMPLOYÉS ====================

  openEmployeeOverview(): void {
    this.empOpen = false;
    document.getElementById('empFullScreen')?.classList.remove('open');
    this.overviewOpen = true;
    document.getElementById('empOverviewScreen')?.classList.add('open');
    this.renderEmployeeOverview();
  }

  closeEmployeeOverview(): void {
    this.overviewOpen = false;
    this.empOpen = false;
    document.getElementById('empOverviewScreen')?.classList.remove('open');
    document.getElementById('empFullScreen')?.classList.remove('open');
    this.onClearNav();
  }

  renderEmployeeOverview(): void {
    if (!this.overviewOpen) return;
    const el = document.getElementById('empOverviewScreen');
    if (!el) return;

    const state = this.stateManager.get();
    const all = this.getOrderedEmployees();
    const ownedCount = this.stateManager.getOwnedEmployeeCount();
    const teamPower = this.stateManager.getTeamTotalPower();
    const exp = this.stateManager.getMonthlyExpensesBreakdown();

    const filters = [
      { id: 'all', label: `Tous (${all.length})` },
      { id: 'owned', label: `Recrutés (${ownedCount})` },
      { id: 'available', label: 'À embaucher' },
      { id: 'LEGENDAIRE', label: 'Légendaire' },
      { id: 'EPIQUE', label: 'Épique' },
      { id: 'RARE', label: 'Rare' },
      { id: 'locked', label: 'Verrouillés' },
      { id: 'managers', label: '👑 Responsables' }
    ];

    const filtered = all.filter(e => {
      const es = state.employees[e.id];
      if (!es) return false;
      if (this.overviewFilter === 'owned') return es.owned;
      if (this.overviewFilter === 'available') return !es.owned && state.storeLevel >= e.unlockLevel;
      if (this.overviewFilter === 'locked') return !es.owned && state.storeLevel < e.unlockLevel;
      if (['LEGENDAIRE', 'EPIQUE', 'RARE'].includes(this.overviewFilter)) return e.rarity === this.overviewFilter;
      return true;
    });

    const bodyHtml = this.overviewFilter === 'managers'
      ? this.buildManagersPanelHtml(all)
      : `<div class="emp-ov-grid">
          ${filtered.map(e => {
            const es = state.employees[e.id];
            const rar = RARITIES[e.rarity];
            const dept = DEPARTMENTS_BY_ID[e.specialty] || { short: e.specialty, icon: '⭐' };
            const assigned = es.assignedDept ? DEPARTMENTS_BY_ID[es.assignedDept] : undefined;
            const spec = this.stateManager.getSpecializationInfo(e, es);
            const power = this.stateManager.getEmployeePower(e, es);
            const locked = !es.owned && state.storeLevel < e.unlockLevel;
            const salary = this.stateManager.getEmployeeMonthlySalary(e, es);
            return `
              <div class="emp-ov-card ${locked ? 'locked' : ''}" style="border-color:${rar.color}" data-open-emp="${e.id}">
                <div class="emp-ov-card-media">
                  <img class="ov-card-img" data-emp-target="${e.id}" alt="${e.name}" loading="lazy" decoding="async" />
                  <span class="emp-ov-rarity-tag" style="background:${rar.bg}">${rar.label}</span>
                  <span class="emp-ov-lvl-tag">${es.owned ? `Niv.${es.level}` : `Niv.${e.unlockLevel}`}</span>
                </div>
                <div class="emp-ov-card-info">
                  <div class="emp-ov-name">${e.name}</div>
                  <div class="emp-ov-dept">${dept.icon} ${dept.short}${assigned && assigned.id !== e.specialty ? ` → ${assigned.icon}` : ''}</div>
                  <div class="emp-ov-foot">
                    <span>✊ ${power.toLocaleString('fr-FR')}</span>
                    <span>${es.stars}⭐</span>
                  </div>
                  <div style="margin-top:2px;display:flex;justify-content:space-between;align-items:center;gap:4px;">
                    ${es.owned
                      ? `<span class="badge ${spec.badgeClass}">${spec.label}</span><span style="font-size:9px;color:#fca5a5;font-weight:800;">${salary}€/m</span>`
                      : locked
                        ? `<span class="badge badge-muted">🔒 Mag. Niv.${e.unlockLevel}</span>`
                        : `<span class="badge badge-green">Embaucher ${rar.recruitCost.toLocaleString('fr-FR')} €</span>`}
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>`;

    el.innerHTML = `
      <div class="emp-ov-header">
        <button class="emp-back-ribbon" id="btnOvBackStore" title="Retour au magasin 3D">↩</button>
        <div class="emp-title-block">
          <div class="emp-hero-name" style="font-size:18px;">Équipe du Magasin</div>
          <div class="emp-title-ornament">
            <span class="emp-orn-line"></span>
            <span class="emp-u-badge">U</span>
            <span style="font-size:11px;font-weight:900;color:#5c3a14;">Vue d'ensemble</span>
            <span class="emp-orn-line"></span>
          </div>
        </div>
        <div class="fs-money-chip">🪙 ${Math.round(state.money).toLocaleString('fr-FR')} €</div>
      </div>

      <div class="emp-ov-stats">
        <div class="emp-ov-statbox">
          <div class="emp-ov-statlbl">Effectif</div>
          <div class="emp-ov-statval">👷 ${ownedCount} / ${all.length}</div>
        </div>
        <div class="emp-ov-statbox">
          <div class="emp-ov-statlbl">Puissance Équipe</div>
          <div class="emp-ov-statval">✊ ${teamPower.toLocaleString('fr-FR')}</div>
        </div>
        <div class="emp-ov-statbox">
          <div class="emp-ov-statlbl">Salaires / Mois</div>
          <div class="emp-ov-statval" style="color:#fca5a5;">-${exp.salaires.toLocaleString('fr-FR')} €</div>
        </div>
      </div>

      <div class="emp-ov-filters">
        ${filters.map(f => `<button class="emp-ov-pill ${this.overviewFilter === f.id ? 'active' : ''}" data-ovf="${f.id}">${f.label}</button>`).join('')}
      </div>

      <div class="emp-ov-body">${bodyHtml}</div>
    `;

    el.querySelectorAll<HTMLImageElement>('img.ov-card-img').forEach(img => {
      const empId = img.dataset.empTarget;
      const empDef = empId ? EMPLOYEES_BY_ID[empId] : undefined;
      if (empDef) this.hydratePortraitImg(img, empDef);
    });

    const btnBack = el.querySelector<HTMLButtonElement>('#btnOvBackStore');
    if (btnBack) btnBack.onclick = () => this.closeEmployeeOverview();

    el.querySelectorAll<HTMLSelectElement>('[data-mgr-sector]').forEach(sel => {
      sel.onchange = () => {
        const secId = sel.dataset.mgrSector;
        if (!secId) return;
        triggerHaptic('light');
        this.stateManager.setSectorManager(secId, sel.value || null);
        this.renderEmployeeOverview();
      };
    });

    el.querySelectorAll<HTMLButtonElement>('[data-ovf]').forEach(btn => {
      btn.onclick = () => {
        triggerHaptic('light');
        this.overviewFilter = btn.dataset.ovf || 'all';
        this.renderEmployeeOverview();
      };
    });

    el.querySelectorAll<HTMLElement>('[data-open-emp]').forEach(card => {
      card.onclick = () => {
        const id = card.dataset.openEmp;
        if (id) {
          triggerHaptic('light');
          this.openEmployeeScreen(id);
        }
      };
    });
  }

  private buildManagersPanelHtml(all: EmployeeConfig[]): string {
    const state = this.stateManager.get();
    const ownedEmps = all.filter(e => state.employees[e.id] && state.employees[e.id].owned);
    const sectors = [
      { id: 'direction', name: 'Direction & Magasin', icon: '🏛️' },
      { id: 'fruits_legumes', name: 'Fruits & Légumes', icon: '🍎' },
      { id: 'boucherie', name: 'Boucherie', icon: '🥩' },
      { id: 'boulangerie', name: 'Boulangerie', icon: '🥖' },
      { id: 'frais', name: 'Frais & Crèmerie', icon: '🥛' },
      { id: 'fromagerie', name: 'Fromagerie', icon: '🧀' },
      { id: 'epicerie', name: 'Épicerie', icon: '🛒' },
      { id: 'liquide', name: 'Liquides & Vins', icon: '🍷' },
      { id: 'hygiene', name: 'Hygiène & Beauté', icon: '🧴' },
      { id: 'bazar', name: 'Bazar & Ménage', icon: '🏠' },
      { id: 'caisses', name: 'Caisses & Accueil', icon: '💳' },
      { id: 'drive', name: 'Zone Drive', icon: '🚗' }
    ];

    return `<div class="mgr-intro">👑 Désigne un <b>Responsable par secteur</b> parmi tes employés embauchés : <b>+30 %</b> de performance si c'est sa spécialité (+18 % sinon) + couronne sur la carte !</div>
    <div class="mgr-grid">${sectors
      .map(sec => {
        const curId = this.stateManager.getSectorManager(sec.id);
        const bonus = this.stateManager.getSectorManagerBonus(sec.id);
        const opts =
          `<option value="">— Aucun responsable —</option>` +
          ownedEmps
            .map(e => {
              const star = e.specialty === sec.id ? ' ⭐ (Spécialité)' : '';
              return `<option value="${e.id}" ${curId === e.id ? 'selected' : ''}>${e.name}${star}</option>`;
            })
            .join('');
        return `<div class="mgr-card ${curId ? 'has-mgr' : ''}">
          <div class="mgr-head"><span>${sec.icon} <b>${sec.name}</b></span><span class="mgr-bonus">${curId ? `+${bonus.pct}%` : '—'}</span></div>
          <select class="mgr-select" data-mgr-sector="${sec.id}">${opts}</select>
        </div>`;
      })
      .join('')}</div>`;
  }

  // ==================== VUE INDIVIDUELLE PLEIN ÉCRAN ====================

  openEmployeeScreen(empId?: string): void {
    if (empId) this.activeEmpId = empId;
    this.empOpen = true;
    this.activeEmpTab = 'stats';
    this.selectedSkillIdx = 0;
    this.equipSubMode = 'promo';
    document.getElementById('empFullScreen')?.classList.add('open');
    this.renderEmployeeScreen();
  }

  closeEmployeeScreen(returnToOverview: boolean): void {
    this.empOpen = false;
    document.getElementById('empFullScreen')?.classList.remove('open');
    if (returnToOverview && this.overviewOpen) {
      this.renderEmployeeOverview();
    } else if (!this.overviewOpen) {
      this.onClearNav();
    }
  }

  private cycleEmployee(dir: number): void {
    const list = this.getOrderedEmployees();
    const idx = list.findIndex(e => e.id === this.activeEmpId);
    const next = (idx + dir + list.length) % list.length;
    this.activeEmpId = list[next].id;
    this.selectedSkillIdx = 0;
    this.renderEmployeeScreen();
  }

  updateDynamicValues(): void {
    if (!this.empOpen) return;
    const state = this.stateManager.get();
    const empDef = EMPLOYEES_BY_ID[this.activeEmpId];
    const es = empDef ? state.employees[empDef.id] : undefined;
    if (!empDef || !es) return;

    const btnMain = document.getElementById('btnMainHeroAction');
    if (btnMain && this.activeEmpTab === 'stats') {
      const rarity = RARITIES[empDef.rarity];
      const lvlCap = this.stateManager.getEmployeeLevelCap(empDef, es);
      const lvlCost = this.stateManager.getEmployeeLevelUpCost(empDef, es);
      const canAct =
        (!es.owned && state.storeLevel >= empDef.unlockLevel && state.money >= rarity.recruitCost) ||
        (es.owned && es.level < lvlCap && state.money >= lvlCost);
      const dot = btnMain.querySelector('.red-dot');
      if (canAct && !dot) {
        const d = document.createElement('span');
        d.className = 'red-dot';
        btnMain.prepend(d);
      } else if (!canAct && dot) {
        dot.remove();
      }
    }
  }

  renderEmployeeScreen(): void {
    if (!this.empOpen) return;
    const screen = document.getElementById('empFullScreen');
    if (!screen) return;

    const state = this.stateManager.get();
    const list = this.getOrderedEmployees();
    const empIdx = Math.max(0, list.findIndex(e => e.id === this.activeEmpId));
    const empDef = list[empIdx];
    const es = state.employees[empDef.id];
    const rarity = RARITIES[empDef.rarity];
    const dept = DEPARTMENTS_BY_ID[empDef.specialty] || {
      name: empDef.specialty,
      short: empDef.specialty,
      icon: '⭐'
    };
    const assignedDept = es.assignedDept ? DEPARTMENTS_BY_ID[es.assignedDept] : undefined;

    const power = this.stateManager.getEmployeePower(empDef, es);
    const stats = this.stateManager.getEmployeeComputedStats(empDef, es);
    const lvlCap = this.stateManager.getEmployeeLevelCap(empDef, es);
    const lvlCost = this.stateManager.getEmployeeLevelUpCost(empDef, es);
    const fragReq = empDef.fragReq * (es.stars + 1);
    const fragBuyCost = Math.round(280 * rarity.mult);
    const rayonCap = Math.round(
      130 + es.level * 12 + es.stars * 45 + (empDef.rarity === 'LEGENDAIRE' ? 128 : empDef.rarity === 'EPIQUE' ? 60 : 0)
    );

    const skillNodes: SkillNodeDef[] = [
      { pos: 'top:13%;left:10%;', icon: dept.icon, lvl: es.stars + 1, name: `${empDef.skill.name} Niv. ${es.stars + 1}`, desc: empDef.skill.desc, tiers: empDef.skill.tiers },
      { pos: 'top:31%;left:4%;', icon: '🛒', lvl: Math.max(1, es.stars), name: `Gestion & Tri ${dept.short} Niv. ${Math.max(1, es.stars)}`, desc: `Accélère la mise en rayon ${dept.name} et réduit les ruptures lors des heures de pointe.`, tiers: [15, 25, 35, 45, 60] },
      { pos: 'top:47%;left:11%;', icon: '🧺', lvl: Math.max(1, es.stars), name: `Polyvalence Équipe Niv. ${Math.max(1, es.stars)}`, desc: `Augmente la capacité rayon et atténue la pénalité si l'employé aide un autre rayon.`, tiers: [10, 18, 26, 35, 45] },
      { pos: 'top:13%;right:9%;', icon: '🏅', lvl: Math.max(1, es.stars), name: `Qualité U Niv. ${Math.max(1, es.stars)}`, desc: `Préserve la fraîcheur et réduit fortement les pertes / DLC en fin de journée.`, tiers: [12, 20, 28, 36, 45] },
      { pos: 'top:45%;right:9%;', icon: '🏷️', lvl: Math.max(1, es.stars), name: `PROMO & Marges Niv. ${Math.max(1, es.stars)}`, desc: `Booste les têtes de gondole et augmente la marge nette du rayon ${dept.name}.`, tiers: [8, 14, 20, 28, 36] }
    ];

    const starsHtml = Array.from({ length: 5 }, (_, i) =>
      `<span class="star-icon ${i < es.stars ? 'lit' : ''}">✶</span>`
    ).join('');

    let centerOverlay = '';
    if (this.activeEmpTab === 'skills') {
      centerOverlay = `
        <div class="emp-skill-nodes">
          ${skillNodes.map((sn, i) => `
            <div class="skill-node ${this.selectedSkillIdx === i ? 'selected' : ''}" style="${sn.pos}" data-skill-idx="${i}">
              <div class="skill-box"><span class="skill-red-tag">⚔</span><span>${sn.icon}</span></div>
              <span class="skill-lvl-pill">Niv. ${sn.lvl}</span>
            </div>
          `).join('')}
        </div>
      `;
    } else if (this.activeEmpTab === 'equip') {
      if (this.equipSubMode === 'promo') {
        centerOverlay = `
          <div class="promo-side-panel">
            <div class="promo-panel-header">
              <span>Aperçu de la Promotion</span>
              <button id="btnToggleEquipSub" style="background:#3a1f0b;color:#fde68a;border:1px solid #fef08a;border-radius:7px;padding:2px 6px;font-size:10px;font-weight:900;cursor:pointer;">🛠️ Outils</button>
            </div>
            <div class="promo-panel-body">
              <div class="promo-sec-title">Gestion Rayon</div>
              <div class="promo-stat-line"><span class="promo-stat-lbl">Vitesse Service<br/><b class="promo-stat-val">${stats.vitesse}</b></span><span class="promo-stat-plus">+${empDef.statGrowth.vitesse}</span></div>
              <div class="promo-stat-line"><span class="promo-stat-lbl">Qualité Produit<br/><b class="promo-stat-val">${stats.qualite}</b></span><span class="promo-stat-plus">+${empDef.statGrowth.qualite}</span></div>
              <div class="promo-stat-line"><span class="promo-stat-lbl">Endurance<br/><b class="promo-stat-val">${stats.endurance}</b></span><span class="promo-stat-plus">+${empDef.statGrowth.endurance}</span></div>
              <div class="promo-stat-line"><span class="promo-stat-lbl">Efficacité Équipe<br/><b class="promo-stat-val">${stats.efficacite}</b></span><span class="promo-stat-plus">+${empDef.statGrowth.efficacite}</span></div>
              <div class="promo-stat-line"><span class="promo-stat-lbl">Satisfaction Client<br/><b class="promo-stat-val">${stats.satisfaction}</b></span><span class="promo-stat-plus">+${empDef.statGrowth.satisfaction}</span></div>
              <div class="promo-stat-line"><span class="promo-stat-lbl">Moral Équipe<br/><b class="promo-stat-val">${stats.moral}</b></span><span class="promo-stat-plus">+${empDef.statGrowth.moral}</span></div>
              <div class="promo-sec-title" style="margin-top:6px;">Bonus Magasin</div>
              <div class="promo-stat-line"><span class="promo-stat-lbl">Ventes ${dept.short}<br/><b class="promo-stat-val">+${((empDef.bonusSales + es.stars * empDef.bonusSalesGrowth) * 100).toFixed(2)}%</b></span><span class="promo-stat-plus">+${(empDef.bonusSalesGrowth * 100).toFixed(2)}%</span></div>
              <div class="promo-stat-line"><span class="promo-stat-lbl">Marge Rayon<br/><b class="promo-stat-val">+${((empDef.bonusMargin + es.stars * empDef.bonusMarginGrowth) * 100).toFixed(2)}%</b></span><span class="promo-stat-plus">+${(empDef.bonusMarginGrowth * 100).toFixed(2)}%</span></div>
            </div>
          </div>
        `;
      } else {
        const slots = ROLE_EQUIPMENTS[empDef.specialty] || ROLE_EQUIPMENTS.default;
        centerOverlay = `
          <div class="promo-side-panel">
            <div class="promo-panel-header">
              <span>Équipements Métier</span>
              <button id="btnToggleEquipSub" style="background:#3a1f0b;color:#fde68a;border:1px solid #fef08a;border-radius:7px;padding:2px 6px;font-size:10px;font-weight:900;cursor:pointer;">⭐ Promo</button>
            </div>
            <div class="promo-panel-body">
              ${slots.map((slot, idx) => {
                const lv = es.equipLevels[idx] || 1;
                const cost = Math.round(180 * Math.pow(1.45, lv - 1));
                return `
                  <div style="display:flex;align-items:center;justify-content:space-between;padding:5px 0;border-bottom:1px solid rgba(255,255,255,0.12);gap:4px;">
                    <div style="min-width:0;">
                      <div style="font-size:11px;font-weight:900;color:#fde68a;">${slot.icon} ${slot.name}</div>
                      <div style="font-size:10px;color:#e2d5c1;">Niv. ${lv}/10 • +${slot.stat}</div>
                    </div>
                    ${es.owned ? `<button class="btn-game ${lv >= 10 || state.money < cost ? 'muted' : ''}" style="min-width:56px;padding:5px 6px;font-size:10.5px;" data-equip-slot="${idx}">${lv >= 10 ? 'MAX' : `${cost} €`}</button>` : '<span class="badge badge-muted">🔒</span>'}
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `;
      }
    }

    let bottomArea = '';
    if (this.activeEmpTab === 'stats') {
      const canRecruit = !es.owned && state.storeLevel >= empDef.unlockLevel && state.money >= rarity.recruitCost;
      const canLvlUp = es.owned && es.level < lvlCap && state.money >= lvlCost;
      const btnLabel = !es.owned
        ? state.storeLevel >= empDef.unlockLevel ? 'Embaucher' : `Débloqué Niv. ${empDef.unlockLevel}`
        : es.level >= lvlCap ? 'Promouvoir ⭐' : 'Améliorer';
      const btnSub = !es.owned
        ? `🪙 ${rarity.recruitCost.toLocaleString('fr-FR')} €`
        : es.level >= lvlCap ? `Palier ${lvlCap} atteint` : `🪙 ${lvlCost.toLocaleString('fr-FR')} € • Niv.${es.level}/${lvlCap}`;

      bottomArea = `
        <div class="power-ribbon" id="btnPowerInfo">
          <span>✊</span><span>${power.toLocaleString('fr-FR')}</span><span class="power-info-diamond"><span>!</span></span>
        </div>
        <div class="stars-row">${starsHtml}<button class="blue-up-btn" id="btnQuickPromo" title="Promotion Étoiles">⬆</button></div>
        <div class="emp-summary-strip">
          <div class="emp-sum-cell" id="btnOpenAssign1">
            <div class="emp-sum-lbl">Équipe / Poste</div>
            <div class="emp-sum-val">${assignedDept ? assignedDept.icon : '💤'} ${es.owned ? '1' : '0'}</div>
            <div class="emp-sum-sub" style="color:${stats.spec.status === 'specialty' ? '#4ade80' : stats.spec.status === 'offpost' ? '#f87171' : '#fde047'}">${es.owned ? stats.spec.label.split(' ')[0] : 'Non recruté'}</div>
          </div>
          <div class="emp-sum-cell">
            <div class="emp-sum-lbl">Niveau</div>
            <div class="emp-sum-val">${es.level}</div>
            <div class="emp-sum-sub" style="color:#cbd5e1;">Max ${lvlCap}</div>
          </div>
          <div class="emp-sum-cell">
            <div class="emp-sum-lbl">Capacité Rayon</div>
            <div class="emp-sum-val">🗄️ ${rayonCap}</div>
            <div class="emp-sum-sub" style="color:#7dd3fc;">+${(stats.salesBonus * 100).toFixed(1)}% ventes</div>
          </div>
        </div>
        <div class="emp-action-row">
          <button class="gold-ornate-btn ${!es.owned && state.storeLevel < empDef.unlockLevel ? 'disabled' : ''}" id="btnMainHeroAction">
            ${canRecruit || canLvlUp ? '<span class="red-dot"></span>' : ''}
            <span>${btnLabel}</span>
            <span class="gold-ornate-sub">${btnSub}</span>
          </button>
          <button class="round-menu-btn" id="btnOpenAssign2" title="Affectation de poste & Photo">☰</button>
        </div>
      `;
    } else if (this.activeEmpTab === 'skills') {
      const sn = skillNodes[this.selectedSkillIdx] || skillNodes[0];
      const tiersHtml = sn.tiers
        .map((v, idx) =>
          idx === Math.min(sn.tiers.length - 1, es.stars) ? `<b style="color:#4ade80;">${v} %</b>` : `${v} %`
        )
        .join(' / ');
      bottomArea = `
        <div class="skill-desc-title">${sn.name}</div>
        <div class="skill-desc-box">
          <div>${sn.desc}</div>
          <div style="margin-top:8px;font-weight:900;color:#ffffff;">Aperçu d'Amélioration</div>
          <div style="margin-top:3px;">Bonus + : ${tiersHtml}</div>
        </div>
        <div class="skill-req-red">${es.stars < 5 ? `Pour améliorer : Promotion à ${es.stars + 1} Étoile(s)` : '<span style="color:#4ade80">Compétence au niveau maximum (5 Étoiles) !</span>'}</div>
      `;
    } else {
      const canPromote = es.owned && es.stars < 5 && es.fragments >= fragReq;
      const pct = es.stars >= 5 ? 100 : Math.min(100, (es.fragments / fragReq) * 100);
      bottomArea = `
        <div class="power-ribbon" id="btnPowerInfo">
          <span>✊</span><span>${power.toLocaleString('fr-FR')} <b style="color:#84cc16;">+${empDef.powerPerStar}</b></span><span class="power-info-diamond"><span>!</span></span>
        </div>
        <div style="margin-top:6px;font-size:14px;font-weight:900;color:#fff8eb;text-shadow:0 1px 3px #000;">${es.stars} Étoile(s) (Échelon ${es.stars})</div>
        <div class="stars-row" style="margin-top:4px;">${starsHtml}</div>
        <div class="frag-bar-row">
          <div class="frag-thumb" style="width:38px;height:38px;border-radius:10px;border:2px solid #fbbf24;flex-shrink:0;background:#1e293b;">
            <img id="empFragImg" data-emp-target="${empDef.id}" alt="" style="width:100%;height:100%;object-fit:cover;"/>
          </div>
          <div class="frag-bar-track">
            <div class="frag-bar-fill" style="width:${pct}%"></div>
            <span class="frag-bar-txt">${es.stars >= 5 ? 'MAX' : `${es.fragments} / ${fragReq}`}</span>
          </div>
          <button class="blue-up-btn" id="btnBuyFragPlus" style="margin:0;font-size:20px;" title="Acheter 1 pièce (${fragBuyCost} €)">+</button>
        </div>
        <div class="emp-action-row" style="justify-content:space-between;padding:0 10px;">
          <button class="purple-exchange-btn" id="btnExchangePurple">
            <span style="font-size:28px;filter:drop-shadow(0 2px 4px rgba(168,85,247,0.8));">🧩</span>
            <span>Échanger (${fragBuyCost} €)</span>
          </button>
          <button class="gold-ornate-btn ${canPromote ? '' : 'disabled'}" id="btnPromoteGold" style="min-width:175px;">
            ${canPromote ? '<span class="red-dot"></span>' : ''}
            <span>${!es.owned ? 'Non recruté' : es.stars >= 5 ? '5 ⭐ MAX' : 'Promouvoir'}</span>
          </button>
          <div style="width:42px;"></div>
        </div>
      `;
    }

    screen.innerHTML = `
      <div class="emp-lower-gradient"></div>
      <div class="emp-top-bar">
        <button class="emp-back-ribbon" id="btnEmpBack" title="Retour à la vue d'ensemble">↩</button>
        <div class="emp-title-block">
          <div class="emp-hero-name">${empDef.name} - ${dept.name}</div>
          <div class="emp-title-ornament">
            <span class="emp-orn-line"></span><span style="font-size:18px;">${dept.icon}</span><span class="emp-u-badge">U</span><span class="emp-orn-line"></span>
          </div>
        </div>
        <button class="emp-book-btn" id="btnEmpRoster" title="Vue d'ensemble de l'équipe (${list.length} employés)">📖</button>
      </div>

      <div class="emp-rarity-crest">
        ${this.buildRarityCrestSVG(empDef.rarity)}
        <div style="margin-top:2px;font-size:10px;font-weight:900;background:rgba(40,25,12,0.75);color:#fef08a;padding:1px 7px;border-radius:8px;">${empIdx + 1} / ${list.length}</div>
      </div>

      <div class="emp-stage emp-stage-themed" id="empSwipeZone" style="background-image:url('assets/backgrounds/${this.getSpecialtyBg(empDef.specialty)}.webp');">
        <div class="emp-visual-layer ${this.activeEmpTab === 'equip' ? 'shift-left' : ''}">
          ${this.buildHaloSVG(empDef.rarity)}
          <div class="emp-portrait-wrap">
            <img id="empMainPortrait" data-emp-target="${empDef.id}" alt="${empDef.name}"/>
          </div>
        </div>
        <button class="emp-nav-arrow left" id="btnEmpPrev">❮</button>
        <button class="emp-nav-arrow right" id="btnEmpNext">❯</button>
        ${centerOverlay}
        <div class="emp-bottom-area">${bottomArea}</div>
      </div>

      <div class="emp-rpg-bottom-tabs">
        <button class="emp-rpg-tab ${this.activeEmpTab === 'stats' ? 'active' : ''}" data-etab="stats">Stats</button>
        <button class="emp-rpg-tab ${this.activeEmpTab === 'skills' ? 'active' : ''}" data-etab="skills">Compétences</button>
        <button class="emp-rpg-tab ${this.activeEmpTab === 'equip' ? 'active' : ''}" data-etab="equip">Équipement</button>
      </div>
    `;

    this.hydratePortraitImg(screen.querySelector<HTMLImageElement>('#empMainPortrait'), empDef);
    const fragImg = screen.querySelector<HTMLImageElement>('#empFragImg');
    if (fragImg) this.hydratePortraitImg(fragImg, empDef);
    this.preloadNeighbors(list, empIdx);

    const btnBack = screen.querySelector<HTMLButtonElement>('#btnEmpBack');
    if (btnBack) btnBack.onclick = () => this.closeEmployeeScreen(true);

    const btnRoster = screen.querySelector<HTMLButtonElement>('#btnEmpRoster');
    if (btnRoster) btnRoster.onclick = () => this.openEmployeeOverview();

    const btnPrev = screen.querySelector<HTMLButtonElement>('#btnEmpPrev');
    if (btnPrev) btnPrev.onclick = () => { triggerHaptic('light'); this.cycleEmployee(-1); };

    const btnNext = screen.querySelector<HTMLButtonElement>('#btnEmpNext');
    if (btnNext) btnNext.onclick = () => { triggerHaptic('light'); this.cycleEmployee(1); };

    screen.querySelectorAll<HTMLButtonElement>('[data-etab]').forEach(b => {
      b.onclick = () => {
        triggerHaptic('light');
        this.activeEmpTab = (b.dataset.etab as EmpTab) || 'stats';
        this.renderEmployeeScreen();
      };
    });

    const swipeEl = screen.querySelector<HTMLElement>('#empSwipeZone');
    if (swipeEl) {
      swipeEl.ontouchstart = e => {
        this.touchStartX = e.touches[0].clientX;
      };
      swipeEl.ontouchend = e => {
        const dx = e.changedTouches[0].clientX - this.touchStartX;
        if (Math.abs(dx) > 55) this.cycleEmployee(dx > 0 ? -1 : 1);
      };
    }

    screen.querySelectorAll<HTMLElement>('[data-skill-idx]').forEach(node => {
      node.onclick = () => {
        this.selectedSkillIdx = Number(node.dataset.skillIdx || 0);
        this.renderEmployeeScreen();
      };
    });

    const btnToggleSub = screen.querySelector<HTMLButtonElement>('#btnToggleEquipSub');
    if (btnToggleSub) {
      btnToggleSub.onclick = () => {
        this.equipSubMode = this.equipSubMode === 'promo' ? 'tools' : 'promo';
        this.renderEmployeeScreen();
      };
    }

    screen.querySelectorAll<HTMLButtonElement>('[data-equip-slot]').forEach(btn => {
      btn.onclick = () => {
        triggerHaptic('medium');
        const res = this.simEngine.upgradeEmployeeEquipment(empDef.id, Number(btn.dataset.equipSlot || 0));
        if (!res.ok && res.msg) showToast('⚠️', res.msg);
        this.renderEmployeeScreen();
      };
    });

    const btnQP = screen.querySelector<HTMLButtonElement>('#btnQuickPromo');
    if (btnQP) {
      btnQP.onclick = () => {
        this.activeEmpTab = 'equip';
        this.equipSubMode = 'promo';
        this.renderEmployeeScreen();
      };
    }

    const openAssign = () => this.openAssignmentSheet(empDef.id);
    ['#btnOpenAssign1', '#btnOpenAssign2', '#btnPowerInfo'].forEach(sel => {
      const elBtn = screen.querySelector<HTMLElement>(sel);
      if (elBtn) elBtn.onclick = openAssign;
    });

    const btnMain = screen.querySelector<HTMLButtonElement>('#btnMainHeroAction');
    if (btnMain) {
      btnMain.onclick = () => {
        triggerHaptic('medium');
        if (!es.owned) {
          const res = this.simEngine.recruitEmployee(empDef.id);
          if (!res.ok && res.msg) showToast('⚠️', res.msg);
        } else if (es.level >= lvlCap) {
          this.activeEmpTab = 'equip';
          this.equipSubMode = 'promo';
        } else {
          const res = this.simEngine.levelUpEmployee(empDef.id);
          if (!res.ok && res.msg) showToast('⚠️', res.msg);
        }
        this.renderEmployeeScreen();
      };
    }

    const doBuyFrag = () => {
      triggerHaptic('light');
      const res = this.simEngine.exchangeFragments(empDef.id);
      if (!res.ok && res.msg) showToast('⚠️', res.msg);
      else showToast('🧩', `+1 pièce pour ${empDef.name} !`);
      this.renderEmployeeScreen();
    };
    const bFragPlus = screen.querySelector<HTMLButtonElement>('#btnBuyFragPlus');
    const bExch = screen.querySelector<HTMLButtonElement>('#btnExchangePurple');
    if (bFragPlus) bFragPlus.onclick = doBuyFrag;
    if (bExch) bExch.onclick = doBuyFrag;

    const bProm = screen.querySelector<HTMLButtonElement>('#btnPromoteGold');
    if (bProm) {
      bProm.onclick = () => {
        triggerHaptic('success');
        const res = this.simEngine.promoteEmployee(empDef.id);
        if (!res.ok && res.msg) showToast('⚠️', res.msg);
        this.renderEmployeeScreen();
      };
    }
  }

  // ==================== MODALES SECONDAIRES ====================

  openAssignmentSheet(empId: string): void {
    const state = this.stateManager.get();
    const empDef = EMPLOYEES_BY_ID[empId];
    const es = state.employees[empId];
    if (!empDef || !es) return;

    const stats = this.stateManager.getEmployeeComputedStats(empDef, es);
    const dept = DEPARTMENTS_BY_ID[empDef.specialty] || { name: empDef.specialty, icon: '⭐' };
    const salary = this.stateManager.getEmployeeMonthlySalary(empDef, es);

    const opts = DEPARTMENTS.map(
      d => `<option value="${d.id}" ${es.assignedDept === d.id ? 'selected' : ''}>${d.icon} ${d.name}${d.id === empDef.specialty ? ' ★ SPÉCIALITÉ (+25%)' : ''}</option>`
    ).join('');

    const el = document.getElementById('sheetModalContent');
    if (!el) return;
    el.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <div style="font-size:15.5px;font-weight:900;color:#fde047;">📍 Poste & Spécialisation — ${empDef.name}</div>
        <button class="btn-game blue" style="min-width:auto;padding:5px 10px;" id="btnCloseSheet">✕</button>
      </div>
      <div style="margin-top:8px;font-size:12px;color:#e2e8f0;line-height:1.4;">
        Spécialité : <b>${dept.icon} ${dept.name}</b> • Salaire mensuel : <b style="color:#fca5a5;">${salary} €/mois</b>.<br/>
        • Sur sa spécialité : <b style="color:#4ade80;">+25 % bonus rendement</b>.<br/>
        • Hors spécialité : <b style="color:#f87171;">-15 % à -35 %</b> (atténué par la polyvalence).
      </div>
      <div style="margin-top:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;">
          <span style="font-size:12px;font-weight:800;">Poste actuel :</span>
          <span class="badge ${stats.spec.badgeClass}">${stats.spec.label}</span>
        </div>
        ${es.owned
          ? `<select class="game-select" id="sheetAssignSel"><option value="">-- En repos / Non affecté --</option>${opts}</select>`
          : `<div class="badge badge-muted">Embauchez ${empDef.name} pour l'affecter à un rayon.</div>`}
      </div>
      <div class="kpi-grid" style="margin-top:10px;">
        <div class="kpi-box"><div class="kpi-lbl">Vitesse Service</div><div class="kpi-num">${stats.vitesse}</div></div>
        <div class="kpi-box"><div class="kpi-lbl">Qualité Produit</div><div class="kpi-num">${stats.qualite}</div></div>
        <div class="kpi-box"><div class="kpi-lbl">Bonus Ventes</div><div class="kpi-num">+${(stats.salesBonus * 100).toFixed(1)}%</div></div>
        <div class="kpi-box"><div class="kpi-lbl">Bonus Marge</div><div class="kpi-num">+${(stats.marginBonus * 100).toFixed(1)}%</div></div>
      </div>
      <button class="btn-game blue" style="width:100%;margin-top:6px;" id="btnPickCustomPhoto">📷 Importer une photo personnalisée</button>
    `;

    document.getElementById('sheetModalBackdrop')?.classList.add('open');
    const btnClose = el.querySelector<HTMLButtonElement>('#btnCloseSheet');
    if (btnClose) btnClose.onclick = () => this.closeSheetModal();

    const sel = el.querySelector<HTMLSelectElement>('#sheetAssignSel');
    if (sel) {
      sel.onchange = () => {
        this.simEngine.assignEmployee(empId, sel.value || null);
        this.openAssignmentSheet(empId);
        this.renderEmployeeScreen();
      };
    }

    const btnPhoto = el.querySelector<HTMLButtonElement>('#btnPickCustomPhoto');
    if (btnPhoto) {
      btnPhoto.onclick = () => {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = 'image/*';
        inp.onchange = () => {
          const file = inp.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = ev => {
            if (typeof ev.target?.result === 'string') {
              this.saveCustomPhoto(empId, ev.target.result);
              showToast('📷', `Portrait mis à jour pour ${empDef.name} !`);
              this.closeSheetModal();
              this.renderEmployeeScreen();
            }
          };
          reader.readAsDataURL(file);
        };
        inp.click();
      };
    }
  }

  openMonthlyReport(summary: MonthSummary): void {
    const exp = summary.expenses || this.stateManager.getMonthlyExpensesBreakdown();
    const avgBasket = summary.checkouts > 0 ? summary.revenue / summary.checkouts : 0;
    let bestDept = 'Aucun';
    let bestVal = 0;
    Object.entries(summary.byDept || {}).forEach(([k, v]) => {
      if (v > bestVal) {
        bestVal = v;
        const d = DEPARTMENTS_BY_ID[k];
        bestDept = d ? `${d.icon} ${d.name}` : k;
      }
    });
    const net = Math.round(summary.netResult ?? summary.revenue - exp.totalCharges);

    const el = document.getElementById('sheetModalContent');
    if (!el) return;
    el.innerHTML = `
      <div style="text-align:center;margin-bottom:6px;">
        <div style="font-size:11px;font-weight:800;color:#7dd3fc;text-transform:uppercase;">Compte-rendu & Prélèvement Fin de Mois ${summary.isPreview ? '(Aperçu)' : ''}</div>
        <div style="font-size:19px;font-weight:900;color:#fde047;">📊 Bilan Mois ${summary.month} — An ${summary.year || 1}</div>
      </div>
      <div class="sheet-scroll">
        <div class="kpi-grid">
          <div class="kpi-box"><div class="kpi-lbl">📈 Chiffre d'Affaires</div><div class="kpi-num">${Math.round(summary.revenue).toLocaleString('fr-FR')} €</div></div>
          <div class="kpi-box"><div class="kpi-lbl">🛒 Articles vendus</div><div class="kpi-num">${summary.itemsSold.toLocaleString('fr-FR')}</div></div>
          <div class="kpi-box"><div class="kpi-lbl">💳 Passages caisse</div><div class="kpi-num">${summary.checkouts.toLocaleString('fr-FR')}</div></div>
          <div class="kpi-box"><div class="kpi-lbl">🧺 Panier moyen</div><div class="kpi-num">${avgBasket.toFixed(2)} €</div></div>
          <div class="kpi-box"><div class="kpi-lbl">🚚 Livraisons Drive</div><div class="kpi-num">${summary.driveDeliveries.toLocaleString('fr-FR')}</div></div>
          <div class="kpi-box"><div class="kpi-lbl">🏆 Meilleur rayon</div><div class="kpi-num" style="font-size:13px;">${bestDept}</div></div>
        </div>

        <div style="font-size:12.5px;font-weight:900;color:#fca5a5;margin-top:6px;">🧾 Charges & Factures Fin de Mois</div>
        <div class="ledger-list">
          <div class="ledger-row"><span>📦 Solde Fournisseurs (15% différés)</span><b class="neg-money">-${exp.fournisseurs.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row"><span>⚡ Facture Électricité (Frigos, LED, Clim)</span><b class="neg-money">-${exp.electricite.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row"><span>🔥 Facture Gaz & Chauffage (Fours, Magasin)</span><b class="neg-money">-${exp.gaz.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row"><span>💧 Eau, Entretien & Déchets</span><b class="neg-money">-${exp.eauEntretien.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row"><span>👥 Salaires & Charges Sociales</span><b class="neg-money">-${exp.salaires.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row"><span>🏢 Loyer, Assurance & Frais généraux</span><b class="neg-money">-${exp.loyerAssurance.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row total"><span>TOTAL CHARGES PRÉLEVÉES</span><b class="neg-money">-${exp.totalCharges.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row ${net >= 0 ? 'net-pos' : 'total'}">
            <span>💰 RÉSULTAT NET DU MOIS</span>
            <b style="color:${net >= 0 ? '#4ade80' : '#f87171'}">${net >= 0 ? '+' : ''}${net.toLocaleString('fr-FR')} €</b>
          </div>
        </div>
        ${summary.overdraft ? `<div style="margin-top:8px;padding:7px;border-radius:10px;background:rgba(153,27,27,0.5);border:1px solid #f87171;font-size:11.5px;font-weight:800;">⚠️ Trésorerie en découvert bancaire après prélèvement des factures ! Pensez à garder une réserve avant chaque fin de mois.</div>` : ''}
      </div>
      <button class="btn-game" style="width:100%;padding:11px;font-size:14px;margin-top:10px;" id="btnCloseSheet">Valider et continuer</button>
    `;
    document.getElementById('sheetModalBackdrop')?.classList.add('open');
    const btnClose = el.querySelector<HTMLButtonElement>('#btnCloseSheet');
    if (btnClose) btnClose.onclick = () => this.closeSheetModal();
  }

  openAnnualReport(report: AnnualSummary): void {
    const ch = report.charges || this.stateManager.getAnnualChargesBreakdown();
    const el = document.getElementById('sheetModalContent');
    if (!el) return;
    el.innerHTML = `
      <div style="text-align:center;margin-bottom:6px;">
        <div style="font-size:11px;font-weight:800;color:#fde047;text-transform:uppercase;">Clôture Comptable Annuelle ${report.isPreview ? '(Estimation en cours)' : ''}</div>
        <div style="font-size:19px;font-weight:900;color:#ffffff;">🏛️ Charges d'Entreprise — Année ${report.year}</div>
      </div>
      <div class="sheet-scroll">
        <div class="kpi-grid">
          <div class="kpi-box"><div class="kpi-lbl">📈 CA Annuel (${ch.monthsCompleted}/12 mois)</div><div class="kpi-num">${ch.annualRevenue.toLocaleString('fr-FR')} €</div></div>
          <div class="kpi-box"><div class="kpi-lbl">💼 Résultat avant impôts</div><div class="kpi-num" style="color:${ch.projectedNetBeforeTax >= 0 ? '#4ade80' : '#f87171'}">${ch.projectedNetBeforeTax.toLocaleString('fr-FR')} €</div></div>
        </div>

        <div style="font-size:12.5px;font-weight:900;color:#fca5a5;margin-top:6px;">🏛️ Prélèvement Annuel des Charges d'Entreprise</div>
        <div class="ledger-list">
          <div class="ledger-row"><span>🏛️ Impôt sur les Sociétés (IS PME 10%)</span><b class="neg-money">-${ch.impotSocietes.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row"><span>🏪 CFE & TASCOM (Taxes commerciales)</span><b class="neg-money">-${ch.cfeTascom.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row"><span>📑 Cotisations patronales & Bilan annuel</span><b class="neg-money">-${ch.cotisationsEntreprise.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row total"><span>TOTAL CHARGES ANNUELLES</span><b class="neg-money">-${ch.totalAnnuel.toLocaleString('fr-FR')} €</b></div>
          <div class="ledger-row ${ch.netAfterAnnualTax >= 0 ? 'net-pos' : 'total'}">
            <span>🏆 BÉNÉFICE NET ANNUEL FINAL</span>
            <b style="color:${ch.netAfterAnnualTax >= 0 ? '#4ade80' : '#f87171'}">${ch.netAfterAnnualTax >= 0 ? '+' : ''}${ch.netAfterAnnualTax.toLocaleString('fr-FR')} €</b>
          </div>
        </div>
      </div>
      <button class="btn-game" style="width:100%;padding:11px;font-size:14px;margin-top:10px;" id="btnCloseSheet">Fermer le bilan annuel</button>
    `;
    document.getElementById('sheetModalBackdrop')?.classList.add('open');
    const btnClose = el.querySelector<HTMLButtonElement>('#btnCloseSheet');
    if (btnClose) btnClose.onclick = () => this.closeSheetModal();
  }

  closeSheetModal(): void {
    document.getElementById('sheetModalBackdrop')?.classList.remove('open');
  }
}
