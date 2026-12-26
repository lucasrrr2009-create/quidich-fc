import * as THREE from 'three';
import type { ActiveTournamentMatchContext, NationId, TeamId, WorldCupStage } from './tournaments';
import type { ClubManagerSaveData, ClubTab } from './clubManager';

export type HouseId = 'IGNIS' | 'AQUAR' | 'AURA' | 'TERRA';
export type BroomId = 'meteor260' | 'galeX1' | 'skylineX2' | 'voltfire';
export type WoodFinishId = 'walnut' | 'mahogany' | 'obsidian' | 'birch' | 'goldenoak';
export type TailStyleId = 'classic' | 'emerald' | 'ember' | 'frost' | 'starlight';
export type RuneStyleId = 'none' | 'azure' | 'crimson' | 'emerald' | 'astral';
export type RobeStyleId = 'standard' | 'vice_captain' | 'captain';
export type CrestStyleId = 'classic' | 'radiant' | 'royal' | 'vanguard';
export type HardLightId = 'azure' | 'goldred' | 'emerald' | 'violet';
export type VaultTab = 'model' | 'trail' | 'goalvfx' | 'wood' | 'tail' | 'rune' | 'robe' | 'crest';
export type InspectMode = 'none' | 'broom' | 'rider';
export type TimeOfDay = 'morning' | 'dusk' | 'night';
export type WeatherType = 'clear' | 'storm' | 'snow';
export type DifficultyLevel = 'novice' | 'varsity' | 'worldcup';
export type CameraMode = 1 | 2 | 3 | 4;
export type MatchPhase = 1 | 2 | 3;
export type PlayerRole = 'striker' | 'guardian' | 'starhunter';
export type ScreenState = 'loading' | 'lobby' | 'setup' | 'playing' | 'training' | 'penalty' | 'gameover';
export type LobbySubView = 'none' | 'lineup' | 'skills' | 'brooms' | 'house' | 'controls' | 'settings' | 'worldcup' | 'housecup' | 'legends' | 'club';
export type ShotType = 'normal' | 'power' | 'finesse';
export type PassType = 'bullet' | 'lob' | 'curve';

export type SkillDirection = 'up' | 'down' | 'left' | 'right';
export type SettingsTab = 'controls' | 'graphics' | 'camera' | 'audio';
export type JoystickMode = 'floating' | 'fixed';
export type GraphicsQuality = 'high' | 'medium' | 'low';

export interface GameSettings {
  // 操控與飛行
  joystickMode: JoystickMode;
  autoSwitchPlayer: boolean;
  gestureSkillSwipe: boolean;
  swipeToShoot: boolean;
  free360Loop: boolean;
  invertedAutoLevel: boolean;
  sensitivity: number; // 0..100
  defaultCamera: 1 | 2 | 3;
  // 畫面與特效
  quality: GraphicsQuality;
  bloomEnabled: boolean;
  weatherParticles: boolean;
  fpsCap: 60 | 30;
  // 鏡頭設定
  attackDynamicAngle: boolean;
  dynamicFov: boolean;
  goalCelebrationCam: boolean;
  cameraSwipeSensitivity: number; // 0..100
  autoRecenterCamera: boolean;
  // 音效與旁述
  masterVolume: number; // 0..100
  ambientVolume: number; // 0..100
  sfxVolume: number; // 0..100
  flightBreathVolume: number; // 0..100
  zhTextCommentary: boolean;
}

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  joystickMode: 'floating',
  autoSwitchPlayer: true,
  gestureSkillSwipe: true,
  swipeToShoot: true,
  free360Loop: true,
  invertedAutoLevel: true,
  sensitivity: 75,
  defaultCamera: 1,
  quality: 'high',
  bloomEnabled: true,
  weatherParticles: true,
  fpsCap: 60,
  attackDynamicAngle: true,
  dynamicFov: true,
  goalCelebrationCam: true,
  cameraSwipeSensitivity: 60,
  autoRecenterCamera: true,
  masterVolume: 80,
  ambientVolume: 75,
  sfxVolume: 85,
  flightBreathVolume: 70,
  zhTextCommentary: true,
};

export type SkillMoveType =
  | 'none'
  | 'lane_change'
  | 'roulette'
  | 'rainbow_flick'
  | 'elastico'
  | 'heel_to_heel'
  | 'fake_shot'
  | 'barrel_roll'
  | 'sloth_grip';

export type ActiveSkillMove = Exclude<SkillMoveType, 'none'>;

export type SkillSlotBindings = Record<SkillDirection, ActiveSkillMove>;
export type SkillEnabledMap = Record<SkillDirection, boolean>;

export const DEFAULT_SKILL_SLOTS: SkillSlotBindings = {
  up: 'rainbow_flick',
  down: 'fake_shot',
  left: 'lane_change',
  right: 'elastico',
};

export const DEFAULT_SKILL_ENABLED: SkillEnabledMap = {
  up: true,
  down: true,
  left: true,
  right: true,
};

export interface SkillMoveConfig {
  id: ActiveSkillMove;
  icon: string;
  enName: string;
  shortEn: string;
  zhName: string;
  originZh: string;
  tacticalZh: string;
  stars: number; // 1..5
  duration: number;
  invulnDuration: number;
  cooldown: number;
  staminaCost: number;
  hitboxScale: number;
  cssVariant: 'swipe-dodge' | 'swipe-sloth' | 'swipe-feint' | 'swipe-spin';
}

