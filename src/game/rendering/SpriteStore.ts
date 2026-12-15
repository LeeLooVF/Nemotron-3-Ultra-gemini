// ============================================================================
// SPRITE STORE — Préchargement des 73 sprites 3D & 21×2 sprites employés WebP
// ============================================================================

import { EMP_SPRITE_IDS, SPRITE_KEYS } from '../config';

export interface DirectionalSprite {
  key: string;
  flipX: boolean;
}

export class SpriteStore {
  private sprites: Record<string, HTMLImageElement> = {};
  private loadedCount = 0;
  private totalCount = 0;

  preload(): void {
    this.loadedCount = 0;
    this.totalCount = SPRITE_KEYS.length + EMP_SPRITE_IDS.length * 2;

    SPRITE_KEYS.forEach(key => {
      const im = new Image();
      im.decoding = 'async';
      im.onload = () => {
        this.loadedCount++;
      };
      im.src = `assets/sprites/${key}.webp`;
      this.sprites[key] = im;
    });

    EMP_SPRITE_IDS.forEach(id => {
      (['front', 'back'] as const).forEach(dir => {
        const im = new Image();
        im.decoding = 'async';
        im.onload = () => {
          this.loadedCount++;
        };
        im.src = `assets/employees/${id}_${dir}.webp`;
        this.sprites[`emp_${id}_${dir}`] = im;
      });
    });
  }

  isReady(key: string): boolean {
    const im = this.sprites[key];
    return !!(im && im.complete && im.naturalWidth > 0);
  }

  get(key: string): HTMLImageElement | null {
    const im = this.sprites[key];
    return im && im.complete && im.naturalWidth > 0 ? im : null;
  }

  resolveDirectional(baseKey: string, rot?: number): DirectionalSprite {
    const r = (((rot || 0) % 4) + 4) % 4;
    const wantBack = r === 2 || r === 3;
    const flipX = r === 1 || r === 3;
    const backKey = `${baseKey}_back`;
    const key = wantBack && this.isReady(backKey) ? backKey : baseKey;
    return { key, flipX };
  }

  getProgress(): { loaded: number; total: number } {
    return { loaded: this.loadedCount, total: this.totalCount };
  }
}
