import Phaser from 'phaser';
import { Obstacle } from '../entities/Obstacle.js';
import { Supervisor } from '../entities/Supervisor.js';

export class EditorScene extends Phaser.Scene {
  constructor(engine, onStatsUpdate) {
    super('EditorScene');
    this.engine = engine;
    this.onStatsUpdate = onStatsUpdate;

    this.GRID_SIZE = 20;
    this.activeTool = 'wall';
    this.rotationAngle = 0; // Radians pour barrières Vauban
    this.dragStart = null;
    this.pointerPos = { x: 0, y: 0 };
  }

  create() {
    this.gfxGrid = this.add.graphics();
    this.gfxZones = this.add.graphics();
    this.gfxObstacles = this.add.graphics();
    this.gfxStudents = this.add.graphics();
    this.gfxPreview = this.add.graphics();

    this.loadSchoolPreset();

    // Désactiver menu contextuel sur clic droit
    this.input.mouse.disableContextMenu();

    // Suivi souris aimanté à la grille
    this.input.on('pointermove', (pointer) => {
      this.pointerPos = {
        x: Math.round(pointer.x / this.GRID_SIZE) * this.GRID_SIZE,
        y: Math.round(pointer.y / this.GRID_SIZE) * this.GRID_SIZE,
      };
    });

    // Rotation à la molette (pour barrières Vauban)
    this.input.on('wheel', (pointer, gameObjects, deltaX, deltaY) => {
      this.rotationAngle += deltaY > 0 ? Math.PI / 12 : -Math.PI / 12;
    });

    // Clic souris
    this.input.on('pointerdown', (pointer) => {
      const snapX = Math.round(pointer.x / this.GRID_SIZE) * this.GRID_SIZE;
      const snapY = Math.round(pointer.y / this.GRID_SIZE) * this.GRID_SIZE;

      // Clic droit = suppression de l'élément proche
      if (pointer.rightButtonDown()) {
        this.deleteAt(pointer.x, pointer.y);
        return;
      }

      if (this.activeTool === 'wall' || this.activeTool === 'spawn' || this.activeTool === 'goal') {
        this.dragStart = { x: snapX, y: snapY };
      } else if (this.activeTool === 'barrier') {
        const len = 50;
        const dx = Math.cos(this.rotationAngle) * (len / 2);
        const dy = Math.sin(this.rotationAngle) * (len / 2);
        this.engine.obstacles.push(
          new Obstacle('barrier', snapX - dx, snapY - dy, snapX + dx, snapY + dy, 8)
        );
      } else if (this.activeTool === 'pillar') {
        this.engine.obstacles.push(new Obstacle('pillar', snapX, snapY, 14, 0, 14));
      } else if (this.activeTool === 'supervisor') {
        this.engine.supervisors.push(new Supervisor(snapX, snapY));
      }
    });

    // Relâchement glisser-déposer (murs et zones)
    this.input.on('pointerup', (pointer) => {
      if (!this.dragStart) return;
      const snapX = Math.round(pointer.x / this.GRID_SIZE) * this.GRID_SIZE;
      const snapY = Math.round(pointer.y / this.GRID_SIZE) * this.GRID_SIZE;

      if (this.activeTool === 'wall') {
        if (snapX !== this.dragStart.x || snapY !== this.dragStart.y) {
          this.engine.obstacles.push(
            new Obstacle('wall', this.dragStart.x, this.dragStart.y, snapX, snapY, 14)
          );
        }
      } else if (this.activeTool === 'spawn' || this.activeTool === 'goal') {
        const x = Math.min(this.dragStart.x, snapX);
        const y = Math.min(this.dragStart.y, snapY);
        const w = Math.max(40, Math.abs(snapX - this.dragStart.x));
        const h = Math.max(40, Math.abs(snapY - this.dragStart.y));
        if (this.activeTool === 'spawn') {
          this.engine.spawnZone = { x, y, w, h };
          this.engine.resetSimulation();
        } else {
          this.engine.goalZone = { x, y, w, h };
        }
      }

      this.dragStart = null;
    });
  }

  deleteAt(x, y) {
    // Supprimer un surveillant proche
    this.engine.supervisors = this.engine.supervisors.filter(
      (s) => Math.hypot(s.x - x, s.y - y) > 22
    );
    // Supprimer un obstacle proche
    this.engine.obstacles = this.engine.obstacles.filter((obs) => {
      const cp = obs.closestPoint(x, y);
      return Math.hypot(cp.x - x, cp.y - y) > cp.radius + 12;
    });
  }

  loadSchoolPreset() {
    this.engine.obstacles = [
      // Façade du collège avec ouverture centrale (portail de 80px)
      new Obstacle('wall', 480, 60, 480, 280, 16),
      new Obstacle('wall', 480, 360, 480, 580, 16),
      // Murs latéraux de la cour
      new Obstacle('wall', 480, 60, 900, 60, 16),
      new Obstacle('wall', 480, 580, 900, 580, 16),
      new Obstacle('wall', 900, 60, 900, 580, 16),
    ];

    this.engine.supervisors = [
      new Supervisor(500, 295),
      new Supervisor(500, 345),
    ];

    this.engine.spawnZone = { x: 80, y: 120, w: 260, h: 400 };
    this.engine.goalZone = { x: 740, y: 220, w: 120, h: 200 };
    this.engine.resetSimulation();
  }

  clearAll() {
    this.engine.obstacles = [];
    this.engine.supervisors = [];
    this.engine.resetSimulation();
  }

  update(time, delta) {
    this.engine.step(delta / 1000);
    this.renderWorld();
    this.onStatsUpdate();
  }