export const SKILL_MOVES: Record<ActiveSkillMove, SkillMoveConfig> = {
  lane_change: {
    id: 'lane_change',
    icon: '⚡',
    enName: 'LANE CHANGE',
    shortEn: 'LANE CHANGE',
    zhName: '空中瞬移變向',
    originZh: '油炸丸子改編',
    tacticalZh: '瞬間向左或右橫向急切變線並換手護球，極速避開迎面撞搶。',
    stars: 4,
    duration: 0.42,
    invulnDuration: 0.36,
    cooldown: 1.5,
    staminaCost: 12,
    hitboxScale: 0.62,
    cssVariant: 'swipe-dodge',
  },
  roulette: {
    id: 'roulette',
    icon: '🌪️',
    enName: 'ROULETTE',
    shortEn: 'ROULETTE',
    zhName: '360° 螺旋迴旋過人',
    originZh: '馬賽迴旋改編',
    tacticalZh: '單手緊抱魔球，水平 360° 高速旋轉繞過貼身防守並短距加速。',
    stars: 4,
    duration: 0.56,
    invulnDuration: 0.48,
    cooldown: 1.5,
    staminaCost: 15,
    hitboxScale: 0.58,
    cssVariant: 'swipe-spin',
  },
  rainbow_flick: {
    id: 'rainbow_flick',
    icon: '🌈',
    enName: 'RAINBOW FLICK',
    shortEn: 'RAINBOW',
    zhName: '彩虹挑球過頂',
    originZh: '彩虹過人改編',
    tacticalZh: '將魔球從背後高拋挑過前方防守者頭頂，壓低加速穿過並重新接球。',
    stars: 5,
    duration: 0.68,
    invulnDuration: 0.58,
    cooldown: 1.5,
    staminaCost: 16,
    hitboxScale: 0.55,
    cssVariant: 'swipe-spin',
  },
  elastico: {
    id: 'elastico',
    icon: '🐍',
    enName: 'ELASTICO',
    shortEn: 'ELASTICO',
    zhName: '掃帚甩尾假切',
    originZh: '牛尾巴改編',
    tacticalZh: '先向一側大幅壓車假動作騙開防守者重心，瞬間反方向急拉爆衝突破。',
    stars: 5,
    duration: 0.58,
    invulnDuration: 0.5,
    cooldown: 1.5,
    staminaCost: 15,
    hitboxScale: 0.6,
    cssVariant: 'swipe-feint',
  },
  heel_to_heel: {
    id: 'heel_to_heel',
    icon: '🚀',
    enName: 'HEEL TO HEEL',
    shortEn: 'HEEL FLICK',
    zhName: '拋球直線爆衝',
    originZh: '腳跟磕球改編',
    tacticalZh: '將魔球向前方空檔輕拋，隨即俯身極速直線爆發甩開後方追兵。',
    stars: 3,
    duration: 0.5,
    invulnDuration: 0.4,
    cooldown: 1.5,
    staminaCost: 14,
    hitboxScale: 0.68,
    cssVariant: 'swipe-dodge',
  },
  fake_shot: {
    id: 'fake_shot',
    icon: '🎯',
    enName: 'FAKE SHOT',
    shortEn: 'FAKE SHOT',
    zhName: '假射急煞轉向',
    originZh: '假射真扣改編',
    tacticalZh: '舉臂做出大力射門假動作騙過守門員與防守者，空中急煞轉向拉出射門角度。',
    stars: 4,
    duration: 0.6,
    invulnDuration: 0.5,
    cooldown: 1.5,
    staminaCost: 13,
    hitboxScale: 0.62,
    cssVariant: 'swipe-feint',
  },
  barrel_roll: {
    id: 'barrel_roll',
    icon: '🌀',
    enName: 'BARREL ROLL',
    shortEn: 'BARREL ROLL',
    zhName: '桶滾閃避',
    originZh: '經典空中花式',
    tacticalZh: '經典 360° 側身桶滾翻轉，迅速閃避重擊球與迎面衝撞。',
    stars: 3,
    duration: 0.45,
    invulnDuration: 0.4,
    cooldown: 1.5,
    staminaCost: 12,
    hitboxScale: 0.65,
    cssVariant: 'swipe-dodge',
  },
  sloth_grip: {
    id: 'sloth_grip',
    icon: '🦇',
    enName: 'SLOTH GRIP ROLL',
    shortEn: 'SLOTH GRIP',
    zhName: '樹懶抱翻轉',
    originZh: '經典空中花式',
    tacticalZh: '倒掛懸於掃帚下方高速滑行，極致縮小受擊判定躲開攔截與重擊球。',
    stars: 4,
    duration: 0.85,
    invulnDuration: 0.78,
    cooldown: 1.5,
    staminaCost: 14,
    hitboxScale: 0.42,
    cssVariant: 'swipe-sloth',
  },
};

export const SKILL_MOVE_LIST: SkillMoveConfig[] = [
  SKILL_MOVES.lane_change,
  SKILL_MOVES.roulette,
  SKILL_MOVES.rainbow_flick,
  SKILL_MOVES.elastico,
  SKILL_MOVES.heel_to_heel,
  SKILL_MOVES.fake_shot,
  SKILL_MOVES.barrel_roll,
  SKILL_MOVES.sloth_grip,
];

/* ==================== SQUAD ROSTER & FC MOBILE LINEUP ==================== */

export type SquadSlotKey = 'lw' | 'st' | 'rw' | 'gk' | 'sth';

export interface PlayerStats {
  pace: number; // 速度 PACE
  sho: number;  // 射門 SHO
  pas: number;  // 傳球 PAS
  agi: number;  // 花式靈活 AGI
  def: number;  // 搶斷 DEF
  phy: number;  // 體力 PHY
}

export interface SquadPlayer {
  id: string;
  zhName: string;
  enName: string;
  role: PlayerRole;
  roleAbbr: 'FWD' | 'GK' | 'STH';
  roleZh: string;
  ovr: number;
  number: number;
  robeHint: RobeStyleId;
  traitZh: string;
  stats: PlayerStats;
  isLegend?: boolean;
  legendId?: 'carlos' | 'elise' | 'marcus';
}

export type LineupAssignment = Record<SquadSlotKey, string>;

export const SQUAD_SLOT_META: Record<
  SquadSlotKey,
  { key: SquadSlotKey; role: PlayerRole; posEn: string; posZh: string; roleZh: string; xPct: number; yPct: number }
> = {
  lw: { key: 'lw', role: 'striker', posEn: 'LW', posZh: '左前鋒', roleZh: '前鋒', xPct: 22, yPct: 26 },
  st: { key: 'st', role: 'striker', posEn: 'ST', posZh: '中鋒', roleZh: '前鋒', xPct: 50, yPct: 18 },
  rw: { key: 'rw', role: 'striker', posEn: 'RW', posZh: '右前鋒', roleZh: '前鋒', xPct: 78, yPct: 26 },
  sth: { key: 'sth', role: 'starhunter', posEn: 'STH', posZh: '追星手', roleZh: '追星手', xPct: 50, yPct: 54 },
  gk: { key: 'gk', role: 'guardian', posEn: 'GK', posZh: '守門員', roleZh: '守門員', xPct: 50, yPct: 83 },
};

