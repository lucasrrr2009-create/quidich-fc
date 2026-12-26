import { ActiveSkillMove } from './types';

interface GamepadHapticEffectParams {
  startDelay?: number;
  duration: number;
  weakMagnitude?: number;
  strongMagnitude?: number;
}

interface GamepadHapticActuatorLike {
  type?: string;
  playEffect?: (type: 'dual-rumble', params: GamepadHapticEffectParams) => Promise<string> | void;
  pulse?: (value: number, duration: number) => Promise<boolean> | void;
}

type GamepadWithHaptics = Gamepad & {
  hapticActuators?: ReadonlyArray<GamepadHapticActuatorLike>;
};

interface RumbleStep {
  delayMs: number;
  durationMs: number;
  strong: number;
  weak: number;
}

const SKILL_VIBRATE_PATTERNS: Record<ActiveSkillMove, number | number[]> = {
  // 1. Lane Change (空中瞬移變向): ultra-crisp twin lateral snap
  lane_change: [18, 26, 30],
  // 2. Roulette (360° 螺旋迴旋過人): spiraling rhythmic burst
  roulette: [18, 28, 28, 26, 42, 22, 60],
  // 3. Rainbow Flick (彩虹挑球過頂): flick lift -> pause -> catch snap
  rainbow_flick: [24, 30, 18, 120, 38],
  // 4. Elastico (掃帚甩尾假切): feint tap -> explosive reverse whip
  elastico: [28, 95, 68],
  // 5. Heel to Heel (拋球直線爆衝): tap + sustained sprint burst
  heel_to_heel: [20, 36, 90],
  // 6. Fake Shot (假射急煞轉向): heavy brake feint -> crisp cut
  fake_shot: [62, 140, 28],
  // 7. Barrel Roll (桶滾閃避): crisp short double-pulse
  barrel_roll: [22, 34, 26],
  // 8. Sloth Grip Roll (樹懶抱翻轉): smooth sustained medium pulse
  sloth_grip: [135],
};

const SKILL_GAMEPAD_SEQUENCES: Record<ActiveSkillMove, RumbleStep[]> = {
  lane_change: [
    { delayMs: 0, durationMs: 40, strong: 0.42, weak: 0.78 },
    { delayMs: 70, durationMs: 55, strong: 0.56, weak: 0.88 },
  ],
  roulette: [
    { delayMs: 0, durationMs: 60, strong: 0.25, weak: 0.48 },
    { delayMs: 95, durationMs: 75, strong: 0.48, weak: 0.68 },
    { delayMs: 200, durationMs: 95, strong: 0.74, weak: 0.88 },
    { delayMs: 325, durationMs: 120, strong: 0.92, weak: 1.0 },
  ],
  rainbow_flick: [
    { delayMs: 0, durationMs: 55, strong: 0.32, weak: 0.72 },
    { delayMs: 240, durationMs: 80, strong: 0.62, weak: 0.92 },
  ],
  elastico: [
    { delayMs: 0, durationMs: 65, strong: 0.45, weak: 0.52 },
    { delayMs: 190, durationMs: 110, strong: 0.88, weak: 0.94 },
  ],
  heel_to_heel: [
    { delayMs: 0, durationMs: 45, strong: 0.35, weak: 0.65 },
    { delayMs: 90, durationMs: 145, strong: 0.78, weak: 0.84 },
  ],
  fake_shot: [
    { delayMs: 0, durationMs: 120, strong: 0.86, weak: 0.54 },
    { delayMs: 250, durationMs: 72, strong: 0.34, weak: 0.82 },
  ],
  barrel_roll: [
    { delayMs: 0, durationMs: 45, strong: 0.36, weak: 0.74 },
    { delayMs: 78, durationMs: 52, strong: 0.44, weak: 0.84 },
  ],
  sloth_grip: [
    { delayMs: 0, durationMs: 240, strong: 0.38, weak: 0.46 },
    { delayMs: 230, durationMs: 160, strong: 0.18, weak: 0.24 },
  ],
};

const pendingTimers: number[] = [];

function clearPendingGamepadTimers(): void {
  while (pendingTimers.length > 0) {
    const id = pendingTimers.pop();
    if (id !== undefined) {
      window.clearTimeout(id);
    }
  }
}

function pulseConnectedGamepads(durationMs: number, strong: number, weak: number): void {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
    const pads = navigator.getGamepads();
    if (!pads) return;

    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i] as GamepadWithHaptics | null;
      if (!pad || !pad.connected) continue;

      const actuator = pad.vibrationActuator;
      if (actuator && typeof actuator.playEffect === 'function') {
        const res = actuator.playEffect('dual-rumble', {
          startDelay: 0,
          duration: durationMs,
          strongMagnitude: Math.max(0, Math.min(1, strong)),
          weakMagnitude: Math.max(0, Math.min(1, weak)),
        });
        if (res && typeof (res as Promise<string>).catch === 'function') {
          (res as Promise<string>).catch(() => {});
        }
        continue;
      }

      const legacyActuator = pad.hapticActuators?.[0];
      if (legacyActuator && typeof legacyActuator.pulse === 'function') {
        const mag = Math.max(0, Math.min(1, strong * 0.65 + weak * 0.35));
        const res = legacyActuator.pulse(mag, durationMs);
        if (res && typeof (res as Promise<boolean>).catch === 'function') {
          (res as Promise<boolean>).catch(() => {});
        }
      }
    }
  } catch {
    // Gracefully no-op when gamepad haptics are unsupported or blocked
  }
}

function playGamepadSequence(steps: RumbleStep[]): void {
  clearPendingGamepadTimers();
  for (const step of steps) {
    if (step.delayMs <= 0) {
      pulseConnectedGamepads(step.durationMs, step.strong, step.weak);
    } else if (typeof window !== 'undefined') {
      const id = window.setTimeout(() => {
        pulseConnectedGamepads(step.durationMs, step.strong, step.weak);
      }, step.delayMs);
      pendingTimers.push(id);
    }
  }
}

function triggerDeviceVibrate(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Gracefully no-op on unsupported browsers/devices
  }
}

/** Triggers specialized mobile + gamepad haptic feedback for all 8 aerial skill moves */
export function triggerSkillMoveHaptics(move: ActiveSkillMove): void {
  triggerDeviceVibrate(SKILL_VIBRATE_PATTERNS[move]);
  playGamepadSequence(SKILL_GAMEPAD_SEQUENCES[move]);
}

/** Triggers goal impact haptic feedback on mobile and connected gamepads */
export function triggerGoalHaptics(isPowerShot: boolean): void {
  triggerDeviceVibrate(isPowerShot ? [55, 30, 95] : [35, 25, 60]);
  playGamepadSequence(
    isPowerShot
      ? [
          { delayMs: 0, durationMs: 90, strong: 0.95, weak: 0.8 },
          { delayMs: 120, durationMs: 140, strong: 1.0, weak: 0.9 },
        ]
      : [
          { delayMs: 0, durationMs: 70, strong: 0.68, weak: 0.55 },
          { delayMs: 95, durationMs: 100, strong: 0.78, weak: 0.62 },
        ]
  );
}

/** Cancels any scheduled gamepad rumble pulses and device vibration */
export function cancelHaptics(): void {
  clearPendingGamepadTimers();
  triggerDeviceVibrate(0);
}
