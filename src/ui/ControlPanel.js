export class ControlPanel {
  constructor(engine, scene) {
    this.engine = engine;
    this.scene = scene;

    this.btnPlay = document.getElementById('btn-play');
    this.btnReset = document.getElementById('btn-reset');
    this.btnPreset = document.getElementById('btn-preset');
    this.btnClear = document.getElementById('btn-clear');

    this.sliderStudents = document.getElementById('param-students');
    this.sliderSpeed = document.getElementById('param-speed');
    this.sliderCheck = document.getElementById('param-check');

    this.bindEvents();
  }

  bindEvents() {
    // Play / Pause
    this.btnPlay.addEventListener('click', () => {
      this.engine.isRunning = !this.engine.isRunning;
      this.btnPlay.textContent = this.engine.isRunning ? '⏸ Pause' : '▶ Lancer';
      this.btnPlay.classList.toggle('running', this.engine.isRunning);
    });

    // Reset simulation
    this.btnReset.addEventListener('click', () => {
      this.engine.isRunning = false;
      this.btnPlay.textContent = '▶ Lancer';
      this.btnPlay.classList.remove('running');
      this.engine.resetSimulation();
    });

    // Sliders paramètres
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

    // Sélection des outils d'édition
    document.querySelectorAll('.tool-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tool-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.scene.activeTool = btn.dataset.tool;
      });
    });

    // Plan type / Tout effacer
    this.btnPreset.addEventListener('click', () => this.scene.loadSchoolPreset());
    this.btnClear.addEventListener('click', () => this.scene.clearAll());
  }

  updateStats() {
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
      elPressure.textContent = 'Critique (Danger)';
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