export const SQUAD_ROSTER: SquadPlayer[] = [
  // 6 前鋒 (FWD / striker)
  {
    id: 'p_leo',
    zhName: '雷歐・炎翼',
    enName: 'LEO FLARE',
    role: 'striker',
    roleAbbr: 'FWD',
    roleZh: '前鋒',
    ovr: 94,
    number: 10,
    robeHint: 'captain',
    traitZh: '全能王牌射手，花式過人與大力抽射兼具。',
    stats: { pace: 94, sho: 95, pas: 90, agi: 95, def: 74, phy: 88 },
  },
  {
    id: 'p_aria',
    zhName: '艾莉亞・疾風',
    enName: 'ARIA GALE',
    role: 'striker',
    roleAbbr: 'FWD',
    roleZh: '前鋒',
    ovr: 91,
    number: 7,
    robeHint: 'vice_captain',
    traitZh: '邊路極速突破手，擅長油炸丸子與高速變向。',
    stats: { pace: 96, sho: 87, pas: 89, agi: 94, def: 72, phy: 84 },
  },
  {
    id: 'p_kael',
    zhName: '凱爾・星穹',
    enName: 'KAEL ASTRA',
    role: 'striker',
    roleAbbr: 'FWD',
    roleZh: '前鋒',
    ovr: 90,
    number: 9,
    robeHint: 'standard',
    traitZh: '弧線搓射大師，禁區邊緣冷靜致命。',
    stats: { pace: 88, sho: 93, pas: 88, agi: 90, def: 76, phy: 87 },
  },
  {
    id: 'p_mira',
    zhName: '米拉・蒼嵐',
    enName: 'MIRA STORM',
    role: 'striker',
    roleAbbr: 'FWD',
    roleZh: '前鋒',
    ovr: 88,
    number: 11,
    robeHint: 'standard',
    traitZh: '直塞組織核心，視野開闊且傳球精準。',
    stats: { pace: 87, sho: 84, pas: 94, agi: 89, def: 78, phy: 83 },
  },
  {
    id: 'p_dante',
    zhName: '但丁・熾雷',
    enName: 'DANTE VOLT',
    role: 'striker',
    roleAbbr: 'FWD',
    roleZh: '前鋒',
    ovr: 92,
    number: 19,
    robeHint: 'vice_captain',
    traitZh: '強悍身體對抗型前鋒，撞搶與遠射威力驚人。',
    stats: { pace: 91, sho: 93, pas: 84, agi: 87, def: 86, phy: 95 },
  },
  {
    id: 'p_sora',
    zhName: '索拉・銀羽',
    enName: 'SORA VEX',
    role: 'striker',
    roleAbbr: 'FWD',
    roleZh: '前鋒',
    ovr: 87,
    number: 14,
    robeHint: 'standard',
    traitZh: '靈巧空中盤帶新星，擅長彩虹挑球過人。',
    stats: { pace: 90, sho: 83, pas: 86, agi: 93, def: 70, phy: 80 },
  },
  // 3 追星手 (STH / starhunter)
  {
    id: 'p_lyra',
    zhName: '萊拉・追星',
    enName: 'LYRA SWIFT',
    role: 'starhunter',
    roleAbbr: 'STH',
    roleZh: '追星手',
    ovr: 93,
    number: 17,
    robeHint: 'captain',
    traitZh: '極速俯衝專家，高空鎖定星輝球反應無人能及。',
    stats: { pace: 97, sho: 80, pas: 84, agi: 96, def: 79, phy: 91 },
  },
  {
    id: 'p_zen',
    zhName: '澤恩・幻影',
    enName: 'ZEN PHANTOM',
    role: 'starhunter',
    roleAbbr: 'STH',
    roleZh: '追星手',
    ovr: 90,
    number: 23,
    robeHint: 'standard',
    traitZh: '高空耐力驚人，擅長在暴雨雪天持久追擊。',
    stats: { pace: 93, sho: 78, pas: 82, agi: 92, def: 81, phy: 94 },
  },
  {
    id: 'p_nova',
    zhName: '諾娃・星塵',
    enName: 'NOVA SPARK',
    role: 'starhunter',
    roleAbbr: 'STH',
    roleZh: '追星手',
    ovr: 88,
    number: 21,
    robeHint: 'standard',
    traitZh: '超敏捷空中急轉，輕鬆閃避重擊球追殺。',
    stats: { pace: 92, sho: 76, pas: 83, agi: 95, def: 75, phy: 86 },
  },
  // 3 守門員 (GK / guardian)
  {
    id: 'p_magnus',
    zhName: '馬格努斯・磐盾',
    enName: 'MAGNUS WALL',
    role: 'guardian',
    roleAbbr: 'GK',
    roleZh: '守門員',
    ovr: 92,
    number: 1,
    robeHint: 'vice_captain',
    traitZh: '三環鐵壁守護者，撲救範圍與抗撞能力頂尖。',
    stats: { pace: 82, sho: 72, pas: 86, agi: 89, def: 96, phy: 95 },
  },
  {
    id: 'p_elena',
    zhName: '艾琳娜・冰鏡',
    enName: 'ELENA FROST',
    role: 'guardian',
    roleAbbr: 'GK',
    roleZh: '守門員',
    ovr: 89,
    number: 13,
    robeHint: 'standard',
    traitZh: '反應閃電般的門神，極擅化解弧線搓射。',
    stats: { pace: 85, sho: 70, pas: 88, agi: 92, def: 93, phy: 88 },
  },
  {
    id: 'p_bram',
    zhName: '布拉姆・鐵岩',
    enName: 'BRAM STONE',
    role: 'guardian',
    roleAbbr: 'GK',
    roleZh: '守門員',
    ovr: 86,
    number: 30,
    robeHint: 'standard',
    traitZh: '穩健出擊與長傳發動反擊的可靠門將。',
    stats: { pace: 79, sho: 71, pas: 87, agi: 84, def: 90, phy: 92 },
  },
  // 3 傳奇球星 (LEGENDS — unlocked by clearing their Legend Chapter)
  {
    id: 'p_legend_carlos',
    zhName: '卡洛斯・風行者',
    enName: 'K. WINDRUNNER',
    role: 'starhunter',
    roleAbbr: 'STH',
    roleZh: '傳奇追星手',
    ovr: 97,
    number: 99,
    robeHint: 'captain',
    traitZh: '傳奇極速獵星王：PAC 96 / SHO 92 / AGI 93，極限巡航與超遠射程專精。',
    stats: { pace: 96, sho: 92, pas: 87, agi: 93, def: 82, phy: 91 },
    isLegend: true,
    legendId: 'carlos',
  },
  {
    id: 'p_legend_elise',
    zhName: '艾莉絲・星弧',
    enName: 'E. STARARC',
    role: 'striker',
    roleAbbr: 'FWD',
    roleZh: '傳奇前鋒',
    ovr: 97,
    number: 10,
    robeHint: 'captain',
    traitZh: '傳奇弧線女王：SHO 97 / PAS 91 / AGI 92，極致 3D 弧線搓射與致命遠射專精。',
    stats: { pace: 91, sho: 97, pas: 91, agi: 92, def: 78, phy: 88 },
    isLegend: true,
    legendId: 'elise',
  },
  {
    id: 'p_legend_marcus',
    zhName: '馬庫斯・鐵壁',
    enName: 'M. IRONWALL',
    role: 'guardian',
    roleAbbr: 'GK',
    roleZh: '傳奇守門員',
    ovr: 97,
    number: 1,
    robeHint: 'captain',
    traitZh: '傳奇鋼鐵守護神：DEF 96 / PHY 97 / SHO 85，三環鐵壁撲救與極速回氣專精。',
    stats: { pace: 84, sho: 85, pas: 89, agi: 90, def: 96, phy: 97 },
    isLegend: true,
    legendId: 'marcus',
  },
];

export const DEFAULT_LINEUP: LineupAssignment = {
  lw: 'p_aria',
  st: 'p_leo',
  rw: 'p_kael',
  sth: 'p_lyra',
  gk: 'p_magnus',
};

export function getSquadPlayer(id: string): SquadPlayer {
  return SQUAD_ROSTER.find((p) => p.id === id) || SQUAD_ROSTER[0];
}

export function computeEffectivePlayerStats(player: SquadPlayer, broomId: BroomId): PlayerStats {
  const broom = BROOMS[broomId] || BROOMS.meteor260;
  const paceMod = Math.round((broom.bars.speed - 74) * 0.25);
  const agiMod = Math.round((broom.bars.agility - 76) * 0.25);
  const phyMod = Math.round((broom.bars.stamina - 78) * 0.22);
  const clamp = (v: number) => Math.max(45, Math.min(99, v));
  return {
    pace: clamp(player.stats.pace + paceMod),
    sho: clamp(player.stats.sho),
    pas: clamp(player.stats.pas),
    agi: clamp(player.stats.agi + agiMod),
    def: clamp(player.stats.def),
    phy: clamp(player.stats.phy + phyMod),
  };
}

export function computeTeamOVR(lineup: LineupAssignment, broomId: BroomId): number {
  const broom = BROOMS[broomId] || BROOMS.meteor260;
  const slots: SquadSlotKey[] = ['lw', 'st', 'rw', 'sth', 'gk'];
  const avg = slots.reduce((sum, k) => sum + getSquadPlayer(lineup[k]).ovr, 0) / slots.length;
  const broomBonus = Math.round((broom.ovr - 88) * 0.45);
  return Math.max(70, Math.min(99, Math.round(avg + broomBonus)));
}

export interface BroomCosmetics {
  wood: WoodFinishId;
  tail: TailStyleId;
  rune: RuneStyleId;
  robe: RobeStyleId;
  crest: CrestStyleId;
  hardLightTrail: HardLightId;
  goalVfx: HardLightId;
}

export interface BroomProgression {
  starlightPoints: number;
  unlockedBrooms: BroomId[];
  unlockedHardLightTrails: HardLightId[];
  unlockedGoalVfx: HardLightId[];
  unlockedWoods: WoodFinishId[];
  unlockedTails: TailStyleId[];
  unlockedRunes: RuneStyleId[];
  unlockedRobes: RobeStyleId[];
  unlockedCrests: CrestStyleId[];
}

