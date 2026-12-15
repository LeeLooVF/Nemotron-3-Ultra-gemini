// ============================================================================
// PATHFINDING A* & COLLISIONS STRICTES — SuperMarket U Tycoon v26
// ============================================================================

import type { CustomLayoutConfig } from '../types';

export interface GridPoint {
  gx: number;
  gy: number;
}

export interface ObstacleBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface MovableEntity {
  gx: number;
  gy: number;
  moving: boolean;
  facingX: number;
  facingY: number;
}

export type StepResult = true | false | 'blocked';

export const WALK_NODES: Record<string, GridPoint> = {
  sasOut:    { gx: 86.4, gy: 69.6 },
  sasIn:     { gx: 86.4, gy: 62.4 },
  accueil:   { gx: 81.4, gy: 58.0 },
  eastBot:   { gx: 81.4, gy: 48.6 },
  eastMid1:  { gx: 81.4, gy: 34.6 },
  eastMid2:  { gx: 81.4, gy: 21.0 },
  eastTop:   { gx: 81.4, gy: 11.6 },
  westBot:   { gx: 32.8, gy: 48.6 },
  westMid:   { gx: 32.8, gy: 34.6 },
  westTop:   { gx: 32.8, gy: 12.0 },
  midAve1:   { gx: 53.0, gy: 34.6 },
  midAve2:   { gx: 66.0, gy: 34.6 },
  flCross:   { gx: 45.4, gy: 22.0 },
  northAve1: { gx: 53.0, gy: 11.6 },
  northAve2: { gx: 66.0, gy: 21.0 },
  galRight:  { gx: 79.0, gy: 58.4 }
};

const OBSTACLE_PAD = 0.42;
const WALL_PAD = 0.38;
const PASSABLE_OBJECT_TYPES = new Set(['charpente', 'entree_super_u', 'porte_rideau']);

const ASTAR_DIRS: readonly [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, 1.414],
  [-1, 1, 1.414],
  [1, -1, 1.414],
  [-1, -1, 1.414]
];

export class PathfindingGrid {
  private readonly mapW: number;
  private readonly mapH: number;
  private readonly navW: number;
  private readonly navH: number;
  private readonly obstacles: ObstacleBox[] = [];
  private readonly navGrid: Uint8Array;

  constructor(layout: CustomLayoutConfig) {
    this.mapW = layout.map.w;
    this.mapH = layout.map.h;

    (layout.walls || []).forEach(wl => {
      this.obstacles.push({
        x0: wl.gx - WALL_PAD,
        y0: wl.gy - WALL_PAD,
        x1: wl.gx + wl.w + WALL_PAD,
        y1: wl.gy + wl.d + WALL_PAD
      });
    });

    (layout.objects || []).forEach(obj => {
      if (PASSABLE_OBJECT_TYPES.has(obj.type)) return;
      this.obstacles.push({
        x0: obj.gx - OBSTACLE_PAD,
        y0: obj.gy - OBSTACLE_PAD,
        x1: obj.gx + obj.w + OBSTACLE_PAD,
        y1: obj.gy + obj.d + OBSTACLE_PAD
      });
    });

    this.navW = Math.ceil(this.mapW) + 2;
    this.navH = Math.ceil(this.mapH) + 3;
    this.navGrid = new Uint8Array(this.navW * this.navH);

    for (let y = 0; y < this.navH; y++) {
      for (let x = 0; x < this.navW; x++) {
        this.navGrid[y * this.navW + x] = this.isPointBlocked(x + 0.5, y + 0.5) ? 1 : 0;
      }
    }
  }

  getObstacles(): readonly ObstacleBox[] {
    return this.obstacles;
  }

  isPointBlocked(gx: number, gy: number): boolean {
    if (gx < 1.2 || gx > this.mapW - 1.2 || gy < 1.2 || gy > this.mapH + 1.2) {
      return true;
    }
    for (let i = 0; i < this.obstacles.length; i++) {
      const o = this.obstacles[i];
      if (gx >= o.x0 && gx <= o.x1 && gy >= o.y0 && gy <= o.y1) {
        return true;
      }
    }
    return false;
  }

