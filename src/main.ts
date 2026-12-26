import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { AudioSystem } from './audio';
import { CameraOrbitController, ORBIT_MAX_PITCH, ORBIT_MIN_PITCH } from './cameraOrbit';
import { loadHeroModels } from './entities';
import { GameHUD } from './hud';
import { loadSetting, saveSetting } from './platform';
import { ControlInput, MatchSimulation } from './simulation';
import { ARENA_RX, ARENA_RZ, GOAL_Z, HOOP_SPACING_X, StadiumBuilder } from './stadium';
import { SwipeShootController } from './swipeShoot';
import {
  ActiveSkillMove,
  BroomProgression,
  CameraMode,
  computeTeamOVR,
  DEFAULT_COSMETICS,
  DEFAULT_GAME_SETTINGS,
  DEFAULT_LINEUP,
  DEFAULT_PROGRESSION,
  DEFAULT_SKILL_ENABLED,
  DEFAULT_SKILL_SLOTS,
  GameSettings,
  MatchConfig,
  SKILL_MOVES,
} from './types';
import { loadTournamentSave, NationId } from './tournaments';
import { loadLegendsSave } from './legends';
import { ClubTab, computeClubTeamOVR, loadClubManagerSave } from './clubManager';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.12, 1800);
  scene.add(camera);

  // Stylized High-Saturation Hero-Shooter Post-Processing: RenderPass -> UnrealBloomPass -> OutputPass
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.36, // punchy crisp bloom strength
    0.36, // tighter radius for crisp neon accents
    0.90  // threshold so emissive cyan/orange/gold accents pop cleanly without washing out sunlit grass or clouds
  );
  const outputPass = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  // WebGL context loss safety
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
  });

  // Load saved config, settings & broom progression or defaults
  let initialSettings: GameSettings = { ...DEFAULT_GAME_SETTINGS };
  let initialConfig: MatchConfig = {
    homeHouse: 'IGNIS',
    awayHouse: 'AQUAR',
    broom: 'meteor260',
    cosmetics: { ...DEFAULT_COSMETICS },
    skillSlots: { ...DEFAULT_SKILL_SLOTS },
    skillEnabled: { ...DEFAULT_SKILL_ENABLED },
    lineup: { ...DEFAULT_LINEUP },
    settings: { ...DEFAULT_GAME_SETTINGS },
    timeOfDay: 'morning',
    weather: 'clear',
    difficulty: 'varsity',
  };
  let initialProgression: BroomProgression = {
    starlightPoints: DEFAULT_PROGRESSION.starlightPoints,
    unlockedBrooms: [...DEFAULT_PROGRESSION.unlockedBrooms],
    unlockedHardLightTrails: [...DEFAULT_PROGRESSION.unlockedHardLightTrails],
    unlockedGoalVfx: [...DEFAULT_PROGRESSION.unlockedGoalVfx],
    unlockedWoods: [...DEFAULT_PROGRESSION.unlockedWoods],
    unlockedTails: [...DEFAULT_PROGRESSION.unlockedTails],
    unlockedRunes: [...DEFAULT_PROGRESSION.unlockedRunes],
    unlockedRobes: [...DEFAULT_PROGRESSION.unlockedRobes],
    unlockedCrests: [...DEFAULT_PROGRESSION.unlockedCrests],
  };
  try {
    const [savedCfg, savedProg, savedSet] = await Promise.all([
      loadSetting('sky_magic_config'),
      loadSetting('sky_magic_progression'),
      loadSetting('sky_magic_settings'),
    ]);
    if (savedSet) {
      const parsedSet = JSON.parse(savedSet);
      if (parsedSet && typeof parsedSet === 'object') {
        initialSettings = { ...DEFAULT_GAME_SETTINGS, ...parsedSet };
      }
    }
    if (savedCfg) {
      const parsed = JSON.parse(savedCfg);
      const rawSlots = parsed?.skillSlots || {};
      const rawEnabled = parsed?.skillEnabled || {};
      const validMove = (m: unknown, fallback: ActiveSkillMove): ActiveSkillMove =>
        typeof m === 'string' && m in SKILL_MOVES ? (m as ActiveSkillMove) : fallback;
      initialConfig = {
        ...initialConfig,
        ...parsed,
        cosmetics: { ...DEFAULT_COSMETICS, ...(parsed?.cosmetics || {}) },
        skillSlots: {
          up: validMove(rawSlots.up, DEFAULT_SKILL_SLOTS.up),
          down: validMove(rawSlots.down, DEFAULT_SKILL_SLOTS.down),
          left: validMove(rawSlots.left, DEFAULT_SKILL_SLOTS.left),
          right: validMove(rawSlots.right, DEFAULT_SKILL_SLOTS.right),
        },
        skillEnabled: {
          up: rawEnabled.up !== false,
          down: rawEnabled.down !== false,
          left: rawEnabled.left !== false,
          right: rawEnabled.right !== false,
        },
        lineup: { ...DEFAULT_LINEUP, ...(parsed?.lineup || {}) },
        settings: { ...initialSettings, ...(parsed?.settings || {}) },
      };
      initialSettings = { ...initialSettings, ...(initialConfig.settings || {}) };
    }
    if (savedProg) {
      const parsed = JSON.parse(savedProg);
      initialProgression = {
        starlightPoints: Number.isFinite(parsed?.starlightPoints)
          ? parsed.starlightPoints
          : DEFAULT_PROGRESSION.starlightPoints,
        unlockedBrooms: Array.isArray(parsed?.unlockedBrooms)
          ? parsed.unlockedBrooms
          : [...DEFAULT_PROGRESSION.unlockedBrooms],
        unlockedHardLightTrails: Array.isArray(parsed?.unlockedHardLightTrails)
          ? parsed.unlockedHardLightTrails
          : [...DEFAULT_PROGRESSION.unlockedHardLightTrails],
        unlockedGoalVfx: Array.isArray(parsed?.unlockedGoalVfx)
          ? parsed.unlockedGoalVfx
          : [...DEFAULT_PROGRESSION.unlockedGoalVfx],
        unlockedWoods: Array.isArray(parsed?.unlockedWoods)
          ? parsed.unlockedWoods
          : [...DEFAULT_PROGRESSION.unlockedWoods],
        unlockedTails: Array.isArray(parsed?.unlockedTails)
          ? parsed.unlockedTails
          : [...DEFAULT_PROGRESSION.unlockedTails],
        unlockedRunes: Array.isArray(parsed?.unlockedRunes)
          ? parsed.unlockedRunes
          : [...DEFAULT_PROGRESSION.unlockedRunes],
        unlockedRobes: Array.isArray(parsed?.unlockedRobes)
          ? parsed.unlockedRobes
          : [...DEFAULT_PROGRESSION.unlockedRobes],
        unlockedCrests: Array.isArray(parsed?.unlockedCrests)
          ? parsed.unlockedCrests
          : [...DEFAULT_PROGRESSION.unlockedCrests],
      };
    }
  } catch {
    // ignore parse errors
  }

  const [initialTournaments, initialLegends, initialClub] = await Promise.all([
    loadTournamentSave(initialConfig.homeHouse),
    loadLegendsSave(),
    loadClubManagerSave(),
  ]);
  initialConfig.clubManager = structuredClone(initialClub);

  let hud!: GameHUD;
  const audio = new AudioSystem((zh) => hud?.setCommentaryText(zh));

  // Build stadium & load GLB hero models (including optional public/models/ overrides)
  const stadium = new StadiumBuilder(scene);
  stadium.applyHouses(initialConfig.homeHouse, initialConfig.awayHouse);
  stadium.applyEnvironment(initialConfig.timeOfDay, initialConfig.weather);

  const gltfLoader = new GLTFLoader();
  const [models] = await Promise.all([
    loadHeroModels(gltfLoader),
    stadium.loadHoops(gltfLoader),
  ]);
  await stadium.loadOptionalExternalModels(gltfLoader, models.externalFiles);

  // Core simulation
  const sim = new MatchSimulation(scene, stadium, models, audio, initialConfig, {
    onGoalBanner: (title, sub) => hud.showGoalBanner(title, sub),
    onGoalBroadcast: (info) => hud.showGoalBroadcast(info),
    onTacticalText: (txt) => hud.setTacticalText(txt),
    onPenaltyUI: (pen) => {
      hud.showScreen('penalty');
      hud.updatePenaltyUI(pen);
    },
    onMatchEnd: (h, a, reason, summary) => hud.showResult(h, a, reason, summary),
    onEarnStarlight: (amount) => hud?.addStarlightPoints(amount),
  });

  // Live GameSettings state & applier
  let activeSettings: GameSettings = { ...initialSettings };
  let cameraOrbit: CameraOrbitController | null = null;
  const applyLiveSettings = (s: GameSettings, persist = true) => {
    activeSettings = { ...DEFAULT_GAME_SETTINGS, ...s };
    sim.applySettings(activeSettings);
    stadium.setWeatherParticlesEnabled(activeSettings.weatherParticles);
    bloomPass.enabled = activeSettings.bloomEnabled;

    const dprCap = activeSettings.quality === 'high' ? 2 : activeSettings.quality === 'medium' ? 1.35 : 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.shadowMap.enabled = activeSettings.quality !== 'low';

    audio.applyAudioSettings(
      activeSettings.masterVolume,
      activeSettings.ambientVolume,
      activeSettings.flightBreathVolume,
      activeSettings.sfxVolume
    );

    cameraOrbit?.setSettings(
      activeSettings.cameraSwipeSensitivity,
      activeSettings.autoRecenterCamera
    );

    if (sim.screen === 'lobby' || sim.screen === 'setup' || sim.screen === 'loading') {
      sim.cameraMode = activeSettings.defaultCamera;
    }

    if (persist) {
      saveSetting('sky_magic_settings', JSON.stringify(activeSettings));
    }
  };
  applyLiveSettings(initialSettings, false);

  // Input state (Touch + Keyboard + Hardware Gamepad)
  const joyInput = { x: 0, y: 0 };
  let touchSprint = false;
  const keys = new Set<string>();
  let paused = false;

  // 360 Broom Inspector orbit angles
  let broomInspectYaw = 0.6;
  let broomInspectPitch = 0.18;
  let broomLastDragTime = 0;

  const unlockAudioOnce = () => {
    audio.unlock();
  };
  window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
  window.addEventListener('touchstart', unlockAudioOnce, { passive: true });
  window.addEventListener('keydown', unlockAudioOnce, { passive: true });

  const enterLobbyFlow = () => {
    audio.unlock();
    audio.playLoadingIntroSfx();
    sim.enterLobby(hud.config);
    hud.showScreen('lobby');
  };

  hud = new GameHUD(initialConfig, initialProgression, {
    onEnterLobby: () => {
      enterLobbyFlow();
    },
    onOpenSetup: () => {
      sim.screen = 'setup';
      sim.setBroomInspect(null);
      hud.showScreen('setup');
    },
    onStartMatch: (cfg) => {
      audio.unlock();
      saveSetting('sky_magic_config', JSON.stringify(cfg));
      sim.cameraMode = activeSettings.defaultCamera;
      cameraOrbit?.recenterImmediate();
      sim.startNewMatch(cfg);
      hud.config = { ...cfg, cosmetics: { ...cfg.cosmetics } };
      hud.showScreen('playing');
      hud.setActiveCameraButton(sim.cameraMode);
    },
    onStartTraining: (cfg) => {
      audio.unlock();
      saveSetting('sky_magic_config', JSON.stringify(cfg));
      sim.cameraMode = activeSettings.defaultCamera;
      cameraOrbit?.recenterImmediate();
      sim.startTraining(cfg);
      hud.config = { ...cfg, cosmetics: { ...cfg.cosmetics } };
      hud.showScreen('training');
      hud.setActiveCameraButton(sim.cameraMode);
    },
    onReturnLobby: () => {
      sim.enterLobby(hud.config);
      hud.showScreen('lobby');
    },
    onConfigChanged: (cfg) => {
      saveSetting('sky_magic_config', JSON.stringify(cfg));
      sim.config = {
        ...cfg,
        cosmetics: { ...cfg.cosmetics },
        skillSlots: { ...cfg.skillSlots },
        skillEnabled: cfg.skillEnabled ? { ...cfg.skillEnabled } : { ...DEFAULT_SKILL_ENABLED },
        lineup: { ...cfg.lineup },
        settings: cfg.settings ? { ...cfg.settings } : { ...activeSettings },
      };
      stadium.applyHouses(cfg.homeHouse, cfg.awayHouse);
      sim.setWeather(cfg.weather, true);
      sim.refreshLobbyShowcase(cfg.homeHouse, cfg.broom, cfg.cosmetics);
    },
    onSettingsChanged: (settings) => {
      applyLiveSettings(settings, true);
    },
    onProgressionChanged: (prog) => {
      saveSetting('sky_magic_progression', JSON.stringify(prog));
    },
    onLobbySubViewChange: (sub, previewBroom, previewCosmetics, inspectMode, previewHouse) => {
      if (sub === 'brooms') {
        sim.setBroomInspect(
          previewBroom || hud.config.broom,
          previewCosmetics || hud.config.cosmetics,
          inspectMode || 'broom',
          previewHouse || hud.config.homeHouse
        );
      } else {
        sim.setBroomInspect(null);
        sim.refreshLobbyShowcase(
          previewHouse || hud.config.homeHouse,
          previewBroom || hud.config.broom,
          previewCosmetics || hud.config.cosmetics
        );
      }
    },
    onPreviewSkillMove: (move) => {
      audio.unlock();
      sim.previewLobbySkillMove(move);
    },
    onBroomDrag: (dx, dy) => {
      broomInspectYaw -= dx * 0.012;
      broomInspectPitch = THREE.MathUtils.clamp(broomInspectPitch + dy * 0.008, -0.55, 0.75);
      broomLastDragTime = performance.now();
    },
    onUiClick: () => {
      audio.playUiClick();
    },
    onCameraChange: (cam) => {
      sim.cameraMode = cam;
      cameraOrbit?.recenterImmediate();
    },
    onToggleMute: () => {
      audio.setMuted(!audio.muted);
      return audio.muted;
    },
    onJoystickMove: (x, y) => {
      joyInput.x = x;
      joyInput.y = y;
    },
    onSprintState: (active) => {
      touchSprint = active;
    },
    onBarrelRoll: (dir) => sim.triggerBarrelRoll(dir),
    onSkillMove: (move, dir) => sim.triggerSkillMove(move, dir),
    onShotStart: (type) => sim.startShotCharge(type),
    onShotSwipeType: (type) => sim.setShotType(type),
    onShotRelease: () => sim.releaseShot(),
    onPassStart: () => sim.startPassCharge(),
    onPassRelease: (fast) => sim.releasePass(fast),
    onPass: (fast) => sim.performPass(fast),
    onCallForPass: () => sim.callForPass(),
    onHoverToggle: () => sim.toggleHover(),
    onTackle: () => sim.attemptTackle(),
    onSwitchTeammate: () => sim.switchNearestTeammate(),
    onToggleStarhunter: () => sim.toggleStarhunterRole(),
    onCatchSprite: () => sim.catchStarlightSprite(),
    onPenaltyChoice: (lane, shotType) => sim.submitPenaltyChoice(lane, shotType),
  }, initialTournaments, initialLegends, initialClub);

  // Boot on Opening Loading Screen
  sim.screen = 'loading';
  hud.showScreen('loading');

  // iPad Touch 360° Free Camera Orbit Controller ("Swipe-to-Orbit")
  cameraOrbit = new CameraOrbitController({
    canOrbit: () =>
      (sim.screen === 'playing' || sim.screen === 'training') &&
      sim.cameraMode === 1 &&
      sim.goalCamTimer <= 0 &&
      sim.tackleCamTimer <= 0,
    isHoldingBall: () => sim.playerHasBall,
    isSwipeToShootEnabled: () => activeSettings.swipeToShoot,
    onDoubleTapRecenter: () => {
      audio.playUiClick();
      hud.setTacticalText('🎯 視角已快速回正至球員正前方！');
    },
  });
  cameraOrbit.setSettings(activeSettings.cameraSwipeSensitivity, activeSettings.autoRecenterCamera);

  // iPad-Exclusive Swipe-to-Shoot Screen Gesture Controller (coexists with 360° Orbit, Shoot button & left joystick)
  const swipeCanvas = document.getElementById('swipe-shoot-canvas') as HTMLCanvasElement;
  const swipeShoot = new SwipeShootController(swipeCanvas, canvas, camera, {
    canStartSwipe: () => {
      if (!activeSettings.swipeToShoot) return false;
      if (sim.screen === 'playing' || sim.screen === 'training') {
        return sim.playerHasBall && sim.goalCamTimer <= 0;
      }
      if (sim.screen === 'penalty') {
        return sim.penalty.turn === 'player_shoot' && sim.penalty.phase === 'choose';
      }
      return false;
    },
    requiresGoalFlick: () => sim.screen === 'playing' || sim.screen === 'training',
    getTargetGoalZ: () => sim.getTargetGoalZForSwipe(),
    onClaimPointer: (pointerId) => {
      cameraOrbit?.cancelPointer(pointerId);
    },
    onSwipeShot: (payload) => {
      audio.unlock();
      sim.fireSwipeShot(payload);
    },
    onSwipeCancel: () => {
      audio.playSwipeCancel();
      hud.setTacticalText('↺ 已取消畫線射門，繼續帶球推進！');
    },
  });

  // Keyboard controls fallback
  let lastKeyPassTime = 0;
  const isPassKey = (code: string) => code === 'KeyS' || code === 'KeyE' || code === 'KeyK';
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    keys.add(e.code);
    if (sim.screen === 'loading' && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      enterLobbyFlow();
      return;
    }
    if (sim.screen === 'setup' && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      audio.unlock();
      sim.startNewMatch({ ...hud.config });
      hud.showScreen('playing');
      hud.setActiveCameraButton(sim.cameraMode);
      return;
    }
    if (sim.screen === 'playing' || sim.screen === 'training') {
      if (e.code === 'Digit1') { sim.cameraMode = 1; hud.setActiveCameraButton(1); }
      if (e.code === 'Digit2') { sim.cameraMode = 2; hud.setActiveCameraButton(2); }
      if (e.code === 'Digit3') { sim.cameraMode = 3; hud.setActiveCameraButton(3); }
      if (e.code === 'Digit4') { sim.cameraMode = 4; hud.setActiveCameraButton(4); }
      const steerDir = keys.has('KeyA') || keys.has('ArrowLeft') ? -1 : 1;
      const slots = hud.config.skillSlots;
      if (e.code === 'Space') {
        e.preventDefault();
        if (sim.triggerSkillMove(slots.up, steerDir)) hud.flashSkillMoveFeedback(slots.up);
      }
      if (e.code === 'KeyZ') {
        if (sim.triggerSkillMove(slots.down, steerDir)) hud.flashSkillMoveFeedback(slots.down);
      }
      if (e.code === 'KeyX') {
        if (sim.triggerSkillMove(slots.left, -1)) hud.flashSkillMoveFeedback(slots.left);
      }
      if (e.code === 'KeyC') {
        if (sim.triggerSkillMove(slots.right, 1)) hud.flashSkillMoveFeedback(slots.right);
      }
      if (e.code === 'KeyL') {
        if (sim.triggerSkillMove('barrel_roll', steerDir)) hud.flashSkillMoveFeedback('barrel_roll');
      }
      if (e.code === 'KeyH') sim.toggleHover();
      if (e.code === 'KeyJ') {
        if (sim.playerHasBall) sim.startShotCharge(keys.has('ShiftLeft') ? 'power' : 'normal');
        else sim.attemptTackle();
      }
      if (e.code === 'KeyU' && sim.playerHasBall) sim.startShotCharge('power');
      if (e.code === 'KeyI' && sim.playerHasBall) sim.startShotCharge('finesse');
      if (isPassKey(e.code)) {
        const mode = sim.getPassButtonMode();
        if (mode === 'pass') {
          sim.startPassCharge();
        } else if (mode === 'call') {
          const res = sim.callForPass();
          if (res) hud.flashPassFeedback('call');
        } else {
          sim.switchNearestTeammate();
          hud.flashPassFeedback('switch');
        }
      }
      if (e.code === 'KeyQ') sim.switchNearestTeammate();
      if (e.code === 'KeyR' && sim.screen === 'playing') sim.toggleStarhunterRole();
      if (e.code === 'KeyF' && sim.screen === 'playing') sim.catchStarlightSprite();
    } else if (sim.screen === 'penalty') {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') sim.submitPenaltyChoice(-1, 'normal');
      if (e.code === 'KeyW' || e.code === 'ArrowUp' || e.code === 'Space') sim.submitPenaltyChoice(0, 'power');
      if (e.code === 'KeyD' || e.code === 'ArrowRight') sim.submitPenaltyChoice(1, 'finesse');
    }
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.code === 'KeyJ' || e.code === 'KeyU' || e.code === 'KeyI') {
      sim.releaseShot();
    }
    if (isPassKey(e.code) && sim.chargingPass) {
      const now = performance.now();
      const isDouble = now - lastKeyPassTime < 340;
      lastKeyPassTime = now;
      const kind = sim.releasePass(isDouble);
      if (kind) hud.flashPassFeedback(kind);
    }
  });

  // Resize handler
  const onResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    bloomPass.resolution.set(w, h);
  };
  window.addEventListener('resize', onResize);

  // Gather combined input (Touch + Keyboard + Gamepad)
  const readInput = (): ControlInput => {
    let mx = joyInput.x;
    let my = joyInput.y;
    let sprint = touchSprint || keys.has('ShiftLeft') || keys.has('ShiftRight');

    if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) my += 1;
    if (keys.has('ArrowDown')) my -= 1;

    // Hardware gamepad support
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads && pads[0];
    if (pad) {
      if (Math.abs(pad.axes[0]) > 0.15) mx += pad.axes[0];
      if (Math.abs(pad.axes[1]) > 0.15) my -= pad.axes[1];
      if (pad.buttons[5]?.pressed || pad.buttons[7]?.pressed) sprint = true;
    }

    return {
      moveX: THREE.MathUtils.clamp(mx, -1, 1),
      moveY: THREE.MathUtils.clamp(my, -1, 1),
      sprinting: sprint,
    };
  };

  // Camera controller for Loading, Lobby 3D Orbit, 360 Broom Inspect, Camera 1-4, Penalty, Tackle, & Goal Celebration
  const camPosSmooth = new THREE.Vector3(0, 38, 95);
  const camLookSmooth = new THREE.Vector3(0, 18, 0);
  const camUpSmooth = new THREE.Vector3(0, 1, 0);
  let camRollSmooth = 0;
  let attackAngleSmooth = 0;

  const updateCamera = (dt: number, elapsed: number, input: ControlInput) => {
    const damp = (lambda: number) => 1 - Math.exp(-lambda * dt);
    const p = sim.activeRider;
    const isFlight = sim.screen === 'playing' || sim.screen === 'training';
    if (p && isFlight) {
      p.mesh.visible = true;
    }

    if (sim.screen === 'loading') {
      camera.up.set(0, 1, 0);
      camUpSmooth.set(0, 1, 0);
      const ang = elapsed * 0.16;
      camera.position.set(
        Math.cos(ang) * (ARENA_RX * 1.12),
        64 + Math.sin(elapsed * 0.4) * 8,
        Math.sin(ang) * (ARENA_RZ * 0.92)
      );
      camera.lookAt(0, 18, 0);
      camera.fov = 60;
      camera.updateProjectionMatrix();
      return;
    }

    if (sim.screen === 'lobby' || sim.screen === 'setup') {
      camera.up.set(0, 1, 0);
      camUpSmooth.set(0, 1, 0);
      const center = sim.showcaseCenter;
      const sub = hud ? hud.lobbySubView : 'none';

      // Auto-rotate gently when the player isn't actively dragging the 3D showcase
      if (performance.now() - broomLastDragTime > 950) {
        const autoRate = sim.inspectMode === 'broom' ? 0.52 : sub === 'skills' ? 0.22 : 0.34;
        broomInspectYaw += dt * autoRate;
      }

      if (sim.inspectMode !== 'none') {
        const dist = sim.inspectMode === 'rider' ? 7.2 : 8.4;
        const cp = Math.cos(broomInspectPitch);
        const cx = center.x + Math.sin(broomInspectYaw) * cp * dist;
        const cy = center.y + Math.sin(broomInspectPitch) * dist + (sim.inspectMode === 'rider' ? 0.95 : 0.45);
        const cz = center.z + Math.cos(broomInspectYaw) * cp * dist;
        const rightVec = new THREE.Vector3(Math.cos(broomInspectYaw), 0, -Math.sin(broomInspectYaw));
        const lookAtPos = center.clone().addScaledVector(rightVec, sim.inspectMode === 'rider' ? 1.55 : 1.75);
        if (sim.inspectMode === 'rider') lookAtPos.y += 0.35;
        camera.position.lerp(new THREE.Vector3(cx, cy, cz), damp(8));
        camera.lookAt(lookAtPos);
        camera.fov = THREE.MathUtils.lerp(camera.fov, sim.inspectMode === 'rider' ? 48 : 46, damp(6));
        camera.updateProjectionMatrix();
        return;
      }

      // Home Lobby / Lineup / Skill Moves / House: 360° drag-rotatable hero showcase
      const dist = sim.screen === 'setup' ? 14.0 : sub === 'skills' ? 9.6 : sub === 'lineup' ? 8.2 : 7.8;
      const cp = Math.cos(broomInspectPitch);
      const cx = center.x + Math.sin(broomInspectYaw) * cp * dist;
      const cy = center.y + Math.sin(broomInspectPitch) * dist + 1.15;
      const cz = center.z + Math.cos(broomInspectYaw) * cp * dist;
      const rightVec = new THREE.Vector3(Math.cos(broomInspectYaw), 0, -Math.sin(broomInspectYaw));
      // Center in Home Lobby & Skill Moves; shift left when a right-side drawer (Lineup/House) is open
      const lookOffset =
        sim.screen === 'setup' || sub === 'skills'
          ? 0
          : sub === 'lineup' || sub === 'house'
            ? 1.75
            : 0.15;
      const lookAtPos = center.clone().addScaledVector(rightVec, lookOffset);
      lookAtPos.y += 0.25;
      camera.position.lerp(new THREE.Vector3(cx, cy, cz), damp(7));
      camera.lookAt(lookAtPos);
      camera.fov = THREE.MathUtils.lerp(camera.fov, sub === 'skills' ? 54 : 50, damp(6));
      camera.updateProjectionMatrix();
      return;
    }

    const applyCameraShake = (baseScale: number, rollScale: number) => {
      const speedShake = isFlight && p && p.velocity.length() > 36 ? (p.velocity.length() - 36) * 0.007 : 0;
      const trauma = THREE.MathUtils.clamp(sim.cameraShake, 0, 1.35);
      const impactShake = trauma * trauma * baseScale;
      const totalPosShake = impactShake + speedShake * 0.35;
      if (totalPosShake > 0.001) {
        // Multi-frequency punchy sinusoidal + micro-jitter offset along camera-local right & up axes
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
        const sx = (Math.sin(elapsed * 54.0) * 0.62 + (Math.random() - 0.5) * 0.76) * totalPosShake;
        const sy = (Math.cos(elapsed * 47.0) * 0.62 + (Math.random() - 0.5) * 0.76) * totalPosShake;
        camera.position.addScaledVector(right, sx);
        camera.position.addScaledVector(up, sy);
        if (impactShake > 0.002) {
          const rollKick = Math.sin(elapsed * 39.0) * trauma * trauma * rollScale;
          camera.rotateZ(rollKick);
        }
      }
    };

    if (sim.screen === 'penalty') {
      camera.up.set(0, 1, 0);
      camUpSmooth.set(0, 1, 0);
      if (sim.penalty.turn === 'player_shoot') {
        camera.position.set(0, 21, -(GOAL_Z - 48));
        camera.lookAt(sim.penalty.ballPos.x * 0.4, 16, -GOAL_Z);
      } else {
        // Behind-the-back Third-Person Guardian view facing incoming shot for left/center/right dives
        const diveOffset = sim.penalty.phase !== 'choose' ? sim.penalty.chosenLane * (HOOP_SPACING_X - 1) : 0;
        const desiredPos = new THREE.Vector3(diveOffset * 0.88, 21.5, GOAL_Z + 14.5);
        camera.position.lerp(desiredPos, damp(8));
        const lookX = THREE.MathUtils.lerp(diveOffset, sim.penalty.ballPos.x, 0.5);
        camera.lookAt(lookX, sim.penalty.ballPos.y, sim.penalty.ballPos.z);
      }
      camera.fov = 66;
      camera.updateProjectionMatrix();
      applyCameraShake(1.05, 0.032);
      return;
    }

    if (!p) return;

    // Close-up cinematic aerial celebration cut right after scoring a goal
    if (sim.goalCamTimer > 0) {
      camera.up.set(0, 1, 0);
      camUpSmooth.set(0, 1, 0);
      const scorer = sim.getGoalCelebrationScorer() || p;
      const orbitAng = elapsed * 1.15;
      const celebOffset = new THREE.Vector3(
        Math.cos(orbitAng) * 6.4,
        1.65 + Math.sin(elapsed * 2.2) * 0.4,
        Math.sin(orbitAng) * 6.4
      );
      const desiredPos = scorer.position.clone().add(celebOffset);
      camPosSmooth.lerp(desiredPos, damp(9.5));
      const lookTarget = scorer.position.clone().add(new THREE.Vector3(0, 0.45, 0));
      camLookSmooth.lerp(lookTarget, damp(11));
      camera.position.copy(camPosSmooth);
      camera.lookAt(camLookSmooth);
      camera.fov = THREE.MathUtils.lerp(camera.fov, 46, damp(7));
      camera.updateProjectionMatrix();
      applyCameraShake(0.65, 0.02);
      return;
    }

    // Tackle knockback dramatic close-up camera
    if (sim.tackleCamTimer > 0) {
      camera.up.set(0, 1, 0);
      camUpSmooth.set(0, 1, 0);
      const targetPos = sim.tackleCamTarget.clone().add(new THREE.Vector3(8, 4, 10));
      camera.position.lerp(targetPos, damp(10));
      camera.lookAt(sim.tackleCamTarget);
      camera.fov = 52;
      camera.updateProjectionMatrix();
      applyCameraShake(0.75, 0.025);
      return;
    }

    const fwd = sim.getRiderForward(p);
    const localUp = sim.getRiderUp(p);
    const localRight = sim.getRiderRight(p);
    const speed = p.velocity.length();

    // Dynamic Attacking Angle (埋門動態拉角) when carrying ball near opponent's 3 goal rings
    let targetGoalZ = -GOAL_Z;
    let rawAttackBlend = 0;
    if (sim.playerHasBall && localUp.y > 0.35) {
      const triggerZ = GOAL_Z * 0.35;
      const blendSpan = GOAL_Z * 0.44;
      if (sim.screen === 'training' && p.position.z > triggerZ && fwd.z > 0.15) {
        targetGoalZ = GOAL_Z;
        rawAttackBlend = THREE.MathUtils.clamp((p.position.z - triggerZ) / blendSpan, 0, 1);
      } else if (p.position.z < -triggerZ && fwd.z < 0.25) {
        targetGoalZ = -GOAL_Z;
        rawAttackBlend = THREE.MathUtils.clamp((-triggerZ - p.position.z) / blendSpan, 0, 1);
      }
    }
    attackAngleSmooth = THREE.MathUtils.lerp(attackAngleSmooth, rawAttackBlend, damp(4.5));

    if (sim.cameraMode === 1) {
      // Update 360° free-orbit damping & 1.8s delayed auto-recenter when flying forward
      const isFlyingForward = !p.hovering && speed > 4.0;
      cameraOrbit?.update(dt, isFlyingForward);
      const orbitActive = Boolean(cameraOrbit?.isActive);
      const orbitDragging = Boolean(cameraOrbit?.isDragging);
      const orbitSnap = Boolean(cameraOrbit?.isSnappingRecenter);

      if (orbitActive && cameraOrbit) {
        // Independent 360° Free Orbit around player's glider (does NOT alter flight direction)
        const baseHeading = Math.hypot(fwd.x, fwd.z) > 0.08 ? Math.atan2(fwd.x, fwd.z) : 0;
        const totalYaw = baseHeading + Math.PI + cameraOrbit.yaw;
        const elevAngle = THREE.MathUtils.clamp(0.28 + cameraOrbit.pitch, ORBIT_MIN_PITCH, ORBIT_MAX_PITCH);
        const orbitDist = 14.0;
        const pivot = new THREE.Vector3(p.position.x, p.position.y + 1.35, p.position.z);

        const cosP = Math.cos(elevAngle);
        const desiredPos = new THREE.Vector3(
          pivot.x + Math.sin(totalYaw) * cosP * orbitDist,
          pivot.y + Math.sin(elevAngle) * orbitDist,
          pivot.z + Math.cos(totalYaw) * cosP * orbitDist
        );

        // Ground-plane collision clamp: never clip below the stadium turf
        const minCamY = 1.65;
        if (desiredPos.y < minCamY) {
          desiredPos.y = minCamY;
        }

        const followRate = orbitDragging ? 20.0 : 11.5;
        camPosSmooth.lerp(desiredPos, damp(followRate));
        if (camPosSmooth.y < minCamY) {
          camPosSmooth.y = minCamY;
        }
        camLookSmooth.lerp(pivot, damp(orbitDragging ? 22.0 : 14.0));

        // Keep horizon steady during 360° orbit
        camUpSmooth.lerp(new THREE.Vector3(0, 1, 0), damp(12.0));
        camUpSmooth.normalize();
        camera.up.copy(camUpSmooth);

        camera.position.copy(camPosSmooth);
        camera.lookAt(camLookSmooth);

        camRollSmooth = THREE.MathUtils.lerp(camRollSmooth, 0, damp(9.0));
        const targetFov = activeSettings.dynamicFov
          ? Math.min(86, Math.max(62, 68 + THREE.MathUtils.clamp((speed - 22) * 0.55, 0, 14)))
          : 68;
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, damp(7.5));
        camera.updateProjectionMatrix();
        applyCameraShake(0.65, 0.02);
      } else {
        // CAM 1: Third-Person Chase Camera — local-frame rear offset + smooth camera.up tracking broom localUp (zero 90°/180° flip lock!)
        const sideDir = p.position.x >= 0 ? -1 : 1;
        const diagOffset = new THREE.Vector3(
          sideDir * 7.8 * attackAngleSmooth,
          1.65 * attackAngleSmooth,
          0
        );
        const skillPulse =
          p.skillTimer > 0 && p.skillDuration > 0
            ? Math.sin(THREE.MathUtils.clamp(1 - p.skillTimer / p.skillDuration, 0, 1) * Math.PI)
            : 0;
        const slowMoZoom = sim.slowMoTimer > 0 ? 1.15 : 0;
        const powerZoom = sim.chargingShot && sim.shotType === 'power' ? 2.35 * Math.min(1, 0.35 + sim.shotCharge * 0.65) : 0;
        const chaseDist = -13.2 + skillPulse * 1.45 + slowMoZoom + powerZoom;
        const desiredPos = p.position
          .clone()
          .addScaledVector(fwd, chaseDist)
          .addScaledVector(localUp, 4.8 - skillPulse * 0.35)
          .add(diagOffset);

        // Ground-plane collision clamp
        if (desiredPos.y < 1.65) {
          desiredPos.y = 1.65;
        }

        const baseLook = p.position.clone().addScaledVector(fwd, 26);
        const goalFocus = new THREE.Vector3(0, 16.5, targetGoalZ);
        let look = baseLook.lerp(goalFocus, 0.45 * attackAngleSmooth);

        // During an active pass in flight, smoothly track toward the flying ball & target receiver
        // so the camera never feels stuck at the passer's old position!
        const passTarget = sim.passActive && sim.passTargetId
          ? sim.riders.find((r) => r.id === sim.passTargetId) || null
          : null;
        if (passTarget && sim.passActive) {
          const flightT = THREE.MathUtils.clamp(sim.passElapsed / Math.max(0.25, sim.passFlightTime), 0, 1);
          const passTrackPos = p.position
            .clone()
            .lerp(passTarget.position, flightT * 0.52)
            .addScaledVector(fwd, chaseDist * (1 - flightT * 0.15))
            .addScaledVector(localUp, 5.2 + flightT * 1.4);
          desiredPos.lerp(passTrackPos, 0.65);
          const ballAndMate = sim.ballPos.clone().lerp(passTarget.position, 0.45);
          look = look.lerp(ballAndMate, 0.72);
        }

        const switchBoost = (sim.cameraSwitchTimer > 0 ? 3.2 : 0) + (orbitSnap ? 14.0 : 0);
        camPosSmooth.lerp(desiredPos, damp(8.5 + skillPulse * 3.0 + switchBoost));
        if (camPosSmooth.y < 1.65) {
          camPosSmooth.y = 1.65;
        }
        camLookSmooth.lerp(look, damp(11.0 + switchBoost));

        // Smoothly interpolate camera.up toward broom's localUp before lookAt so 360° loops never gimbal-lock or invert!
        camUpSmooth.lerp(localUp, damp(9.5));
        if (camUpSmooth.lengthSq() < 1e-4) {
          camUpSmooth.copy(localUp).addScaledVector(localRight, 0.01);
        }
        camUpSmooth.normalize();
        camera.up.copy(camUpSmooth);

        camera.position.copy(camPosSmooth);
        camera.lookAt(camLookSmooth);

        // Subtle banking/tilting feel during sharp turns (calmed slightly when aiming at goal)
        const bankDamp = 1 - attackAngleSmooth * 0.45;
        const targetBank = (p.roll * 0.22 - input.moveX * 0.045) * bankDamp;
        camRollSmooth = THREE.MathUtils.lerp(camRollSmooth, targetBank, damp(7.5));
        camera.rotateZ(camRollSmooth);

        // Dynamic FOV: widens on sprint/burst/corkscrew, pulses dynamically on skill moves, tightens on Power Shot or slow-mo emphasis
        const skillFovDelta =
          p.skillMove === 'roulette' || p.skillMove === 'heel_to_heel'
            ? 7.0 * skillPulse
            : p.skillMove === 'rainbow_flick' || p.skillMove === 'elastico'
              ? 5.6 * skillPulse
              : p.skillMove === 'lane_change' || p.skillMove === 'barrel_roll'
                ? 4.8 * skillPulse
                : p.skillMove === 'fake_shot'
                  ? 3.8 * skillPulse
                  : p.skillMove === 'sloth_grip'
                    ? -3.8 * skillPulse
                    : 0;
        const boostFov = (p.sprinting ? 3.5 : 0) + skillFovDelta - (sim.slowMoTimer > 0 ? 3.5 : 0);
        let targetFov = activeSettings.dynamicFov
          ? Math.min(
              90,
              Math.max(56, 68 + THREE.MathUtils.clamp((speed - 22) * 0.75, 0, 17) + boostFov - attackAngleSmooth * 4.5)
            )
          : 68;
        if (sim.chargingShot && sim.shotType === 'power') targetFov = 52;
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, damp(8.2));
        camera.updateProjectionMatrix();
        applyCameraShake(0.95, 0.036);
      }
    } else if (sim.cameraMode === 2) {
      camera.up.set(0, 1, 0);
      camUpSmooth.set(0, 1, 0);
      // CAM 2: FC Classic Lateral Angled TV Broadcast View — positioned cleanly inside tower perimeter
      const leadFocus = sim.ballPos.clone().lerp(p.position, 0.36);
      const goalFocus = new THREE.Vector3(0, 16.5, targetGoalZ);
      const focus = leadFocus.lerp(goalFocus, 0.36 * attackAngleSmooth);

      const camX = THREE.MathUtils.lerp(ARENA_RX * 0.96, ARENA_RX * 0.8, attackAngleSmooth);
      const camY = THREE.MathUtils.lerp(68, 48, attackAngleSmooth);
      const baseZ = THREE.MathUtils.clamp(leadFocus.z * 0.75, -GOAL_Z * 0.8, GOAL_Z * 0.8);
      const camZ = THREE.MathUtils.lerp(baseZ, targetGoalZ * 0.76, attackAngleSmooth);

      const desiredPos = new THREE.Vector3(camX, camY, camZ);
      camPosSmooth.lerp(desiredPos, damp(4.8));
      camLookSmooth.lerp(focus, damp(6.6));
      camera.position.copy(camPosSmooth);
      camera.lookAt(camLookSmooth);
      const powerFovCut = sim.chargingShot && sim.shotType === 'power' ? 4.5 : 0;
      const targetFov = THREE.MathUtils.lerp(54, 48, attackAngleSmooth) - (sim.slowMoTimer > 0 ? 3.0 : 0) - powerFovCut;
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, damp(5.6));
      camera.updateProjectionMatrix();
      applyCameraShake(2.1, 0.022);
    } else if (sim.cameraMode === 3) {
      camera.up.set(0, 1, 0);
      camUpSmooth.set(0, 1, 0);
      // CAM 3: High-Altitude Full-Pitch Tactical View (positioned cleanly inside the expanded barrier dome)
      const desiredPos = new THREE.Vector3(0, 148, 152);
      camPosSmooth.lerp(desiredPos, damp(4.5));
      camLookSmooth.lerp(new THREE.Vector3(0, 10, -18), damp(5.5));
      camera.position.copy(camPosSmooth);
      camera.lookAt(camLookSmooth);
      camera.fov = THREE.MathUtils.lerp(camera.fov, 68, damp(5));
      camera.updateProjectionMatrix();
      applyCameraShake(2.6, 0.018);
    } else {
      camera.up.set(0, 1, 0);
      camUpSmooth.set(0, 1, 0);
      // CAM 4: Dynamic Cinematic Tracking View
      const ang = elapsed * 0.45;
      const focus = sim.ballPos.clone().lerp(p.position, 0.5);
      const desiredPos = focus.clone().add(new THREE.Vector3(Math.cos(ang) * 32, 14 + Math.sin(ang * 1.4) * 6, Math.sin(ang) * 32));
      camPosSmooth.lerp(desiredPos, damp(4.5));
      camLookSmooth.lerp(focus, damp(6.5));
      camera.position.copy(camPosSmooth);
      camera.lookAt(camLookSmooth);
      camera.fov = THREE.MathUtils.lerp(camera.fov, 58 - (sim.slowMoTimer > 0 ? 3.5 : 0), damp(5));
      camera.updateProjectionMatrix();
      applyCameraShake(1.35, 0.03);
    }
  };

  // Expose deterministic window.game handle
  const syncWindowState = () => {
    const p = sim.activeRider;
    const pFwd = p ? sim.getRiderForward(p) : null;
    const pUp = p ? sim.getRiderUp(p) : null;
    const mappedScreen: 'title' | 'playing' | 'gameover' =
      sim.screen === 'playing' || sim.screen === 'training' || sim.screen === 'penalty'
        ? 'playing'
        : sim.screen === 'gameover'
          ? 'gameover'
          : 'title';

    window.game = {
      state: {
        screen: mappedScreen,
        view: sim.screen,
        lobbySubView: hud ? hud.lobbySubView : 'none',
        score: sim.homeScore,
        awayScore: sim.awayScore,
        trainingGoals: sim.trainingGoals,
        trainingAttempts: sim.trainingAttempts,
        trainingPoints: sim.trainingPoints,
        lives: 1,
        cameraMode: sim.cameraMode,
        role: p ? p.role : 'striker',
        player: p
          ? {
              x: Number(p.position.x.toFixed(2)),
              y: Number(p.position.y.toFixed(2)),
              z: Number(p.position.z.toFixed(2)),
              speed: Number(p.velocity.length().toFixed(2)),
              stamina: Math.round(p.stamina),
              hovering: p.hovering,
              forwardY: pFwd ? Number(pFwd.y.toFixed(3)) : 0,
              upY: pUp ? Number(pUp.y.toFixed(3)) : 1,
            }
          : { x: 0, y: 22, z: 0, speed: 0, stamina: 100, hovering: true, forwardY: 0, upY: 1 },
        activePlayerStats: p ? { ...p.stats } : undefined,
        inShotRange: sim.inEffectiveShotRange,
        lockedHoopIndex: sim.lastAutoAimHoop ? sim.lastAutoAimHoop.index : undefined,
        hasBall: p ? sim.playerHasBall : false,
        spriteDist: p && sim.sprite ? Number(p.position.distanceTo(sim.sprite.position).toFixed(1)) : 0,
        spriteVisible: sim.sprite ? sim.sprite.visible : false,
        opponentChasingSprite: sim.opponentChasingSprite,
        matchElapsed: Number(sim.matchElapsed.toFixed(2)),
        matchPhase: sim.matchPhase,
        goalCelebrating: sim.goalCamTimer > 0,
        weather: sim.currentWeather,
        weatherFrom: sim.fromWeather,
        weatherTransition: Number(sim.weatherTransition.toFixed(3)),
        stormWeight: Number(sim.stormWeight.toFixed(3)),
        snowWeight: Number(sim.snowWeight.toFixed(3)),
        wetness: Number(sim.pitchWetness.toFixed(3)),
        cosmetics: { ...hud.config.cosmetics },
        skillSlots: { ...hud.config.skillSlots },
        lineup: { ...hud.config.lineup },
        settings: { ...activeSettings },
        teamOvr: computeClubTeamOVR(hud.config.lineup, hud.config.broom, hud.clubSave),
        starlightPoints: hud.progression.starlightPoints,
        galleons: hud.tournamentSave.galleons,
        unlockedBrooms: [...hud.progression.unlockedBrooms],
        unlockedLegends: [...hud.legendsSave.unlockedLegends],
        worldCupStage: hud.tournamentSave.worldCup.stage,
        worldCupTeam: hud.tournamentSave.worldCup.playerTeam,
        houseCupRound: hud.tournamentSave.houseCup.currentRound,
        houseCupCompleted: hud.tournamentSave.houseCup.completed,
        activeTournamentMode: sim.config.tournamentContext?.mode ?? 'none',
        clubActiveCoach: hud.clubSave.activeCoachId,
        clubFormation: hud.clubSave.tactics.formation,
        clubOwnedTransfers: hud.clubSave.ownedTransferIds.length,
        skillMove: p ? p.skillMove : 'none',
        skillCooldown: p ? Number(p.skillCooldown.toFixed(2)) : 0,
        skillBeats: sim.skillBeatCount,
        slowMoActive: sim.slowMoTimer > 0,
        finesseMode: sim.finesseCurveMode,
        finesseActive: sim.finesseActive,
        powerShotActive: sim.powerShotActive,
        keeperBaited: sim.finesseKeeperBaited,
        lastShotType: sim.lastShotType,
        reboundCount: sim.reboundCount,
        chargingShot: sim.chargingShot,
        shotCharge: Number(sim.shotCharge.toFixed(2)),
        shotType: sim.shotType,
        passActive: sim.passActive,
        passCurveActive: sim.passCurveActive,
        lastPassType: sim.lastPassType,
        inOpponentBox: sim.inOpponentBox,
        passButtonMode: sim.getPassButtonMode(),
        passTargetId: sim.passActive ? sim.passTargetId : sim.getBestPassTarget()?.id ?? null,
        allyChaserCount: sim.allyChaserCount,
        activeRiderId: p ? p.id : undefined,
        teammateHasBall: sim.teammateHasBall,
        staminaExhausted: p ? Boolean(p.staminaExhausted) : false,
        staminaRatio: p ? Number((p.stamina / Math.max(1, p.staminaMax)).toFixed(3)) : 1,
        lightningStrikes: stadium.lightningStrikeCount,
        hoopRadius: stadium.hoops[0] ? Number(stadium.hoops[0].ringRadius.toFixed(2)) : 4.78,
        cameraOrbitYaw: Number((cameraOrbit?.yaw ?? 0).toFixed(3)),
        cameraOrbitPitch: Number((cameraOrbit?.pitch ?? 0).toFixed(3)),
        cameraOrbitActive: Boolean(cameraOrbit?.isActive),
        cameraPosY: Number(camera.position.y.toFixed(2)),
        audioBuffersLoaded: audio.loadedBufferCount,
      },
      sim: (seconds: number) => {
        const steps = Math.max(1, Math.round(seconds * 60));
        const inp = readInput();
        let lastFlash = 0;
        for (let i = 0; i < steps; i++) {
          sim.step(1 / 60, inp);
          if (sim.screen === 'loading') hud.updateLoading(1 / 60);
          const pos = sim.activeRider ? sim.activeRider.position : sim.showcaseCenter;
          lastFlash = stadium.update(
            1 / 60,
            totalElapsed,
            pos,
            sim.currentWeather,
            (strikePos) => sim.handleLightningStrike(strikePos),
            sim.stormWeight,
            sim.snowWeight,
            () => sim.handleLightningWarning()
          );
          totalElapsed += 1 / 60;
          updateCamera(1 / 60, totalElapsed, inp);
          sim.updateFlightFX(1 / 60, camera.position);
        }
        sim.updateWorldIndicators(camera.position);
        hud.updateFrame(1 / 60, sim, lastFlash);
        composer.render();
        syncWindowState();
      },
      pause: () => { paused = true; },
      resume: () => { paused = false; },
      enterLobby: () => {
        enterLobbyFlow();
        syncWindowState();
      },
      openLineup: () => {
        enterLobbyFlow();
        hud.setLobbySubView('lineup');
        syncWindowState();
      },
      openSkillMoves: () => {
        enterLobbyFlow();
        hud.setLobbySubView('skills');
        syncWindowState();
      },
      openBroomVault: () => {
        enterLobbyFlow();
        hud.setLobbySubView('brooms');
        syncWindowState();
      },
      openHouse: () => {
        enterLobbyFlow();
        hud.setLobbySubView('house');
        syncWindowState();
      },
      openSettings: () => {
        enterLobbyFlow();
        hud.setLobbySubView('settings');
        syncWindowState();
      },
      openWorldCup: () => {
        enterLobbyFlow();
        hud.setLobbySubView('worldcup');
        syncWindowState();
      },
      openHouseCup: () => {
        enterLobbyFlow();
        hud.setLobbySubView('housecup');
        syncWindowState();
      },
      openLegends: () => {
        enterLobbyFlow();
        hud.setLobbySubView('legends');
        syncWindowState();
      },
      openClubManager: (tab?: ClubTab) => {
        enterLobbyFlow();
        hud.openClubManager(tab);
        syncWindowState();
      },
      startLegendStage: (stageId: string) => {
        enterLobbyFlow();
        hud.startLegendStageMatch(stageId);
        syncWindowState();
      },
      selectWorldCupTeam: (nation: NationId) => {
        enterLobbyFlow();
        hud.setLobbySubView('worldcup');
        hud.selectWorldCupTeam(nation);
        syncWindowState();
      },
      startWorldCupMatch: () => {
        hud.startWorldCupNextMatch();
        syncWindowState();
      },
      startHouseCupMatch: () => {
        hud.startHouseCupNextMatch();
        syncWindowState();
      },
      finishCurrentMatch: (playerWins = true) => {
        sim.debugFinishMatch(playerWins);
        syncWindowState();
      },
      previewLobbySkillMove: (move) => {
        sim.previewLobbySkillMove(move);
        syncWindowState();
      },
      startMatch: () => {
        sim.cameraMode = activeSettings.defaultCamera;
        cameraOrbit?.recenterImmediate();
        sim.startNewMatch({ ...hud.config });
        hud.showScreen('playing');
        hud.setActiveCameraButton(sim.cameraMode);
        syncWindowState();
      },
      startTraining: () => {
        sim.cameraMode = activeSettings.defaultCamera;
        cameraOrbit?.recenterImmediate();
        sim.startTraining({ ...hud.config });
        hud.showScreen('training');
        hud.setActiveCameraButton(sim.cameraMode);
        syncWindowState();
      },
      setCamera: (mode: CameraMode) => {
        sim.cameraMode = mode;
        cameraOrbit?.recenterImmediate();
        hud.setActiveCameraButton(mode);
        syncWindowState();
      },
      setCameraOrbit: (yawRad: number, pitchRad: number) => {
        cameraOrbit?.setOrbit(yawRad, pitchRad);
        syncWindowState();
      },
      resetCameraOrbit: () => {
        cameraOrbit?.recenterImmediate();
        syncWindowState();
      },
      setMatchElapsed: (seconds: number) => {
        sim.setMatchElapsed(seconds);
        syncWindowState();
      },
      setWeather: (weather, instant = false) => {
        sim.setWeather(weather, instant);
        syncWindowState();
      },
      triggerNextWeather: () => {
        sim.triggerNextWeather();
        syncWindowState();
      },
      triggerLightningStrike: (x?: number, z?: number) => {
        const custom =
          typeof x === 'number' && typeof z === 'number'
            ? new THREE.Vector3(x, 0, z)
            : undefined;
        const strikePos = stadium.spawnLightningStrike(custom);
        sim.handleLightningStrike(strikePos);
        hud.updateFrame(1 / 60, sim, 1.0);
        composer.render();
        syncWindowState();
      },
      triggerPenaltyShootout: () => {
        sim.startPenaltyShootout();
        syncWindowState();
      },
      scorePlayerGoal: (isPowerShot?: boolean) => {
        sim.forcePlayerGoal(Boolean(isPowerShot));
        syncWindowState();
      },
      triggerSkillMove: (move, dir = 1) => {
        const ok = sim.triggerSkillMove(move, dir);
        if (ok) hud.flashSkillMoveFeedback(move);
        syncWindowState();
        return ok;
      },
      debugFinesseSetup: (x: number, y: number, z: number, startCharge = true) => {
        const r = sim.activeRider;
        if (!r) return;
        r.position.set(x, y, z);
        r.velocity.set(0, 0, -24);
        r.hovering = true;
        // Aim smoothly toward away goal center (0, 17, -GOAL_Z)
        const dir = new THREE.Vector3(0 - x, 17 - y, -GOAL_Z - z).normalize();
        const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
        const up = new THREE.Vector3().crossVectors(right, dir).normalize();
        const mat = new THREE.Matrix4().makeBasis(right, up, dir.clone().negate());
        r.quaternion.setFromRotationMatrix(mat).normalize();
        r.mesh.position.copy(r.position);
        r.mesh.quaternion.copy(r.quaternion);
        sim.ballCarrierId = r.id;
        sim.ballPos.copy(r.position).addScaledVector(dir, 1.45);
        sim.ballPos.y -= 0.15;
        sim.ballMesh.position.copy(sim.ballPos);
        if (startCharge) {
          sim.startShotCharge('finesse');
          sim.shotCharge = 0.78;
        }
        sim.updateWorldIndicators(camera.position);
        syncWindowState();
      },
      debugReleaseShot: () => {
        sim.releaseShot();
        syncWindowState();
      },
      debugStartShot: (type, charge = 0.7) => {
        sim.startShotCharge(type);
        sim.shotCharge = charge;
        sim.updateWorldIndicators(camera.position);
        hud.updateFrame(1 / 60, sim, 0);
        syncWindowState();
      },
      debugSwipeShot: (payload) => {
        const idx = payload.hoopIndex ?? 1;
        const hx = (idx - 1) * HOOP_SPACING_X;
        const hy = idx === 1 ? 19.27 : idx === 0 ? 13.87 : 15.77;
        sim.fireSwipeShot({
          shotType: payload.shotType,
          targetWorldPos: new THREE.Vector3(hx, hy, sim.getTargetGoalZForSwipe()),
          targetHoopIndex: idx,
          power: payload.power,
          curveX: payload.curveX,
          curveY: payload.curveY,
          isLob: payload.power < 0.34,
        });
        syncWindowState();
      },
      debugPass: (kind) => {
        const r = sim.activeRider;
        if (!r || !sim.isActiveFlight) return;
        if (kind === 'box_curve') {
          // Place ball carrier & teammate inside opponent's scoring box with a defender in the lane
          r.position.set(-34, 18, -(GOAL_Z - 54));
          r.velocity.set(0, 0, -18);
          sim.ballCarrierId = r.id;
          sim.ballPos.copy(r.position).add(new THREE.Vector3(0, -0.15, -1.45));
          const mate = sim.riders.find((m) => m.team === 'home' && m.role === 'striker' && m.id !== r.id);
          if (mate) {
            mate.position.set(32, 19, -(GOAL_Z - 48));
            mate.velocity.set(0, 0, -14);
          }
          const opp = sim.riders.find((o) => o.team === 'away' && o.role === 'striker');
          if (opp) {
            opp.position.set(0, 18, -(GOAL_Z - 52));
            opp.velocity.set(0, 0, 0);
          }
          sim.performPass(false, 0.25);
        } else {
          sim.ballCarrierId = r.id;
          sim.ballPos.copy(r.position).add(new THREE.Vector3(0, -0.15, -1.45));
          sim.performPass(kind === 'lob', kind === 'lob' ? 0.85 : 0.15);
        }
        sim.updateWorldIndicators(camera.position);
        syncWindowState();
      },
      debugCallForPass: () => {
        const r = sim.activeRider;
        if (!r || !sim.isActiveFlight) return;
        const mate = sim.riders.find((m) => m.team === 'home' && m.role === 'striker' && m.id !== r.id);
        if (mate) {
          sim.ballCarrierId = mate.id;
          sim.ballPos.copy(mate.position).add(new THREE.Vector3(0, -0.15, -1.45));
          hud.updateFrame(1 / 60, sim, 0);
          sim.callForPass();
          sim.updateWorldIndicators(camera.position);
          syncWindowState();
        }
      },
    };
  };

  const timer = new THREE.Timer();
  let totalElapsed = 0;
  let lastRenderTime = 0;
  syncWindowState();

  const animate = (time?: number) => {
    requestAnimationFrame(animate);
    const nowMs = time ?? performance.now();
    if (activeSettings.fpsCap === 30 && nowMs - lastRenderTime < 31) {
      return;
    }
    lastRenderTime = nowMs;
    timer.update(time);
    const dt = Math.min(timer.getDelta(), 0.05);
    if (!paused && dt > 0) {
      totalElapsed += dt;
      const input = readInput();
      sim.step(dt, input);
      const trackPos = sim.isActiveFlight && sim.activeRider ? sim.activeRider.position : sim.showcaseCenter;
      const flash = stadium.update(
        dt,
        totalElapsed,
        trackPos,
        sim.currentWeather,
        (strikePos) => {
          sim.handleLightningStrike(strikePos);
        },
        sim.stormWeight,
        sim.snowWeight,
        () => {
          sim.handleLightningWarning();
        }
      );
      updateCamera(dt, totalElapsed, input);
      sim.updateFlightFX(dt, camera.position);
      sim.updateWorldIndicators(camera.position);
      hud.updateFrame(dt, sim, flash);
      swipeShoot.update(dt);
      syncWindowState();
    }
    composer.render();
  };
  requestAnimationFrame(animate);
}

bootstrap();
