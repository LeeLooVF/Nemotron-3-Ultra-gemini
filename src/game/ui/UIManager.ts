// ============================================================================
// UI MANAGER — Orchestration HUD, Barre 5 Onglets, Contrôles & Écrans
// ============================================================================

import type { CameraTarget, SpeedMult, TabId, ZoneClickInfo } from '../types';
import { PRODUCTS } from '../config';
import type { EventBus, SimulationEngine, StateManager } from '../engine';
import type { IsoRenderer } from '../rendering';
import { showToast } from './components/Toast';
import { triggerHaptic } from './haptics';
import { AmeliorationScreen } from './screens/AmeliorationScreen';
import { ProduitsScreen } from './screens/ProduitsScreen';
import { DriveStockScreen } from './screens/DriveStockScreen';
import { PerformanceScreen } from './screens/PerformanceScreen';
import { EmployesScreen } from './screens/EmployesScreen';

const SPEEDS: readonly SpeedMult[] = [1, 2, 5, 10];

export class UIManager {
  private stateManager: StateManager;
  private simEngine: SimulationEngine;
  private eventBus: EventBus;
  private renderer: IsoRenderer;

  private activeTab: TabId | null = null;
  private ameliorationScreen: AmeliorationScreen;
  private produitsScreen: ProduitsScreen;
  private driveStockScreen: DriveStockScreen;
  private performanceScreen: PerformanceScreen;
  private employesScreen: EmployesScreen;

  private unsubscribers: (() => void)[] = [];

  constructor(
    stateManager: StateManager,
    simEngine: SimulationEngine,
    eventBus: EventBus,
    renderer: IsoRenderer
  ) {
    this.stateManager = stateManager;
    this.simEngine = simEngine;
    this.eventBus = eventBus;
    this.renderer = renderer;

    const onUpdateHUD = () => this.updateHUD();
    this.ameliorationScreen = new AmeliorationScreen(stateManager, simEngine, onUpdateHUD);
    this.produitsScreen = new ProduitsScreen(stateManager, simEngine, onUpdateHUD);
    this.driveStockScreen = new DriveStockScreen(stateManager, simEngine, onUpdateHUD);
    this.performanceScreen = new PerformanceScreen(stateManager, simEngine, onUpdateHUD);
    this.employesScreen = new EmployesScreen(stateManager, simEngine, () => this.clearActiveNav());

    this.bindDOM();
    this.bindEvents();
    this.updateHUD();
  }

  handleZoneClick(zone: ZoneClickInfo): void {
    this.ameliorationScreen.setCategory(zone.cat);
    this.openTab('amelioration');
    showToast('📍', `Zone ouverte : ${zone.name}`);
  }

