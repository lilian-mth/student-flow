import Phaser from 'phaser';
import { Obstacle } from '../entities/Obstacle.js';
import { Supervisor } from '../entities/Supervisor.js';

export class EditorScene extends Phaser.Scene {
  constructor(engine, onStatsUpdate) {
    super('EditorScene');
    this.engine = engine;
    this.onStatsUpdate = onStatsUpdate;

    this.GRID_SIZE = 20;
    this.activeTool = 'select';
    this.rotationAngle = 0;

    // Options de visualisation
    this.colorMode = 'control'; // 'control' | 'pressure'
    this.showVectors = false;
    this.vectorTarget = 'supervisor'; // 'supervisor' | 'goal'

    // État sélection & interaction
    this.selectedItems = [];
    this.selectionBox = null;
    this.isMovingSelection = false;
    this.lastDragWorld = null;
    this.dragStart = null;
    this.pointerWorld = { x: 0, y: 0 };

    // Pan caméra
    this.isPanning = false;
    this.panStart = { x: 0, y: 0 };
  }

  create() {
    this.gfxGrid = this.add.graphics();
    this.gfxVectors = this.add.graphics();
    this.gfxZones = this.add.graphics();
    this.gfxObstacles = this.add.graphics();
    this.gfxStudents = this.add.graphics();
    this.gfxPreview = this.add.graphics();

    this.loadSchoolPreset();
    this.input.mouse.disableContextMenu();

    // Raccourcis clavier
    this.input.keyboard.on('keydown-R', () => {
      if (this.selectedItems.length > 0) {
        const center = this.getSelectionCenter();
        this.selectedItems.forEach((item) => {
          if (item.rotateAround) item.rotateAround(center.x, center.y, Math.PI / 12);
        });
        this.engine.markNavDirty();
      } else {
        this.rotationAngle += Math.PI / 12;
      }
    });

    const deleteSelected = () => {
      if (this.selectedItems.length === 0) return;
      this.engine.obstacles = this.engine.obstacles.filter((o) => !this.selectedItems.includes(o));
      this.engine.supervisors = this.engine.supervisors.filter((s) => !this.selectedItems.includes(s));
      this.selectedItems = [];
      this.engine.markNavDirty();
    };
    this.input.keyboard.on('keydown-DELETE', deleteSelected);
    this.input.keyboard.on('keydown-BACKSPACE', deleteSelected);

    // Zoom molette
    this.input.on('wheel', (pointer, gameObjects, deltaX, deltaY) => {
      const cam = this.cameras.main;
      const worldBefore = cam.getWorldPoint(pointer.x, pointer.y);
      const zoomFactor = deltaY > 0 ? 0.9 : 1.1;
      cam.zoom = Phaser.Math.Clamp(cam.zoom * zoomFactor, 0.35, 3.0);
      cam.preRender();
      const worldAfter = cam.getWorldPoint(pointer.x, pointer.y);
      cam.scrollX += worldBefore.x - worldAfter.x;
      cam.scrollY += worldBefore.y - worldAfter.y;
    });

    // Déplacement souris
    this.input.on('pointermove', (pointer) => {
      const cam = this.cameras.main;
      if (this.isPanning) {
        cam.scrollX -= (pointer.x - this.panStart.x) / cam.zoom;
        cam.scrollY -= (pointer.y - this.panStart.y) / cam.zoom;
        this.panStart = { x: pointer.x, y: pointer.y };
        return;
      }

      const wp = cam.getWorldPoint(pointer.x, pointer.y);
      this.pointerWorld = {
        x: Math.round(wp.x / this.GRID_SIZE) * this.GRID_SIZE,
        y: Math.round(wp.y / this.GRID_SIZE) * this.GRID_SIZE,
        rawX: wp.x,
        rawY: wp.y,
      };

      if (this.isMovingSelection && this.lastDragWorld) {
        const dx = this.pointerWorld.x - this.lastDragWorld.x;
        const dy = this.pointerWorld.y - this.lastDragWorld.y;
        if (dx !== 0 || dy !== 0) {
          this.selectedItems.forEach((item) => item.moveBy(dx, dy));
          this.lastDragWorld = { x: this.pointerWorld.x, y: this.pointerWorld.y };
          this.engine.markNavDirty();
        }
      } else if (this.selectionBox) {
        this.selectionBox.x2 = wp.x;
        this.selectionBox.y2 = wp.y;
      }
    });

    // Clic souris
    this.input.on('pointerdown', (pointer) => {
      const cam = this.cameras.main;
      const wp = cam.getWorldPoint(pointer.x, pointer.y);
      const snapX = Math.round(wp.x / this.GRID_SIZE) * this.GRID_SIZE;
      const snapY = Math.round(wp.y / this.GRID_SIZE) * this.GRID_SIZE;

      if (pointer.middleButtonDown()) {
        this.isPanning = true;
        this.panStart = { x: pointer.x, y: pointer.y };
        return;
      }

      if (pointer.rightButtonDown()) {
        this.deleteAt(wp.x, wp.y);
        return;
      }

      if (this.activeTool === 'select') {
        const hit = this.findItemAt(wp.x, wp.y);
        if (hit) {
          if (!this.selectedItems.includes(hit)) {
            this.selectedItems = pointer.event.shiftKey ? [...this.selectedItems, hit] : [hit];
          }
          this.isMovingSelection = true;
          this.lastDragWorld = { x: snapX, y: snapY };
        } else {
          if (!pointer.event.shiftKey) this.selectedItems = [];
          this.selectionBox = { x1: wp.x, y1: wp.y, x2: wp.x, y2: wp.y };
        }
        return;
      }

      this.selectedItems = [];

      if (this.activeTool === 'wall' || this.activeTool === 'spawn' || this.activeTool === 'goal') {
        this.dragStart = { x: snapX, y: snapY };
      } else if (this.activeTool === 'barrier') {
        const len = 50;
        const dx = Math.cos(this.rotationAngle) * (len / 2);
        const dy = Math.sin(this.rotationAngle) * (len / 2);
        this.engine.obstacles.push(
          new Obstacle('barrier', snapX - dx, snapY - dy, snapX + dx, snapY + dy, 8)
        );
        this.engine.markNavDirty();
      } else if (this.activeTool === 'pillar') {
        this.engine.obstacles.push(new Obstacle('pillar', snapX, snapY, 14, 0, 14));
        this.engine.markNavDirty();
      } else if (this.activeTool === 'supervisor') {
        this.engine.supervisors.push(new Supervisor(snapX, snapY));
        this.engine.markNavDirty();
      }
    });

    // Relâchement clic
    this.input.on('pointerup', (pointer) => {
      if (this.isPanning) {
        this.isPanning = false;
        return;
      }
      if (this.isMovingSelection) {
        this.isMovingSelection = false;
        this.lastDragWorld = null;
        return;
      }
      if (this.selectionBox) {
        this.selectItemsInBox(this.selectionBox);
        this.selectionBox = null;
        return;
      }

      if (!this.dragStart) return;
      const wp = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      const snapX = Math.round(wp.x / this.GRID_SIZE) * this.GRID_SIZE;
      const snapY = Math.round(wp.y / this.GRID_SIZE) * this.GRID_SIZE;

      if (this.activeTool === 'wall') {
        if (snapX !== this.dragStart.x || snapY !== this.dragStart.y) {
          this.engine.obstacles.push(
            new Obstacle('wall', this.dragStart.x, this.dragStart.y, snapX, snapY, 14)
          );
          this.engine.markNavDirty();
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
          this.engine.markNavDirty();
        }
      }

      this.dragStart = null;
    });
  }

