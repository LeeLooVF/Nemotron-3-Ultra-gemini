// ============================================================================
// EVENT BUS TYPÉ — SuperMarket U Tycoon v26
// ============================================================================

import type { GameEvents } from '../types';

type EventCallback<T> = (payload: T) => void;
type AnyCallback = (payload: never) => void;

export class EventBus {
  private listeners = new Map<keyof GameEvents, Set<AnyCallback>>();

  on<K extends keyof GameEvents>(event: K, callback: EventCallback<GameEvents[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set<AnyCallback>();
      this.listeners.set(event, set);
    }
    set.add(callback as AnyCallback);
    return () => this.off(event, callback);
  }

  off<K extends keyof GameEvents>(event: K, callback: EventCallback<GameEvents[K]>): void {
    const set = this.listeners.get(event);
    if (set) {
      set.delete(callback as AnyCallback);
    }
  }

  emit<K extends keyof GameEvents>(
    event: K,
    ...args: GameEvents[K] extends void ? [] : [GameEvents[K]]
  ): void {
    const set = this.listeners.get(event);
    if (!set) return;
    const payload = args[0] as never;
    set.forEach(cb => {
      try {
        cb(payload);
      } catch (err) {
        console.error(`[EventBus] Erreur listener "${String(event)}":`, err);
      }
    });
  }

  clear(): void {
    this.listeners.clear();
  }
}