  renderWorld() {
    const w = this.scale.width;
    const h = this.scale.height;

    // 1. Grille de fond
    this.gfxGrid.clear();
    this.gfxGrid.lineStyle(1, 0x1e293b, 0.8);
    for (let x = 0; x < w; x += this.GRID_SIZE) {
      this.gfxGrid.moveTo(x, 0);
      this.gfxGrid.lineTo(x, h);
    }
    for (let y = 0; y < h; y += this.GRID_SIZE) {
      this.gfxGrid.moveTo(0, y);
      this.gfxGrid.lineTo(w, y);
    }
    this.gfxGrid.strokePath();

    // 2. Zones Spawn & Arrivée
    this.gfxZones.clear();
    const sp = this.engine.spawnZone;
    this.gfxZones.fillStyle(0x3b82f6, 0.14);
    this.gfxZones.lineStyle(2, 0x3b82f6, 0.6);
    this.gfxZones.fillRect(sp.x, sp.y, sp.w, sp.h);
    this.gfxZones.strokeRect(sp.x, sp.y, sp.w, sp.h);

    const gl = this.engine.goalZone;
    this.gfxZones.fillStyle(0x10b981, 0.16);
    this.gfxZones.lineStyle(2, 0x10b981, 0.7);
    this.gfxZones.fillRect(gl.x, gl.y, gl.w, gl.h);
    this.gfxZones.strokeRect(gl.x, gl.y, gl.w, gl.h);

    // 3. Obstacles et Surveillants
    this.gfxObstacles.clear();
    for (const obs of this.engine.obstacles) {
      if (obs.type === 'wall') {
        this.gfxObstacles.lineStyle(obs.thickness, 0x94a3b8, 1);
        this.gfxObstacles.beginPath();
        this.gfxObstacles.moveTo(obs.x1, obs.y1);
        this.gfxObstacles.lineTo(obs.x2, obs.y2);
        this.gfxObstacles.strokePath();
      } else if (obs.type === 'barrier') {
        this.gfxObstacles.lineStyle(obs.thickness, 0xf97316, 1);
        this.gfxObstacles.beginPath();
        this.gfxObstacles.moveTo(obs.x1, obs.y1);
        this.gfxObstacles.lineTo(obs.x2, obs.y2);
        this.gfxObstacles.strokePath();
      } else if (obs.type === 'pillar') {
        this.gfxObstacles.fillStyle(0xe2e8f0, 1);
        this.gfxObstacles.fillCircle(obs.x1, obs.y1, obs.x2);
      }
    }

    for (const sup of this.engine.supervisors) {
      this.gfxObstacles.fillStyle(0x38bdf8, 0.15);
      this.gfxObstacles.lineStyle(1.5, 0x38bdf8, 0.7);
      this.gfxObstacles.fillCircle(sup.x, sup.y, sup.controlRadius);
      this.gfxObstacles.strokeCircle(sup.x, sup.y, sup.controlRadius);

      this.gfxObstacles.fillStyle(0x0284c7, 1);
      this.gfxObstacles.fillCircle(sup.x, sup.y, 8);
    }

    // 4. Élèves (couleur selon la pression physique subie)
    this.gfxStudents.clear();
    for (const st of this.engine.students) {
      if (st.arrived) continue;
      let color = 0x22c55e; // Vert : fluide
      if (st.checkTimer > 0) {
        color = 0x38bdf8; // Bleu clair : en cours de contrôle Vigipirate
      } else if (st.pressure > 0.75) {
        color = 0xef4444; // Rouge : danger écrasement
      } else if (st.pressure > 0.25) {
        color = 0xf59e0b; // Orange : ralentissement / compression
      }
      this.gfxStudents.fillStyle(color, 1);
      this.gfxStudents.fillCircle(st.x, st.y, st.radius);
    }

    // 5. Prévisualisation outil sous le curseur
    this.gfxPreview.clear();
    const { x, y } = this.pointerPos;
    if (this.dragStart && (this.activeTool === 'wall' || this.activeTool === 'spawn' || this.activeTool === 'goal')) {
      if (this.activeTool === 'wall') {
        this.gfxPreview.lineStyle(14, 0x94a3b8, 0.5);
        this.gfxPreview.beginPath();
        this.gfxPreview.moveTo(this.dragStart.x, this.dragStart.y);
        this.gfxPreview.lineTo(x, y);
        this.gfxPreview.strokePath();
      } else {
        this.gfxPreview.lineStyle(2, 0xffffff, 0.6);
        this.gfxPreview.strokeRect(
          Math.min(this.dragStart.x, x),
          Math.min(this.dragStart.y, y),
          Math.abs(x - this.dragStart.x),
          Math.abs(y - this.dragStart.y)
        );
      }
    } else if (this.activeTool === 'barrier') {
      const dx = Math.cos(this.rotationAngle) * 25;
      const dy = Math.sin(this.rotationAngle) * 25;
      this.gfxPreview.lineStyle(8, 0xf97316, 0.5);
      this.gfxPreview.beginPath();
      this.gfxPreview.moveTo(x - dx, y - dy);
      this.gfxPreview.lineTo(x + dx, y + dy);
      this.gfxPreview.strokePath();
    } else if (this.activeTool === 'pillar') {
      this.gfxPreview.fillStyle(0xe2e8f0, 0.5);
      this.gfxPreview.fillCircle(x, y, 14);
    } else if (this.activeTool === 'supervisor') {
      this.gfxPreview.lineStyle(1.5, 0x38bdf8, 0.5);
      this.gfxPreview.strokeCircle(x, y, 34);
    }
  }
}