export interface HardLightCosmeticConfig {
  id: HardLightId;
  zhName: string;
  enName: string;
  tag: string;
  descZh: string;
  cost: number; // Gold Coins (金幣)
  primaryHex: string;
  secondaryHex: string;
  primaryColor: number;
  secondaryColor: number;
  swatchCss: string;
}

export interface WoodFinishConfig {
  id: WoodFinishId;
  zhName: string;
  tag: string;
  descZh: string;
  cost: number;
  baseHex: string;
  darkHex: string;
  highlightHex: string;
  tintColor: number;
  roughness: number;
  metalness: number;
  swatchCss: string;
}

export interface TailStyleConfig {
  id: TailStyleId;
  zhName: string;
  tag: string;
  descZh: string;
  cost: number;
  bristleColor: number;
  tipColor: number;
  tipEmissive: number;
  tipEmissiveIntensity: number;
  trailColor: number;
  particleColor: number;
  particleSecondary: number;
  swatchCss: string;
}

export interface RuneStyleConfig {
  id: RuneStyleId;
  zhName: string;
  tag: string;
  descZh: string;
  cost: number;
  runeColorHex: string;
  runeColor: number;
  metalColor: number;
  metalEmissive: number;
  emissiveIntensity: number;
  pattern: 'none' | 'wind' | 'valor' | 'arcane' | 'astral';
  swatchCss: string;
}

export interface HouseConfig {
  id: HouseId;
  abbr: string;
  enName: string;
  zhName: string;
  primaryHex: string;
  secondaryHex: string;
  primaryColor: number;
  secondaryColor: number;
  crestImg: string;
  emblemZh: string;
  emblemEn: string;
  mottoZh: string;
  mottoEn: string;
  bannerGradient: string;
}

export interface BroomConfig {
  id: BroomId;
  zhName: string;
  enName: string;
  tag: string;
  ovr: number;
  cost: number;            // Gold Coins (金幣)
  traitZh: string;
  woodColor: number;
  accentColor: number;
  glowColor: number;
  maxSpeed: number;        // m/s
  sprintBonus: number;     // multiplier
  accelBonus: number;      // acceleration multiplier (1.0 = base)
  diveBoost: number;       // extra gravity accel
  turnRate: number;        // rad/s
  dodgeCooldown: number;   // seconds
  skillCooldownMult: number; // multiplier on skill move & 360° flip cooldown
  collisionResist: number; // 0..1 extra tackle/bludger resistance
  staminaMax: number;      // 100 base
  staminaRecovery: number; // per sec
  sprintDrain: number;     // per sec
  bars: { speed: number; agility: number; stamina: number };
}

export interface MatchConfig {
  homeHouse: HouseId;
  awayHouse: HouseId;
  homeTeam?: TeamId;
  awayTeam?: TeamId;
  tournamentContext?: ActiveTournamentMatchContext | null;
  broom: BroomId;
  cosmetics: BroomCosmetics;
  skillSlots: SkillSlotBindings;
  skillEnabled?: SkillEnabledMap;
  lineup: LineupAssignment;
  clubManager?: ClubManagerSaveData;
  settings?: GameSettings;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  difficulty: DifficultyLevel;
}

export interface RiderRig {
  torsoPivot: THREE.Group;
  headPivot: THREE.Group;
  hairSwayPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftForearmPivot: THREE.Group;
  rightForearmPivot: THREE.Group;
  capePivot: THREE.Group;
  ballHoldAnchor: THREE.Object3D;
  baseTorsoPitch: number;
  baseHeadPitch: number;
}

export interface RiderEntity {
  id: string;
  playerId?: string;
  team: 'home' | 'away';
  role: PlayerRole;
  index: number;
  label: string;
  stats: PlayerStats;
  mesh: THREE.Group;
  riderBodyMesh?: THREE.Object3D;
  broomMesh?: THREE.Object3D;
  capeMesh?: THREE.Object3D;
  throwingArmMesh?: THREE.Object3D;
  rig?: RiderRig;
  throwAnimTimer: number;
  throwAnimDuration: number;
  throwAnimType: PassType;
  catchAnimTimer?: number;
  windTrailMesh?: THREE.Mesh;
  windTrailHistory?: THREE.Vector3[];
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  quaternion: THREE.Quaternion;
  noInputTimer: number;
  yaw: number;
  pitch: number;
  roll: number;
  angularSpeed?: number;
  stamina: number;
  staminaMax: number;
  staminaExhausted?: boolean;
  turbulenceTimer?: number;
  turbulenceRoll?: number;
  hovering: boolean;
  sprinting: boolean;
  dodgeTimer: number;
  dodgeDir: number;
  dodgeCooldown: number;
  skillMove: SkillMoveType;
  skillTimer: number;
  skillDuration: number;
  skillDir: number;
  skillCooldown: number;
  skillCooldownMax: number;
  skillInvulnTimer: number;
  skillHitboxScale: number;
  skillPhaseTriggered: boolean;
  skillBeatTriggered: boolean;
  aiFeintedTimer: number;
  stunTimer: number;
  tackleCooldown: number;
  aiTarget: THREE.Vector3;
  aiDecisionTimer: number;
}

export interface HoopGoal {
  team: 'home' | 'away'; // team defending this hoop
  index: number;         // 0 left, 1 center, 2 right
  position: THREE.Vector3;
  ringCenter: THREE.Vector3;
  ringRadius: number;
  electrified: boolean;
  electricTimer: number;
  electricMesh: THREE.Mesh;
}

export interface IronThorn {
  mesh: THREE.Group;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  targetId: string | null;
  retargetTimer: number;
}

export interface StarlightSprite {
  mesh: THREE.Group;
  wingL?: THREE.Object3D;
  wingR?: THREE.Object3D;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  waypoint: THREE.Vector3;
  flashTimer: number;
  phaseCycleTimer: number;
  evadeCooldown: number;
  retargetTimer: number;
  visible: boolean;
  caught: boolean;
}

export interface PenaltyState {
  active: boolean;
  round: number; // 1..5 (and sudden death if still tied)
  turn: 'player_shoot' | 'player_save';
  phase: 'choose' | 'flying' | 'result';
  phaseTimer: number;
  homeResults: Array<'goal' | 'miss'>;
  awayResults: Array<'goal' | 'miss'>;
  chosenShot: ShotType;
  chosenLane: -1 | 0 | 1; // left, center, right
  aiLane: -1 | 0 | 1;
  ballPos: THREE.Vector3;
  ballVel: THREE.Vector3;
  ballCurve: number;
}

