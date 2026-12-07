export class Obstacle {
  /**
   * @param {'wall'|'barrier'|'pillar'} type
   * @param {number} x1
   * @param {number} y1
   * @param {number} x2 (ou radius si pillar)
   * @param {number} y2
   * @param {number} thickness
   */
  constructor(type, x1, y1, x2, y2, thickness = 10) {
    this.id = crypto.randomUUID();
    this.type = type;
    this.x1 = x1;
    this.y1 = y1;
    this.x2 = x2;
    this.y2 = y2;
    this.thickness = thickness;
  }

  // Point le plus proche sur le segment [AB] depuis P(px, py)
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
}