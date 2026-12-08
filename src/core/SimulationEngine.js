import { SpatialGrid } from './SpatialGrid.js';
import { Student } from '../entities/Student.js';
import { Obstacle } from '../entities/Obstacle.js';
import { Supervisor } from '../entities/Supervisor.js';

export class SimulationEngine {
  constructor() {
    this.grid = new SpatialGrid(24);
    this.students = [];
    this.obstacles = [];
    this.supervisors = [];
    this.spawnZone = { x: 60, y: 150, w: 180, h: 360 };
    this.goalZone = { x: 760, y: 260, w: 120, h: 140 };

    this.targetStudentCount = 200;
    this.speedMultiplier = 1.0;
    this.checkDuration = 1.5;

    this.isRunning = false;
    this.isFinished = false;
    this.elapsedTime = 0;
    this.arrivedCount = 0;
    this.maxPressure = 0;

    // Résolution doublée (10px au lieu de 20px) pour des passages fins et précis
    this.NAV_CELL = 10;
    this.flowFields = new Map();
    this.navDirty = true;
  }

  markNavDirty() {
    this.navDirty = true;
    this.flowFields.clear();
  }

  resetSimulation() {
    this.students = [];
    this.elapsedTime = 0;
    this.arrivedCount = 0;
    this.maxPressure = 0;
    this.isFinished = false;
    this.markNavDirty();

    this.supervisors.forEach((s) => {
      s.busyWith = null;
      s.queueCount = 0;
    });

    const cols = Math.max(1, Math.floor(this.spawnZone.w / 15));
    for (let i = 0; i < this.targetStudentCount; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const sx = this.spawnZone.x + 12 + col * 15 + (Math.random() - 0.5) * 4;
      const sy =
        this.spawnZone.y +
        12 +
        ((row * 15) % Math.max(20, this.spawnZone.h - 24)) +
        (Math.random() - 0.5) * 4;
      const st = new Student(sx, sy, this.speedMultiplier);
      // Phase aléatoire pour le bruit de démarche
      st.wanderPhase = Math.random() * Math.PI * 2;
      this.students.push(st);
    }
  }

