export class Supervisor {
  constructor(x, y) {
    this.id = crypto.randomUUID();
    this.x = x;
    this.y = y;
    this.controlRadius = 34; // Zone d'inspection Vigipirate / carnet
    this.busyWith = null; // Élève actuellement contrôlé
  }
}