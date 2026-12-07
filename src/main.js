import Phaser from 'phaser';
import { SimulationEngine } from './core/SimulationEngine.js';
import { EditorScene } from './scenes/EditorScene.js';
import { ControlPanel } from './ui/ControlPanel.js';

const engine = new SimulationEngine();
let uiPanel = null;

const editorScene = new EditorScene(engine, () => {
  if (uiPanel) uiPanel.updateStats();
});

const container = document.getElementById('canvas-container');

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'canvas-container',
  width: container.clientWidth,
  height: container.clientHeight,
  backgroundColor: '#0f172a',
  scene: [editorScene],
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
});

uiPanel = new ControlPanel(engine, editorScene);