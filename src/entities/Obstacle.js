export class Obstacle {
  constructor(type, x1, y1, x2, y2, thickness = 10) {
    this.id = crypto.randomUUID();
    this.type = type; // 'wall' | 'barrier' | 'pillar'
    this.x1 = x1;
    this.y1 = y1;
    this.x2 = x2; // rayon si pillar
    this.y2 = y2;
    this.thickness = thickness;
  }

  closestPoint(px, py) {
    if (this.type === 'pillar') {
      return { x: this.x1, y: this.y1, radius: this.x2 };
    }
    const dx = this.x2 - this.x1;
    const dy = this.y2 - this.y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return { x: this.x1, y: this.y1, radius: this.thickness / 2 };

    let t = ((px - this.x1) * dx + (py - this.y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    return {
      x: this.x1 + t * dx,
      y: this.y1 + t * dy,
      radius: this.thickness / 2,
    };
  }

  moveBy(dx, dy) {
    this.x1 += dx;
    this.y1 += dy;
    if (this.type !== 'pillar') {
      this.x2 += dx;
      this.y2 += dy;
    }
  }

  rotateAround(cx, cy, angleRad) {
    if (this.type === 'pillar') return;
    const cos = Math.cos(angleRad);
    const sin = Math.sin(angleRad);
    const rot = (x, y) => ({
      x: cx + (x - cx) * cos - (y - cy) * sin,
      y: cy + (x - cx) * sin + (y - cy) * cos,
    });
    const p1 = rot(this.x1, this.y1);
    const p2 = rot(this.x2, this.y2);
    this.x1 = p1.x;
    this.y1 = p1.y;
    this.x2 = p2.x;
    this.y2 = p2.y;
  }
}