export const HOUSES: Record<HouseId, HouseConfig> = {
  IGNIS: {
    id: 'IGNIS', abbr: 'IGN', enName: 'IGNIS', zhName: '熾焰學院',
    primaryHex: '#c91f2f', secondaryHex: '#f5be2e',
    primaryColor: 0xc91f2f, secondaryColor: 0xf5be2e,
    crestImg: 'assets/crests/crest_ignis.png',
    emblemZh: '熾焰火鳳',
    emblemEn: 'SOLAR PHOENIX',
    mottoZh: '勇氣・熱血・不屈',
    mottoEn: 'VALOR • ARDENT • RESOLUTE',
    bannerGradient: 'linear-gradient(135deg, rgba(145, 18, 30, 0.92) 0%, rgba(64, 10, 18, 0.94) 62%, rgba(168, 114, 16, 0.42) 100%)',
  },
  AQUAR: {
    id: 'AQUAR', abbr: 'AQU', enName: 'AQUAR', zhName: '蒼瀾學院',
    primaryHex: '#127a4d', secondaryHex: '#c8d6e5',
    primaryColor: 0x127a4d, secondaryColor: 0xc8d6e5,
    crestImg: 'assets/crests/crest_aquar.png',
    emblemZh: '蒼瀾海龍',
    emblemEn: 'TIDAL SEA-DRAGON',
    mottoZh: '智謀・凌厲・野心',
    mottoEn: 'VISION • AMBITION • PRECISION',
    bannerGradient: 'linear-gradient(135deg, rgba(13, 92, 58, 0.92) 0%, rgba(7, 38, 28, 0.95) 62%, rgba(162, 184, 204, 0.34) 100%)',
  },
  AURA: {
    id: 'AURA', abbr: 'AUR', enName: 'AURA', zhName: '風嵐學院',
    primaryHex: '#1b4fa8', secondaryHex: '#d4944c',
    primaryColor: 0x1b4fa8, secondaryColor: 0xd4944c,
    crestImg: 'assets/crests/crest_aura.png',
    emblemZh: '風嵐天隼',
    emblemEn: 'TEMPEST FALCON',
    mottoZh: '睿智・創見・疾風',
    mottoEn: 'WISDOM • INSIGHT • SWIFTNESS',
    bannerGradient: 'linear-gradient(135deg, rgba(22, 62, 138, 0.92) 0%, rgba(10, 24, 58, 0.95) 62%, rgba(188, 128, 62, 0.38) 100%)',
  },
  TERRA: {
    id: 'TERRA', abbr: 'TER', enName: 'TERRA', zhName: '磐岩學院',
    primaryHex: '#d99b16', secondaryHex: '#2c303a',
    primaryColor: 0xd99b16, secondaryColor: 0x2c303a,
    crestImg: 'assets/crests/crest_terra.png',
    emblemZh: '磐岩金熊',
    emblemEn: 'BASTION BEAR',
    mottoZh: '忠誠・堅毅・守護',
    mottoEn: 'LOYALTY • FORTITUDE • HONOR',
    bannerGradient: 'linear-gradient(135deg, rgba(166, 114, 14, 0.92) 0%, rgba(36, 30, 22, 0.95) 62%, rgba(217, 155, 22, 0.36) 100%)',
  },
};

export const BROOMS: Record<BroomId, BroomConfig> = {
  meteor260: {
    id: 'meteor260', zhName: '星辰七號', enName: 'STARLIGHT VII', tag: '基礎均衡', ovr: 88, cost: 0,
    traitZh: '基礎均衡性能，操控流暢穩定，適合全場各項戰術與新手快速上手。',
    woodColor: 0x7a4220, accentColor: 0xd9a74a, glowColor: 0x3ce8ff,
    maxSpeed: 32, sprintBonus: 1.42, accelBonus: 1.0, diveBoost: 18, turnRate: 2.35,
    dodgeCooldown: 1.5, skillCooldownMult: 1.0, collisionResist: 0.0,
    staminaMax: 100, staminaRecovery: 18, sprintDrain: 20,
    bars: { speed: 74, agility: 76, stamina: 78 },
  },
  galeX1: {
    id: 'galeX1', zhName: '疾風 X1', enName: 'ZEPHYR X1', tag: '加速靈敏', ovr: 92, cost: 2200,
    traitZh: '加速與巡航速度 +10%、轉向極致靈敏，輕鬆撕裂中場防線。',
    woodColor: 0x2a5c4e, accentColor: 0x6ef7c8, glowColor: 0x2cffb2,
    maxSpeed: 35.2, sprintBonus: 1.46, accelBonus: 1.12, diveBoost: 20, turnRate: 3.15,
    dodgeCooldown: 1.35, skillCooldownMult: 0.92, collisionResist: 0.1,
    staminaMax: 98, staminaRecovery: 20, sprintDrain: 20,
    bars: { speed: 84, agility: 96, stamina: 76 },
  },
  skylineX2: {
    id: 'skylineX2', zhName: '蒼穹 X2', enName: 'AEGIS X2', tag: '鐵壁耐力', ovr: 93, cost: 3800,
    traitZh: '高體格衝撞抗性大幅提升、衝刺體力消耗顯著降低，暴雨中穩若磐石。',
    woodColor: 0x1e3866, accentColor: 0xffd447, glowColor: 0x4db8ff,
    maxSpeed: 33.5, sprintBonus: 1.42, accelBonus: 1.05, diveBoost: 18, turnRate: 2.55,
    dodgeCooldown: 1.4, skillCooldownMult: 0.95, collisionResist: 0.45,
    staminaMax: 138, staminaRecovery: 27, sprintDrain: 13,
    bars: { speed: 78, agility: 80, stamina: 98 },
  },
  voltfire: {
    id: 'voltfire', zhName: '熾電號', enName: 'VOLTSTRIKE', tag: '頂級極速', ovr: 97, cost: 6500,
    traitZh: '頂級極速與爆發加速、360° 翻轉與花式冷卻大幅縮短，獵星反擊王者。',
    woodColor: 0x2b161b, accentColor: 0xff9b26, glowColor: 0xffc83b,
    maxSpeed: 40, sprintBonus: 1.58, accelBonus: 1.24, diveBoost: 30, turnRate: 2.85,
    dodgeCooldown: 1.05, skillCooldownMult: 0.72, collisionResist: 0.2,
    staminaMax: 105, staminaRecovery: 21, sprintDrain: 22,
    bars: { speed: 99, agility: 92, stamina: 80 },
  },
};

export const WOOD_FINISHES: Record<WoodFinishId, WoodFinishConfig> = {
  walnut: {
    id: 'walnut',
    zhName: '經典胡桃木',
    tag: '預設木紋',
    descZh: '溫潤深褐手工雕紋胡桃木，經典賽事標準漆面質感。',
    cost: 0,
    baseHex: '#734222',
    darkHex: '#381c0c',
    highlightHex: '#c78c54',
    tintColor: 0xffffff,
    roughness: 0.36,
    metalness: 0.12,
    swatchCss: 'linear-gradient(135deg, #8b522a 0%, #5a2f15 55%, #32180a 100%)',
  },
  mahogany: {
    id: 'mahogany',
    zhName: '緋紅桃花心木',
    tag: '緞面紅木',
    descZh: '高貴酒紅色緞面光澤木紋，於賽場陽光下散發緋紅光彩。',
    cost: 0,
    baseHex: '#7a2026',
    darkHex: '#3b0b10',
    highlightHex: '#d45a52',
    tintColor: 0xffffff,
    roughness: 0.28,
    metalness: 0.16,
    swatchCss: 'linear-gradient(135deg, #a82c34 0%, #6b171d 55%, #3a090e 100%)',
  },
  obsidian: {
    id: 'obsidian',
    zhName: '黑檀曜石木',
    tag: '暗影鏡面',
    descZh: '極致深黑曜石硬木嵌有銀灰木脈，低調霸氣且自帶鏡面反光。',
    cost: 150,
    baseHex: '#222633',
    darkHex: '#0b0d14',
    highlightHex: '#6c7a9c',
    tintColor: 0xffffff,
    roughness: 0.22,
    metalness: 0.36,
    swatchCss: 'linear-gradient(135deg, #434c66 0%, #1c202c 52%, #090b12 100%)',
  },
  birch: {
    id: 'birch',
    zhName: '銀白樺木',
    tag: '極光寒木',
    descZh: '北境雪原銀白樺木，細緻水平深色木結紋理與霜白光澤。',
    cost: 180,
    baseHex: '#d8dee8',
    darkHex: '#6f798c',
    highlightHex: '#ffffff',
    tintColor: 0xffffff,
    roughness: 0.32,
    metalness: 0.18,
    swatchCss: 'linear-gradient(135deg, #f4f7fc 0%, #cfd8e6 55%, #8a97ad 100%)',
  },
  goldenoak: {
    id: 'goldenoak',
    zhName: '遠古金橡木',
    tag: '傳說金木',
    descZh: '百年聖林遠古金橡，流轉琥珀黃金木紋與尊爵典藏光澤。',
    cost: 260,
    baseHex: '#b88228',
    darkHex: '#5e3b0c',
    highlightHex: '#ffe38a',
    tintColor: 0xffffff,
    roughness: 0.25,
    metalness: 0.34,
    swatchCss: 'linear-gradient(135deg, #ffe27a 0%, #c88d24 55%, #6e450b 100%)',
  },
};

