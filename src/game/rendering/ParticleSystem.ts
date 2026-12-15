// ============================================================================
// PARTICLE SYSTEM — Étincelles de chantier Manu, Confettis & Textes Flottants
// ============================================================================

import { DEPT_ANCHORS } from '../config';

export interface ScreenPoint {
  x: number;
  y: number;
}

export type IsoProjector = (gx: number, gy: number, gz?: number) => ScreenPoint;

interface SparkParticle {
  gx: number;
  gy: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

interface ConfettiParticle {
  gx: number;
  gy: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rot: number;
  vrot: number;
  color: string;
  life: number;
}

interface FloatTextParticle {
  gx: number;
  gy: number;
  z: number;
  text: string;
  color: string;
  life: number;
}

const CONFETTI_COLORS = ['#fde047', '#38bdf8', '#4ade80', '#f472b6', '#fb923c', '#ffffff'];

export class ParticleSystem {
  private sparks: SparkParticle[] = [];
  private confetti: ConfettiParticle[] = [];
  private floatTexts: FloatTextParticle[] = [];

  spawnSpark(gx: number, gy: number): void {
    this.sparks.push({
      gx,
      gy,
      z: 20,
      vx: (Math.random() - 0.5) * 1.8,
      vy: (Math.random() - 0.5) * 1.8,
      vz: 16 + Math.random() * 12,
      life: 0.5
    });
  }

  spawnConfetti(zone: string, count = 22): void {
    const pt = DEPT_ANCHORS[zone] || DEPT_ANCHORS.caisses;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.2 + Math.random() * 3.5;
      this.confetti.push({
        gx: pt.gx + (Math.random() - 0.5) * 1.2,
        gy: pt.gy + (Math.random() - 0.5) * 1.2,
        z: 18 + Math.random() * 14,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        vz: 22 + Math.random() * 24,
        rot: Math.random() * 6.28,
        vrot: (Math.random() - 0.5) * 12,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        life: 1.1 + Math.random() * 0.7
      });
    }
  }

  spawnFloatText(zone: string, text: string, color = '#fde047'): void {
    const pt = DEPT_ANCHORS[zone] || DEPT_ANCHORS.caisses;
    this.floatTexts.push({
      gx: pt.gx + (Math.random() - 0.5) * 1.6,
      gy: pt.gy + (Math.random() - 0.5) * 1.4,
      z: 28,
      text,
      color,
      life: 1.5
    });
  }

  update(dt: number): void {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.gx += sp.vx * dt;
      sp.gy += sp.vy * dt;
      sp.z += sp.vz * dt;
      sp.vz -= 52 * dt;
      sp.life -= dt;
      if (sp.life <= 0) this.sparks.splice(i, 1);
    }

    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const cf = this.confetti[i];
      cf.gx += cf.vx * dt;
      cf.gy += cf.vy * dt;
      cf.z += cf.vz * dt;
      cf.vz -= 46 * dt;
      cf.rot += cf.vrot * dt;
      cf.life -= dt;
      if (cf.life <= 0 || cf.z < 0) this.confetti.splice(i, 1);
    }

    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const ft = this.floatTexts[i];
      ft.life -= dt;
      ft.z += dt * 22;
      if (ft.life <= 0) this.floatTexts.splice(i, 1);
    }
  }

  render(ctx: CanvasRenderingContext2D, iso: IsoProjector, zoom: number): void {
    this.sparks.forEach(sp => {
      const p = iso(sp.gx, sp.gy, sp.z);
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.5 * zoom, 0, Math.PI * 2);
      ctx.fill();
    });

    this.confetti.forEach(cf => {
      const p = iso(cf.gx, cf.gy, cf.z);
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, cf.life));
      ctx.translate(p.x, p.y);
      ctx.rotate(cf.rot);
      ctx.fillStyle = cf.color;
      const sz = Math.max(3, 5.5 * zoom);
      ctx.fillRect(-sz * 0.5, -sz * 0.3, sz, sz * 0.6);
      ctx.restore();
    });

    this.floatTexts.forEach(ft => {
      const p = iso(ft.gx, ft.gy, ft.z);
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, ft.life));
      ctx.font = `900 ${Math.max(11, Math.round(13 * zoom))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3.2;
      ctx.strokeText(ft.text, p.x, p.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, p.x, p.y);
      ctx.restore();
    });
  }
}
