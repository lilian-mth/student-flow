export class ControlPanel {
  constructor(engine, scene) {
    this.engine = engine;
    this.scene = scene;

    this.btnPlay = document.getElementById('btn-play');
    this.btnReset = document.getElementById('btn-reset');
    this.btnPreset = document.getElementById('btn-preset');
    this.btnClear = document.getElementById('btn-clear');
    this.btnExport = document.getElementById('btn-export');
    this.btnImport = document.getElementById('btn-import');
    this.fileInput = document.getElementById('file-import');

    this.sliderStudents = document.getElementById('param-students');
    this.sliderSpeed = document.getElementById('param-speed');
    this.sliderCheck = document.getElementById('param-check');

    // Nouveaux éléments Visualisation
    this.toggleVectors = document.getElementById('toggle-vectors');
    this.vectorTargetSelect = document.getElementById('vector-target-select');
    this.colorLegend = document.getElementById('color-legend');

    this.bindEvents();
  }

  bindEvents() {
    this.btnPlay.addEventListener('click', () => {
      if (this.engine.isFinished) {
        this.engine.resetSimulation();
      }
      this.engine.isRunning = !this.engine.isRunning;
      this.syncPlayButton();
    });

    this.btnReset.addEventListener('click', () => {
      this.engine.isRunning = false;
      this.engine.resetSimulation();
      this.syncPlayButton();
    });

    this.sliderStudents.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      document.getElementById('val-students').textContent = val;
      this.engine.targetStudentCount = val;
      if (!this.engine.isRunning) this.engine.resetSimulation();
    });

    this.sliderSpeed.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      document.getElementById('val-speed').textContent = `${val.toFixed(1)}x`;
      this.engine.speedMultiplier = val;
    });

    this.sliderCheck.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      document.getElementById('val-check').textContent = `${val.toFixed(1)}s`;
      this.engine.checkDuration = val;
    });

    // Switch Contrôle AED vs Capteur de Pression
    document.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.scene.colorMode = btn.dataset.mode;

        if (btn.dataset.mode === 'control') {
          this.colorLegend.textContent = '🔴 Non contrôlé • 🔵 En cours • 🟢 Validé';
        } else {
          this.colorLegend.textContent = '🟢 Fluide • 🟠 Compression • 🔴 Écrasement';
        }
      });
    });

    // Checkbox & Select Champ Vectoriel
    this.toggleVectors.addEventListener('change', (e) => {
      this.scene.showVectors = e.target.checked;
      this.vectorTargetSelect.disabled = !e.target.checked;
    });

    this.vectorTargetSelect.addEventListener('change', (e) => {
      this.scene.vectorTarget = e.target.value;
    });

    // Outils d'édition
    document.querySelectorAll('.tool-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tool-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.scene.activeTool = btn.dataset.tool;
      });
    });

    this.btnPreset.addEventListener('click', () => {
      this.scene.loadSchoolPreset();
      this.syncPlayButton();
    });

    this.btnClear.addEventListener('click', () => {
      this.scene.clearAll();
      this.syncPlayButton();
    });

    // Export JSON
    this.btnExport.addEventListener('click', () => {
      const blob = new Blob([this.engine.exportDesign()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `plan-simulation-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    // Import JSON
    this.btnImport.addEventListener('click', () => this.fileInput.click());
    this.fileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          this.engine.importDesign(ev.target.result);
          this.sliderStudents.value = this.engine.targetStudentCount;
          document.getElementById('val-students').textContent = this.engine.targetStudentCount;
          this.sliderSpeed.value = this.engine.speedMultiplier;
          document.getElementById('val-speed').textContent = `${this.engine.speedMultiplier.toFixed(1)}x`;
          this.sliderCheck.value = this.engine.checkDuration;
          document.getElementById('val-check').textContent = `${this.engine.checkDuration.toFixed(1)}s`;
          this.syncPlayButton();
        } catch (err) {
          alert('Fichier JSON invalide.');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });
  }

  syncPlayButton() {
    this.btnPlay.classList.remove('running', 'finished');
    if (this.engine.isFinished) {
      this.btnPlay.textContent = '✔ Terminé (Rejouer)';
      this.btnPlay.classList.add('finished');
    } else if (this.engine.isRunning) {
      this.btnPlay.textContent = '⏸ Pause';
      this.btnPlay.classList.add('running');
    } else {
      this.btnPlay.textContent = '▶ Lancer';
    }
  }

  updateStats() {
    this.syncPlayButton();

    document.getElementById('stat-time').textContent = `${this.engine.elapsedTime.toFixed(1)} s`;
    document.getElementById('stat-arrived').textContent =
      `${this.engine.arrivedCount} / ${this.engine.targetStudentCount}`;

    const flowPerMin =
      this.engine.elapsedTime > 1
        ? Math.round((this.engine.arrivedCount / this.engine.elapsedTime) * 60)
        : 0;
    document.getElementById('stat-flow').textContent = `${flowPerMin} él/min`;

    const elPressure = document.getElementById('stat-pressure');
    if (this.engine.maxPressure > 0.85) {
      elPressure.textContent = 'Critique';
      elPressure.className = 'stat-val crit';
    } else if (this.engine.maxPressure > 0.35) {
      elPressure.textContent = 'Modérée';
      elPressure.className = 'stat-val warn';
    } else {
      elPressure.textContent = 'Faible';
      elPressure.className = 'stat-val ok';
    }
  }
}