export const TAIL_STYLES: Record<TailStyleId, TailStyleConfig> = {
  classic: {
    id: 'classic',
    zhName: '經典原木尾羽',
    tag: '白色氣流',
    descZh: '精修天然樺木尾枝，高速飛行時曳出純白疾風氣流。',
    cost: 0,
    bristleColor: 0x8c6238,
    tipColor: 0xd6b07a,
    tipEmissive: 0x3b2a16,
    tipEmissiveIntensity: 0.12,
    trailColor: 0xeef8ff,
    particleColor: 0xeef8ff,
    particleSecondary: 0xbce6ff,
    swatchCss: 'linear-gradient(135deg, #e8f5ff 0%, #b5834b 55%, #6e4722 100%)',
  },
  emerald: {
    id: 'emerald',
    zhName: '翡翠疾風尾羽',
    tag: '翠綠氣流',
    descZh: '注入風元素魔力的翡翠羽束，飛行間捲起翠綠旋風粒子。',
    cost: 140,
    bristleColor: 0x1b6b4c,
    tipColor: 0x52ffbb,
    tipEmissive: 0x16e896,
    tipEmissiveIntensity: 0.85,
    trailColor: 0x38ffb3,
    particleColor: 0x4dffba,
    particleSecondary: 0x10b878,
    swatchCss: 'linear-gradient(135deg, #6effc8 0%, #16b879 55%, #0a4d35 100%)',
  },
  ember: {
    id: 'ember',
    zhName: '熾焰餘燼尾羽',
    tag: '金紅火星',
    descZh: '熾熱焦木與烈焰羽尖交織，極速衝刺時灑落炙熱金紅火星。',
    cost: 180,
    bristleColor: 0x4a1c14,
    tipColor: 0xff7824,
    tipEmissive: 0xff4810,
    tipEmissiveIntensity: 1.15,
    trailColor: 0xff7e2e,
    particleColor: 0xffb338,
    particleSecondary: 0xff3b1f,
    swatchCss: 'linear-gradient(135deg, #ffd447 0%, #ff5a1f 55%, #6b150e 100%)',
  },
  frost: {
    id: 'frost',
    zhName: '霜寒銀羽',
    tag: '冰藍雪晶',
    descZh: '覆滿極地冰晶的銀藍尾羽，劃破長空時綻放冰藍雪晶微光。',
    cost: 200,
    bristleColor: 0x4b7496,
    tipColor: 0xb0f0ff,
    tipEmissive: 0x45d6ff,
    tipEmissiveIntensity: 0.95,
    trailColor: 0x7ce8ff,
    particleColor: 0xd4f7ff,
    particleSecondary: 0x3ec8ff,
    swatchCss: 'linear-gradient(135deg, #e8fbff 0%, #52d4ff 55%, #1d4e78 100%)',
  },
  starlight: {
    id: 'starlight',
    zhName: '星輝紫羽',
    tag: '紫金星塵',
    descZh: '幻彩星穹紫羽點綴鎏金羽尖，拖曳夢幻紫金星塵光軌。',
    cost: 260,
    bristleColor: 0x43236b,
    tipColor: 0xe69eff,
    tipEmissive: 0xb64cff,
    tipEmissiveIntensity: 1.1,
    trailColor: 0xcf78ff,
    particleColor: 0xffdf78,
    particleSecondary: 0xb55cff,
    swatchCss: 'linear-gradient(135deg, #ffe27a 0%, #b85cff 52%, #3a1763 100%)',
  },
};

export const RUNE_STYLES: Record<RuneStyleId, RuneStyleConfig> = {
  none: {
    id: 'none',
    zhName: '標準黃銅',
    tag: '無銘文',
    descZh: '簡潔純粹的賽事黃銅箍環與腳蹬，保留原始木柄美感。',
    cost: 0,
    runeColorHex: '#ffd447',
    runeColor: 0xd9a74a,
    metalColor: 0xd9a74a,
    metalEmissive: 0x5c3c0e,
    emissiveIntensity: 0.22,
    pattern: 'none',
    swatchCss: 'linear-gradient(135deg, #f0c975 0%, #b88430 55%, #5c3d10 100%)',
  },
  azure: {
    id: 'azure',
    zhName: '蒼藍御風銘文',
    tag: '青藍流光',
    descZh: '沿柄身篆刻古老御風符陣，搭配秘銀藍飾環散發蒼藍光輝。',
    cost: 140,
    runeColorHex: '#3ceeff',
    runeColor: 0x3ceeff,
    metalColor: 0x8cd8ff,
    metalEmissive: 0x00c8ff,
    emissiveIntensity: 1.15,
    pattern: 'wind',
    swatchCss: 'linear-gradient(135deg, #a6f7ff 0%, #00c8ff 55%, #0c3b6e 100%)',
  },
  crimson: {
    id: 'crimson',
    zhName: '緋紅勇氣銘文',
    tag: '烈焰紅金',
    descZh: '熾烈戰紋銘刻於掃帚主幹，赤金箍環隨速度脈動燃燒。',
    cost: 180,
    runeColorHex: '#ff5247',
    runeColor: 0xff5247,
    metalColor: 0xff9f52,
    metalEmissive: 0xff3b2f,
    emissiveIntensity: 1.2,
    pattern: 'valor',
    swatchCss: 'linear-gradient(135deg, #ffcf6e 0%, #ff3b3b 55%, #660e16 100%)',
  },
  emerald: {
    id: 'emerald',
    zhName: '翠綠奧術銘文',
    tag: '秘林翡翠',
    descZh: '秘境奧術葉紋與翠玉金屬箍環交織，流露神祕翡翠靈光。',
    cost: 200,
    runeColorHex: '#38ffb3',
    runeColor: 0x38ffb3,
    metalColor: 0x6ef2bd,
    metalEmissive: 0x00d984,
    emissiveIntensity: 1.15,
    pattern: 'arcane',
    swatchCss: 'linear-gradient(135deg, #a8ffe0 0%, #14d487 55%, #0a4a33 100%)',
  },
  astral: {
    id: 'astral',
    zhName: '星辰黃金銘文',
    tag: '聖金星紋',
    descZh: '星軌聖金符文環繞全柄，帝王鎏金飾件綻放耀眼星芒。',
    cost: 260,
    runeColorHex: '#ffe066',
    runeColor: 0xffe066,
    metalColor: 0xffd447,
    metalEmissive: 0xffb300,
    emissiveIntensity: 1.25,
    pattern: 'astral',
    swatchCss: 'linear-gradient(135deg, #fff6b8 0%, #ffbe26 55%, #7a4b06 100%)',
  },
};

export interface RobeStyleConfig {
  id: RobeStyleId;
  zhName: string;
  shortZh: string;
  tag: string;
  rankBadge: string;
  descZh: string;
  cost: number;
  accentMetalColor: number;
  accentMetalHex: string;
  swatchCss: string;
}

export interface CrestStyleConfig {
  id: CrestStyleId;
  zhName: string;
  tag: string;
  descZh: string;
  cost: number;
  swatchCss: string;
}

