export class Student {
  constructor(x, y, speedMultiplier = 1.0) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.radius = 6;
    this.baseSpeed = (58 + Math.random() * 16) * speedMultiplier;
    this.pressure = 0;

    // État du contrôle Vigipirate obligatoire
    this.isChecked = false;
    this.assignedSupervisor = null;
    this.checkTimer = 0;
    this.arrived = false;
  }
}