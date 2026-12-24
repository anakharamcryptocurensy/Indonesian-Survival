import type { InputSnapshot } from './types.ts';

export class InputController {
  private keys = new Set<string>();
  private queuedAttack = false;
  private queuedHeavy = false;
  private queuedDodge = false;
  private queuedInteract = false;
  private queuedVehicle = false;
  private camDeltaYaw = 0;
  private camDeltaPitch = 0;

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
      this.queuedDodge = false;
      this.queuedInteract = false;
      this.queuedVehicle = false;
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
      dodgePressed: !this.blocked && this.queuedDodge,
      interactPressed: !this.blocked && this.queuedInteract,
      vehiclePressed: !this.blocked && this.queuedVehicle,
      camDeltaYaw: this.blocked ? 0 : this.camDeltaYaw,
      camDeltaPitch: this.blocked ? 0 : this.camDeltaPitch,
    };

    this.queuedAttack = false;
    this.queuedHeavy = false;
    this.queuedDodge = false;
    this.queuedInteract = false;
    this.queuedVehicle = false;
    this.camDeltaYaw = 0;
    this.camDeltaPitch = 0;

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
          this.queuedDodge = true;
        }
        if (e.code === 'KeyE') this.queuedInteract = true;
        if (e.code === 'KeyF') this.queuedVehicle = true;
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touchSprint = false;
    });

    // Canvas drag-to-orbit + tap/click to punch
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
      if (this.blocked || e.pointerId !== this.orbitPointerId) return;
      const dx = e.clientX - this.orbitLastX;
      const dy = e.clientY - this.orbitLastY;
      this.orbitLastX = e.clientX;
      this.orbitLastY = e.clientY;
      this.orbitTotalDist += Math.hypot(dx, dy);
      this.camDeltaYaw += dx * 0.0065;
      this.camDeltaPitch += dy * 0.0045;
    });

    const endOrbit = (e: PointerEvent) => {
      if (e.pointerId !== this.orbitPointerId) return;
      if (!this.blocked && e.pointerType === 'mouse' && e.button === 0 && this.orbitTotalDist < 7) {
        this.queuedAttack = true;
      }
      this.orbitPointerId = null;
    };

    this.canvas.addEventListener('pointerup', endOrbit);
    this.canvas.addEventListener('pointercancel', endOrbit);

    // Virtual Joystick (radial deadzone + floating anchor within pad)
    this.joystickZone.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.joyPointerId = e.pointerId;
      const rect = this.joystickZone.getBoundingClientRect();
      this.joyCenterX = rect.left + rect.width / 2;
      this.joyCenterY = rect.top + rect.height / 2;
      this.joystickZone.setPointerCapture(e.pointerId);
      this.updateJoystick(e.clientX, e.clientY);
    });

    this.joystickZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.updateJoystick(e.clientX, e.clientY);
    });

    const endJoy = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.joyPointerId = null;
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      this.resetKnob();
    };
    this.joystickZone.addEventListener('pointerup', endJoy);
    this.joystickZone.addEventListener('pointercancel', endJoy);

    // Touch action buttons
    const bindPress = (id: string, onDown: () => void, onUp?: () => void) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        onDown();
      });
      if (onUp) {
        btn.addEventListener('pointerup', (e) => {
          e.stopPropagation();
          onUp();
        });
        btn.addEventListener('pointercancel', onUp);
      }
    };

    bindPress('touch-attack', () => {
      this.queuedAttack = true;
    });
    bindPress('touch-heavy', () => {
      this.queuedHeavy = true;
    });
    bindPress('touch-dodge', () => {
      this.queuedDodge = true;
    });
    bindPress('touch-vehicle', () => {
      this.queuedVehicle = true;
    });
    bindPress('touch-interact', () => {
      this.queuedInteract = true;
    });
    bindPress(
      'touch-sprint',
      () => {
        this.touchSprint = true;
      },
      () => {
        this.touchSprint = false;
      },
    );
  }

  private updateJoystick(clientX: number, clientY: number): void {
    const maxR = 46;
    const dx = clientX - this.joyCenterX;
    const dy = clientY - this.joyCenterY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);
    const knobX = Math.cos(angle) * clamped;
    const knobY = Math.sin(angle) * clamped;
    this.joystickKnob.style.transform = `translate(${knobX}px, ${knobY}px)`;

    const norm = clamped / maxR;
    const deadzone = 0.18;
    if (norm <= deadzone) {
      this.touchMoveX = 0;
      this.touchMoveY = 0;
    } else {
      const scaled = (norm - deadzone) / (1 - deadzone);
      this.touchMoveX = Math.cos(angle) * scaled;
      this.touchMoveY = Math.sin(angle) * scaled;
    }
  }
}