  hasLineOfSight(ax: number, ay: number, bx: number, by: number): boolean {
    const dist = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(2, Math.ceil(dist / 0.35));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.isPointBlocked(ax + (bx - ax) * t, ay + (by - ay) * t)) {
        return false;
      }
    }
    return true;
  }

  findNearestWalkable(gx: number, gy: number): GridPoint {
    const cx = Math.max(1.5, Math.min(this.mapW - 1.5, gx));
    const cy = Math.max(1.5, Math.min(this.mapH + 0.5, gy));
    if (!this.isPointBlocked(cx, cy)) return { gx: cx, gy: cy };

    const ix = Math.floor(cx);
    const iy = Math.floor(cy);
    for (let r = 1; r <= 12; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const nx = ix + dx;
          const ny = iy + dy;
          if (
            nx >= 1 &&
            nx < this.navW - 1 &&
            ny >= 1 &&
            ny < this.navH - 1 &&
            !this.navGrid[ny * this.navW + nx]
          ) {
            const px = nx + 0.5;
            const py = ny + 0.5;
            if (!this.isPointBlocked(px, py)) return { gx: px, gy: py };
          }
        }
      }
    }
    return { gx: WALK_NODES.accueil.gx, gy: WALK_NODES.accueil.gy };
  }

  findPath(sx: number, sy: number, tx: number, ty: number): GridPoint[] {
    const start = this.findNearestWalkable(sx, sy);
    const goal = this.findNearestWalkable(tx, ty);
    if (this.hasLineOfSight(start.gx, start.gy, goal.gx, goal.gy)) {
      return [{ gx: goal.gx, gy: goal.gy }];
    }

    const sxI = Math.max(1, Math.min(this.navW - 2, Math.floor(start.gx)));
    const syI = Math.max(1, Math.min(this.navH - 2, Math.floor(start.gy)));
    const txI = Math.max(1, Math.min(this.navW - 2, Math.floor(goal.gx)));
    const tyI = Math.max(1, Math.min(this.navH - 2, Math.floor(goal.gy)));
    const startIdx = syI * this.navW + sxI;
    const goalIdx = tyI * this.navW + txI;
    if (startIdx === goalIdx) return [{ gx: goal.gx, gy: goal.gy }];

    const total = this.navW * this.navH;
    const gScore = new Float32Array(total);
    gScore.fill(1e9);
    const cameFrom = new Int32Array(total);
    cameFrom.fill(-1);
    const closed = new Uint8Array(total);

    const heapIdx: number[] = [];
    const heapF: number[] = [];

    const heapPush = (idx: number, f: number): void => {
      heapIdx.push(idx);
      heapF.push(f);
      let i = heapIdx.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heapF[p] <= heapF[i]) break;
        const ti = heapIdx[p]; heapIdx[p] = heapIdx[i]; heapIdx[i] = ti;
        const tf = heapF[p]; heapF[p] = heapF[i]; heapF[i] = tf;
        i = p;
      }
    };

    const heapPop = (): number => {
      const top = heapIdx[0];
      const li = heapIdx.pop()!;
      const lf = heapF.pop()!;
      if (heapIdx.length > 0) {
        heapIdx[0] = li;
        heapF[0] = lf;
        let i = 0;
        const len = heapIdx.length;
        while (true) {
          const l = i * 2 + 1;
          const r = l + 1;
          let sm = i;
          if (l < len && heapF[l] < heapF[sm]) sm = l;
          if (r < len && heapF[r] < heapF[sm]) sm = r;
          if (sm === i) break;
          const ti = heapIdx[i]; heapIdx[i] = heapIdx[sm]; heapIdx[sm] = ti;
          const tf = heapF[i]; heapF[i] = heapF[sm]; heapF[sm] = tf;
          i = sm;
        }
      }
      return top;
    };

    gScore[startIdx] = 0;
    heapPush(startIdx, Math.hypot(txI - sxI, tyI - syI));

    let found = false;
    let iter = 0;

    while (heapIdx.length > 0 && iter++ < 2600) {
      const cur = heapPop();
      if (cur === goalIdx) {
        found = true;
        break;
      }
      if (closed[cur]) continue;
      closed[cur] = 1;

      const cx = cur % this.navW;
      const cy = (cur - cx) / this.navW;
      const curG = gScore[cur];

      for (let d = 0; d < ASTAR_DIRS.length; d++) {
        const [dx, dy, cost] = ASTAR_DIRS[d];
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 1 || nx >= this.navW - 1 || ny < 1 || ny >= this.navH - 1) continue;
        const nIdx = ny * this.navW + nx;
        if (closed[nIdx] || this.navGrid[nIdx]) continue;
        // Garde d'angle stricte : empêche de raser un coin d'obstacle en diagonale
        if (dx !== 0 && dy !== 0) {
          if (this.navGrid[cy * this.navW + nx] || this.navGrid[ny * this.navW + cx]) continue;
        }
        const ng = curG + cost;
        if (ng < gScore[nIdx]) {
          gScore[nIdx] = ng;
          cameFrom[nIdx] = cur;
          heapPush(nIdx, ng + Math.hypot(txI - nx, tyI - ny));
        }
      }
    }

    if (!found) return [];

    const raw: GridPoint[] = [];
    let c = goalIdx;
    while (c !== -1 && c !== startIdx) {
      const cx = c % this.navW;
      const cy = (c - cx) / this.navW;
      raw.push({ gx: cx + 0.5, gy: cy + 0.5 });
      c = cameFrom[c];
    }
    raw.reverse();
    if (raw.length > 0) {
      raw[raw.length - 1] = { gx: goal.gx, gy: goal.gy };
    }

    // Lissage du chemin par ligne de vue
    const smooth: GridPoint[] = [];
    let anchor: GridPoint = { gx: start.gx, gy: start.gy };
    let idx = 0;
    while (idx < raw.length) {
      let far = idx;
      for (let j = raw.length - 1; j > idx; j--) {
        if (this.hasLineOfSight(anchor.gx, anchor.gy, raw[j].gx, raw[j].gy)) {
          far = j;
          break;
        }
      }
      smooth.push(raw[far]);
      anchor = raw[far];
      idx = far + 1;
    }
    return smooth;
  }

  stepEntityWithCollision(
    ent: MovableEntity,
    targetX: number,
    targetY: number,
    speed: number,
    dt: number
  ): StepResult {
    const dx = targetX - ent.gx;
    const dy = targetY - ent.gy;
    const dist = Math.hypot(dx, dy);
    if (dist <= 0.18) {
      ent.moving = false;
      return true;
    }

    const step = Math.min(dist, dt * speed);
    const nx = ent.gx + (dx / dist) * step;
    const ny = ent.gy + (dy / dist) * step;
    ent.facingX = dx - dy;
    ent.facingY = dx + dy;

    if (!this.isPointBlocked(nx, ny)) {
      ent.gx = nx;
      ent.gy = ny;
      ent.moving = true;
      return false;
    }
    // Glissement axe par axe (n'entre jamais dans un obstacle)
    if (!this.isPointBlocked(nx, ent.gy)) {
      ent.gx = nx;
      ent.moving = true;
      return false;
    }
    if (!this.isPointBlocked(ent.gx, ny)) {
      ent.gy = ny;
      ent.moving = true;
      return false;
    }
    ent.moving = false;
    return 'blocked';
  }
}