export const ROBE_STYLES: Record<RobeStyleId, RobeStyleConfig> = {
  standard: {
    id: 'standard',
    zhName: '標準球員法袍',
    shortZh: '標準球員',
    tag: '學院主力',
    rankBadge: '',
    descZh: '經典流線學院賽場法袍，搭配雙色胸帶與輕盈披風，專為高速空中競技打造。',
    cost: 0,
    accentMetalColor: 0xcfd9e8,
    accentMetalHex: '#cfd9e8',
    swatchCss: 'linear-gradient(135deg, #d8e4f5 0%, #52678a 55%, #182236 100%)',
  },
  vice_captain: {
    id: 'vice_captain',
    zhName: '副隊長精銳法袍',
    shortZh: '副隊長',
    tag: '銀紋副隊長',
    rankBadge: 'VC',
    descZh: '精銳副隊長專屬戰袍：鑲嵌秘銀雙肩章、雙道 V 形胸飾、左臂副隊長「VC」袖章與銀邊雙層披風。',
    cost: 0,
    accentMetalColor: 0xdce8f8,
    accentMetalHex: '#dce8f8',
    swatchCss: 'linear-gradient(135deg, #ffffff 0%, #9ab4d6 48%, #263959 100%)',
  },
  captain: {
    id: 'captain',
    zhName: '正隊長榮耀法袍',
    shortZh: '正隊長',
    tag: '鎏金正隊長',
    rankBadge: 'C',
    descZh: '最高榮譽正隊長禮戰法袍：高領鎏金立領、雕紋金肩鎧、左臂發光「C」隊長徽章與雙金扣華麗長披風。',
    cost: 0,
    accentMetalColor: 0xffd84d,
    accentMetalHex: '#ffd84d',
    swatchCss: 'linear-gradient(135deg, #fff6b8 0%, #ffd447 48%, #8f5708 100%)',
  },
};

export const CREST_STYLES: Record<CrestStyleId, CrestStyleConfig> = {
  classic: {
    id: 'classic',
    zhName: '經典學院盾徽',
    tag: '傳統盾形',
    descZh: '四大學院傳承百年的經典雙色盾徽，簡潔俐落地展現學院原初象徵圖騰。',
    cost: 0,
    swatchCss: 'linear-gradient(135deg, #ffd447 0%, #4a6b9e 55%, #121e38 100%)',
  },
  radiant: {
    id: 'radiant',
    zhName: '星輝展翼紋章',
    tag: '星芒翼紋',
    descZh: '以雙翼星芒環繞學院核心圖騰，於胸口與披風背面上閃耀星輝光澤。',
    cost: 0,
    swatchCss: 'linear-gradient(135deg, #fff6b8 0%, #00d8ff 52%, #13366e 100%)',
  },
  royal: {
    id: 'royal',
    zhName: '榮耀冠冕徽章',
    tag: '金冠月桂',
    descZh: '頂部鑲嵌三尖榮耀王冠與雙側金色月桂花環，象徵學院王牌與冠軍血統。',
    cost: 120,
    swatchCss: 'linear-gradient(135deg, #ffe98a 0%, #d98c1c 55%, #4a2308 100%)',
  },
  vanguard: {
    id: 'vanguard',
    zhName: '先鋒戰紋徽章',
    tag: '銳角戰徽',
    descZh: '鋒利菱角聯賽戰徽融合魔導能量核心，散發銳不可當的先鋒氣勢。',
    cost: 150,
    swatchCss: 'linear-gradient(135deg, #ff9966 0%, #d62849 52%, #24102b 100%)',
  },
};

export const HARD_LIGHT_TRAILS: Record<HardLightId, HardLightCosmeticConfig> = {
  azure: {
    id: 'azure',
    zhName: '青藍硬光',
    enName: 'AZURE CYAN',
    tag: '預設硬光',
    descZh: '純淨高對比青藍電競硬光尾跡，高速俯衝時劃出銳利霓虹氣流。',
    cost: 0,
    primaryHex: '#00e5ff',
    secondaryHex: '#8af7ff',
    primaryColor: 0x00e5ff,
    secondaryColor: 0x8af7ff,
    swatchCss: 'linear-gradient(135deg, #c7fbff 0%, #00e5ff 50%, #084d7a 100%)',
  },
  goldred: {
    id: 'goldred',
    zhName: '熾熱金紅',
    enName: 'BLAZING GOLD-RED',
    tag: '烈焰電競',
    descZh: '熾熱金紅雙層能量光帶，衝刺瞬間爆發耀眼太陽熔焰尾焰。',
    cost: 1200,
    primaryHex: '#ff551a',
    secondaryHex: '#ffd447',
    primaryColor: 0xff551a,
    secondaryColor: 0xffd447,
    swatchCss: 'linear-gradient(135deg, #ffe27a 0%, #ff551a 52%, #6e0e14 100%)',
  },
  emerald: {
    id: 'emerald',
    zhName: '翡翠電光',
    enName: 'EMERALD VOLT',
    tag: '疾風電弧',
    descZh: '高飽和翡翠電流硬光光束，花式變向時閃耀鮮明翠綠電弧。',
    cost: 1500,
    primaryHex: '#00ff88',
    secondaryHex: '#80ffd4',
    primaryColor: 0x00ff88,
    secondaryColor: 0x80ffd4,
    swatchCss: 'linear-gradient(135deg, #c2ffea 0%, #00e67a 52%, #064d30 100%)',
  },
  violet: {
    id: 'violet',
    zhName: '星辰紫光',
    enName: 'STARLIGHT VIOLET',
    tag: '星穹極光',
    descZh: '尊爵星辰紫羅蘭硬光能量軌跡，伴隨璀璨星芒粒子震撼全場。',
    cost: 2000,
    primaryHex: '#b84dff',
    secondaryHex: '#ff8ff0',
    primaryColor: 0xb84dff,
    secondaryColor: 0xff8ff0,
    swatchCss: 'linear-gradient(135deg, #ffd1ff 0%, #b84dff 50%, #3a0d66 100%)',
  },
};

export const HARD_LIGHT_GOAL_VFX: Record<HardLightId, HardLightCosmeticConfig> = {
  azure: {
    id: 'azure',
    zhName: '青藍硬光環',
    enName: 'AZURE PULSE RING',
    tag: '預設光環',
    descZh: '破門瞬間從球門環炸裂三層青藍電競衝擊波與霓虹光束。',
    cost: 0,
    primaryHex: '#00e5ff',
    secondaryHex: '#ffffff',
    primaryColor: 0x00e5ff,
    secondaryColor: 0x8af7ff,
    swatchCss: 'radial-gradient(circle, #ffffff 10%, #00e5ff 48%, #072d4d 100%)',
  },
  goldred: {
    id: 'goldred',
    zhName: '熾熱金紅環',
    enName: 'BLAZING SOLAR RING',
    tag: '烈焰光環',
    descZh: '進球時綻放金紅超新星衝擊環與滿天烈焰星火煙花。',
    cost: 1200,
    primaryHex: '#ff551a',
    secondaryHex: '#ffd447',
    primaryColor: 0xff551a,
    secondaryColor: 0xffd447,
    swatchCss: 'radial-gradient(circle, #fff3b0 10%, #ff551a 52%, #4a0a10 100%)',
  },
  emerald: {
    id: 'emerald',
    zhName: '翡翠電光環',
    enName: 'EMERALD VOLT RING',
    tag: '電光光環',
    descZh: '入環觸發翡翠脈衝能量環與高壓翠綠雷電光爆。',
    cost: 1500,
    primaryHex: '#00ff88',
    secondaryHex: '#7effd4',
    primaryColor: 0x00ff88,
    secondaryColor: 0x7effd4,
    swatchCss: 'radial-gradient(circle, #d4fff0 10%, #00e67a 52%, #053822 100%)',
  },
  violet: {
    id: 'violet',
    zhName: '星辰紫光環',
    enName: 'STARLIGHT NOVA RING',
    tag: '星辰光環',
    descZh: '進球引爆星穹紫金衝擊光環與極光星雲粒子狂潮。',
    cost: 2000,
    primaryHex: '#b84dff',
    secondaryHex: '#ffd447',
    primaryColor: 0xb84dff,
    secondaryColor: 0xffd447,
    swatchCss: 'radial-gradient(circle, #ffe999 10%, #b84dff 52%, #2b094d 100%)',
  },
};

