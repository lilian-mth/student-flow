export class Student {
  constructor(x, y, speedMultiplier = 1.0) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.radius = 6;
    this.baseSpeed = (65 + Math.random() * 20) * speedMultiplier;
    this.pressure = 0; // Pression physique subie (0 à 1+)
    this.checkedBy = new Set(); // Surveillants déjà passés
    this.checkTimer = 0; // Temps restant d'arrêt contrôle Vigipirate
    this.arrived = false;
  }
}