// ============================================================================
// ISO RENDERER 3D — Moteur isométrique Canvas2D haute fluidité (v26)
// 73 sprites 3D WebP, 21 employés 3D, collisions strictes A*, frustum culling
// ============================================================================

import type {
  CameraTarget,
  GameState,
  LayoutObject,
  ZoneClickInfo
} from '../types';
import {
  CUSTOM_LAYOUT,
  DEPT_ANCHORS,
  EMPLOYEES,
  SPRITE_CFG
} from '../config';
import type { SimulationEngine, StateManager } from '../engine';
import { PathfindingGrid, WALK_NODES, type GridPoint } from './Pathfinding';
import { ParticleSystem, type ScreenPoint } from './ParticleSystem';
import { SpriteStore } from './SpriteStore';

const TW = 42;
const TH = 21;

interface CameraPreset {
  gx: number;
  gy: number;
  zoom: number;
}

const CAMERA_PRESETS: Record<CameraTarget, CameraPreset> = {
  magasin:  { gx: CUSTOM_LAYOUT.map.w * 0.58, gy: CUSTOM_LAYOUT.map.h * 0.50, zoom: 0.44 },
  caisses:  { gx: CUSTOM_LAYOUT.map.w * 0.60, gy: CUSTOM_LAYOUT.map.h * 0.78, zoom: 0.58 },
  frais:    { gx: CUSTOM_LAYOUT.map.w * 0.48, gy: CUSTOM_LAYOUT.map.h * 0.28, zoom: 0.56 },
  rayons:   { gx: CUSTOM_LAYOUT.map.w * 0.85, gy: CUSTOM_LAYOUT.map.h * 0.45, zoom: 0.56 },
  reserve:  { gx: CUSTOM_LAYOUT.map.w * 0.18, gy: CUSTOM_LAYOUT.map.h * 0.34, zoom: 0.48 },
  prepa:    { gx: CUSTOM_LAYOUT.map.w * 0.58, gy: CUSTOM_LAYOUT.map.h * 0.90, zoom: 0.60 },
  drive:    { gx: CUSTOM_LAYOUT.map.w * 0.62, gy: CUSTOM_LAYOUT.map.h * 0.90, zoom: 0.60 },
  parking:  { gx: CUSTOM_LAYOUT.map.w * 0.85, gy: CUSTOM_LAYOUT.map.h * 0.92, zoom: 0.52 },
  employes: { gx: CUSTOM_LAYOUT.map.w * 0.12, gy: CUSTOM_LAYOUT.map.h * 0.56, zoom: 0.52 },
  global:   { gx: CUSTOM_LAYOUT.map.w * 0.50, gy: CUSTOM_LAYOUT.map.h * 0.52, zoom: 0.17 }
};

interface WorkerEntity {
  gx: number;
  gy: number;
  path: GridPoint[];
  wait: number;
  facingX: number;
  facingY: number;
  moving: boolean;
  seed: number;
  name: string;
  dept: string;
  empId: string;
  isManager: boolean;
}

interface ShopperEntity {
  gx: number;
  gy: number;
  goals: GridPoint[];
  goalIdx: number;
  subPath: GridPoint[];
  wait: number;
  facingX: number;
  facingY: number;
  moving: boolean;
  isFemale: boolean;
  seed: number;
}

interface PersonDrawParams {
  gx: number;
  gy: number;
  isStaff: boolean;
  empId?: string;
  isManager?: boolean;
  isManu?: boolean;
  isFemale?: boolean;
  moving: boolean;
  facingX?: number;
  facingY?: number;
  seed: number;
  label?: string | null;
}

interface RenderCommand {
  depth: number;
  fn: () => void;
}

const DECOR_SPRITE_MAP: Record<string, { baseKey: string; worldH: number }> = {
  decor_client_h: { baseKey: 'client_homme', worldH: 70 },
  decor_client_f: { baseKey: 'client_femme', worldH: 68 },
  decor_employe:  { baseKey: 'employe_rayon', worldH: 72 },
  decor_manu:     { baseKey: 'manu_bricoleur', worldH: 72 }
};

