import { describe, it, expect } from 'vitest';
import { CUSTOM_LAYOUT } from '../src/game/config';
import { PathfindingGrid, WALK_NODES } from '../src/game/rendering';

describe('PathfindingGrid — Collisions strictes & A*', () => {
  const grid = new PathfindingGrid(CUSTOM_LAYOUT);

  it('bloque le centre d une gondole mais laisse libres les entrées et la porte rideau', () => {
    const gondole = CUSTOM_LAYOUT.objects.find(o => o.type === 'gondole_v');
    expect(gondole).toBeDefined();
    if (gondole) {
      expect(grid.isPointBlocked(gondole.gx + gondole.w * 0.5, gondole.gy + gondole.d * 0.5)).toBe(true);
    }

    const porte = CUSTOM_LAYOUT.objects.find(o => o.type === 'porte_rideau');
    expect(porte).toBeDefined();
    if (porte) {
      expect(grid.isPointBlocked(porte.gx + porte.w * 0.5, porte.gy + porte.d * 0.5)).toBe(false);
    }
  });

  it('calcule un chemin A* sans collision entre l accueil et le centre du magasin', () => {
    const path = grid.findPath(
      WALK_NODES.accueil.gx,
      WALK_NODES.accueil.gy,
      WALK_NODES.midAve1.gx,
      WALK_NODES.midAve1.gy
    );
    expect(path.length).toBeGreaterThan(0);
    for (const pt of path) {
      expect(grid.isPointBlocked(pt.gx, pt.gy)).toBe(false);
    }
  });
});
