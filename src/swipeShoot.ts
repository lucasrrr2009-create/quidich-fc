import * as THREE from 'three';
import { GOAL_Z, HOOP_SPACING_X } from './stadium';
import { ShotType, SwipeShotPayload } from './types';

interface SwipePoint {
  x: number;
  y: number;
  t: number;
}

export interface SwipeShootCallbacks {
  canStartSwipe: () => boolean;
  requiresGoalFlick?: () => boolean;
  getTargetGoalZ: () => number;
  onClaimPointer?: (pointerId: number) => void;
  onSwipeShot: (payload: SwipeShotPayload) => void;
  onSwipeCancel: () => void;
}

/**
 * iPad-Exclusive "Swipe-to-Shoot" Screen Gesture System:
 * - Coexists seamlessly with 360° Swipe-to-Orbit camera, bottom-right Shoot button, and left-hand joystick (multi-touch by pointerId).
 * - When holding the ball in open play, steady drags orbit the 360° camera while fast flicks toward the goal hoops trigger Swipe-to-Shoot.
 * - Maps end point via 3D raycast onto the goal plane to lock nearest hoop/corner.
 * - Maps swipe speed & length to shot power (fast long straight = Power Shot; short light = lob/placement).
 * - Maps drawn polyline bend (horizontal & vertical) directly into 3D Magnus curve parameters.
 * - Pull back near start point to cancel cleanly without releasing the ball.
 * - Renders a smooth glowing magic trail with directional arrowhead, fading over 0.3s after release.
 */
export class SwipeShootController {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private gameCanvas: HTMLCanvasElement;
  private camera: THREE.PerspectiveCamera;
  private cb: SwipeShootCallbacks;

  private activePointerId: number | null = null;
  private pendingPointerId: number | null = null;
  private pendingPoints: SwipePoint[] = [];
  private points: SwipePoint[] = [];
  private maxDistFromStart = 0;
  private isCancelling = false;

  // Post-release 0.3s fade-out state
  private fadingPoints: SwipePoint[] = [];
  private fadeTimer = 0;
  private readonly fadeDuration = 0.3;
  private fadeMode: 'normal' | 'power' | 'finesse' | 'cancel' = 'normal';
  private fadePower = 0.5;