  getFlowField(key, targetX, targetY, targetRadius = 10) {
    if (!this.navDirty && this.flowFields.has(key)) {
      return this.flowFields.get(key);
    }
    if (this.navDirty) {
      this.flowFields.clear();
      this.navDirty = false;
    }

    let minX = Math.min(this.spawnZone.x, this.goalZone.x, targetX) - 180;
    let minY = Math.min(this.spawnZone.y, this.goalZone.y, targetY) - 180;
    let maxX = Math.max(this.spawnZone.x + this.spawnZone.w, this.goalZone.x + this.goalZone.w, targetX) + 180;
    let maxY = Math.max(this.spawnZone.y + this.spawnZone.h, this.goalZone.y + this.goalZone.h, targetY) + 180;

    for (const obs of this.obstacles) {
      minX = Math.min(minX, obs.x1 - 100, (obs.x2 || obs.x1) - 100);
      minY = Math.min(minY, obs.y1 - 100, (obs.y2 || obs.y1) - 100);
      maxX = Math.max(maxX, obs.x1 + 100, (obs.x2 || obs.x1) + 100);
      maxY = Math.max(maxY, obs.y1 + 100, (obs.y2 || obs.y1) + 100);
    }

    const cs = this.NAV_CELL;
    const gx0 = Math.floor(minX / cs);
    const gy0 = Math.floor(minY / cs);
    const cols = Math.max(10, Math.ceil((maxX - minX) / cs));
    const rows = Math.max(10, Math.ceil((maxY - minY) / cs));

    const blocked = new Uint8Array(cols * rows);
    const dist = new Float32Array(cols * rows);
    dist.fill(Infinity);

    // Marquage des murs avec marge ajustée au rayon d'un élève (6px)
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const wx = (gx0 + c + 0.5) * cs;
        const wy = (gy0 + r + 0.5) * cs;
        for (const obs of this.obstacles) {
          const cp = obs.closestPoint(wx, wy);
          if (Math.hypot(wx - cp.x, wy - cp.y) < cp.radius + 5) {
            blocked[r * cols + c] = 1;
            break;
          }
        }
      }
    }

    const queue = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const wx = (gx0 + c + 0.5) * cs;
        const wy = (gy0 + r + 0.5) * cs;
        let isTarget = false;

        if (key === 'goal') {
          isTarget =
            wx >= this.goalZone.x &&
            wx <= this.goalZone.x + this.goalZone.w &&
            wy >= this.goalZone.y &&
            wy <= this.goalZone.y + this.goalZone.h;
        } else {
          const d = Math.hypot(wx - targetX, wy - targetY);
          isTarget = d <= targetRadius + cs * 0.9;
        }

        if (isTarget) {
          const idx = r * cols + c;
          blocked[idx] = 0;
          dist[idx] = 0;
          queue.push(idx);
        }
      }
    }

    const dirs = [
      [-1, 0, 1],
      [1, 0, 1],
      [0, -1, 1],
      [0, 1, 1],
      [-1, -1, 1.4142],
      [1, -1, 1.4142],
      [-1, 1, 1.4142],
      [1, 1, 1.4142],
    ];

    let head = 0;
    while (head < queue.length) {
      const curr = queue[head++];
      const cr = Math.floor(curr / cols);
      const cc = curr % cols;
      const baseDist = dist[curr];

      for (const [dc, dr, cost] of dirs) {
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
        const nIdx = nr * cols + nc;
        if (blocked[nIdx]) continue;

        if (dc !== 0 && dr !== 0) {
          if (blocked[cr * cols + nc] || blocked[nr * cols + cc]) continue;
        }

        const newDist = baseDist + cost;
        if (newDist < dist[nIdx]) {
          dist[nIdx] = newDist;
          queue.push(nIdx);
        }
      }
    }

    // Pré-calcul d'un champ vectoriel CONTINU (gradient lissé sur 360°)
    const vecX = new Float32Array(cols * rows);
    const vecY = new Float32Array(cols * rows);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        if (blocked[idx] || dist[idx] === 0 || !isFinite(dist[idx])) continue;

        const dLeft = c > 0 && !blocked[idx - 1] && isFinite(dist[idx - 1]) ? dist[idx - 1] : dist[idx] + 0.5;
        const dRight = c < cols - 1 && !blocked[idx + 1] && isFinite(dist[idx + 1]) ? dist[idx + 1] : dist[idx] + 0.5;
        const dUp = r > 0 && !blocked[idx - cols] && isFinite(dist[idx - cols]) ? dist[idx - cols] : dist[idx] + 0.5;
        const dDown = r < rows - 1 && !blocked[idx + cols] && isFinite(dist[idx + cols]) ? dist[idx + cols] : dist[idx] + 0.5;

        // Gradient négatif : pointe vers la diminution continue de distance
        let gx = dLeft - dRight;
        let gy = dUp - dDown;
        const len = Math.hypot(gx, gy);

        if (len > 0.001) {
          vecX[idx] = gx / len;
          vecY[idx] = gy / len;
        } else {
          // Fallback sur les 8 voisins si minimum local plat
          let bestDx = 0, bestDy = 0, minVal = dist[idx];
          for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              if (dr === 0 && dc === 0) continue;
              const nIdx = (r + dr) * cols + (c + dc);
              if (nIdx >= 0 && nIdx < dist.length && dist[nIdx] < minVal) {
                minVal = dist[nIdx];
                bestDx = dc;
                bestDy = dr;
              }
            }
          }
          const bLen = Math.hypot(bestDx, bestDy) || 1;
          vecX[idx] = bestDx / bLen;
          vecY[idx] = bestDy / bLen;
        }
      }
    }

    const field = { gx0, gy0, cols, rows, cs, dist, blocked, vecX, vecY };
    this.flowFields.set(key, field);
    return field;
  }

  // Échantillonnage continu par interpolation bilinéaire du champ vectoriel
  sampleDirection(field, x, y, fallbackX, fallbackY) {
    const fx = x / field.cs - field.gx0 - 0.5;
    const fy = y / field.cs - field.gy0 - 0.5;

    const c0 = Math.floor(fx);
    const r0 = Math.floor(fy);

    if (c0 < 0 || c0 >= field.cols - 1 || r0 < 0 || r0 >= field.rows - 1) {
      const dx = fallbackX - x;
      const dy = fallbackY - y;
      const d = Math.hypot(dx, dy) || 1;
      return { vx: dx / d, vy: dy / d };
    }

    const tx = fx - c0;
    const ty = fy - r0;

    const idx00 = r0 * field.cols + c0;
    const idx10 = r0 * field.cols + (c0 + 1);
    const idx01 = (r0 + 1) * field.cols + c0;
    const idx11 = (r0 + 1) * field.cols + (c0 + 1);

    // Interpolation bilinéaire des composantes X et Y
    const vx =
      (1 - tx) * (1 - ty) * field.vecX[idx00] +
      tx * (1 - ty) * field.vecX[idx10] +
      (1 - tx) * ty * field.vecX[idx01] +
      tx * ty * field.vecX[idx11];

    const vy =
      (1 - tx) * (1 - ty) * field.vecY[idx00] +
      tx * (1 - ty) * field.vecY[idx10] +
      (1 - tx) * ty * field.vecY[idx01] +
      tx * ty * field.vecY[idx11];

    const len = Math.hypot(vx, vy);
    if (len < 0.05) {
      const dx = fallbackX - x;
      const dy = fallbackY - y;
      const d = Math.hypot(dx, dy) || 1;
      return { vx: dx / d, vy: dy / d };
    }

    return { vx: vx / len, vy: vy / len };
  }

  assignSupervisors() {
    if (this.supervisors.length === 0) return;

    for (const sup of this.supervisors) sup.queueCount = 0;
    for (const st of this.students) {
      if (!st.arrived && !st.isChecked && st.assignedSupervisor) {
        if (this.supervisors.includes(st.assignedSupervisor)) {
          st.assignedSupervisor.queueCount++;
        } else {
          st.assignedSupervisor = null;
        }
      }
    }

    for (const st of this.students) {
      if (st.arrived || st.isChecked) continue;
      if (!st.assignedSupervisor) {
        let bestSup = null;
        let bestScore = Infinity;
        for (const sup of this.supervisors) {
          const field = this.getFlowField(sup.id, sup.x, sup.y, sup.controlRadius);
          const c = Math.floor(st.x / field.cs) - field.gx0;
          const r = Math.floor(st.y / field.cs) - field.gy0;
          let pathDist = Math.hypot(sup.x - st.x, sup.y - st.y);
          if (c >= 0 && c < field.cols && r >= 0 && r < field.rows) {
            const cellD = field.dist[r * field.cols + c];
            if (isFinite(cellD)) pathDist = cellD * field.cs;
          }
          const score = pathDist + sup.queueCount * 35;
          if (score < bestScore) {
            bestScore = score;
            bestSup = sup;
          }
        }
        if (bestSup) {
          st.assignedSupervisor = bestSup;
          bestSup.queueCount++;
        }
      }
    }
  }

  step(dt) {
    if (!this.isRunning || this.isFinished) return;
    const clampedDt = Math.min(dt, 0.04);
    this.elapsedTime += clampedDt;

    this.assignSupervisors();

    this.grid.clear();
    for (const s of this.students) {
      if (!s.arrived) this.grid.insert(s);
    }

    const goalCenterX = this.goalZone.x + this.goalZone.w / 2;
    const goalCenterY = this.goalZone.y + this.goalZone.h / 2;
    const goalField = this.getFlowField('goal', goalCenterX, goalCenterY);
    let currentFrameMaxPressure = 0;

    // 1. Contrôle Vigipirate à la frontière du cercle AED
    for (const sup of this.supervisors) {
      if (sup.busyWith && (sup.busyWith.arrived || sup.busyWith.isChecked)) {
        sup.busyWith = null;
      }

      if (!sup.busyWith) {
        const triggerDist = sup.controlRadius + 9;
        const candidates = this.grid.query(sup.x, sup.y, triggerDist + 4);
        let closest = null;
        let minDist = Infinity;

        for (const st of candidates) {
          if (!st.arrived && !st.isChecked && st.checkTimer <= 0) {
            const d = Math.hypot(st.x - sup.x, st.y - sup.y);
            if (d <= triggerDist && d < minDist) {
              minDist = d;
              closest = st;
            }
          }
        }

        if (closest) {
          sup.busyWith = closest;
          closest.assignedSupervisor = sup;
          closest.checkTimer = this.checkDuration;
        }
      }
    }

    // 2. Déplacement guidé par le champ vectoriel + bruit humain naturel
    for (const st of this.students) {
      if (st.arrived) continue;

      if (st.checkTimer > 0) {
        st.checkTimer -= clampedDt;
        st.vx = 0;
        st.vy = 0;
        if (st.checkTimer <= 0) {
          st.isChecked = true;
          if (st.assignedSupervisor && st.assignedSupervisor.busyWith === st) {
            st.assignedSupervisor.busyWith = null;
          }
        }
        continue;
      }

      let dir;
      if (!st.isChecked && st.assignedSupervisor) {
        const sup = st.assignedSupervisor;
        const supField = this.getFlowField(sup.id, sup.x, sup.y, sup.controlRadius);
        dir = this.sampleDirection(supField, st.x, st.y, sup.x, sup.y);
      } else {
        dir = this.sampleDirection(goalField, st.x, st.y, goalCenterX, goalCenterY);
      }

      // Ajout d'un bruit de démarche organique (oscillation latérale + micro-variations)
      st.wanderPhase = (st.wanderPhase || 0) + clampedDt * (2.5 + Math.random() * 1.5);
      const lateralNoise = Math.sin(st.wanderPhase) * 0.22 + (Math.random() - 0.5) * 0.14;
      // Vecteur perpendiculaire (-dir.vy, dir.vx) pour décaler légèrement la trajectoire
      const noisyVx = dir.vx - dir.vy * lateralNoise;
      const noisyVy = dir.vy + dir.vx * lateralNoise;
      const nLen = Math.hypot(noisyVx, noisyVy) || 1;

      const desiredSpeed = st.baseSpeed * this.speedMultiplier;
      const desiredVx = (noisyVx / nLen) * desiredSpeed;
      const desiredVy = (noisyVy / nLen) * desiredSpeed;

      const steerFactor = Math.min(1, clampedDt * 10);
      st.vx += (desiredVx - st.vx) * steerFactor;
      st.vy += (desiredVy - st.vy) * steerFactor;

      // Évitement latéral doux entre élèves
      const neighbors = this.grid.query(st.x, st.y, st.radius * 3);
      for (const other of neighbors) {
        if (other === st || other.arrived) continue;
        const dx = st.x - other.x;
        const dy = st.y - other.y;
        const dist = Math.hypot(dx, dy) || 0.01;
        const comfortDist = (st.radius + other.radius) * 1.35;
        if (dist < comfortDist) {
          const push = ((comfortDist - dist) / comfortDist) * 24 * clampedDt;
          st.vx += (dx / dist) * push;
          st.vy += (dy / dist) * push;
        }
      }

      const spd = Math.hypot(st.vx, st.vy);
      if (spd > desiredSpeed) {
        st.vx = (st.vx / spd) * desiredSpeed;
        st.vy = (st.vy / spd) * desiredSpeed;
      }

      st.x += st.vx * clampedDt;
      st.y += st.vy * clampedDt;
      st.pressure = 0;
    }

    // 3. Résolution de collisions rigides
    for (let iter = 0; iter < 3; iter++) {
      this.grid.clear();
      for (const s of this.students) {
        if (!s.arrived) this.grid.insert(s);
      }

      for (const st of this.students) {
        if (st.arrived) continue;

        const neighbors = this.grid.query(st.x, st.y, st.radius * 2.5);
        for (const other of neighbors) {
          if (other === st || other.arrived) continue;
          const dx = st.x - other.x;
          const dy = st.y - other.y;
          const dist = Math.hypot(dx, dy) || 0.001;
          const minDist = st.radius + other.radius;
          if (dist < minDist) {
            const overlap = minDist - dist;
            const nx = dx / dist;
            const ny = dy / dist;
            if (st.checkTimer > 0) {
              other.x -= nx * overlap;
              other.y -= ny * overlap;
            } else if (other.checkTimer > 0) {
              st.x += nx * overlap;
              st.y += ny * overlap;
            } else {
              st.x += nx * overlap * 0.5;
              st.y += ny * overlap * 0.5;
              other.x -= nx * overlap * 0.5;
              other.y -= ny * overlap * 0.5;
            }
            st.pressure = Math.min(1.5, st.pressure + overlap * 0.25);
          }
        }

        for (const sup of this.supervisors) {
          const dx = st.x - sup.x;
          const dy = st.y - sup.y;
          const dist = Math.hypot(dx, dy) || 0.001;
          const effectiveRadius = st.isChecked ? sup.bodyRadius : sup.controlRadius;
          const minDist = st.radius + effectiveRadius;

          if (dist < minDist) {
            const overlap = minDist - dist;
            st.x += (dx / dist) * overlap;
            st.y += (dy / dist) * overlap;
          }
        }

        for (const obs of this.obstacles) {
          const cp = obs.closestPoint(st.x, st.y);
          const dx = st.x - cp.x;
          const dy = st.y - cp.y;
          const dist = Math.hypot(dx, dy) || 0.001;
          const minDist = st.radius + cp.radius;
          if (dist < minDist) {
            const overlap = minDist - dist;
            st.x += (dx / dist) * overlap;
            st.y += (dy / dist) * overlap;
            st.pressure = Math.min(1.5, st.pressure + overlap * 0.4);
          }
        }

        if (!st.isChecked && this.supervisors.length > 0) {
          const gz = this.goalZone;
          if (
            st.x + st.radius > gz.x &&
            st.x - st.radius < gz.x + gz.w &&
            st.y + st.radius > gz.y &&
            st.y - st.radius < gz.y + gz.h
          ) {
            const penLeft = st.x + st.radius - gz.x;
            const penRight = gz.x + gz.w - (st.x - st.radius);
            const penTop = st.y + st.radius - gz.y;
            const penBottom = gz.y + gz.h - (st.y - st.radius);
            const minPen = Math.min(penLeft, penRight, penTop, penBottom);
            if (minPen === penLeft) st.x = gz.x - st.radius;
            else if (minPen === penRight) st.x = gz.x + gz.w + st.radius;
            else if (minPen === penTop) st.y = gz.y - st.radius;
            else st.y = gz.y + gz.h + st.radius;
          }
        }

        if (st.pressure > currentFrameMaxPressure) {
          currentFrameMaxPressure = st.pressure;
        }
      }
    }

    for (const st of this.students) {
      if (st.arrived) continue;
      if (st.isChecked || this.supervisors.length === 0) {
        if (
          st.x >= this.goalZone.x &&
          st.x <= this.goalZone.x + this.goalZone.w &&
          st.y >= this.goalZone.y &&
          st.y <= this.goalZone.y + this.goalZone.h
        ) {
          st.arrived = true;
          this.arrivedCount++;
        }
      }
    }

    this.maxPressure = Math.max(this.maxPressure * 0.94, currentFrameMaxPressure);

    if (this.students.length > 0 && this.arrivedCount >= this.students.length) {
      this.isRunning = false;
      this.isFinished = true;
    }
  }

  exportDesign() {
    return JSON.stringify(
      {
        version: 2,
        targetStudentCount: this.targetStudentCount,
        speedMultiplier: this.speedMultiplier,
        checkDuration: this.checkDuration,
        spawnZone: this.spawnZone,
        goalZone: this.goalZone,
        obstacles: this.obstacles.map((o) => ({
          type: o.type,
          x1: o.x1,
          y1: o.y1,
          x2: o.x2,
          y2: o.y2,
          thickness: o.thickness,
        })),
        supervisors: this.supervisors.map((s) => ({ x: s.x, y: s.y })),
      },
      null,
      2
    );
  }

  importDesign(jsonString) {
    const data = JSON.parse(jsonString);
    if (data.spawnZone) this.spawnZone = data.spawnZone;
    if (data.goalZone) this.goalZone = data.goalZone;
    if (typeof data.targetStudentCount === 'number') this.targetStudentCount = data.targetStudentCount;
    if (typeof data.speedMultiplier === 'number') this.speedMultiplier = data.speedMultiplier;
    if (typeof data.checkDuration === 'number') this.checkDuration = data.checkDuration;

    this.obstacles = (data.obstacles || []).map(
      (o) => new Obstacle(o.type, o.x1, o.y1, o.x2, o.y2, o.thickness)
    );
    this.supervisors = (data.supervisors || []).map((s) => new Supervisor(s.x, s.y));
    this.isRunning = false;
    this.resetSimulation();
  }
}