import * as THREE from 'three';
import type { ColliderBox, VehicleKind } from './types.ts';

export class CameraRig {
  public yaw = 0; // 0 means camera sits at +Z looking toward -Z (North)
  public pitch = 0.34;
  private focusPos = new THREE.Vector3();
  private currentCamPos = new THREE.Vector3(18, 6, 20);
  private trauma = 0;
  private shakeTime = 0;
  private reducedMotion = false;
  private initialized = false;

  constructor() {
    if (typeof window !== 'undefined' && window.matchMedia) {
      this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
  }

  public addTrauma(amount: number): void {
    if (this.reducedMotion) return;
    this.trauma = Math.min(1, this.trauma + Math.max(0, amount));
  }

  public applyOrbitDelta(dYaw: number, dPitch: number): void {
    this.yaw -= dYaw;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dPitch, 0.12, 1.08);
  }

  public snapTo(targetX: number, targetY: number, targetZ: number): void {
    this.focusPos.set(targetX, targetY + 1.35, targetZ);
    const dist = 6.2;
    const horiz = Math.cos(this.pitch) * dist;
    const vert = Math.sin(this.pitch) * dist;
    this.currentCamPos.set(
      this.focusPos.x + Math.sin(this.yaw) * horiz,
      this.focusPos.y + vert,
      this.focusPos.z + Math.cos(this.yaw) * horiz,
    );
    this.initialized = true;
  }

  public update(
    camera: THREE.PerspectiveCamera,
    dt: number,
    targetX: number,
    targetY: number,
    targetZ: number,
    vehicleKind: VehicleKind | null,
    colliders: ColliderBox[],
  ): void {
    if (!this.initialized) {
      this.snapTo(targetX, targetY, targetZ);
    }

    const focusOffsetY = vehicleKind === 'car' ? 1.75 : vehicleKind ? 1.55 : 1.35;
    const desiredFocus = new THREE.Vector3(targetX, targetY + focusOffsetY, targetZ);
    const followRate = 1 - Math.exp(-10 * dt);
    this.focusPos.lerp(desiredFocus, followRate);

    const dist = vehicleKind === 'car' ? 9.0 : vehicleKind ? 7.4 : 6.0;
    const horiz = Math.cos(this.pitch) * dist;
    const vert = Math.sin(this.pitch) * dist;

    let desiredX = this.focusPos.x + Math.sin(this.yaw) * horiz;
    let desiredY = this.focusPos.y + vert;
    let desiredZ = this.focusPos.z + Math.cos(this.yaw) * horiz;

    // Camera collision push-in against buildings
    const steps = 6;
    for (let s = 1; s <= steps; s++) {
      const frac = s / steps;
      const sx = THREE.MathUtils.lerp(this.focusPos.x, desiredX, frac);
      const sy = THREE.MathUtils.lerp(this.focusPos.y, desiredY, frac);
      const sz = THREE.MathUtils.lerp(this.focusPos.z, desiredZ, frac);
      let blocked = false;
      for (const box of colliders) {
        if (
          sx > box.minX - 0.45 &&
          sx < box.maxX + 0.45 &&
          sz > box.minZ - 0.45 &&
          sz < box.maxZ + 0.45 &&
          sy < box.height + 0.3
        ) {
          blocked = true;
          break;
        }
      }
      if (blocked) {
        const safeFrac = Math.max(0.28, (s - 1) / steps);
        desiredX = THREE.MathUtils.lerp(this.focusPos.x, desiredX, safeFrac);
        desiredY = THREE.MathUtils.lerp(this.focusPos.y, desiredY, safeFrac);
        desiredZ = THREE.MathUtils.lerp(this.focusPos.z, desiredZ, safeFrac);
        break;
      }
    }

    const camRate = 1 - Math.exp(-12 * dt);
    this.currentCamPos.lerp(new THREE.Vector3(desiredX, Math.max(0.95, desiredY), desiredZ), camRate);

    let shakeX = 0;
    let shakeY = 0;
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - 1.6 * dt);
      this.shakeTime += dt * 36;
      const mag = this.trauma * this.trauma * 0.32;
      shakeX = Math.sin(this.shakeTime * 1.7) * mag;
      shakeY = Math.cos(this.shakeTime * 2.3) * mag;
    }

    camera.position.set(this.currentCamPos.x + shakeX, this.currentCamPos.y + shakeY, this.currentCamPos.z);
    camera.lookAt(this.focusPos.x, this.focusPos.y + 0.15, this.focusPos.z);
  }
}
