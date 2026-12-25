import type { InputSnapshot } from './types.ts';

export class InputController {
  private keys = new Set<string>();
  private queuedAttack = false;
  private queuedHeavy = false;
  private queuedJump = false;
  private queuedDodge = false;
  private queuedInteract = false;
  private queuedVehicle = false;
  private queuedWeaponSlot: number | null = null;
  private camDeltaYaw = 0;
  private camDeltaPitch = 0;
  private camDeltaZoom = 0;

  // Touch state
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchSprint = false;
  private joyPointerId: number | null = null;
  private joyCenterX = 0;
  private joyCenterY = 0;

  // Canvas drag orbit state
  private orbitPointerId: number | null = null;
  private orbitLastX = 0;
  private orbitLastY = 0;
  private orbitTotalDist = 0;

  private blocked = true;

  private canvas: HTMLCanvasElement;
  private joystickZone: HTMLElement;
  private joystickKnob: HTMLElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.joystickZone = document.getElementById('joystick-zone')!;
    this.joystickKnob = document.getElementById('joystick-knob')!;
    this.bindEvents();
  }

  public setBlocked(isBlocked: boolean): void {
    this.blocked = isBlocked;
    if (isBlocked) {
      this.queuedAttack = false;
      this.queuedHeavy = false;
      this.queuedJump = false;
      this.queuedDodge = false;
      this.queuedInteract = false;
      this.queuedVehicle = false;
      this.queuedWeaponSlot = null;
      this.camDeltaZoom = 0;
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      this.touchSprint = false;
      this.resetKnob();
    }
  }

  public consumeSnapshot(): InputSnapshot {
    let moveX = 0;
    let moveY = 0;

    if (!this.blocked) {
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveY -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveY += 1;

      if (Math.hypot(this.touchMoveX, this.touchMoveY) > 0.05) {
        moveX = this.touchMoveX;
        moveY = this.touchMoveY;
      } else {
        const len = Math.hypot(moveX, moveY);
        if (len > 1) {
          moveX /= len;
          moveY /= len;
        }
      }
    }

    const snap: InputSnapshot = {
      moveX,
      moveY,
      sprint: !this.blocked && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprint),
      attackPressed: !this.blocked && this.queuedAttack,
      heavyPressed: !this.blocked && this.queuedHeavy,
      jumpPressed: !this.blocked && this.queuedJump,
      dodgePressed: !this.blocked && this.queuedDodge,
      interactPressed: !this.blocked && this.queuedInteract,
      vehiclePressed: !this.blocked && this.queuedVehicle,
      weaponSlotPressed: !this.blocked ? this.queuedWeaponSlot : null,
      camDeltaYaw: this.blocked ? 0 : this.camDeltaYaw,
      camDeltaPitch: this.blocked ? 0 : this.camDeltaPitch,
      camDeltaZoom: this.blocked ? 0 : this.camDeltaZoom,
    };

    this.queuedAttack = false;
    this.queuedHeavy = false;
    this.queuedJump = false;
    this.queuedDodge = false;
    this.queuedInteract = false;
    this.queuedVehicle = false;
    this.queuedWeaponSlot = null;
    this.camDeltaYaw = 0;
    this.camDeltaPitch = 0;
    this.camDeltaZoom = 0;

    return snap;
  }

  private resetKnob(): void {
    this.joystickKnob.style.transform = 'translate(0px, 0px)';
  }

  private bindEvents(): void {
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (this.blocked) return;
      if (!e.repeat) {
        if (e.code === 'KeyJ') this.queuedAttack = true;
        if (e.code === 'KeyK') this.queuedHeavy = true;
        if (e.code === 'Space') {
          e.preventDefault();
          this.queuedJump = true;
        }
        if (e.code === 'KeyC' || e.code === 'KeyQ') this.queuedDodge = true;
        if (e.code === 'KeyE') this.queuedInteract = true;
        if (e.code === 'KeyF') this.queuedVehicle = true;
        if (e.code === 'Digit1') this.queuedWeaponSlot = 0;
        if (e.code === 'Digit2') this.queuedWeaponSlot = 1;
        if (e.code === 'Digit3') this.queuedWeaponSlot = 2;
        if (e.code === 'Digit4') this.queuedWeaponSlot = 3;
        if (e.code === 'Digit5') this.queuedWeaponSlot = 4;
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touchSprint = false;
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      this.resetKnob();
    });

    // Mouse / pointer drag on canvas for camera orbit, short click for light attack
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.blocked) return;
      if (this.orbitPointerId === null) {
        this.orbitPointerId = e.pointerId;
        this.orbitLastX = e.clientX;
        this.orbitLastY = e.clientY;
        this.orbitTotalDist = 0;
        this.canvas.setPointerCapture(e.pointerId);
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.orbitPointerId || this.blocked) return;
      const dx = e.clientX - this.orbitLastX;
      const dy = e.clientY - this.orbitLastY;
      this.orbitLastX = e.clientX;
      this.orbitLastY = e.clientY;
      this.orbitTotalDist += Math.hypot(dx, dy);

      const sens = e.pointerType === 'touch' ? 0.0065 : 0.0048;
      this.camDeltaYaw += dx * sens;
      this.camDeltaPitch += dy * sens;
    });

    const endOrbit = (e: PointerEvent) => {
      if (e.pointerId !== this.orbitPointerId) return;
      if (!this.blocked && e.pointerType === 'mouse' && e.button === 0 && this.orbitTotalDist < 7) {
        this.queuedAttack = true;
      }
      this.orbitPointerId = null;
      if (this.canvas.hasPointerCapture(e.pointerId)) {
        this.canvas.releasePointerCapture(e.pointerId);
      }
    };
    this.canvas.addEventListener('pointerup', endOrbit);
    this.canvas.addEventListener('pointercancel', endOrbit);

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.blocked) return;
        e.preventDefault();
        this.camDeltaZoom += Math.sign(e.deltaY) * 0.08;
      },
      { passive: false },
    );

    // Virtual joystick
    const maxRadius = 40;
    const updateJoy = (clientX: number, clientY: number) => {
      const dx = clientX - this.joyCenterX;
      const dy = clientY - this.joyCenterY;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(maxRadius, dist);
      const angle = Math.atan2(dy, dx);
      const kx = Math.cos(angle) * clamped;
      const ky = Math.sin(angle) * clamped;
      this.joystickKnob.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;
      this.touchMoveX = clamped / maxRadius * Math.cos(angle);
      this.touchMoveY = clamped / maxRadius * Math.sin(angle);
    };

    this.joystickZone.addEventListener('pointerdown', (e) => {
      if (this.blocked || this.joyPointerId !== null) return;
      e.stopPropagation();
      this.joyPointerId = e.pointerId;
      const rect = this.joystickZone.getBoundingClientRect();
      this.joyCenterX = rect.left + rect.width / 2;
      this.joyCenterY = rect.top + rect.height / 2;
      this.joystickZone.setPointerCapture(e.pointerId);
      updateJoy(e.clientX, e.clientY);
    });

    this.joystickZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      updateJoy(e.clientX, e.clientY);
    });

    const endJoy = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.joyPointerId = null;
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      this.resetKnob();
      if (this.joystickZone.hasPointerCapture(e.pointerId)) {
        this.joystickZone.releasePointerCapture(e.pointerId);
      }
    };
    this.joystickZone.addEventListener('pointerup', endJoy);
    this.joystickZone.addEventListener('pointercancel', endJoy);

    // Touch action buttons
    const bindTap = (id: string, onTap: () => void) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!this.blocked) onTap();
      });
    };

    bindTap('touch-attack', () => {
      this.queuedAttack = true;
    });
    bindTap('touch-heavy', () => {
      this.queuedHeavy = true;
    });
    bindTap('touch-jump', () => {
      this.queuedJump = true;
    });
    bindTap('touch-dodge', () => {
      this.queuedDodge = true;
    });
    bindTap('touch-vehicle', () => {
      this.queuedVehicle = true;
    });
    bindTap('touch-interact', () => {
      this.queuedInteract = true;
    });

    const sprintBtn = document.getElementById('touch-sprint');
    if (sprintBtn) {
      sprintBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.touchSprint = true;
      });
      const releaseSprint = () => {
        this.touchSprint = false;
      };
      sprintBtn.addEventListener('pointerup', releaseSprint);
      sprintBtn.addEventListener('pointercancel', releaseSprint);
      sprintBtn.addEventListener('pointerleave', releaseSprint);
    }
  }
}