  private readonly raycaster = new THREE.Raycaster();
  private readonly tmpNdc = new THREE.Vector2();
  private readonly tmpPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), GOAL_Z);
  private readonly tmpHit = new THREE.Vector3();
  private readonly tmpGoalProj = new THREE.Vector3();

  private excludedSelectors = [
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

  constructor(
    overlayCanvas: HTMLCanvasElement,
    gameCanvas: HTMLCanvasElement,
    camera: THREE.PerspectiveCamera,
    cb: SwipeShootCallbacks
  ) {
    this.canvas = overlayCanvas;
    this.ctx = overlayCanvas.getContext('2d')!;
    this.gameCanvas = gameCanvas;
    this.camera = camera;
    this.cb = cb;

    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.bindEvents();
  }

  public resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private isPointInExcludedZone(clientX: number, clientY: number, target: EventTarget | null): boolean {
    if (target instanceof HTMLElement) {
      if (target.closest('button, input, a, .fc-action-btn, .pen-btn, .cam-btn, .util-btn')) {
        return true;
      }
    }
    const pad = 10;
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
    // Also exclude bottom-left and bottom-right thumb zones explicitly for iPad safety
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (clientX < Math.min(220, w * 0.25) && clientY > h - 220) return true;
    if (clientX > w - Math.min(270, w * 0.30) && clientY > h - 245) return true;
    return false;
  }

  private isFlickTowardGoal(start: SwipePoint, cur: SwipePoint): boolean {
    const dx = cur.x - start.x;
    const dy = cur.y - start.y;
    const dist = Math.hypot(dx, dy);
    const elapsedMs = Math.max(16, cur.t - start.t);
    const speedPxMs = dist / elapsedMs;
    if (speedPxMs < 0.65) return false;

    // Project target goal center to screen coordinates
    const targetGoalZ = this.cb.getTargetGoalZ();
    this.tmpGoalProj.set(0, 16.5, targetGoalZ).project(this.camera);
    // Goal must be in front of the camera (NDC z <= 1)
    if (this.tmpGoalProj.z > 1.0) return false;

    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const goalSx = (this.tmpGoalProj.x * 0.5 + 0.5) * w;
    const goalSy = (-this.tmpGoalProj.y * 0.5 + 0.5) * h;

    const toGoalX = goalSx - start.x;
    const toGoalY = goalSy - start.y;
    const toGoalLen = Math.max(1, Math.hypot(toGoalX, toGoalY));
    const dot = (dx * toGoalX + dy * toGoalY) / (Math.max(1, dist) * toGoalLen);

    // Must flick upward toward upper goal plane OR clearly toward projected goal center
    return dy < -10 || dot > 0.42;
  }

  private bindEvents(): void {
    // Prevent iPad Safari pull-to-refresh, rubber-banding, and pinch-zoom on the game canvas
    const blockBrowserGesture = (e: TouchEvent) => {
      if (e.target === this.gameCanvas) {
        e.preventDefault();
      }
    };
    this.gameCanvas.addEventListener('touchstart', blockBrowserGesture, { passive: false });
    this.gameCanvas.addEventListener('touchmove', blockBrowserGesture, { passive: false });

    window.addEventListener('pointerdown', (e) => {
      if (this.activePointerId !== null || this.pendingPointerId !== null) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (!this.cb.canStartSwipe()) return;
      if (this.isPointInExcludedZone(e.clientX, e.clientY, e.target)) return;

      const pt: SwipePoint = { x: e.clientX, y: e.clientY, t: performance.now() };
      if (this.cb.requiresGoalFlick?.()) {
        // Defer claiming until we confirm a fast flick toward the goal hoops (otherwise CameraOrbit owns it)
        this.pendingPointerId = e.pointerId;
        this.pendingPoints = [pt];
      } else {
        this.activePointerId = e.pointerId;
        this.points = [pt];
        this.maxDistFromStart = 0;
        this.isCancelling = false;
        this.fadeTimer = 0;
        this.cb.onClaimPointer?.(e.pointerId);
      }
    });

    window.addEventListener('pointermove', (e) => {
      const now = performance.now();

      if (e.pointerId === this.pendingPointerId) {
        const start = this.pendingPoints[0];
        if (!start) return;
        const cur: SwipePoint = { x: e.clientX, y: e.clientY, t: now };
        const dist = Math.hypot(cur.x - start.x, cur.y - start.y);
        if (dist < 16) {
          this.pendingPoints.push(cur);
          return;
        }
        if (this.isFlickTowardGoal(start, cur)) {
          // Confirmed fast flick toward goal -> promote to Swipe-to-Shoot and cancel orbit for this finger
          this.activePointerId = e.pointerId;
          this.pendingPointerId = null;
          this.points = [...this.pendingPoints, cur];
          this.pendingPoints = [];
          this.maxDistFromStart = dist;
          this.isCancelling = false;
          this.fadeTimer = 0;
          this.cb.onClaimPointer?.(e.pointerId);
        } else {
          // Steady or non-goal drag -> yield cleanly to 360° Camera Orbit
          this.pendingPointerId = null;
          this.pendingPoints = [];
        }
        return;
      }

      if (e.pointerId !== this.activePointerId) return;
      const last = this.points[this.points.length - 1];
      if (!last) return;
      const dist = Math.hypot(e.clientX - last.x, e.clientY - last.y);
      if (dist < 4) return;

      this.points.push({ x: e.clientX, y: e.clientY, t: now });
      if (this.points.length > 90) {
        // Keep start point intact while trimming dense middle samples
        this.points.splice(1, 1);
      }

      const start = this.points[0];
      const curFromStart = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      if (curFromStart > this.maxDistFromStart) {
        this.maxDistFromStart = curFromStart;
      }
      this.isCancelling = this.maxDistFromStart > 36 && curFromStart < 38;
    });

    const finishSwipe = (e: PointerEvent, aborted: boolean) => {
      if (e.pointerId === this.pendingPointerId) {
        this.pendingPointerId = null;
        this.pendingPoints = [];
        return;
      }
      if (e.pointerId !== this.activePointerId) return;
      this.activePointerId = null;

      if (aborted || this.points.length < 2) {
        this.points = [];
        return;
      }

      const start = this.points[0];
      const end = this.points[this.points.length - 1];
      const chordLen = Math.hypot(end.x - start.x, end.y - start.y);

      if (this.isCancelling || chordLen < 32) {
        this.fadingPoints = [...this.points];
        this.fadeTimer = this.fadeDuration;
        this.fadeMode = 'cancel';
        this.points = [];
        if (this.maxDistFromStart > 36) {
          this.cb.onSwipeCancel();
        }
        return;
      }

      const analysis = this.analyzeSwipe(this.points);
      const targetGoalZ = this.cb.getTargetGoalZ();
      const { worldPos, hoopIndex } = this.raycastToGoalPlane(end.x, end.y, targetGoalZ);

      this.fadingPoints = [...this.points];
      this.fadeTimer = this.fadeDuration;
      this.fadeMode = analysis.shotType;
      this.fadePower = analysis.power;
      this.points = [];

      this.cb.onSwipeShot({
        shotType: analysis.shotType,
        targetWorldPos: worldPos,
        targetHoopIndex: hoopIndex,
        power: analysis.power,
        curveX: analysis.curveX,
        curveY: analysis.curveY,
        isLob: analysis.isLob,
      });
    };

    window.addEventListener('pointerup', (e) => finishSwipe(e, false));
    window.addEventListener('pointercancel', (e) => finishSwipe(e, true));
  }

  private analyzeSwipe(pts: SwipePoint[]): {
    shotType: ShotType;
    power: number;
    curveX: number;
    curveY: number;
    isLob: boolean;
  } {
    const start = pts[0];
    const end = pts[pts.length - 1];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const chordLen = Math.max(1, Math.hypot(dx, dy));
    const vh = Math.max(360, window.innerHeight);

    let pathLen = 0;
    for (let i = 1; i < pts.length; i++) {
      pathLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    }
    const elapsedMs = Math.max(45, end.t - start.t);
    const speedPxMs = pathLen / elapsedMs; // typical 0.3..2.2 px/ms

    // Normalized power from both length and swipe velocity
    const lenScore = THREE.MathUtils.clamp((pathLen / (vh * 0.42)), 0, 1);
    const spdScore = THREE.MathUtils.clamp((speedPxMs - 0.28) / 1.35, 0, 1);
    const power = THREE.MathUtils.clamp(lenScore * 0.52 + spdScore * 0.48, 0.12, 1.0);

    // Measure horizontal & vertical bow relative to the straight chord
    let maxSignedX = 0;
    let maxSignedY = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const t = i / (pts.length - 1);
      const lineX = start.x + dx * t;
      const lineY = start.y + dy * t;
      const devX = pts[i].x - lineX; // + means bowed right, - means bowed left
      const devY = pts[i].y - lineY; // - means arched upward (screen Y is down), + means dipped down
      if (Math.abs(devX) > Math.abs(maxSignedX)) maxSignedX = devX;
      if (Math.abs(devY) > Math.abs(maxSignedY)) maxSignedY = devY;
    }

    const curveX = THREE.MathUtils.clamp(maxSignedX / Math.max(44, chordLen * 0.28), -1, 1);
    // Flip Y so +curveY means arched high upward (elevator drop), -curveY means scooped low then rising lob
    const curveY = THREE.MathUtils.clamp(-maxSignedY / Math.max(44, chordLen * 0.28), -1, 1);
    const curveMag = Math.hypot(curveX, curveY);

    const isLob = power < 0.34 && dy < -28 && curveMag < 0.32;
    let shotType: ShotType = 'normal';
    if (curveMag >= 0.26) {
      shotType = 'finesse';
    } else if (power >= 0.68 && pathLen >= vh * 0.22 && speedPxMs >= 0.85) {
      shotType = 'power';
    } else {
      shotType = 'normal';
    }

    return { shotType, power, curveX, curveY, isLob };
  }

  private raycastToGoalPlane(
    clientX: number,
    clientY: number,
    targetGoalZ: number
  ): { worldPos: THREE.Vector3; hoopIndex: number } {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.tmpNdc.set((clientX / w) * 2 - 1, -(clientY / h) * 2 + 1);
    this.raycaster.setFromCamera(this.tmpNdc, this.camera);

    // Goal plane z = targetGoalZ -> plane normal (0, 0, 1), constant = -targetGoalZ
    this.tmpPlane.set(new THREE.Vector3(0, 0, 1), -targetGoalZ);
    const hit = this.raycaster.ray.intersectPlane(this.tmpPlane, this.tmpHit);

    let wx = 0;
    let wy = 16;
    if (hit) {
      wx = THREE.MathUtils.clamp(hit.x, -(HOOP_SPACING_X + 14), HOOP_SPACING_X + 14);
      wy = THREE.MathUtils.clamp(hit.y, 7.5, 27.0);
    } else {
      // Fallback mapping from screen X/Y when camera looks away
      wx = THREE.MathUtils.clamp(this.tmpNdc.x * (HOOP_SPACING_X + 10), -(HOOP_SPACING_X + 10), HOOP_SPACING_X + 10);
      wy = THREE.MathUtils.clamp(16.8 + this.tmpNdc.y * 9, 9, 25);
    }

    // Lock nearest hoop (0: left -HOOP_SPACING_X, 1: center 0, 2: right +HOOP_SPACING_X)
    const hoopXs = [-HOOP_SPACING_X, 0, HOOP_SPACING_X];
    let bestIdx = 1;
    let bestDx = Infinity;
    for (let i = 0; i < 3; i++) {
      const d = Math.abs(wx - hoopXs[i]);
      if (d < bestDx) {
        bestDx = d;
        bestIdx = i;
      }
    }

    return {
      worldPos: new THREE.Vector3(wx, wy, targetGoalZ),
      hoopIndex: bestIdx,
    };
  }

  public update(dt: number): void {
    const ctx = this.ctx;
    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);

    if (this.activePointerId !== null && this.points.length >= 2) {
      const analysis = this.analyzeSwipe(this.points);
      const mode = this.isCancelling ? 'cancel' : analysis.shotType;
      this.drawMagicTrail(this.points, mode, analysis.power, 1.0);
    } else if (this.fadeTimer > 0 && this.fadingPoints.length >= 2) {
      this.fadeTimer = Math.max(0, this.fadeTimer - dt);
      const alpha = this.fadeTimer / this.fadeDuration;
      if (alpha > 0.01) {
        this.drawMagicTrail(this.fadingPoints, this.fadeMode, this.fadePower, alpha);
      } else {
        this.fadingPoints = [];
      }
    }
  }

  private drawMagicTrail(
    pts: SwipePoint[],
    mode: 'normal' | 'power' | 'finesse' | 'cancel',
    power: number,
    alpha: number
  ): void {
    const ctx = this.ctx;
    const start = pts[0];
    const end = pts[pts.length - 1];

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Color palette: Cyan-Gold for Finesse curve, Red-Gold for Power Shot, Green->Yellow->Red for Normal power
    let colStart = '#30ff88';
    let colEnd = '#ffe04a';
    let glowCol = 'rgba(48, 255, 136, 0.78)';
    let labelText = '射門';

    if (mode === 'cancel') {
      colStart = 'rgba(200, 215, 230, 0.55)';
      colEnd = 'rgba(180, 195, 215, 0.35)';
      glowCol = 'rgba(200, 215, 230, 0.35)';
      labelText = '✕ 鬆手取消';
    } else if (mode === 'finesse') {
      colStart = '#00e5ff';
      colEnd = '#ffd447';
      glowCol = 'rgba(0, 229, 255, 0.88)';
      labelText = 'FINESSE 弧線';
    } else if (mode === 'power') {
      colStart = '#ffae00';
      colEnd = '#ff2a1f';
      glowCol = 'rgba(255, 92, 24, 0.94)';
      labelText = 'POWER SHOT';
    } else {
      if (power < 0.45) {
        colStart = '#28ff78';
        colEnd = '#a6ff4d';
        glowCol = 'rgba(40, 255, 120, 0.75)';
        labelText = power < 0.34 ? '巧射 / 吊射' : '射門';
      } else {
        colStart = '#ffe047';
        colEnd = '#ff6a24';
        glowCol = 'rgba(255, 180, 48, 0.85)';
        labelText = '強勁射門';
      }
    }

    const grad = ctx.createLinearGradient(start.x, start.y, end.x, end.y);
    grad.addColorStop(0, colStart);
    grad.addColorStop(1, colEnd);

    // Outer magical glow stroke
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = (pts[i].x + pts[i + 1].x) * 0.5;
      const midY = (pts[i].y + pts[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    ctx.lineTo(end.x, end.y);

    if (mode === 'cancel') {
      ctx.setLineDash([8, 8]);
    }
    ctx.shadowColor = glowCol;
    ctx.shadowBlur = mode === 'power' ? 22 : 16;
    ctx.strokeStyle = grad;
    ctx.lineWidth = mode === 'power' ? 11 : mode === 'finesse' ? 9 : 7;
    ctx.stroke();

    // Inner bright core
    if (mode !== 'cancel') {
      ctx.shadowBlur = 6;
      ctx.strokeStyle = 'rgba(255, 255, 240, 0.88)';
      ctx.lineWidth = mode === 'power' ? 3.8 : 2.8;
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Start anchor ring (cancel target indicator)
    ctx.beginPath();
    ctx.arc(start.x, start.y, mode === 'cancel' ? 22 : 10, 0, Math.PI * 2);
    ctx.strokeStyle = mode === 'cancel' ? 'rgba(255, 120, 120, 0.85)' : colStart;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Arrowhead at the tip pointing toward the target hoop
    if (mode !== 'cancel' && pts.length >= 2) {
      const prev = pts[Math.max(0, pts.length - 4)];
      const ang = Math.atan2(end.y - prev.y, end.x - prev.x);
      const headLen = mode === 'power' ? 22 : 17;
      ctx.beginPath();
      ctx.moveTo(end.x, end.y);
      ctx.lineTo(end.x - headLen * Math.cos(ang - 0.44), end.y - headLen * Math.sin(ang - 0.44));
      ctx.lineTo(end.x - headLen * 0.72 * Math.cos(ang), end.y - headLen * 0.72 * Math.sin(ang));
      ctx.lineTo(end.x - headLen * Math.cos(ang + 0.44), end.y - headLen * Math.sin(ang + 0.44));
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = glowCol;
      ctx.shadowBlur = 14;
      ctx.fill();
    }

    // Crisp angled esports parallelogram badge near end tip
    ctx.shadowBlur = 0;
    ctx.font = 'italic 700 12.5px "ChakraPetch", "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    const labelY = Math.max(36, end.y - 24);
    const metrics = ctx.measureText(labelText);
    const padX = 12;
    const boxW = metrics.width + padX * 2;
    const boxH = 24;
    const bx = end.x - boxW * 0.5;
    const by = labelY - 16;
    const slant = 6;
    ctx.beginPath();
    ctx.moveTo(bx + slant, by);
    ctx.lineTo(bx + boxW + slant, by);
    ctx.lineTo(bx + boxW - slant, by + boxH);
    ctx.lineTo(bx - slant, by + boxH);
    ctx.closePath();
    ctx.fillStyle = 'rgba(13, 21, 36, 0.92)';
    ctx.fill();
    ctx.strokeStyle = colEnd;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(labelText, end.x, labelY);

    ctx.restore();
  }
}