export class IsoRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private stateManager: StateManager;
  private simEngine: SimulationEngine;
  private onZoneClickCb?: (zone: ZoneClickInfo) => void;

  private readonly sprites = new SpriteStore();
  private readonly pathfinding = new PathfindingGrid(CUSTOM_LAYOUT);
  private readonly particles = new ParticleSystem();

  private width = 0;
  private height = 0;
  private dpr = 1;

  private camX = 0;
  private camY = -420;
  private zoom = 0.62;
  private targetCamX = 0;
  private targetCamY = -420;
  private targetZoom = 0.62;
  private velX = 0;
  private velY = 0;

  private pointers = new Map<number, ScreenPoint>();
  private lastDragX = 0;
  private lastDragY = 0;
  private dragDist = 0;
  private pinchStartDist = 0;
  private pinchStartZoom = 1;
  private lastTapTime = 0;

  private animTime = 0;
  private workers: WorkerEntity[] = [];
  private shoppers: ShopperEntity[] = [];

  private cleanupListeners: (() => void)[] = [];

  constructor(
    canvasEl: HTMLCanvasElement,
    stateManager: StateManager,
    simEngine: SimulationEngine,
    onZoneClick?: (zone: ZoneClickInfo) => void
  ) {
    this.canvas = canvasEl;
    const context = canvasEl.getContext('2d');
    if (!context) {
      throw new Error('Impossible de créer le contexte Canvas 2D');
    }
    this.ctx = context;
    this.stateManager = stateManager;
    this.simEngine = simEngine;
    this.onZoneClickCb = onZoneClick;

    this.sprites.preload();
    this.resize();
    this.focusCamera('magasin', true);
    this.bindEvents();
  }

  // --- Projection & Frustum Culling ---

  private gridToWorld(gx: number, gy: number, gz = 0): ScreenPoint {
    return {
      x: (gx - gy) * (TW * 0.5),
      y: (gx + gy) * (TH * 0.5) - gz
    };
  }

  private iso = (gx: number, gy: number, gz = 0): ScreenPoint => {
    const w = this.gridToWorld(gx, gy, gz);
    return {
      x: this.width * 0.5 + (w.x + this.camX) * this.zoom,
      y: this.height * 0.5 + (w.y + this.camY) * this.zoom
    };
  };

  private isOnScreen(gx: number, gy: number, margin = 180): boolean {
    const p = this.iso(gx, gy, 0);
    return (
      p.x >= -margin &&
      p.x <= this.width + margin &&
      p.y >= -margin &&
      p.y <= this.height + margin
    );
  }

  private screenToGrid(sx: number, sy: number): GridPoint {
    const wx = (sx - this.width * 0.5) / this.zoom - this.camX;
    const wy = (sy - this.height * 0.5) / this.zoom - this.camY;
    return {
      gx: (wx / (TW * 0.5) + wy / (TH * 0.5)) * 0.5,
      gy: (wy / (TH * 0.5) - wx / (TW * 0.5)) * 0.5
    };
  }

  // --- Contrôles Caméra ---

  focusCamera(presetKey: CameraTarget, instant = false): void {
    const p = CAMERA_PRESETS[presetKey] || CAMERA_PRESETS.magasin;
    const w = this.gridToWorld(p.gx, p.gy, 0);
    this.targetCamX = -w.x;
    this.targetCamY = -w.y;
    const responsive = Math.max(0.75, Math.min(1.2, this.width / 400));
    this.targetZoom = p.zoom * responsive;
    this.velX = 0;
    this.velY = 0;
    if (instant) {
      this.camX = this.targetCamX;
      this.camY = this.targetCamY;
      this.zoom = this.targetZoom;
    }
  }

  zoomBy(factor: number): void {
    this.targetZoom = Math.max(0.14, Math.min(1.85, this.targetZoom * factor));
  }

  resetCamera(): void {
    this.focusCamera('magasin', false);
  }

  spawnFloatText(zone: string, text: string, color?: string): void {
    this.particles.spawnFloatText(zone, text, color);
  }

  spawnConfetti(zone: string, count = 22): void {
    this.particles.spawnConfetti(zone, count);
  }

  resize(): void {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  // --- Primitives de Dessin ---

  private drawIsoQuad(
    gx: number,
    gy: number,
    w: number,
    d: number,
    z: number,
    fill?: string,
    stroke?: string,
    lineW = 0.8
  ): void {
    const ctx = this.ctx;
    const p0 = this.iso(gx, gy, z);
    const p1 = this.iso(gx + w, gy, z);
    const p2 = this.iso(gx + w, gy + d, z);
    const p3 = this.iso(gx, gy + d, z);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineW * Math.max(0.6, this.zoom);
      ctx.stroke();
    }
  }

  private drawSoftShadow(gx: number, gy: number, w: number, d: number, h: number): void {
    const sx = Math.min(0.85, h * 0.016);
    const sy = Math.min(0.72, h * 0.013);
    this.drawIsoQuad(
      gx - sx * 0.15,
      gy + sy * 0.25,
      w + sx * 0.45,
      d + sy * 0.35,
      0.12,
      'rgba(38, 25, 14, 0.14)'
    );
  }

  private drawIsoBox(
    gx: number,
    gy: number,
    w: number,
    d: number,
    z0: number,
    h: number,
    topCol: string,
    leftCol: string,
    rightCol: string,
    strokeCol?: string,
    castShadow = false
  ): void {
    if (castShadow) this.drawSoftShadow(gx, gy, w, d, h);
    const ctx = this.ctx;
    const p0 = this.iso(gx, gy, z0);
    const p1 = this.iso(gx + w, gy, z0);
    const p2 = this.iso(gx + w, gy + d, z0);
    const p3 = this.iso(gx, gy + d, z0);
    const t0 = this.iso(gx, gy, z0 + h);
    const t1 = this.iso(gx + w, gy, z0 + h);
    const t2 = this.iso(gx + w, gy + d, z0 + h);
    const t3 = this.iso(gx, gy + d, z0 + h);

    ctx.beginPath();
    ctx.moveTo(p3.x, p3.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(t2.x, t2.y);
    ctx.lineTo(t3.x, t3.y);
    ctx.closePath();
    ctx.fillStyle = leftCol;
    ctx.fill();
    if (strokeCol) {
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 0.65 * Math.max(0.6, this.zoom);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(t2.x, t2.y);
    ctx.lineTo(t1.x, t1.y);
    ctx.closePath();
    ctx.fillStyle = rightCol;
    ctx.fill();
    if (strokeCol) {
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 0.65 * Math.max(0.6, this.zoom);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(t0.x, t0.y);
    ctx.lineTo(t1.x, t1.y);
    ctx.lineTo(t2.x, t2.y);
    ctx.lineTo(t3.x, t3.y);
    ctx.closePath();
    ctx.fillStyle = topCol;
    ctx.fill();
    if (strokeCol) {
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 0.65 * Math.max(0.6, this.zoom);
      ctx.stroke();
    }
  }

  private drawZoneBadge(
    gx: number,
    gy: number,
    z: number,
    text: string,
    bg?: string,
    fg?: string
  ): void {
    if (!text || this.zoom < 0.14) return;
    const ctx = this.ctx;
    const p = this.iso(gx, gy, z);
    const s = Math.max(0.65, this.zoom);
    ctx.font = `900 ${Math.max(8, Math.round(9.5 * s))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    const tw = ctx.measureText(text).width + 11 * s;
    ctx.fillStyle = bg || 'rgba(18, 28, 44, 0.86)';
    ctx.beginPath();
    ctx.roundRect(p.x - tw * 0.5, p.y - 8.5 * s, tw, 13.5 * s, 5 * s);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.24)';
    ctx.lineWidth = 0.8 * s;
    ctx.stroke();
    ctx.fillStyle = fg || '#ffffff';
    ctx.fillText(text, p.x, p.y + 1.5 * s);
  }

  private drawSprite(
    key: string,
    gx: number,
    gy: number,
    gz: number,
    worldWidth: number,
    flipX: boolean,
    anchorX = 0.5,
    anchorY = 0.80,
    scaleY = 1
  ): boolean {
    const im = this.sprites.get(key);
    if (!im) return false;
    const p = this.iso(gx, gy, gz || 0);
    const dw = worldWidth * this.zoom;
    const dh = dw * (im.naturalHeight / im.naturalWidth) * scaleY;
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(p.x, p.y);
    if (flipX) ctx.scale(-1, 1);
    ctx.drawImage(im, -dw * anchorX, -dh * anchorY, dw, dh);
    ctx.restore();
    return true;
  }

  private drawSpriteByHeight(
    key: string,
    gx: number,
    gy: number,
    gz: number,
    worldHeight: number,
    flipX: boolean,
    anchorX = 0.5,
    anchorY = 0.90
  ): boolean {
    const im = this.sprites.get(key);
    if (!im) return false;
    const p = this.iso(gx, gy, gz || 0);
    const dh = worldHeight * this.zoom;
    const dw = dh * (im.naturalWidth / im.naturalHeight);
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(p.x, p.y);
    if (flipX) ctx.scale(-1, 1);
    ctx.drawImage(im, -dw * anchorX, -dh * anchorY, dw, dh);
    ctx.restore();
    return true;
  }

  private drawCustomObject(obj: LayoutObject, state: GameState, isOpen: boolean): void {
    const cx = obj.gx + obj.w * 0.5;
    const cy = obj.gy + obj.d * 0.5;
    const sc = obj.scale || 1;
    const span = Math.max(obj.w, obj.d);
    const t = obj.type;
    const rot = obj.rot !== undefined ? obj.rot : obj.flipX ? 1 : 0;

    if (t === 'gondole_v' || t === 'gondole_h') {
      const shelfH = (state.upgrades.ren_rayonnage_global || 1) * 2 - 1;
      const scaleH = 1 + Math.min(5, shelfH - 1) * 0.032;
      this.drawSoftShadow(obj.gx, obj.gy, obj.w, obj.d, 16);
      const ds = this.sprites.resolveDirectional('gondole', rot);
      if (!this.drawSprite(ds.key, cx, cy, obj.gz, (span * 24.5 + 14) * sc, ds.flipX, 0.5, 0.73, scaleH)) {
        this.drawIsoBox(obj.gx, obj.gy, obj.w, obj.d, obj.gz, 16, '#334155', '#1e293b', '#0f172a', '#475569');
      }
      if (obj.label) this.drawZoneBadge(cx, cy, 24, obj.label, obj.badgeBg);
    } else if (t === 'caisse') {
      this.drawSoftShadow(obj.gx, obj.gy, obj.w, obj.d, 10);
      const ds = this.sprites.resolveDirectional('caisse', rot);
      if (!this.drawSprite(ds.key, cx, cy, obj.gz, 132 * sc, ds.flipX, 0.5, 0.78, 1.0)) {
        this.drawIsoBox(obj.gx, obj.gy, obj.w, obj.d, obj.gz, 9, '#e2e8f0', '#334155', '#1e293b', '#0f172a');
      }
      const bp = this.iso(obj.gx + 0.4, obj.gy + obj.d - 0.3, 22);
      this.ctx.fillStyle = isOpen ? '#22c55e' : '#ef4444';
      this.ctx.beginPath();
      this.ctx.arc(bp.x, bp.y, 2.8 * this.zoom, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.strokeStyle = '#fff';
      this.ctx.lineWidth = 0.9 * this.zoom;
      this.ctx.stroke();
    } else if (SPRITE_CFG[t]) {
      const cfg = SPRITE_CFG[t];
      this.drawSoftShadow(obj.gx, obj.gy, obj.w, obj.d, cfg.sh);
      const ds = this.sprites.resolveDirectional(t, rot);
      const wWorld = (span * cfg.wMul + cfg.wAdd) * sc;
      if (!this.drawSprite(ds.key, cx, cy, obj.gz, wWorld, ds.flipX, 0.5, cfg.ay, 1.0)) {
        this.drawIsoBox(obj.gx, obj.gy, obj.w, obj.d, obj.gz, cfg.sh, '#e2e8f0', '#64748b', '#334155', '#1e293b');
      }
      if (obj.label) this.drawZoneBadge(cx, cy, cfg.bz, obj.label, obj.badgeBg);
    } else if (t === 'room_box') {
      const c = obj.boxColor || '#475569';
      this.drawIsoBox(obj.gx, obj.gy, obj.w, obj.d, obj.gz || 0, obj.h || 12, '#f5efe6', c, '#1e293b', 'rgba(15,23,42,0.45)', true);
      if (obj.label) this.drawZoneBadge(cx, cy, (obj.h || 12) + 5, obj.label, obj.badgeBg || 'rgba(18,28,44,0.88)');
    } else if (DECOR_SPRITE_MAP[t]) {
      const dCfg = DECOR_SPRITE_MAP[t];
      const ds = this.sprites.resolveDirectional(dCfg.baseKey, rot);
      this.drawSpriteByHeight(ds.key, cx, cy, obj.gz, dCfg.worldH * sc, ds.flipX, 0.5, 0.90);
      if (obj.label) this.drawZoneBadge(cx, cy, 56, obj.label, obj.badgeBg);
    }
  }

  private drawPerson(p: PersonDrawParams): void {
    const s = this.zoom;
    const pos = this.iso(p.gx, p.gy, 0);
    const bob = p.moving ? Math.abs(Math.sin(this.animTime * 9.5 + p.seed)) * 2.2 : 0;

    let baseKey = 'client_homme';
    let defaultFacesRight = true;
    let worldH = 58;
    let customFront: string | null = null;
    let customBack: string | null = null;

    if (p.isManu) {
      baseKey = 'manu_bricoleur';
      defaultFacesRight = false;
      worldH = 58;
    } else if (p.isStaff) {
      baseKey = 'employe_rayon';
      defaultFacesRight = true;
      worldH = 60;
      if (p.empId) {
        const fKey = `emp_${p.empId}_front`;
        const bKey = `emp_${p.empId}_back`;
        if (this.sprites.isReady(fKey)) customFront = fKey;
        if (this.sprites.isReady(bKey)) customBack = bKey;
      }
    } else {
      baseKey = p.isFemale ? 'client_femme' : 'client_homme';
      defaultFacesRight = !p.isFemale;
      worldH = 56;
    }

    this.ctx.fillStyle = 'rgba(32, 22, 14, 0.24)';
    this.ctx.beginPath();
    this.ctx.ellipse(pos.x, pos.y + 1.5 * s, 12 * s, 5.2 * s, 0, 0, Math.PI * 2);
    this.ctx.fill();

    const walkingAway = p.facingY !== undefined && p.facingY < -0.05;
    const frontKey = customFront || baseKey;
    const backKey = customBack || `${baseKey}_back`;
    const spriteKey = walkingAway && this.sprites.isReady(backKey) ? backKey : frontKey;
    const wantRight = p.facingX !== undefined ? p.facingX >= 0 : defaultFacesRight;
    const flipX = walkingAway ? !wantRight : wantRight !== defaultFacesRight;

    this.drawSpriteByHeight(spriteKey, p.gx, p.gy, bob, worldH, flipX, 0.5, 0.90);

    if (p.label) {
      const lbl = p.isManager ? `👑 ${p.label}` : p.label;
      const bg = p.isManager ? 'rgba(92,50,12,0.92)' : 'rgba(28,19,11,0.88)';
      const fg = p.isManu || p.isManager ? '#fde047' : '#fef3c7';
      this.drawZoneBadge(p.gx, p.gy, 56 + bob, lbl, bg, fg);
    }
  }

  // --- Synchronisation Entités & IA ---

  private syncEntities(state: GameState, dt: number): void {
    const phase = this.simEngine.getPhase(state.timeMin);
    const activeEmps = EMPLOYEES.filter(
      e => state.employees[e.id] && state.employees[e.id].owned && state.employees[e.id].assignedDept
    );

    while (this.workers.length < activeEmps.length) {
      const idxNew = this.workers.length;
      const empNew = activeEmps[idxNew];
      const deptNew = state.employees[empNew.id].assignedDept || 'epicerie';
      const ancNew = DEPT_ANCHORS[deptNew] || DEPT_ANCHORS.epicerie;
      const offX = ((idxNew % 3) - 1) * 1.4;
      const offY = ((Math.floor(idxNew / 3) % 2) - 0.5) * 1.4;
      const sp = this.pathfinding.findNearestWalkable(ancNew.gx + offX, ancNew.gy + offY);
      this.workers.push({
        gx: sp.gx,
        gy: sp.gy,
        path: [],
        wait: 0.4 + Math.random() * 1.2,
        facingX: 1,
        facingY: 1,
        moving: false,
        seed: Math.random() * 10,
        name: empNew.name,
        dept: deptNew,
        empId: empNew.id,
        isManager: false
      });
    }
    this.workers.length = activeEmps.length;

    const caisses = CUSTOM_LAYOUT.objects.filter(o => o.type === 'caisse');
    let cashierIdx = 0;

    activeEmps.forEach((empDef, idx) => {
      const w = this.workers[idx];
      if (this.pathfinding.isPointBlocked(w.gx, w.gy)) {
        const safe = this.pathfinding.findNearestWalkable(w.gx, w.gy);
        w.gx = safe.gx;
        w.gy = safe.gy;
        w.path = [];
      }

      const deptId = state.employees[empDef.id].assignedDept || 'epicerie';
      const anchor = DEPT_ANCHORS[deptId] || DEPT_ANCHORS.epicerie;
      w.name = empDef.name;
      w.dept = deptId;
      w.empId = empDef.id;
      w.isManager = !!this.stateManager.isSectorManager(empDef.id);

      if (anchor.role === 'cashier' && caisses.length > 0) {
        const c = caisses[cashierIdx++ % caisses.length];
        const post = this.pathfinding.findNearestWalkable(c.gx + c.w * 0.5, c.gy + c.d + 0.75);
        if (Math.hypot(post.gx - w.gx, post.gy - w.gy) > 0.35 && w.path.length === 0) {
          w.path = this.pathfinding.findPath(w.gx, w.gy, post.gx, post.gy);
        }
      } else if (w.path.length === 0) {
        w.wait -= dt;
        if (w.wait <= 0) {
          let chosen: GridPoint | null = null;
          for (let tries = 0; tries < 8; tries++) {
            const rx = anchor.gx + (Math.random() - 0.5) * 9.0;
            const ry = anchor.gy + (Math.random() - 0.5) * 7.0;
            if (!this.pathfinding.isPointBlocked(rx, ry)) {
              chosen = { gx: rx, gy: ry };
              break;
            }
          }
          if (!chosen) chosen = this.pathfinding.findNearestWalkable(anchor.gx, anchor.gy);
          w.path = this.pathfinding.findPath(w.gx, w.gy, chosen.gx, chosen.gy);
          w.wait = 1.6 + Math.random() * 2.5;
        }
      }

      if (w.path.length > 0) {
        const wp = w.path[0];
        const res = this.pathfinding.stepEntityWithCollision(w, wp.gx, wp.gy, 3.4, dt);
        if (res === true) w.path.shift();
        else if (res === 'blocked') {
          w.path = [];
          w.wait = 0.5;
        }
      } else {
        w.moving = false;
      }
    });

    // Clients (Shoppers)
    const desiredShoppers = phase === 'OPEN' ? Math.min(24, 8 + Math.floor(state.storeLevel * 1.1)) : 0;
    if (this.shoppers.length < desiredShoppers && Math.random() < dt * 2.2) {
      const routes: GridPoint[][] = [
        [WALK_NODES.eastBot, WALK_NODES.eastMid1, WALK_NODES.midAve2, WALK_NODES.midAve1, WALK_NODES.westMid, WALK_NODES.westBot],
        [WALK_NODES.eastBot, WALK_NODES.eastMid2, WALK_NODES.northAve2, WALK_NODES.flCross, WALK_NODES.midAve1],
        [WALK_NODES.eastBot, WALK_NODES.eastMid1, WALK_NODES.midAve1, WALK_NODES.flCross, WALK_NODES.westMid]
      ];
      const route = routes[Math.floor(Math.random() * routes.length)];
      const spawnPt = this.pathfinding.findNearestWalkable(WALK_NODES.sasOut.gx, WALK_NODES.sasOut.gy);
      this.shoppers.push({
        gx: spawnPt.gx,
        gy: spawnPt.gy,
        goals: [WALK_NODES.sasIn, WALK_NODES.accueil, ...route, WALK_NODES.galRight, WALK_NODES.sasIn, WALK_NODES.sasOut],
        goalIdx: 0,
        subPath: [],
        wait: 0,
        facingX: -1,
        facingY: -1,
        moving: false,
        isFemale: Math.random() < 0.5,
        seed: Math.random() * 10
      });
    }

    for (let i = this.shoppers.length - 1; i >= 0; i--) {
      const sh = this.shoppers[i];
      if (this.pathfinding.isPointBlocked(sh.gx, sh.gy)) {
        const safe = this.pathfinding.findNearestWalkable(sh.gx, sh.gy);
        sh.gx = safe.gx;
        sh.gy = safe.gy;
        sh.subPath = [];
      }
      if (sh.wait > 0) {
        sh.wait -= dt;
        sh.moving = false;
        continue;
      }
      if (sh.subPath.length === 0) {
        const target = sh.goals[sh.goalIdx];
        if (!target) {
          this.shoppers.splice(i, 1);
          continue;
        }
        sh.subPath = this.pathfinding.findPath(sh.gx, sh.gy, target.gx, target.gy);
        if (sh.subPath.length === 0) {
          sh.goalIdx++;
          continue;
        }
      }
      const wp = sh.subPath[0];
      const res = this.pathfinding.stepEntityWithCollision(sh, wp.gx, wp.gy, 4.2, dt);
      if (res === true) {
        sh.subPath.shift();
        if (sh.subPath.length === 0) {
          sh.wait = 0.45 + Math.random() * 0.9;
          sh.goalIdx++;
        }
      } else if (res === 'blocked') {
        sh.subPath = [];
        sh.goalIdx++;
      }
    }

    // Étincelles de chantier Manu
    if (state.manuQueue.length > 0 && Math.random() < dt * 7) {
      const job = state.manuQueue[0];
      const rawPt = DEPT_ANCHORS[job.dept] || DEPT_ANCHORS.epicerie;
      const pt = this.pathfinding.findNearestWalkable(rawPt.gx, rawPt.gy);
      this.particles.spawnSpark(pt.gx, pt.gy);
    }

    this.particles.update(dt);
  }

  // --- Boucle de Rendu Principale ---

  render(dt: number): void {
    const ctx = this.ctx;
    const state = this.stateManager.get();
    const phase = this.simEngine.getPhase(state.timeMin);

    if (this.pointers.size === 0) {
      this.targetCamX += this.velX;
      this.targetCamY += this.velY;
      this.velX *= 0.88;
      this.velY *= 0.88;
      this.targetCamX = Math.max(-2800, Math.min(2800, this.targetCamX));
      this.targetCamY = Math.max(-2600, Math.min(450, this.targetCamY));
    }
    const lerp = Math.min(1, dt * 10);
    this.camX += (this.targetCamX - this.camX) * lerp;
    this.camY += (this.targetCamY - this.camY) * lerp;
    this.zoom += (this.targetZoom - this.zoom) * lerp;

    const simDt = state.paused ? 0 : dt * Math.min(2.5, state.speedMult);
    this.animTime += dt;
    this.syncEntities(state, simDt);

    // Fond
    const bgGrad = ctx.createLinearGradient(0, 0, 0, this.height);
    bgGrad.addColorStop(0, '#132033');
    bgGrad.addColorStop(0.5, '#1b2c44');
    bgGrad.addColorStop(1, '#0e1726');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Socle
    if (CUSTOM_LAYOUT.map.showPlinth) {
      this.drawIsoQuad(0, 0.8, CUSTOM_LAYOUT.map.w + 0.6, CUSTOM_LAYOUT.map.h + 0.4, -3.5, 'rgba(5, 10, 20, 0.45)');
      this.drawIsoBox(0.4, 0.6, CUSTOM_LAYOUT.map.w - 0.6, CUSTOM_LAYOUT.map.h - 0.4, -2.8, 2.8, '#475569', '#334155', '#1e293b', '#64748b');
    }

    // Sols + Carrelage continu
    CUSTOM_LAYOUT.floors.forEach(fl => {
      this.drawIsoQuad(fl.gx, fl.gy, fl.w, fl.d, 0, fl.color || '#efe5d5', fl.stroke || '#b9a387', 1.2);
      if (fl.style === 'carrelage' || fl.style === 'travertin') {
        ctx.save();
        const p0 = this.iso(fl.gx, fl.gy, 0);
        const p1 = this.iso(fl.gx + fl.w, fl.gy, 0);
        const p2 = this.iso(fl.gx + fl.w, fl.gy + fl.d, 0);
        const p3 = this.iso(fl.gx, fl.gy + fl.d, 0);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.lineTo(p3.x, p3.y);
        ctx.closePath();
        ctx.clip();

        const step = fl.style === 'carrelage' ? 1 : 2;
        ctx.strokeStyle = fl.style === 'carrelage' ? 'rgba(138, 118, 94, 0.28)' : 'rgba(120, 102, 82, 0.24)';
        ctx.lineWidth = Math.max(0.5, 0.85 * this.zoom);
        ctx.beginPath();
        const xStart = Math.floor(fl.gx / step) * step;
        const xEnd = Math.ceil((fl.gx + fl.w) / step) * step;
        const yStart = Math.floor(fl.gy / step) * step;
        const yEnd = Math.ceil((fl.gy + fl.d) / step) * step;
        for (let gx = xStart; gx <= xEnd; gx += step) {
          const a = this.iso(gx, fl.gy, 0);
          const b = this.iso(gx, fl.gy + fl.d, 0);
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
        }
        for (let gy = yStart; gy <= yEnd; gy += step) {
          const a = this.iso(fl.gx, gy, 0);
          const b = this.iso(fl.gx + fl.w, gy, 0);
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
        }
        ctx.stroke();
        ctx.restore();
      }
    });

    // Murs
    CUSTOM_LAYOUT.walls.forEach(wl => {
      if (wl.style === 'brique') {
        this.drawIsoBox(wl.gx, wl.gy, wl.w, wl.d, 0, wl.h || 10, '#e7dfd3', '#a64d36', '#7c3422', 'rgba(40,22,12,0.45)');
      } else {
        this.drawIsoBox(wl.gx, wl.gy, wl.w, wl.d, 0, wl.h || 24, '#efe5d6', '#d8cab6', '#bfa98e', 'rgba(70,50,30,0.4)');
      }
    });

    // Tri en profondeur (Painter's Algorithm) + Frustum Culling
    const renderList: RenderCommand[] = [];
    const overheadList: LayoutObject[] = [];
    const isOpen = phase === 'OPEN';
    const cullMargin = Math.max(180, 260 * this.zoom);

    CUSTOM_LAYOUT.objects.forEach(obj => {
      const cx = obj.gx + obj.w * 0.5;
      const cy = obj.gy + obj.d * 0.5;
      if (!this.isOnScreen(cx, cy, cullMargin)) return;
      if (obj.type === 'charpente') {
        overheadList.push(obj);
      } else {
        renderList.push({
          depth: cx + cy,
          fn: () => this.drawCustomObject(obj, state, isOpen)
        });
      }
    });

    this.workers.forEach(w => {
      if (!this.isOnScreen(w.gx, w.gy, 120)) return;
      renderList.push({
        depth: w.gx + w.gy + 0.3,
        fn: () =>
          this.drawPerson({
            gx: w.gx,
            gy: w.gy,
            isStaff: true,
            empId: w.empId,
            isManager: w.isManager,
            moving: w.moving,
            facingX: w.facingX,
            facingY: w.facingY,
            seed: w.seed,
            label: this.zoom >= 0.35 ? w.name : null
          })
      });
    });

    this.shoppers.forEach(sh => {
      if (!this.isOnScreen(sh.gx, sh.gy, 120)) return;
      renderList.push({
        depth: sh.gx + sh.gy + 0.3,
        fn: () =>
          this.drawPerson({
            gx: sh.gx,
            gy: sh.gy,
            isStaff: false,
            isFemale: sh.isFemale,
            moving: sh.moving,
            facingX: sh.facingX,
            facingY: sh.facingY,
            seed: sh.seed
          })
      });
    });

    if (state.manuQueue.length > 0) {
      const job = state.manuQueue[0];
      const rawPt = DEPT_ANCHORS[job.dept] || DEPT_ANCHORS.epicerie;
      const pt = this.pathfinding.findNearestWalkable(rawPt.gx, rawPt.gy);
      renderList.push({
        depth: pt.gx + pt.gy + 0.6,
        fn: () =>
          this.drawPerson({
            gx: pt.gx,
            gy: pt.gy,
            isStaff: true,
            isManu: true,
            moving: true,
            facingX: -1,
            facingY: 1,
            seed: 1,
            label: `🔨 Manu (${Math.ceil(job.remainingTime)}s)`
          })
      });
    }

    renderList.sort((a, b) => a.depth - b.depth);
    renderList.forEach(item => item.fn());

    overheadList.forEach(obj => {
      this.drawSprite(
        'charpente',
        obj.gx + obj.w * 0.5,
        obj.gy + obj.d * 0.5,
        obj.gz || 30,
        225 * (obj.scale || 1),
        !!obj.flipX,
        0.5,
        0.45,
        1.0
      );
    });

    // Ambiance horaire / soleil
    if (phase === 'PREP') {
      ctx.fillStyle = 'rgba(15, 32, 72, 0.16)';
      ctx.fillRect(0, 0, this.width, this.height);
    } else if (state.timeMin >= 1090) {
      ctx.fillStyle = 'rgba(217, 119, 6, 0.11)';
      ctx.fillRect(0, 0, this.width, this.height);
    } else if (CUSTOM_LAYOUT.map.showSun) {
      const dg = ctx.createRadialGradient(
        this.width * 0.85,
        this.height * 0.12,
        20,
        this.width * 0.72,
        this.height * 0.25,
        Math.max(this.width, this.height) * 0.75
      );
      dg.addColorStop(0, 'rgba(255, 243, 204, 0.14)');
      dg.addColorStop(1, 'rgba(255, 243, 204, 0)');
      ctx.fillStyle = dg;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // Calques Éclairage & Thermique
    if (state.ui.overlayLighting) {
      const glow = Math.min(0.42, 0.16 + (state.upgrades.ren_eclairage_global || 1) * 2 * 0.024);
      const c = this.iso(60.0, 34.0, 0);
      const rg = ctx.createRadialGradient(c.x, c.y, 25, c.x, c.y, 780 * this.zoom);
      rg.addColorStop(0, `rgba(254, 240, 138, ${glow})`);
      rg.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    if (state.ui.overlayThermal) {
      const c1 = this.iso(44.0, 18.0, 0);
      const rg1 = ctx.createRadialGradient(c1.x, c1.y, 20, c1.x, c1.y, 480 * this.zoom);
      rg1.addColorStop(0, 'rgba(56, 189, 248, 0.34)');
      rg1.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = rg1;
      ctx.fillRect(0, 0, this.width, this.height);

      const c2 = this.iso(68.0, 48.0, 0);
      const rg2 = ctx.createRadialGradient(c2.x, c2.y, 20, c2.x, c2.y, 460 * this.zoom);
      rg2.addColorStop(0, 'rgba(251, 146, 60, 0.30)');
      rg2.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = rg2;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // Particules & textes flottants
    this.particles.render(ctx, this.iso, this.zoom);
  }

  // --- Interactions tactiles & souris ---

  private bindEvents(): void {
    const onResize = () => this.resize();
    window.addEventListener('resize', onResize);

    const onPointerDown = (e: PointerEvent) => {
      this.canvas.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.velX = 0;
      this.velY = 0;
      if (this.pointers.size === 1) {
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
        this.dragDist = 0;
      } else if (this.pointers.size === 2) {
        const pts = Array.from(this.pointers.values());
        this.pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        this.pinchStartZoom = this.targetZoom;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        const dx = e.clientX - this.lastDragX;
        const dy = e.clientY - this.lastDragY;
        this.dragDist += Math.hypot(dx, dy);
        this.targetCamX += dx / this.zoom;
        this.targetCamY += dy / this.zoom;
        this.velX = (dx / this.zoom) * 0.6;
        this.velY = (dy / this.zoom) * 0.6;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
      } else if (this.pointers.size === 2) {
        const pts = Array.from(this.pointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (this.pinchStartDist > 10) {
          this.targetZoom = Math.max(
            0.14,
            Math.min(1.85, this.pinchStartZoom * (dist / this.pinchStartDist))
          );
        }
        this.dragDist = 999;
      }
    };

    const onPointerEnd = (e: PointerEvent) => {
      const wasSingle = this.pointers.size === 1;
      this.pointers.delete(e.pointerId);
      if (wasSingle && this.dragDist < 10) {
        const now = Date.now();
        if (now - this.lastTapTime < 280) {
          this.lastTapTime = 0;
          this.resetCamera();
          return;
        }
        this.lastTapTime = now;
      }
      if (wasSingle && this.dragDist < 10 && this.onZoneClickCb) {
        const rect = this.canvas.getBoundingClientRect();
        const g = this.screenToGrid(e.clientX - rect.left, e.clientY - rect.top);
        const hitObj = CUSTOM_LAYOUT.objects.find(
          o => o.type !== 'charpente' && g.gx >= o.gx && g.gx <= o.gx + o.w && g.gy >= o.gy && g.gy <= o.gy + o.d
        );
        if (hitObj) {
          this.onZoneClickCb({
            id: hitObj.id,
            name: hitObj.label || hitObj.type,
            cat: hitObj.cat || 'general'
          });
          return;
        }
        const hitFl = CUSTOM_LAYOUT.floors.find(
          f => g.gx >= f.gx && g.gx <= f.gx + f.w && g.gy >= f.gy && g.gy <= f.gy + f.d
        );
        if (hitFl) {
          this.onZoneClickCb({ id: hitFl.id, name: hitFl.name, cat: 'renovations' });
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      this.zoomBy(e.deltaY > 0 ? 0.90 : 1.11);
    };

    this.canvas.addEventListener('pointerdown', onPointerDown);
    this.canvas.addEventListener('pointermove', onPointerMove);
    this.canvas.addEventListener('pointerup', onPointerEnd);
    this.canvas.addEventListener('pointercancel', onPointerEnd);
    this.canvas.addEventListener('wheel', onWheel, { passive: false });

    this.cleanupListeners.push(
      () => window.removeEventListener('resize', onResize),
      () => this.canvas.removeEventListener('pointerdown', onPointerDown),
      () => this.canvas.removeEventListener('pointermove', onPointerMove),
      () => this.canvas.removeEventListener('pointerup', onPointerEnd),
      () => this.canvas.removeEventListener('pointercancel', onPointerEnd),
      () => this.canvas.removeEventListener('wheel', onWheel)
    );
  }

  destroy(): void {
    this.cleanupListeners.forEach(fn => fn());
    this.cleanupListeners = [];
    this.pointers.clear();
  }
}