  findItemAt(x, y) {
    for (const sup of this.engine.supervisors) {
      if (Math.hypot(sup.x - x, sup.y - y) <= 22) return sup;
    }
    for (const obs of this.engine.obstacles) {
      const cp = obs.closestPoint(x, y);
      if (Math.hypot(cp.x - x, cp.y - y) <= cp.radius + 10) return obs;
    }
    return null;
  }

  selectItemsInBox(box) {
    const minX = Math.min(box.x1, box.x2);
    const maxX = Math.max(box.x1, box.x2);
    const minY = Math.min(box.y1, box.y2);
    const maxY = Math.max(box.y1, box.y2);

    const inside = (x, y) => x >= minX && x <= maxX && y >= minY && y <= maxY;

    const hits = [];
    for (const sup of this.engine.supervisors) {
      if (inside(sup.x, sup.y)) hits.push(sup);
    }
    for (const obs of this.engine.obstacles) {
      const midX = obs.type === 'pillar' ? obs.x1 : (obs.x1 + obs.x2) / 2;
      const midY = obs.type === 'pillar' ? obs.y1 : (obs.y1 + obs.y2) / 2;
      if (inside(obs.x1, obs.y1) || inside(midX, midY)) hits.push(obs);
    }
    this.selectedItems = [...new Set([...this.selectedItems, ...hits])];
  }

  getSelectionCenter() {
    let sx = 0, sy = 0, count = 0;
    for (const item of this.selectedItems) {
      sx += item.x !== undefined ? item.x : (item.x1 + (item.x2 || item.x1)) / 2;
      sy += item.y !== undefined ? item.y : (item.y1 + (item.y2 || item.y1)) / 2;
      count++;
    }
    return count > 0 ? { x: sx / count, y: sy / count } : { x: 0, y: 0 };
  }

