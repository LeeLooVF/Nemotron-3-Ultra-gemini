// ============================================================================
// POINT D'ENTRÉE — SuperMarket U Tycoon v26 (Vite + TypeScript + Capacitor)
// ============================================================================

import './styles/main.css';
import { Capacitor } from '@capacitor/core';
import { registerSW } from 'virtual:pwa-register';
import { Game } from './game/Game';

// Service Worker uniquement en mode navigateur HTTP/HTTPS (jamais en natif Capacitor ou file://)
if (
  !Capacitor.isNativePlatform() &&
  'serviceWorker' in navigator &&
  (window.location.protocol === 'https:' || window.location.protocol === 'http:')
) {
  registerSW({
    immediate: true,
    onOfflineReady() {
      console.log('[PWA] SuperMarket U Tycoon prêt hors-ligne.');
    }
  });
}

declare global {
  interface Window {
    __GAME__?: Game;
  }
}

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('isoCanvas') as HTMLCanvasElement | null;
  if (!canvas) {
    console.error('[Main] Canvas #isoCanvas introuvable dans index.html');
    return;
  }

  try {
    const game = new Game(canvas);
    await game.init();
    window.__GAME__ = game;
  } catch (err) {
    console.error('[Main] Erreur fatale au démarrage:', err);
    const msg = err instanceof Error ? err.message : 'Erreur inconnue';
    document.body.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:center;height:100vh;background:#0f294a;color:#fff;padding:24px;text-align:center;font-family:system-ui,sans-serif;">
        <div style="max-width:360px;">
          <h1 style="font-size:20px;margin-bottom:8px;">⚠️ Erreur de chargement</h1>
          <p style="font-size:13px;color:#cbd5e1;margin-bottom:16px;">${msg}</p>
          <button onclick="location.reload()" style="padding:10px 22px;background:#fbbf24;color:#451a03;border:none;border-radius:12px;font-weight:900;cursor:pointer;">Réessayer</button>
        </div>
      </div>
    `;
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => void bootstrap());
} else {
  void bootstrap();
}
