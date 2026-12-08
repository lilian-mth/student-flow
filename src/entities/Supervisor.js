export class Supervisor {
  constructor(x, y) {
    this.id = crypto.randomUUID();
    this.x = x;
    this.y = y;
    this.bodyRadius = 9;     // Rayon physique solide (les élèves ne passent pas à travers)
    this.controlRadius = 26;  // Distance à laquelle il contrôle l'élève
    this.busyWith = null;
    this.queueCount = 0;      // Nombre d'élèves ciblant ce surveillant
  }

  moveBy(dx, dy) {
    this.x += dx;
    this.y += dy;
  }
}