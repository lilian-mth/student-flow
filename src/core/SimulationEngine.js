import { SpatialGrid } from './SpatialGrid.js';
import { Student } from '../entities/Student.js';

export class SimulationEngine {
  constructor() {
    this.grid = new SpatialGrid(24);
    this.students = [];
    this.obstacles = [];
    this.supervisors = [];
    this.spawnZone = { x: 60, y: 150, w: 180, h: 360 };
    this.goalZone = { x: 760, y: 260, w: 120, h: 140 };

    // Paramètres dynamiques
    this.targetStudentCount = 250;
    this.speedMultiplier = 1.0;
    this.checkDuration = 1.2; // Secondes d'arrêt par élève

    // Métriques
    this.isRunning = false;
    this.elapsedTime = 0;
    this.arrivedCount = 0;
    this.maxPressure = 0;
  }

  resetSimulation() {
    this.students = [];
    this.elapsedTime = 0;
    this.arrivedCount = 0;
    this.maxPressure = 0;
    this.supervisors.forEach((s) => (s.busyWith = null));

    // Répartition initiale dans la zone de départ (trottoir/parvis)
    const cols = Math.max(1, Math.floor(this.spawnZone.w / 15));
    for (let i = 0; i < this.targetStudentCount; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const sx = this.spawnZone.x + 12 + col * 15 + (Math.random() - 0.5) * 4;
      const sy = this.spawnZone.y + 12 + ((row * 15) % (this.spawnZone.h - 24)) + (Math.random() - 0.5) * 4;
      this.students.push(new Student(sx, sy, this.speedMultiplier));
    }
  }

  step(dt) {
    if (!this.isRunning) return;
    const clampedDt = Math.min(dt, 0.05);
    this.elapsedTime += clampedDt;

    this.grid.clear();
    for (const s of this.students) {
      if (!s.arrived) this.grid.insert(s);
    }

    const goalCenterX = this.goalZone.x + this.goalZone.w / 2;
    const goalCenterY = this.goalZone.y + this.goalZone.h / 2;
    let currentFrameMaxPressure = 0;

    // 1. Gestion des contrôles Vigipirate par les surveillants
    for (const sup of this.supervisors) {
      if (sup.busyWith && (sup.busyWith.arrived || sup.busyWith.checkTimer <= 0)) {
        sup.busyWith = null;
      }
      if (!sup.busyWith && this.checkDuration > 0) {
        const candidates = this.grid.query(sup.x, sup.y, sup.controlRadius);
        for (const st of candidates) {
          if (!st.arrived && !st.checkedBy.has(sup.id)) {
            const dist = Math.hypot(st.x - sup.x, st.y - sup.y);
            if (dist <= sup.controlRadius) {
              sup.busyWith = st;
              st.checkedBy.add(sup.id);
              st.checkTimer = this.checkDuration;
              break;
            }
          }
        }
      }
    }

    // 2. Calcul des forces physiques sur chaque élève
    for (const st of this.students) {
      if (st.arrived) continue;

      // Vérifier si arrivé dans la cour
      if (
        st.x >= this.goalZone.x &&
        st.x <= this.goalZone.x + this.goalZone.w &&
        st.y >= this.goalZone.y &&
        st.y <= this.goalZone.y + this.goalZone.h
      ) {
        st.arrived = true;
        this.arrivedCount++;
        continue;
      }

      // Si en cours de contrôle par un surveillant -> arrêt temporaire
      if (st.checkTimer > 0) {
        st.checkTimer -= clampedDt;
        st.vx *= 0.2;
        st.vy *= 0.2;
        continue;
      }

      // A. Force d'attraction vers la cible (Desired velocity)
      const toGoalX = goalCenterX - st.x;
      const toGoalY = goalCenterY - st.y;
      const distGoal = Math.hypot(toGoalX, toGoalY) || 1;
      const desiredVx = (toGoalX / distGoal) * st.baseSpeed * this.speedMultiplier;
      const desiredVy = (toGoalY / distGoal) * st.baseSpeed * this.speedMultiplier;

      let fx = (desiredVx - st.vx) * 4.5;
      let fy = (desiredVy - st.vy) * 4.5;
      let contactPressure = 0;

      // B. Répulsion inter-élèves (Social Force + Contact physique)
      const neighbors = this.grid.query(st.x, st.y, st.radius * 3.5);
      for (const other of neighbors) {
        if (other === st || other.arrived) continue;
        const dx = st.x - other.x;
        const dy = st.y - other.y;
        const dist = Math.hypot(dx, dy) || 0.01;
        const minDist = st.radius + other.radius;

        if (dist < minDist * 2.2) {
          const nx = dx / dist;
          const ny = dy / dist;
          // Répulsion sociale douce
          const socialForce = 180 * Math.exp((minDist - dist) / 4);
          fx += nx * socialForce;
          fy += ny * socialForce;

          // Contact physique direct (écrasement)
          if (dist < minDist) {
            const overlap = minDist - dist;
            fx += nx * overlap * 950;
            fy += ny * overlap * 950;
            contactPressure += overlap * 0.35;
          }
        }
      }

      // C. Répulsion murs, barrières Vauban et plots
      for (const obs of this.obstacles) {
        const cp = obs.closestPoint(st.x, st.y);
        const dx = st.x - cp.x;
        const dy = st.y - cp.y;
        const dist = Math.hypot(dx, dy) || 0.01;
        const minDist = st.radius + cp.radius;

        if (dist < minDist + 14) {
          const nx = dx / dist;
          const ny = dy / dist;
          const wallRepulsion = 260 * Math.exp((minDist - dist) / 3.5);
          fx += nx * wallRepulsion;
          fy += ny * wallRepulsion;

          if (dist < minDist) {
            const overlap = minDist - dist;
            fx += nx * overlap * 1600;
            fy += ny * overlap * 1600;
            contactPressure += overlap * 0.6;
          }
        }
      }

      // Intégration vitesse et position
      st.vx += fx * clampedDt;
      st.vy += fy * clampedDt;

      // Limitation vitesse max
      const speed = Math.hypot(st.vx, st.vy);
      const maxAllowed = st.baseSpeed * this.speedMultiplier * 1.3;
      if (speed > maxAllowed) {
        st.vx = (st.vx / speed) * maxAllowed;
        st.vy = (st.vy / speed) * maxAllowed;
      }

      st.x += st.vx * clampedDt;
      st.y += st.vy * clampedDt;
      st.pressure = Math.min(1.5, contactPressure);
      if (st.pressure > currentFrameMaxPressure) {
        currentFrameMaxPressure = st.pressure;
      }
    }

    this.maxPressure = Math.max(this.maxPressure * 0.96, currentFrameMaxPressure);
  }
}