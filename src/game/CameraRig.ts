import * as THREE from 'three';
import type { ColliderBox, VehicleKind } from './types.ts';

export type CameraZoomPresetLabel = 'Dekat' | 'Sedang' | 'Jauh';

const ZOOM_PRESETS: Array<{ label: CameraZoomPresetLabel; scale: number }> = [
  { label: 'Dekat', scale: 0.88 },
  { label: 'Sedang', scale: 1.15 },
  { label: 'Jauh', scale: 1.46 },
];

export class CameraRig {
  public yaw = 0; // 0 means camera sits at +Z looking toward -Z (North)
  public pitch = 0.28;
  public zoomScale = ZOOM_PRESETS[0].scale;
  private presetIdx = 0;
  private focusPos = new THREE.Vector3();
  private currentCamPos = new THREE.Vector3(18, 5, 18);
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
    this.pitch = THREE.MathUtils.clamp(this.pitch + dPitch, 0.08, 1.04);
  }

  public applyZoomDelta(dZoom: number): void {
    if (Math.abs(dZoom) < 1e-4) return;
    this.zoomScale = THREE.MathUtils.clamp(this.zoomScale + dZoom, 0.64, 1.56);
  }

  public cycleZoomPreset(): CameraZoomPresetLabel {
    this.presetIdx = (this.presetIdx + 1) % ZOOM_PRESETS.length;
    const p = ZOOM_PRESETS[this.presetIdx];
    this.zoomScale = p.scale;
    return p.label;
  }

  public snapTo(targetX: number, targetY: number, targetZ: number): void {
    this.focusPos.set(targetX, targetY + 1.38, targetZ);
    const dist = 4.2 * this.zoomScale;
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

    const focusOffsetY = vehicleKind === 'car' ? 1.58 : vehicleKind ? 1.45 : 1.36;
    const shoulder = vehicleKind ? 0 : 0.34;
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    const desiredFocus = new THREE.Vector3(
      targetX + rightX * shoulder,
      targetY + focusOffsetY,
      targetZ + rightZ * shoulder,
    );
    const followRate = 1 - Math.exp(-11 * dt);
    this.focusPos.lerp(desiredFocus, followRate);

    const baseDist = vehicleKind === 'car' ? 7.0 : vehicleKind ? 5.4 : 4.2;
    const dist = baseDist * this.zoomScale;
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
          sx > box.minX - 0.42 &&
          sx < box.maxX + 0.42 &&
          sz > box.minZ - 0.42 &&
          sz < box.maxZ + 0.42 &&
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

    const camRate = 1 - Math.exp(-13 * dt);
    this.currentCamPos.lerp(new THREE.Vector3(desiredX, Math.max(0.9, desiredY), desiredZ), camRate);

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
    camera.lookAt(this.focusPos.x, this.focusPos.y + 0.14, this.focusPos.z);
  }
}