  deleteAt(x, y) {
    const hit = this.findItemAt(x, y);
    if (!hit) return;
    this.engine.supervisors = this.engine.supervisors.filter((s) => s !== hit);
    this.engine.obstacles = this.engine.obstacles.filter((o) => o !== hit);
    this.selectedItems = this.selectedItems.filter((i) => i !== hit);
    this.engine.markNavDirty();
  }

  loadSchoolPreset() {
    this.selectedItems = [];
    this.engine.obstacles = [
      new Obstacle('wall', 480, 60, 480, 260, 16),
      new Obstacle('wall', 480, 380, 480, 580, 16),
      new Obstacle('wall', 480, 60, 900, 60, 16),
      new Obstacle('wall', 480, 580, 900, 580, 16),
      new Obstacle('wall', 900, 60, 900, 580, 16),
    ];
    this.engine.supervisors = [
      new Supervisor(520, 290),
      new Supervisor(520, 350),
    ];
    this.engine.spawnZone = { x: 80, y: 120, w: 260, h: 400 };
    this.engine.goalZone = { x: 740, y: 220, w: 120, h: 200 };
    this.engine.resetSimulation();
  }

  clearAll() {
    this.selectedItems = [];
    this.engine.obstacles = [];
    this.engine.supervisors = [];
    this.engine.resetSimulation();
  }

  update(time, delta) {
    this.engine.step(delta / 1000);
    this.renderWorld();
    this.onStatsUpdate();
  }

  // Dessine les flèches du champ vectoriel (Flow Field)
  renderVectorField(view) {
    this.gfxVectors.clear();
    if (!this.showVectors) return;

    const goalCenterX = this.engine.goalZone.x + this.engine.goalZone.w / 2;
    const goalCenterY = this.engine.goalZone.y + this.engine.goalZone.h / 2;

    let field = null;
    let fallbackX = goalCenterX;
    let fallbackY = goalCenterY;
    let arrowColor = 0x10b981;

    if (this.vectorTarget === 'supervisor' && this.engine.supervisors.length > 0) {
      const sup =
        this.selectedItems.find((i) => this.engine.supervisors.includes(i)) ||
        this.engine.supervisors[0];
      field = this.engine.getFlowField(sup.id, sup.x, sup.y, sup.controlRadius);
      fallbackX = sup.x;
      fallbackY = sup.y;
      arrowColor = 0x38bdf8;
    } else {
      field = this.engine.getFlowField('goal', goalCenterX, goalCenterY);
    }

    if (!field) return;

    this.gfxVectors.lineStyle(1.4, arrowColor, 0.72);

    // Pas d'affichage : 10px si zoomé, 14px en vue normale pour garder une bonne lisibilité
    const step = this.cameras.main.zoom > 1.1 ? 10 : 14;
    const startX = Math.floor(view.x / step) * step;
    const startY = Math.floor(view.y / step) * step;

    for (let wy = startY; wy <= view.bottom; wy += step) {
      for (let wx = startX; wx <= view.right; wx += step) {
        const c = Math.floor(wx / field.cs) - field.gx0;
        const r = Math.floor(wy / field.cs) - field.gy0;
        if (c < 0 || c >= field.cols || r < 0 || r >= field.rows) continue;

        const idx = r * field.cols + c;
        if (field.blocked[idx] || !isFinite(field.dist[idx]) || field.dist[idx] === 0) continue;

        const dir = this.engine.sampleDirection(field, wx, wy, fallbackX, fallbackY);

        const len = 5.5;
        const sx = wx - dir.vx * (len * 0.6);
        const sy = wy - dir.vy * (len * 0.6);
        const ex = wx + dir.vx * len;
        const ey = wy + dir.vy * len;

        this.gfxVectors.moveTo(sx, sy);
        this.gfxVectors.lineTo(ex, ey);

        const angle = Math.atan2(dir.vy, dir.vx);
        const headLen = 3.0;
        this.gfxVectors.moveTo(ex, ey);
        this.gfxVectors.lineTo(
          ex - headLen * Math.cos(angle - Math.PI / 5),
          ey - headLen * Math.sin(angle - Math.PI / 5)
        );
        this.gfxVectors.moveTo(ex, ey);
        this.gfxVectors.lineTo(
          ex - headLen * Math.cos(angle + Math.PI / 5),
          ey - headLen * Math.sin(angle + Math.PI / 5)
        );
      }
    }
    this.gfxVectors.strokePath();
  }