  updateHUD(): void {
    const state = this.stateManager.get();
    const phase = this.simEngine.getPhase(state.timeMin);
    const timeStr = this.simEngine.formatTime(state.timeMin);
    const remSec = this.simEngine.getRemainingRealSeconds(state.timeMin);
    const remMin = Math.floor(remSec / 60);
    const remS = remSec % 60;

    const hours = (state.timeMin / 60) % 12;
    const mins = state.timeMin % 60;
    const handH = document.getElementById('handH');
    const handM = document.getElementById('handM');
    if (handH) handH.style.transform = `rotate(${hours * 30}deg)`;
    if (handM) handM.style.transform = `rotate(${mins * 6}deg)`;

    const hudTime = document.getElementById('hudTime');
    if (hudTime) hudTime.textContent = timeStr;

    const pb = document.getElementById('hudPhase');
    if (pb) {
      pb.textContent = phase === 'PREP' ? 'PRÉPARATION' : 'OUVERT';
      pb.className = 'phase-badge' + (phase === 'OPEN' ? ' open' : '');
    }

    const hudTimer = document.getElementById('hudTimer');
    if (hudTimer) {
      hudTimer.textContent = `⏱ ${remMin}:${String(remS).padStart(2, '0')} • J${state.day} M${state.month}`;
    }

    const empCnt = String(this.stateManager.getOwnedEmployeeCount());
    const hudEmpCount = document.getElementById('hudEmpCount');
    if (hudEmpCount) hudEmpCount.textContent = empCnt;
    const bEmp = document.getElementById('badgeEmployes');
    if (bEmp) bEmp.textContent = empCnt;

    const moneyRounded = Math.round(state.money);
    const moneyStr = `${moneyRounded.toLocaleString('fr-FR')} €`;
    const moneyEl = document.getElementById('hudMoney');
    if (moneyEl) {
      moneyEl.textContent = moneyStr;
      moneyEl.classList.toggle('neg-money', moneyRounded < 0);
    }

    const dailyGain = document.getElementById('hudDailyGain');
    if (dailyGain) {
      dailyGain.textContent = `+${Math.round(state.dailyStats.profit).toLocaleString('fr-FR')} € marge`;
    }

    const fsMoney = document.getElementById('fsMoney');
    if (fsMoney) {
      fsMoney.textContent = `🪙 ${moneyStr}`;
      fsMoney.classList.toggle('neg-money', moneyRounded < 0);
    }

    const manuChip = document.getElementById('hudManuChip');
    if (manuChip) {
      if (state.manuQueue.length > 0) {
        const j = state.manuQueue[0];
        manuChip.style.display = 'flex';
        manuChip.textContent = `🔨 Manu: ${j.name.slice(0, 15)}… (${Math.ceil(j.remainingTime)}s)`;
      } else {
        manuChip.style.display = 'none';
      }
    }

    const btnSpeed = document.getElementById('btnSpeed');
    if (btnSpeed) btnSpeed.textContent = `${state.speedMult}x`;
    const btnPause = document.getElementById('btnPause');
    if (btnPause) btnPause.textContent = state.paused ? '▶️' : '⏸️';
    document.getElementById('btnLight')?.classList.toggle('active', !!state.ui.overlayLighting);
    document.getElementById('btnThermal')?.classList.toggle('active', !!state.ui.overlayThermal);

    const bUpg = document.getElementById('badgeAmelioration');
    if (bUpg) {
      if (state.manuQueue.length > 0) {
        bUpg.style.display = 'inline-block';
        bUpg.textContent = String(state.manuQueue.length);
      } else {
        bUpg.style.display = 'none';
      }
    }
  }

  clearActiveNav(): void {
    if (this.activeTab === 'produits') {
      this.produitsScreen.destroy();
    }
    this.activeTab = null;
    document.getElementById('fsScreen')?.classList.remove('open');
    document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
  }

  openTab(tabId: TabId): void {
    if (this.activeTab === tabId) {
      this.closeFullScreen();
      return;
    }

    if (this.activeTab === 'produits') {
      this.produitsScreen.destroy();
    }

    if (tabId === 'employes') {
      document.getElementById('fsScreen')?.classList.remove('open');
      this.activeTab = 'employes';
      document.querySelectorAll<HTMLElement>('.nav-tab').forEach(t =>
        t.classList.toggle('active', t.dataset.tab === 'employes')
      );
      this.employesScreen.openEmployeeOverview();
      return;
    }

    if (this.employesScreen.isEmployeeOverviewOpen() || this.employesScreen.isEmployeeScreenOpen()) {
      this.employesScreen.closeEmployeeOverview();
    }

    this.activeTab = tabId;
    document.querySelectorAll<HTMLElement>('.nav-tab').forEach(t =>
      t.classList.toggle('active', t.dataset.tab === tabId)
    );
    document.getElementById('fsScreen')?.classList.add('open');
    this.renderFullScreen(true);
  }

  closeFullScreen(): void {
    if (this.employesScreen.isEmployeeOverviewOpen() || this.employesScreen.isEmployeeScreenOpen()) {
      this.employesScreen.closeEmployeeOverview();
    }
    this.clearActiveNav();
  }

  private renderFullScreen(isInitialMount = false): void {
    if (!this.activeTab || this.activeTab === 'employes') return;
    const titleEl = document.getElementById('fsTitle');
    const bodyEl = document.getElementById('fsBody');
    if (!titleEl || !bodyEl) return;

    if (this.activeTab === 'amelioration') {
      titleEl.textContent = '⚙️ Améliorations & Manu';
      this.ameliorationScreen.render(bodyEl);
    } else if (this.activeTab === 'produits') {
      titleEl.textContent = `📦 Produits (${this.stateManager.getImplantedCount()}/${PRODUCTS.length})`;
      if (isInitialMount) {
        this.produitsScreen.mount(bodyEl);
      } else {
        this.produitsScreen.updateStatsOnly();
      }
    } else if (this.activeTab === 'drive') {
      titleEl.textContent = '🚚 Drive & Réserve';
      this.driveStockScreen.render(bodyEl);
    } else if (this.activeTab === 'performance') {
      titleEl.textContent = '📊 Finances, Charges & Bilans';
      this.performanceScreen.render(bodyEl);
    }
  }

