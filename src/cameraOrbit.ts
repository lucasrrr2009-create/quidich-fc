import * as THREE from 'three';

export interface CameraOrbitCallbacks {
  canOrbit: () => boolean;
  isHoldingBall: () => boolean;
  isSwipeToShootEnabled: () => boolean;
  onDoubleTapRecenter?: () => void;
}

const DEG2RAD = Math.PI / 180;
export const ORBIT_MIN_PITCH = -75 * DEG2RAD;
export const ORBIT_MAX_PITCH = 80 * DEG2RAD;
export const ORBIT_AUTO_RECENTER_DELAY = 1.8; // seconds

function wrapAnglePi(rad: number): number {
  let a = (rad + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

/**
 * iPad Touch 360° Free Camera Orbit Controller ("Swipe-to-Orbit"):
 * - Single-finger drag on empty screen space orbits Yaw (360° unbounded) & Pitch (-75°..+80°).
 * - Completely independent of glider flight direction.
 * - Independent pointerId tracking so left thumb can steer joystick while right finger orbits.
 * - Excludes UI controls (joystick, right action cluster, bottom radar, top HUD).
 * - Smooth inertial damping on release, 1.8s delayed auto-recenter when flying forward,
 *   and instant double-tap recenter on empty screen space.
 */
export class CameraOrbitController {
  private cb: CameraOrbitCallbacks;

  public yaw = 0; // radians, unbounded horizontal 360°
  public pitch = 0; // radians, clamped [-75°, +80°]
  public sensitivityPct = 60; // 0..100
  public autoRecenter = true;

  private yawVel = 0;
  private pitchVel = 0;
  private releaseIdleTimer = 0;
  private snapRecenterTimer = 0;

  // Active pointer tracking
  private activePointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private startTime = 0;
  private lastX = 0;
  private lastY = 0;
  private lastMoveTime = 0;
  private totalMoveDist = 0;
  private preOrbitYaw = 0;
  private preOrbitPitch = 0;

  // Double-tap detection
  private lastTapTime = 0;
  private lastTapX = 0;
  private lastTapY = 0;

  // Pointers explicitly claimed by SwipeShootController
  private externalClaimedPointers = new Set<number>();

  private readonly excludedSelectors = [
    '#joystick-zone',
    '#action-cluster',
    '#top-right-stack',
    '#top-center-stack',
    '#fc-scoreboard',
    '#training-topbar',
    '#training-stats-capsule',
    '#penalty-controls',
    '#btn-catch-sprite',
    '#tactical-dock',
    '#radar-canvas',
    '#swipe-hint-overlay',
  ];

  constructor(cb: CameraOrbitCallbacks) {
    this.cb = cb;
    this.bindEvents();
  }

  public get isDragging(): boolean {
    return this.activePointerId !== null;
  }

  public get isActive(): boolean {
    return (
      this.activePointerId !== null ||
      Math.abs(this.yaw) > 0.001 ||
      Math.abs(this.pitch) > 0.001 ||
      Math.abs(this.yawVel) > 0.005 ||
      Math.abs(this.pitchVel) > 0.005
    );
  }

  public get isSnappingRecenter(): boolean {
    return this.snapRecenterTimer > 0;
  }

  /** Called by SwipeShootController when a fast flick toward the goal claims a pointer */
  public cancelPointer(pointerId: number): void {
    this.externalClaimedPointers.add(pointerId);
    if (this.activePointerId === pointerId) {
      // Restore slight pre-classification movement so a flick shot doesn't twitch the camera
      this.yaw = this.preOrbitYaw;
      this.pitch = this.preOrbitPitch;
      this.yawVel = 0;
      this.pitchVel = 0;
      this.activePointerId = null;
    }
  }

  public setSettings(sensitivityPct: number, autoRecenter: boolean): void {
    this.sensitivityPct = THREE.MathUtils.clamp(sensitivityPct, 0, 100);
    this.autoRecenter = autoRecenter;
  }

  public setOrbit(yawRad: number, pitchRad: number): void {
    this.yaw = yawRad;
    this.pitch = THREE.MathUtils.clamp(pitchRad, ORBIT_MIN_PITCH, ORBIT_MAX_PITCH);
    this.yawVel = 0;
    this.pitchVel = 0;
    this.releaseIdleTimer = 0;
  }

  public recenterImmediate(): void {
    this.yaw = 0;
    this.pitch = 0;
    this.yawVel = 0;
    this.pitchVel = 0;
    this.releaseIdleTimer = 0;
    this.snapRecenterTimer = 0.24;
  }

  private isPointInExcludedZone(clientX: number, clientY: number, target: EventTarget | null): boolean {
    if (target instanceof HTMLElement) {
      if (
        target.closest(
          'button, input, a, .fc-action-btn, .pen-btn, .cam-btn, .util-btn, .lobby-modal, #lobby-overlay, #title-overlay, #result-overlay, #loading-overlay'
        )
      ) {
        return true;
      }
    }
    const pad = 8;
    for (const sel of this.excludedSelectors) {
      const el = document.querySelector(sel) as HTMLElement | null;
      if (!el) continue;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      if (
        clientX >= r.left - pad &&
        clientX <= r.right + pad &&
        clientY >= r.top - pad &&
        clientY <= r.bottom + pad
      ) {
        return true;
      }
    }
    // Explicit iPad thumb safe zones (bottom-left joystick, bottom-right 4 buttons, bottom-center radar)
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (clientX < Math.min(220, w * 0.25) && clientY > h - 220) return true;
    if (clientX > w - Math.min(270, w * 0.3) && clientY > h - 245) return true;
    return false;
  }

  private bindEvents(): void {
    window.addEventListener('pointerdown', (e) => {
      if (this.activePointerId !== null) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (!this.cb.canOrbit()) return;
      if (this.externalClaimedPointers.has(e.pointerId)) return;
      if (this.isPointInExcludedZone(e.clientX, e.clientY, e.target)) return;

      this.activePointerId = e.pointerId;
      this.startX = e.clientX;
      this.startY = e.clientY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.startTime = performance.now();
      this.lastMoveTime = this.startTime;
      this.totalMoveDist = 0;
      this.preOrbitYaw = this.yaw;
      this.preOrbitPitch = this.pitch;
      this.yawVel = 0;
      this.pitchVel = 0;
      this.releaseIdleTimer = 0;
      this.snapRecenterTimer = 0;
    });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.activePointerId) return;
      if (this.externalClaimedPointers.has(e.pointerId)) {
        this.activePointerId = null;
        return;
      }
      if (!this.cb.canOrbit()) {
        this.activePointerId = null;
        return;
      }

      const now = performance.now();
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.totalMoveDist += Math.hypot(dx, dy);

      // When holding the ball with Swipe-to-Shoot enabled, allow a tiny 14px window
      // for SwipeShootController to detect a fast flick toward the goal hoops.
      if (this.cb.isHoldingBall() && this.cb.isSwipeToShootEnabled() && this.totalMoveDist < 14) {
        this.lastMoveTime = now;
        return;
      }

      const dtSec = Math.max(0.004, Math.min(0.05, (now - this.lastMoveTime) / 1000));
      this.lastMoveTime = now;

      // Sensitivity scale (0% = ultra-gentle 0.0012 rad/px, 60% = 0.0063 rad/px, 100% = 0.0098 rad/px)
      const radPerPx = 0.0012 + (this.sensitivityPct / 100) * 0.0086;
      const dYaw = -dx * radPerPx;
      const dPitch = dy * radPerPx * 0.85;

      this.yaw += dYaw;
      this.pitch = THREE.MathUtils.clamp(this.pitch + dPitch, ORBIT_MIN_PITCH, ORBIT_MAX_PITCH);

      // Exponentially smoothed angular velocity for buttery release inertia
      const instYawVel = THREE.MathUtils.clamp(dYaw / dtSec, -10, 10);
      const instPitchVel = THREE.MathUtils.clamp(dPitch / dtSec, -7, 7);
      this.yawVel = THREE.MathUtils.lerp(this.yawVel, instYawVel, 0.42);
      this.pitchVel = THREE.MathUtils.lerp(this.pitchVel, instPitchVel, 0.42);
      this.releaseIdleTimer = 0;
    });

    const endPointer = (e: PointerEvent, aborted: boolean) => {
      this.externalClaimedPointers.delete(e.pointerId);
      if (e.pointerId !== this.activePointerId) return;
      this.activePointerId = null;

      const now = performance.now();
      const elapsedMs = now - this.startTime;

      if (aborted) {
        this.yawVel = 0;
        this.pitchVel = 0;
        return;
      }

      // If finger stayed still for > 80ms before lifting, zero out residual throw velocity
      if (now - this.lastMoveTime > 80) {
        this.yawVel = 0;
        this.pitchVel = 0;
      }

      // Double-tap on empty screen area -> instant recenter behind glider
      if (this.totalMoveDist < 14 && elapsedMs < 260) {
        const tapDist = Math.hypot(e.clientX - this.lastTapX, e.clientY - this.lastTapY);
        if (now - this.lastTapTime < 340 && tapDist < 68) {
          this.lastTapTime = 0;
          this.recenterImmediate();
          this.cb.onDoubleTapRecenter?.();
        } else {
          this.lastTapTime = now;
          this.lastTapX = e.clientX;
          this.lastTapY = e.clientY;
        }
      }
    };

    window.addEventListener('pointerup', (e) => endPointer(e, false));
    window.addEventListener('pointercancel', (e) => endPointer(e, true));
  }

  public update(dt: number, isFlyingForward: boolean): void {
    if (this.snapRecenterTimer > 0) {
      this.snapRecenterTimer = Math.max(0, this.snapRecenterTimer - dt);
    }

    if (this.activePointerId !== null) {
      this.releaseIdleTimer = 0;
      return;
    }

    // 1. Inertial damping after finger lift
    if (Math.abs(this.yawVel) > 0.001 || Math.abs(this.pitchVel) > 0.001) {
      this.yaw += this.yawVel * dt;
      this.pitch = THREE.MathUtils.clamp(this.pitch + this.pitchVel * dt, ORBIT_MIN_PITCH, ORBIT_MAX_PITCH);
      const decay = Math.exp(-7.5 * dt);
      this.yawVel *= decay;
      this.pitchVel *= decay;
      if (Math.abs(this.yawVel) < 0.008) this.yawVel = 0;
      if (Math.abs(this.pitchVel) < 0.008) this.pitchVel = 0;
    }

    // 2. Smart auto-recenter after 1.8s delay when flying forward
    const hasOffset = Math.abs(this.yaw) > 0.001 || Math.abs(this.pitch) > 0.001;
    if (this.autoRecenter && hasOffset && isFlyingForward) {
      this.releaseIdleTimer += dt;
      if (this.releaseIdleTimer >= ORBIT_AUTO_RECENTER_DELAY) {
        // Wrap yaw to [-PI, PI] so auto-recenter always takes the shortest arc
        this.yaw = wrapAnglePi(this.yaw);
        const recenterAlpha = 1 - Math.exp(-3.8 * dt);
        this.yaw = THREE.MathUtils.lerp(this.yaw, 0, recenterAlpha);
        this.pitch = THREE.MathUtils.lerp(this.pitch, 0, recenterAlpha);
        if (Math.abs(this.yaw) < 0.002) this.yaw = 0;
        if (Math.abs(this.pitch) < 0.002) this.pitch = 0;
      }
    } else if (!hasOffset) {
      this.releaseIdleTimer = 0;
    }
  }
}