  renderWorld() {
    const cam = this.cameras.main;
    const view = cam.worldView;

    // 1. Grille de fond
    this.gfxGrid.clear();
    this.gfxGrid.lineStyle(1, 0x1e293b, 0.85);
    const startX = Math.floor(view.x / this.GRID_SIZE) * this.GRID_SIZE;
    const startY = Math.floor(view.y / this.GRID_SIZE) * this.GRID_SIZE;
    for (let x = startX; x < view.right + this.GRID_SIZE; x += this.GRID_SIZE) {
      this.gfxGrid.moveTo(x, view.y);
      this.gfxGrid.lineTo(x, view.bottom);
    }
    for (let y = startY; y < view.bottom + this.GRID_SIZE; y += this.GRID_SIZE) {
      this.gfxGrid.moveTo(view.x, y);
      this.gfxGrid.lineTo(view.right, y);
    }
    this.gfxGrid.strokePath();

    // 2. Champ vectoriel (si activé)
    this.renderVectorField(view);

    // 3. Zones Départ & Arrivée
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

    // 4. Obstacles & Surveillants
    this.gfxObstacles.clear();
    for (const obs of this.engine.obstacles) {
      const isSel = this.selectedItems.includes(obs);
      if (obs.type === 'wall') {
        this.gfxObstacles.lineStyle(obs.thickness + (isSel ? 4 : 0), isSel ? 0x38bdf8 : 0x94a3b8, 1);
        this.gfxObstacles.beginPath();
        this.gfxObstacles.moveTo(obs.x1, obs.y1);
        this.gfxObstacles.lineTo(obs.x2, obs.y2);
        this.gfxObstacles.strokePath();
      } else if (obs.type === 'barrier') {
        this.gfxObstacles.lineStyle(obs.thickness + (isSel ? 4 : 0), isSel ? 0x38bdf8 : 0xf97316, 1);
        this.gfxObstacles.beginPath();
        this.gfxObstacles.moveTo(obs.x1, obs.y1);
        this.gfxObstacles.lineTo(obs.x2, obs.y2);
        this.gfxObstacles.strokePath();
      } else if (obs.type === 'pillar') {
        this.gfxObstacles.fillStyle(isSel ? 0x38bdf8 : 0xe2e8f0, 1);
        this.gfxObstacles.fillCircle(obs.x1, obs.y1, obs.x2 + (isSel ? 2 : 0));
      }
    }

    for (const sup of this.engine.supervisors) {
      const isSel = this.selectedItems.includes(sup);
      this.gfxObstacles.fillStyle(0x38bdf8, 0.14);
      this.gfxObstacles.lineStyle(isSel ? 2.5 : 1.5, isSel ? 0xfacc15 : 0x38bdf8, 0.8);
      this.gfxObstacles.fillCircle(sup.x, sup.y, sup.controlRadius);
      this.gfxObstacles.strokeCircle(sup.x, sup.y, sup.controlRadius);

      this.gfxObstacles.fillStyle(0x0284c7, 1);
      this.gfxObstacles.fillCircle(sup.x, sup.y, sup.bodyRadius);
    }

    // 5. Élèves (Switch entre mode Contrôle Rouge/Vert et mode Capteur de Pression)
    this.gfxStudents.clear();
    for (const st of this.engine.students) {
      if (st.arrived) continue;
      let color;

      if (this.colorMode === 'control') {
        if (st.checkTimer > 0) {
          color = 0x38bdf8; // Bleu : en cours de contrôle
        } else if (st.isChecked) {
          color = 0x22c55e; // Vert : contrôlé & validé
        } else {
          color = 0xef4444; // Rouge : pas encore contrôlé
        }
      } else {
        // Mode capteur de pression physique
        color = 0x22c55e; // Vert : fluide
        if (st.pressure > 0.75) {
          color = 0xef4444; // Rouge : forte compression
        } else if (st.pressure > 0.25) {
          color = 0xf59e0b; // Orange : ralentissement
        }
      }

      this.gfxStudents.fillStyle(color, 1);
      this.gfxStudents.fillCircle(st.x, st.y, st.radius);
    }

    // 6. Prévisualisation outil ou rectangle de sélection
    this.gfxPreview.clear();
    if (this.selectionBox) {
      this.gfxPreview.fillStyle(0x38bdf8, 0.15);
      this.gfxPreview.lineStyle(1.5, 0x38bdf8, 0.9);
      const x = Math.min(this.selectionBox.x1, this.selectionBox.x2);
      const y = Math.min(this.selectionBox.y1, this.selectionBox.y2);
      const w = Math.abs(this.selectionBox.x2 - this.selectionBox.x1);
      const h = Math.abs(this.selectionBox.y2 - this.selectionBox.y1);
      this.gfxPreview.fillRect(x, y, w, h);
      this.gfxPreview.strokeRect(x, y, w, h);
      return;
    }

    const { x, y } = this.pointerWorld;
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
      this.gfxPreview.strokeCircle(x, y, 26);
    }
  }
}