  private bindDOM(): void {
    const bindClick = (id: string, fn: () => void) => {
      const el = document.getElementById(id);
      if (el) el.onclick = fn;
    };

    bindClick('hudPillEmp', () => this.openTab('employes'));
    bindClick('hudPillMoney', () => this.openTab('performance'));
    bindClick('hudManuChip', () => this.openTab('amelioration'));
    bindClick('btnFsBack', () => this.closeFullScreen());

    document.querySelectorAll<HTMLElement>('.nav-tab').forEach(btn => {
      btn.onclick = () => {
        const tab = btn.dataset.tab as TabId | undefined;
        if (!tab) return;
        triggerHaptic('light');
        this.openTab(tab);
      };
    });

    bindClick('btnSpeed', () => {
      const s = this.stateManager.get();
      s.speedMult = SPEEDS[(SPEEDS.indexOf(s.speedMult) + 1) % SPEEDS.length];
      this.updateHUD();
      showToast('⏩', `Vitesse : ${s.speedMult}x`);
    });

    bindClick('btnPause', () => {
      const s = this.stateManager.get();
      s.paused = !s.paused;
      this.updateHUD();
    });

    bindClick('btnLight', () => {
      const s = this.stateManager.get();
      s.ui.overlayLighting = !s.ui.overlayLighting;
      this.updateHUD();
    });

    bindClick('btnThermal', () => {
      const s = this.stateManager.get();
      s.ui.overlayThermal = !s.ui.overlayThermal;
      this.updateHUD();
    });

    bindClick('btnZoomIn', () => this.renderer.zoomBy(1.15));
    bindClick('btnZoomOut', () => this.renderer.zoomBy(0.87));
    bindClick('btnCamReset', () => {
      this.renderer.resetCamera();
      document.querySelectorAll<HTMLElement>('.cam-chip').forEach(c =>
        c.classList.toggle('active', c.dataset.cam === 'magasin')
      );
    });

    document.querySelectorAll<HTMLElement>('.cam-chip').forEach(chip => {
      chip.onclick = () => {
        const target = (chip.dataset.cam as CameraTarget) || 'magasin';
        this.renderer.focusCamera(target, false);
        document.querySelectorAll<HTMLElement>('.cam-chip').forEach(c =>
          c.classList.toggle('active', c === chip)
        );
      };
    });
  }

  private bindEvents(): void {
    this.unsubscribers.push(
      this.eventBus.on('toast', p => {
        showToast(p.icon, p.text);
        if (p.icon === '🎉' || p.icon === '🔨' || p.icon === '⭐') {
          triggerHaptic('success');
          this.renderer.spawnConfetti('caisses', 24);
        }
      }),
      this.eventBus.on('floatText', p => {
        this.renderer.spawnFloatText(p.zone, p.text, p.color);
      }),
      this.eventBus.on('monthEnd', summary => {
        this.employesScreen.openMonthlyReport(summary);
      }),
      this.eventBus.on('yearEnd', report => {
        this.employesScreen.openAnnualReport(report);
      }),
      this.eventBus.on('dayEnd', d => {
        showToast('🌙', `Fin Jour ${d.day} : Marge +${Math.round(d.stats.profit)} € • ${d.stats.itemsSold} articles`);
      }),
      this.eventBus.on('stateChanged', () => {
        this.updateHUD();
        if (this.activeTab && this.activeTab !== 'employes') {
          if (this.activeTab === 'produits') {
            this.produitsScreen.updateStatsOnly();
            return;
          }
          const bodyEl = document.getElementById('fsBody');
          const prevScroll = bodyEl ? bodyEl.scrollTop : 0;
          this.renderFullScreen(false);
          if (bodyEl) bodyEl.scrollTop = prevScroll;
        }
        if (this.employesScreen.isEmployeeScreenOpen()) {
          this.employesScreen.updateDynamicValues();
        }
      })
    );
  }

  destroy(): void {
    this.produitsScreen.destroy();
    this.unsubscribers.forEach(u => u());
    this.unsubscribers = [];
  }
}