export const DEFAULT_COSMETICS: BroomCosmetics = {
  wood: 'walnut',
  tail: 'classic',
  rune: 'none',
  robe: 'standard',
  crest: 'classic',
  hardLightTrail: 'azure',
  goalVfx: 'azure',
};

export const DEFAULT_PROGRESSION: BroomProgression = {
  starlightPoints: 600,
  unlockedBrooms: ['meteor260'],
  unlockedHardLightTrails: ['azure'],
  unlockedGoalVfx: ['azure'],
  unlockedWoods: ['walnut', 'mahogany'],
  unlockedTails: ['classic'],
  unlockedRunes: ['none'],
  unlockedRobes: ['standard', 'vice_captain', 'captain'],
  unlockedCrests: ['classic', 'radiant'],
};

export type FinesseCurveMode =
  | 'none'
  | 'banana_left'
  | 'banana_right'
  | 'dip_drop'
  | 'rising_lob'
  | 'spiral_drop'
  | 'spiral_rise';

export interface FinesseCurveSolution {
  targetHoop: HoopGoal;
  startPos: THREE.Vector3;
  initialVel: THREE.Vector3;
  magnusAccel: THREE.Vector3;
  flightTime: number;
  curveMode: FinesseCurveMode;
  spinAxis: THREE.Vector3;
  spinSpeed: number;
  lateralCurve: number;
  verticalCurve: number;
}

export interface SwipeShotPayload {
  shotType: ShotType;
  targetWorldPos: THREE.Vector3;
  targetHoopIndex: number; // 0, 1, 2
  power: number; // 0..1
  curveX: number; // -1..1 (horizontal bend: + bows right then hooks left, - bows left then hooks right)
  curveY: number; // -1..1 (+ bows up then drops, - scoops low then rises)
  isLob: boolean;
}

export interface GoalBroadcastInfo {
  scoringTeam: 'home' | 'away';
  houseId: TeamId;
  scorerLabel: string;
  shotType: ShotType;
  points: number;
  homeScore: number;
  awayScore: number;
  isTraining: boolean;
}

export interface MatchEndSummary {
  homeScore: number;
  awayScore: number;
  homeGoals: number;
  awayGoals: number;
  homePowerGoals?: number;
  homeFinesseGoals?: number;
  homeCaughtSprite: boolean;
  awayCaughtSprite: boolean;
  reason: string;
}

export interface GameHandle {
  state: {
    screen: 'title' | 'playing' | 'gameover';
    view: ScreenState;
    lobbySubView: LobbySubView;
    score: number;
    awayScore: number;
    trainingGoals: number;
    trainingAttempts: number;
    trainingPoints: number;
    lives: number;
    cameraMode: CameraMode;
    role: PlayerRole;
    player: { x: number; y: number; z: number; speed: number; stamina: number; hovering: boolean; forwardY?: number; upY?: number };
    activePlayerStats?: PlayerStats;
    inShotRange?: boolean;
    lockedHoopIndex?: number;
    hasBall: boolean;
    spriteDist: number;
    spriteVisible: boolean;
    opponentChasingSprite: boolean;
    matchElapsed: number;
    matchPhase: MatchPhase;
    goalCelebrating: boolean;
    weather: WeatherType;
    weatherFrom: WeatherType;
    weatherTransition: number;
    stormWeight: number;
    snowWeight: number;
    wetness: number;
    cosmetics: BroomCosmetics;
    skillSlots: SkillSlotBindings;
    lineup: LineupAssignment;
    settings?: GameSettings;
    teamOvr: number;
    starlightPoints: number;
    galleons?: number;
    unlockedBrooms?: BroomId[];
    unlockedLegends?: string[];
    worldCupStage?: WorldCupStage;
    worldCupTeam?: NationId | null;
    houseCupRound?: number;
    houseCupCompleted?: boolean;
    activeTournamentMode?: 'none' | 'worldcup' | 'housecup' | 'legend';
    clubActiveCoach?: string | null;
    clubFormation?: string;
    clubOwnedTransfers?: number;
    skillMove: SkillMoveType;
    skillCooldown: number;
    skillBeats: number;
    slowMoActive: boolean;
    finesseMode?: FinesseCurveMode;
    finesseActive?: boolean;
    powerShotActive?: boolean;
    keeperBaited?: boolean;
    lastShotType?: ShotType;
    reboundCount?: number;
    chargingShot?: boolean;
    shotCharge?: number;
    shotType?: ShotType;
    passActive?: boolean;
    passCurveActive?: boolean;
    lastPassType?: PassType;
    inOpponentBox?: boolean;
    passButtonMode?: 'pass' | 'call' | 'switch';
    passTargetId?: string | null;
    allyChaserCount?: number;
    activeRiderId?: string;
    teammateHasBall?: boolean;
    staminaExhausted?: boolean;
    staminaRatio?: number;
    lightningStrikes?: number;
    hoopRadius?: number;
    cameraOrbitYaw?: number;
    cameraOrbitPitch?: number;
    cameraOrbitActive?: boolean;
    cameraPosY?: number;
    audioBuffersLoaded?: number;
  };
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  enterLobby(): void;
  openLineup(): void;
  openSkillMoves(): void;
  openBroomVault(): void;
  openHouse(): void;
  openSettings(): void;
  openWorldCup?(): void;
  openHouseCup?(): void;
  openLegends?(): void;
  openClubManager?(tab?: ClubTab): void;
  startLegendStage?(stageId: string): void;
  selectWorldCupTeam?(nation: NationId): void;
  startWorldCupMatch?(): void;
  startHouseCupMatch?(): void;
  finishCurrentMatch?(playerWins?: boolean): void;
  previewLobbySkillMove(move: ActiveSkillMove): void;
  startMatch(): void;
  startTraining(): void;
  setCamera(mode: CameraMode): void;
  setCameraOrbit?(yawRad: number, pitchRad: number): void;
  resetCameraOrbit?(): void;
  setMatchElapsed(seconds: number): void;
  setWeather(weather: WeatherType, instant?: boolean): void;
  triggerNextWeather(): void;
  triggerLightningStrike?(x?: number, z?: number): void;
  triggerPenaltyShootout(): void;
  scorePlayerGoal(isPowerShot?: boolean): void;
  triggerSkillMove(move: ActiveSkillMove, dir?: number): boolean;
  debugFinesseSetup?(x: number, y: number, z: number, startCharge?: boolean): void;
  debugReleaseShot?(): void;
  debugStartShot?(type: ShotType, charge?: number): void;
  debugSwipeShot?(payload: { shotType: ShotType; power: number; curveX: number; curveY: number; hoopIndex?: number }): void;
  debugPass?(kind: 'bullet' | 'lob' | 'box_curve'): void;
  debugCallForPass?(): void;
}

declare global {
  interface Window {
    game?: GameHandle;
    pillowfort?: {
      storage?: {
        get(key: string): Promise<string | null>;
        set(key: string, value: string): Promise<void>;
      };
      gamepad?: unknown;
    };
  }
}
