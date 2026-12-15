// ============================================================================
// HAPTICS — Retour haptique natif Capacitor avec fallback navigateur
// ============================================================================

import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

export function triggerHaptic(kind: 'light' | 'medium' | 'success' = 'light'): void {
  try {
    if (Capacitor.isNativePlatform()) {
      if (kind === 'success') {
        void Haptics.notification({ type: NotificationType.Success });
      } else {
        void Haptics.impact({
          style: kind === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light
        });
      }
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      if (kind === 'success') navigator.vibrate([18, 30, 24]);
      else navigator.vibrate(kind === 'medium' ? 16 : 10);
    }
  } catch {
    // Ignore si l'appareil bloque la vibration
  }
}
