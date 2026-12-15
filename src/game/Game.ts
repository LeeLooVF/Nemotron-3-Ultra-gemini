// ============================================================================
// GAME ORCHESTRATOR — SuperMarket U Tycoon v26
// Relie EventBus, StateManager, SimulationEngine, IsoRenderer, UIManager & Capacitor
// ============================================================================

import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { EventBus, SimulationEngine, StateManager } from './engine';
import { IsoRenderer } from './rendering';
import { UIManager } from './ui';

export class Game {
  public readonly eventBus: EventBus;
  public readonly stateManager: StateManager;
  public readonly simEngine: SimulationEngine;
  public readonly renderer: IsoRenderer;
  public readonly uiManager: UIManager;

  private rafId: number | null = null;
  private lastTs = 0;
  private running = false;
  private wasPausedBeforeHide = false;
  private cleanups: (() => void)[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.eventBus = new EventBus();
    this.stateManager = new StateManager(this.eventBus);
    this.stateManager.load();

    this.simEngine = new SimulationEngine(this.stateManager, this.eventBus);

    this.renderer = new IsoRenderer(
      canvas,
      this.stateManager,
      this.simEngine,
      zone => this.uiManager.handleZoneClick(zone)
    );

    this.uiManager = new UIManager(
      this.stateManager,
      this.simEngine,
      this.eventBus,
      this.renderer
    );
  }

  async init(): Promise<void> {
    await this.stateManager.initPersistence();
    this.uiManager.updateHUD();
    this.bindLifecycle();
    await this.initNativePlugins();
    this.start();
  }

  private async initNativePlugins(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    try {
      await StatusBar.setStyle({ style: Style.Dark });
      await StatusBar.setBackgroundColor({ color: '#0b4ea2' });
    } catch {
      // Ignore sur plateforme non supportée
    }

    try {
      const stateHandle = await CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          this.resumeFromBackground();
        } else {
          this.pauseForBackground();
        }
      });

      const backHandle = await CapApp.addListener('backButton', () => {
        const sheet = document.getElementById('sheetModalBackdrop');
        if (sheet?.classList.contains('open')) {
          sheet.classList.remove('open');
          return;
        }
        const empFull = document.getElementById('empFullScreen');
        if (empFull?.classList.contains('open')) {
          const backBtn = document.getElementById('btnEmpBack');
          if (backBtn) backBtn.click();
          return;
        }
        const empOv = document.getElementById('empOverviewScreen');
        const fs = document.getElementById('fsScreen');
        if (empOv?.classList.contains('open') || fs?.classList.contains('open')) {
          this.uiManager.closeFullScreen();
        }
      });

      this.cleanups.push(
        () => void stateHandle.remove(),
        () => void backHandle.remove()
      );
    } catch {
      // Ignore si plugin App absent
    }

    try {
      await SplashScreen.hide();
    } catch {
      // Ignore
    }
  }

  private bindLifecycle(): void {
    const onVisibility = () => {
      if (document.hidden) {
        this.pauseForBackground();
      } else {
        this.resumeFromBackground();
      }
    };
    const onPageHide = () => {
      this.stateManager.save();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    this.cleanups.push(
      () => document.removeEventListener('visibilitychange', onVisibility),
      () => window.removeEventListener('pagehide', onPageHide)
    );
  }

  private pauseForBackground(): void {
    const s = this.stateManager.get();
    this.wasPausedBeforeHide = !!s.paused;
    s.paused = true;
    this.stateManager.save();
  }

  private resumeFromBackground(): void {
    const s = this.stateManager.get();
    s.paused = this.wasPausedBeforeHide;
    this.lastTs = performance.now();
    this.uiManager.updateHUD();
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTs = performance.now();
    const tick = (now: number) => {
      if (!this.running) return;
      const dt = Math.min(0.1, Math.max(0, (now - this.lastTs) / 1000));
      this.lastTs = now;
      this.simEngine.step(dt);
      this.renderer.render(dt);
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  destroy(): void {
    this.stop();
    this.stateManager.save();
    this.cleanups.forEach(fn => fn());
    this.cleanups = [];
    this.uiManager.destroy();
    this.renderer.destroy();
    this.eventBus.clear();
  }
}
