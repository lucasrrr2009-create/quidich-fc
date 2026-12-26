import { loadSetting, saveSetting } from './platform';
import type { AITacticsProfile } from './tournaments';
import {
  BROOMS,
  BroomId,
  LineupAssignment,
  PlayerRole,
  PlayerStats,
  RobeStyleId,
  SQUAD_ROSTER,
  SquadPlayer,
  SquadSlotKey,
} from './types';

export type ClubTab = 'coaches' | 'tactics' | 'conditioning' | 'transfers';

export type CoachId =
  | 'coach_valen'
  | 'coach_garrett'
  | 'coach_sylvi'
  | 'coach_orion'
  | 'coach_kaelen';

export type FormationId =
  | 'balanced_311'
  | 'attack_302'
  | 'defense_221'
  | 'seeker_131';

export type TempoStyle = 'balanced' | 'high_press' | 'counter';
export type PassingStyle = 'short' | 'long_ball';
export type DefenseIntensity = 'conservative' | 'aggressive';

export interface CoachStatBuffs {
  pace: number;
  sho: number;
  pas: number;
  agi: number;
  def: number;
  phy: number;
}

export interface CoachConfig {
  id: CoachId;
  zhName: string;
  enName: string;
  titleZh: string;
  titleEn: string;
  specialtyZh: string;
  descZh: string;
  avatarEmoji: string;
  accentHex: string;
  cost: number; // Galleons / 金幣
  ovrBonus: number;
  staminaRecoveryBonus: number; // e.g. 0.40 => +40% match & post-match recovery
  statBuffs: CoachStatBuffs;
  buffBadges: string[];
}

export interface FormationSlotCoord {
  slot: SquadSlotKey;
  label: string;
  xPct: number;
  yPct: number;
}

export interface FormationConfig {
  id: FormationId;
  code: string;
  zhName: string;
  enName: string;
  tagZh: string;
  descZh: string;
  positions: FormationSlotCoord[];
  ratingDelta: { atk: number; def: number; ctrl: number; spd: number };
  aiMods: {
    powerShotFreq: number;
    finesseShotFreq: number;
    passFreq: number;
    tackleAggression: number;
    speedMod: number;
    seekerAgility: number;
  };
}

export interface ClubTacticsConfig {
  formation: FormationId;
  tempo: TempoStyle;
  passing: PassingStyle;
  defense: DefenseIntensity;
}

export interface TransferPlayerConfig extends SquadPlayer {
  price: number;
  marketRoleZh: '追蹤手' | '搜捕手' | '擊球手' | '看守手';
  marketRoleAbbr: 'CHS' | 'SKR' | 'BTR' | 'KPR';
  tierTag: '菁英新星' | '聯盟主力' | '全明星' | '世界級巨星';
}

export interface ClubManagerSaveData {
  schemaVersion: number;
  hiredCoaches: CoachId[];
  activeCoachId: CoachId | null;
  tactics: ClubTacticsConfig;
  playerFitness: Record<string, number>; // playerId -> 0..100
  ownedTransferIds: string[];
  soldPlayerIds: string[];
  marketListingIds: string[];
}

export const CLUB_STORAGE_KEY = 'sky_magic_club_v1';
export const QUICK_RECOVERY_COST = 120;
export const FULL_SQUAD_RECOVERY_COST = 380;
export const MARKET_REFRESH_COST = 100;

/* ==================== 1. ORIGINAL COACHES ==================== */

export const CLUB_COACHES: CoachConfig[] = [
  {
    id: 'coach_valen',
    zhName: '瓦倫・熾鋒',
    enName: 'VALEN BLAZE',
    titleZh: '進攻大師',
    titleEn: 'ATTACKING MASTER',
    specialtyZh: '火力壓制 • 射門與傳球強化',
    descZh: '崇尚水銀瀉地般的前場滲透與遠距重砲，大幅提升全隊射門終結與精準直塞能力。',
    avatarEmoji: '🔥',
    accentHex: '#ff6b2b',
    cost: 1800,
    ovrBonus: 2,
    staminaRecoveryBonus: 0.05,
    statBuffs: { pace: 1, sho: 5, pas: 4, agi: 1, def: 0, phy: 0 },
    buffBadges: ['SHO +5', 'PAS +4', 'OVR +2'],
  },
  {
    id: 'coach_garrett',
    zhName: '加雷特・鋼盾',
    enName: 'GARRETT IRONSHIELD',
    titleZh: '鐵血教頭',
    titleEn: 'IRON DISCIPLINE',
    specialtyZh: '鋼鐵防線 • 搶斷與體格強化',
    descZh: '以嚴明紀律與高強度身體對抗著稱，強化三環禁區聯防、撞搶威力與耐撞抗性。',
    avatarEmoji: '🛡️',
    accentHex: '#3ceeff',
    cost: 1800,
    ovrBonus: 2,
    staminaRecoveryBonus: 0.1,
    statBuffs: { pace: 0, sho: 0, pas: 1, agi: 0, def: 6, phy: 5 },
    buffBadges: ['DEF +6', 'PHY +5', 'OVR +2'],
  },
  {
    id: 'coach_sylvi',
    zhName: '希爾薇・疾風',
    enName: 'SYLVI ZEPHYR',
    titleZh: '疾風戰術師',
    titleEn: 'TEMPEST TACTICIAN',
    specialtyZh: '極速轉換 • 速度與花式強化',
    descZh: '擅長高速攻防轉換與空中花式突破，讓全隊巡航極速與急轉閃避全面進化。',
    avatarEmoji: '⚡',
    accentHex: '#b84dff',
    cost: 2200,
    ovrBonus: 2,
    staminaRecoveryBonus: 0.08,
    statBuffs: { pace: 5, sho: 1, pas: 1, agi: 5, def: 0, phy: 0 },
    buffBadges: ['PAC +5', 'AGI +5', 'OVR +2'],
  },
  {
    id: 'coach_orion',
    zhName: '奧利昂・星癒',
    enName: 'ORION STARLIGHT',
    titleZh: '全能導師',
    titleEn: 'HOLISTIC MENTOR',
    specialtyZh: '魔力理療 • 體力恢復與均衡成長',
    descZh: '結合星辰體能科學與輪換哲學，大幅加速場上回氣與賽後體力恢復並均衡強化六維。',
    avatarEmoji: '✨',
    accentHex: '#38ffb3',
    cost: 2600,
    ovrBonus: 2,
    staminaRecoveryBonus: 0.4,
    statBuffs: { pace: 2, sho: 2, pas: 2, agi: 2, def: 2, phy: 3 },
    buffBadges: ['體力恢復 +40%', '全能力 +2', 'OVR +2'],
  },
  {
    id: 'coach_kaelen',
    zhName: '凱倫・傳奇統帥',
    enName: 'KAELEN SOVEREIGN',
    titleZh: '冠軍總教頭',
    titleEn: 'CHAMPIONSHIP BOSS',
    specialtyZh: '王者光環 • 全維度頂級加成',
    descZh: '曾率領多支豪門稱霸天際盃的傳奇名帥，全面釋放首發五人潛能並賦予極致臨場統治力。',
    avatarEmoji: '👑',
    accentHex: '#ffd447',
    cost: 4500,
    ovrBonus: 4,
    staminaRecoveryBonus: 0.25,
    statBuffs: { pace: 4, sho: 4, pas: 4, agi: 4, def: 4, phy: 4 },
    buffBadges: ['全屬性 +4', '體力恢復 +25%', 'OVR +4'],
  },
];

export function getCoachById(id: CoachId | null | undefined): CoachConfig | null {
  if (!id) return null;
  return CLUB_COACHES.find((c) => c.id === id) || null;
}

/* ==================== 2. TACTICAL FORMATIONS ==================== */

export const CLUB_FORMATIONS: FormationConfig[] = [
  {
    id: 'balanced_311',
    code: '3-1-1',
    zhName: '3-1-1 均衡陣型',
    enName: 'BALANCED 3-1-1',
    tagZh: '攻守平衡',
    descZh: '經典三前鋒橫向拉開、搜捕手中場策應、看守手鎮守三環，適應各種對手節奏。',
    positions: [
      { slot: 'lw', label: 'LW', xPct: 22, yPct: 28 },
      { slot: 'st', label: 'ST', xPct: 50, yPct: 20 },
      { slot: 'rw', label: 'RW', xPct: 78, yPct: 28 },
      { slot: 'sth', label: 'STH', xPct: 50, yPct: 54 },
      { slot: 'gk', label: 'GK', xPct: 50, yPct: 83 },
    ],
    ratingDelta: { atk: 2, def: 2, ctrl: 4, spd: 2 },
    aiMods: {
      powerShotFreq: 0.04,
      finesseShotFreq: 0.04,
      passFreq: 0.06,
      tackleAggression: 1.02,
      speedMod: 1.02,
      seekerAgility: 1.02,
    },
  },
  {
    id: 'attack_302',
    code: '3-0-2',
    zhName: '3-0-2 全攻壓迫',
    enName: 'ALL-OUT 3-0-2',
    tagZh: '極致火力',
    descZh: '三名追蹤手全面壓入禁區施壓，搜捕手高位助攻，以猛烈遠射與快攻轟垮防線。',
    positions: [
      { slot: 'lw', label: 'LW', xPct: 24, yPct: 18 },
      { slot: 'st', label: 'ST', xPct: 50, yPct: 14 },
      { slot: 'rw', label: 'RW', xPct: 76, yPct: 18 },
      { slot: 'sth', label: 'STH', xPct: 50, yPct: 38 },
      { slot: 'gk', label: 'GK', xPct: 50, yPct: 78 },
    ],
    ratingDelta: { atk: 9, def: -4, ctrl: 1, spd: 6 },
    aiMods: {
      powerShotFreq: 0.16,
      finesseShotFreq: 0.12,
      passFreq: 0.04,
      tackleAggression: 1.12,
      speedMod: 1.07,
      seekerAgility: 0.98,
    },
  },
  {
    id: 'defense_221',
    code: '2-2-1',
    zhName: '2-2-1 鐵桶防守',
    enName: 'FORTRESS 2-2-1',
    tagZh: '銅牆鐵壁',
    descZh: '雙翼回撤構築雙後腰防線，配合看守手封死三環角度，搶斷後發動精準長傳反擊。',
    positions: [
      { slot: 'st', label: 'ST', xPct: 50, yPct: 24 },
      { slot: 'lw', label: 'LW', xPct: 28, yPct: 52 },
      { slot: 'rw', label: 'RW', xPct: 72, yPct: 52 },
      { slot: 'sth', label: 'STH', xPct: 50, yPct: 64 },
      { slot: 'gk', label: 'GK', xPct: 50, yPct: 86 },
    ],
    ratingDelta: { atk: -3, def: 10, ctrl: 5, spd: -1 },
    aiMods: {
      powerShotFreq: 0.02,
      finesseShotFreq: 0.04,
      passFreq: 0.08,
      tackleAggression: 1.24,
      speedMod: 0.99,
      seekerAgility: 1.0,
    },
  },
  {
    id: 'seeker_131',
    code: '1-3-1',
    zhName: '1-3-1 搜捕奇襲',
    enName: 'SEEKER BLITZ 1-3-1',
    tagZh: '獵星特攻',
    descZh: '中場菱形控球牽制對手主力，為搜捕手清空高空走廊，極大化星輝球鎖定與反擊速度。',
    positions: [
      { slot: 'st', label: 'ST', xPct: 50, yPct: 18 },
      { slot: 'lw', label: 'LW', xPct: 22, yPct: 45 },
      { slot: 'sth', label: 'STH', xPct: 50, yPct: 42 },
      { slot: 'rw', label: 'RW', xPct: 78, yPct: 45 },
      { slot: 'gk', label: 'GK', xPct: 50, yPct: 84 },
    ],
    ratingDelta: { atk: 3, def: 1, ctrl: 7, spd: 8 },
    aiMods: {
      powerShotFreq: 0.0,
      finesseShotFreq: 0.1,
      passFreq: 0.14,
      tackleAggression: 1.0,
      speedMod: 1.05,
      seekerAgility: 1.18,
    },
  },
];

export function getFormationById(id: FormationId | undefined): FormationConfig {
  return CLUB_FORMATIONS.find((f) => f.id === id) || CLUB_FORMATIONS[0];
}

export function computeTacticalRatings(
  tactics: ClubTacticsConfig,
  coach: CoachConfig | null
): { atk: number; def: number; ctrl: number; spd: number } {
  const f = getFormationById(tactics.formation);
  let atk = 82 + f.ratingDelta.atk;
  let def = 82 + f.ratingDelta.def;
  let ctrl = 82 + f.ratingDelta.ctrl;
  let spd = 82 + f.ratingDelta.spd;

  if (tactics.tempo === 'high_press') {
    atk += 5;
    spd += 5;
    def -= 2;
  } else if (tactics.tempo === 'counter') {
    spd += 6;
    def += 3;
    ctrl -= 1;
  } else {
    ctrl += 4;
    atk += 1;
    def += 1;
  }

  if (tactics.passing === 'short') {
    ctrl += 5;
    atk += 2;
  } else {
    spd += 4;
    atk += 3;
  }

  if (tactics.defense === 'aggressive') {
    def += 5;
    spd += 2;
  } else {
    def += 3;
    ctrl += 3;
  }

  if (coach) {
    atk += Math.round((coach.statBuffs.sho + coach.statBuffs.pas) * 0.65);
    def += Math.round((coach.statBuffs.def + coach.statBuffs.phy) * 0.65);
    ctrl += Math.round((coach.statBuffs.pas + coach.statBuffs.agi) * 0.55);
    spd += Math.round((coach.statBuffs.pace + coach.statBuffs.agi) * 0.6);
  }

  const clamp = (v: number) => Math.max(60, Math.min(99, Math.round(v)));
  return { atk: clamp(atk), def: clamp(def), ctrl: clamp(ctrl), spd: clamp(spd) };
}

export function applyClubTacticsToAI(
  base: AITacticsProfile,
  club: ClubManagerSaveData | undefined
): AITacticsProfile {
  if (!club) return base;
  const f = getFormationById(club.tactics.formation);
  let powerShotFreq = base.powerShotFreq + f.aiMods.powerShotFreq;
  let finesseShotFreq = base.finesseShotFreq + f.aiMods.finesseShotFreq;
  let passFreq = base.passFreq + f.aiMods.passFreq;
  let tackleAggression = base.tackleAggression * f.aiMods.tackleAggression;
  let speedMod = base.speedMod * f.aiMods.speedMod;
  let seekerAgility = base.seekerAgility * f.aiMods.seekerAgility;
  let skillMoveFreq = base.skillMoveFreq;

  if (club.tactics.tempo === 'high_press') {
    speedMod *= 1.05;
    tackleAggression *= 1.1;
    powerShotFreq += 0.06;
  } else if (club.tactics.tempo === 'counter') {
    speedMod *= 1.06;
    finesseShotFreq += 0.05;
  } else {
    passFreq += 0.05;
  }

  if (club.tactics.passing === 'short') {
    passFreq += 0.1;
    skillMoveFreq += 0.06;
  } else {
    powerShotFreq += 0.07;
    speedMod *= 1.03;
  }

  if (club.tactics.defense === 'aggressive') {
    tackleAggression *= 1.16;
  } else {
    tackleAggression *= 0.94;
  }

  const clamp01 = (v: number) => Math.max(0.1, Math.min(0.92, v));
  return {
    ...base,
    powerShotFreq: clamp01(powerShotFreq),
    finesseShotFreq: clamp01(finesseShotFreq),
    passFreq: clamp01(passFreq),
    tackleAggression: Math.max(0.75, Math.min(1.5, tackleAggression)),
    speedMod: Math.max(0.94, Math.min(1.18, speedMod)),
    seekerAgility: Math.max(0.9, Math.min(1.35, seekerAgility)),
    skillMoveFreq: clamp01(skillMoveFreq),
  };
}

/* ==================== 3. TRANSFER MARKET FREE AGENTS (ORIGINAL IP) ==================== */

export const TRANSFER_MARKET_POOL: TransferPlayerConfig[] = [
  // Chasers (追蹤手 -> striker / FWD)
  {
    id: 'p_tm_kieran',
    zhName: '基蘭・赤星',
    enName: 'KIERAN REDSTAR',
    role: 'striker',
    roleAbbr: 'FWD',
    roleZh: '追蹤手',
    marketRoleZh: '追蹤手',
    marketRoleAbbr: 'CHS',
    ovr: 95,
    number: 88,
    robeHint: 'captain',
    traitZh: '禁區外遠射殺手，極限推進搭配暴烈弧線重砲。',
    stats: { pace: 95, sho: 96, pas: 91, agi: 94, def: 77, phy: 90 },
    price: 4800,
    tierTag: '世界級巨星',
  },
  {
    id: 'p_tm_selene',
    zhName: '賽琳・月弧',
    enName: 'SELENE LUNARC',
    role: 'striker',
    roleAbbr: 'FWD',
    roleZh: '追蹤手',
    marketRoleZh: '追蹤手',
    marketRoleAbbr: 'CHS',
    ovr: 92,
    number: 18,
    robeHint: 'vice_captain',
    traitZh: '精準穿針組織型追蹤手，擅長高速直塞與死角搓射。',
    stats: { pace: 91, sho: 92, pas: 95, agi: 93, def: 75, phy: 85 },
    price: 3400,
    tierTag: '全明星',
  },
  {
    id: 'p_tm_tomas',
    zhName: '托馬斯・烈風',
    enName: 'TOMAS SQUALL',
    role: 'striker',
    roleAbbr: 'FWD',
    roleZh: '追蹤手',
    marketRoleZh: '追蹤手',
    marketRoleAbbr: 'CHS',
    ovr: 86,
    number: 24,
    robeHint: 'standard',
    traitZh: '邊路快馬，反擊衝刺爆發力十足。',
    stats: { pace: 92, sho: 84, pas: 85, agi: 89, def: 71, phy: 82 },
    price: 1650,
    tierTag: '聯盟主力',
  },
  {
    id: 'p_tm_linnea',
    zhName: '琳妮亞・晨曦',
    enName: 'LINNEA DAWN',
    role: 'striker',
    roleAbbr: 'FWD',
    roleZh: '追蹤手',
    marketRoleZh: '追蹤手',
    marketRoleAbbr: 'CHS',
    ovr: 82,
    number: 32,
    robeHint: 'standard',
    traitZh: '高潛力學院新星，短傳配合與跑位靈敏。',
    stats: { pace: 84, sho: 81, pas: 86, agi: 85, def: 70, phy: 79 },
    price: 980,
    tierTag: '菁英新星',
  },
  // Beaters (擊球手 -> power-enforcer striker / FWD)
  {
    id: 'p_tm_ragnar',
    zhName: '拉格納・震嶽',
    enName: 'RAGNAR QUAKE',
    role: 'striker',
    roleAbbr: 'FWD',
    roleZh: '擊球手',
    marketRoleZh: '擊球手',
    marketRoleAbbr: 'BTR',
    ovr: 94,
    number: 44,
    robeHint: 'captain',
    traitZh: '重裝攔截擊球手，場上最強撞搶壓制與重砲破門兼備。',
    stats: { pace: 89, sho: 92, pas: 84, agi: 85, def: 96, phy: 98 },
    price: 4200,
    tierTag: '世界級巨星',
  },
  {
    id: 'p_tm_freya',
    zhName: '芙蕾雅・雷鎚',
    enName: 'FREYA THUNDER',
    role: 'striker',
    roleAbbr: 'FWD',
    roleZh: '擊球手',
    marketRoleZh: '擊球手',
    marketRoleAbbr: 'BTR',
    ovr: 89,
    number: 55,
    robeHint: 'vice_captain',
    traitZh: '兇悍中場清道夫，高頻搶斷並瞬間發動暴力長射。',
    stats: { pace: 86, sho: 88, pas: 83, agi: 84, def: 92, phy: 95 },
    price: 2450,
    tierTag: '全明星',
  },
  {
    id: 'p_tm_boris',
    zhName: '鮑里斯・鋼臂',
    enName: 'BORIS IRONARM',
    role: 'striker',
    roleAbbr: 'FWD',
    roleZh: '擊球手',
    marketRoleZh: '擊球手',
    marketRoleAbbr: 'BTR',
    ovr: 84,
    number: 66,
    robeHint: 'standard',
    traitZh: '高體能防守型擊球手，無懼暴雪與猛烈衝撞。',
    stats: { pace: 81, sho: 82, pas: 79, agi: 78, def: 89, phy: 92 },
    price: 1350,
    tierTag: '聯盟主力',
  },
  // Seekers (搜捕手 -> starhunter / STH)
  {
    id: 'p_tm_zephyr',
    zhName: '澤菲爾・星閃',
    enName: 'ZEPHYR FLASH',
    role: 'starhunter',
    roleAbbr: 'STH',
    roleZh: '搜捕手',
    marketRoleZh: '搜捕手',
    marketRoleAbbr: 'SKR',
    ovr: 96,
    number: 77,
    robeHint: 'captain',
    traitZh: '天際最速獵星傳說：PAC 98 / AGI 97，高空俯衝瞬間鎖定星輝球。',
    stats: { pace: 98, sho: 84, pas: 88, agi: 97, def: 82, phy: 92 },
    price: 5200,
    tierTag: '世界級巨星',
  },
  {
    id: 'p_tm_kaori',
    zhName: '香織・翠隼',
    enName: 'KAORI FALCON',
    role: 'starhunter',
    roleAbbr: 'STH',
    roleZh: '搜捕手',
    marketRoleZh: '搜捕手',
    marketRoleAbbr: 'SKR',
    ovr: 91,
    number: 27,
    robeHint: 'vice_captain',
    traitZh: '極致空中急停折返，擅長在亂流中精準捕獲星輝球。',
    stats: { pace: 95, sho: 79, pas: 85, agi: 95, def: 78, phy: 89 },
    price: 3100,
    tierTag: '全明星',
  },
  {
    id: 'p_tm_milo',
    zhName: '米洛・雲翼',
    enName: 'MILO CLOUDWING',
    role: 'starhunter',
    roleAbbr: 'STH',
    roleZh: '搜捕手',
    marketRoleZh: '搜捕手',
    marketRoleAbbr: 'SKR',
    ovr: 85,
    number: 29,
    robeHint: 'standard',
    traitZh: '耐力出眾的年輕搜捕手，長途追擊毫不降速。',
    stats: { pace: 90, sho: 75, pas: 80, agi: 89, def: 74, phy: 88 },
    price: 1500,
    tierTag: '聯盟主力',
  },
  // Keepers (看守手 -> guardian / GK)
  {
    id: 'p_tm_alistair',
    zhName: '阿利斯泰・穹壁',
    enName: 'ALISTAIR AEGIS',
    role: 'guardian',
    roleAbbr: 'GK',
    roleZh: '看守手',
    marketRoleZh: '看守手',
    marketRoleAbbr: 'KPR',
    ovr: 95,
    number: 91,
    robeHint: 'captain',
    traitZh: '三環絕對領域門神：DEF 97 / PHY 96，極速飛撲化解遠射與弧線球。',
    stats: { pace: 86, sho: 76, pas: 90, agi: 93, def: 97, phy: 96 },
    price: 4600,
    tierTag: '世界級巨星',
  },
  {
    id: 'p_tm_nadia',
    zhName: '娜迪亞・銀幕',
    enName: 'NADIA VEIL',
    role: 'guardian',
    roleAbbr: 'GK',
    roleZh: '看守手',
    marketRoleZh: '看守手',
    marketRoleAbbr: 'KPR',
    ovr: 90,
    number: 12,
    robeHint: 'vice_captain',
    traitZh: '高敏捷反應型看守手，撲救後長傳反擊極為精準。',
    stats: { pace: 84, sho: 72, pas: 91, agi: 92, def: 94, phy: 89 },
    price: 2700,
    tierTag: '全明星',
  },
  {
    id: 'p_tm_hector',
    zhName: '赫克托・玄盾',
    enName: 'HECTOR BASALT',
    role: 'guardian',
    roleAbbr: 'GK',
    roleZh: '看守手',
    marketRoleZh: '看守手',
    marketRoleAbbr: 'KPR',
    ovr: 83,
    number: 33,
    robeHint: 'standard',
    traitZh: '穩健禁區指揮官，高性價比輪換門將。',
    stats: { pace: 78, sho: 69, pas: 83, agi: 82, def: 88, phy: 90 },
    price: 1150,
    tierTag: '菁英新星',
  },
  {
    id: 'p_tm_veronica',
    zhName: '維羅妮卡・極光',
    enName: 'VERONICA AURORA',
    role: 'striker',
    roleAbbr: 'FWD',
    roleZh: '追蹤手',
    marketRoleZh: '追蹤手',
    marketRoleAbbr: 'CHS',
    ovr: 93,
    number: 22,
    robeHint: 'vice_captain',
    traitZh: '全場自由人追蹤手，花式變向與極速反擊雙冠王。',
    stats: { pace: 95, sho: 91, pas: 92, agi: 96, def: 79, phy: 87 },
    price: 3800,
    tierTag: '全明星',
  },
];

export function getTransferPlayerById(id: string): TransferPlayerConfig | null {
  return TRANSFER_MARKET_POOL.find((p) => p.id === id) || null;
}

/**
 * Registers purchased transfer players into the global SQUAD_ROSTER lookup
 * so Lineup, Simulation, and HUD can resolve any player seamlessly via getSquadPlayer().
 */
export function syncTransferRosterRegistry(ownedTransferIds: string[]): void {
  for (const id of ownedTransferIds) {
    const tp = getTransferPlayerById(id);
    if (tp && !SQUAD_ROSTER.some((p) => p.id === tp.id)) {
      SQUAD_ROSTER.push(tp);
    }
  }
}

export function getPlayerSellValue(player: SquadPlayer): number {
  const tp = getTransferPlayerById(player.id);
  if (tp) return Math.round(tp.price * 0.6);
  // Base roster player valuation scaled by OVR
  return Math.max(400, Math.round((player.ovr - 78) * 140));
}

export function getOwnedSquadPlayers(
  club: ClubManagerSaveData,
  unlockedLegends: string[]
): SquadPlayer[] {
  syncTransferRosterRegistry(club.ownedTransferIds);
  const soldSet = new Set(club.soldPlayerIds);
  const ownedTransfers = new Set(club.ownedTransferIds);

  return SQUAD_ROSTER.filter((p) => {
    if (soldSet.has(p.id)) return false;
    if (p.isLegend && p.legendId && !unlockedLegends.includes(p.legendId)) return false;
    const isTransferPlayer = TRANSFER_MARKET_POOL.some((t) => t.id === p.id);
    if (isTransferPlayer && !ownedTransfers.has(p.id)) return false;
    return true;
  });
}

/* ==================== 4. CONDITIONING / FITNESS & BUFF COMPUTATION ==================== */

export interface FitnessStatusInfo {
  fitness: number;
  labelZh: string;
  labelEn: string;
  colorHex: string;
  tier: 'peak' | 'tired' | 'fatigued';
  statMult: number;
}

export function getPlayerFitness(club: ClubManagerSaveData | undefined, playerId: string): number {
  const val = club?.playerFitness?.[playerId];
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.max(10, Math.min(100, Math.round(val)));
  }
  return 92;
}

export function getFitnessStatus(fitness: number): FitnessStatusInfo {
  const f = Math.max(0, Math.min(100, Math.round(fitness)));
  if (f >= 80) {
    return { fitness: f, labelZh: '最佳狀態', labelEn: 'PEAK', colorHex: '#38ffb3', tier: 'peak', statMult: 1.0 };
  }
  if (f >= 55) {
    return { fitness: f, labelZh: '輕微疲勞', labelEn: 'TIRED', colorHex: '#ffd447', tier: 'tired', statMult: 0.96 };
  }
  return { fitness: f, labelZh: '需要輪休', labelEn: 'FATIGUED', colorHex: '#ff5268', tier: 'fatigued', statMult: 0.9 };
}

export function computeClubEffectiveStats(
  player: SquadPlayer,
  broomId: BroomId,
  club?: ClubManagerSaveData
): PlayerStats {
  const broom = BROOMS[broomId] || BROOMS.meteor260;
  const paceMod = Math.round((broom.bars.speed - 74) * 0.25);
  const agiMod = Math.round((broom.bars.agility - 76) * 0.25);
  const phyMod = Math.round((broom.bars.stamina - 78) * 0.22);

  const coach = getCoachById(club?.activeCoachId);
  const cb = coach?.statBuffs ?? { pace: 0, sho: 0, pas: 0, agi: 0, def: 0, phy: 0 };

  const fitInfo = getFitnessStatus(getPlayerFitness(club, player.id));
  const fMult = fitInfo.statMult;

  const clamp = (v: number) => Math.max(45, Math.min(99, Math.round(v)));
  return {
    pace: clamp((player.stats.pace + paceMod + cb.pace) * fMult),
    sho: clamp(player.stats.sho + cb.sho),
    pas: clamp(player.stats.pas + cb.pas),
    agi: clamp((player.stats.agi + agiMod + cb.agi) * fMult),
    def: clamp(player.stats.def + cb.def),
    phy: clamp((player.stats.phy + phyMod + cb.phy) * fMult),
  };
}

export function computeClubTeamOVR(
  lineup: LineupAssignment,
  broomId: BroomId,
  club?: ClubManagerSaveData
): number {
  const broom = BROOMS[broomId] || BROOMS.meteor260;
  const slots: SquadSlotKey[] = ['lw', 'st', 'rw', 'sth', 'gk'];
  let sumOvr = 0;
  let avgFitness = 0;
  for (const k of slots) {
    const pid = lineup[k];
    const sp = SQUAD_ROSTER.find((p) => p.id === pid) || SQUAD_ROSTER[0];
    sumOvr += sp.ovr;
    avgFitness += getPlayerFitness(club, pid);
  }
  const avg = sumOvr / slots.length;
  avgFitness /= slots.length;

  const broomBonus = Math.round((broom.ovr - 88) * 0.45);
  const coach = getCoachById(club?.activeCoachId);
  const coachBonus = coach ? coach.ovrBonus : 0;
  const fatiguePenalty = avgFitness < 60 ? -2 : avgFitness < 75 ? -1 : 0;

  return Math.max(70, Math.min(99, Math.round(avg + broomBonus + coachBonus + fatiguePenalty)));
}

export function applyPostMatchFatigue(
  club: ClubManagerSaveData,
  lineup: LineupAssignment
): ClubManagerSaveData {
  const next: ClubManagerSaveData = structuredClone(club);
  const starterIds = new Set(Object.values(lineup));
  const coach = getCoachById(club.activeCoachId);
  const recoveryBonus = coach ? coach.staminaRecoveryBonus : 0;
  const drainScale = 1 - Math.min(0.45, recoveryBonus * 0.85);
  const tempoDrain = club.tactics.tempo === 'high_press' ? 1.18 : club.tactics.tempo === 'counter' ? 1.05 : 1.0;

  for (const p of SQUAD_ROSTER) {
    const cur = getPlayerFitness(next, p.id);
    if (starterIds.has(p.id)) {
      const drain = Math.round((14 + Math.random() * 7) * drainScale * tempoDrain);
      next.playerFitness[p.id] = Math.max(25, cur - drain);
    } else {
      const recover = Math.round(18 * (1 + recoveryBonus));
      next.playerFitness[p.id] = Math.min(100, cur + recover);
    }
  }
  return next;
}

/* ==================== 5. MARKET GENERATION & SAVE PERSISTENCE ==================== */

export function rollTransferMarketListings(ownedTransferIds: string[], count = 8): string[] {
  const owned = new Set(ownedTransferIds);
  const available = TRANSFER_MARKET_POOL.filter((p) => !owned.has(p.id));
  const shuffled = [...available];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, Math.min(count, shuffled.length)).map((p) => p.id);
}

export function createDefaultClubSave(): ClubManagerSaveData {
  // Seed realistic initial fitness so players immediately see Peak, Tired, and Fatigued states
  const initialFitness: Record<string, number> = {
    p_leo: 88,
    p_aria: 72,
    p_kael: 52,
    p_lyra: 94,
    p_magnus: 84,
    p_mira: 100,
    p_dante: 98,
    p_sora: 100,
    p_zen: 100,
    p_nova: 96,
    p_elena: 100,
    p_bram: 97,
  };
  return {
    schemaVersion: 1,
    hiredCoaches: [],
    activeCoachId: null,
    tactics: {
      formation: 'balanced_311',
      tempo: 'balanced',
      passing: 'short',
      defense: 'conservative',
    },
    playerFitness: initialFitness,
    ownedTransferIds: [],
    soldPlayerIds: [],
    marketListingIds: TRANSFER_MARKET_POOL.slice(0, 8).map((p) => p.id),
  };
}

export async function loadClubManagerSave(): Promise<ClubManagerSaveData> {
  const fallback = createDefaultClubSave();
  try {
    let rawStr = await loadSetting(CLUB_STORAGE_KEY);
    if (!rawStr) {
      try {
        rawStr = window.localStorage.getItem(CLUB_STORAGE_KEY);
      } catch {
        // sandboxed iframe
      }
    }
    if (!rawStr) return fallback;
    const parsed = JSON.parse(rawStr);
    if (!parsed || typeof parsed !== 'object') return fallback;

    const validCoach = (c: unknown): c is CoachId =>
      typeof c === 'string' && CLUB_COACHES.some((x) => x.id === c);
    const validFormation = (f: unknown): f is FormationId =>
      typeof f === 'string' && CLUB_FORMATIONS.some((x) => x.id === f);

    const hiredCoaches = Array.isArray(parsed.hiredCoaches)
      ? parsed.hiredCoaches.filter(validCoach)
      : [];
    const activeCoachId = validCoach(parsed.activeCoachId) && hiredCoaches.includes(parsed.activeCoachId)
      ? parsed.activeCoachId
      : null;

    const rawTac = parsed.tactics && typeof parsed.tactics === 'object' ? parsed.tactics : {};
    const tactics: ClubTacticsConfig = {
      formation: validFormation(rawTac.formation) ? rawTac.formation : fallback.tactics.formation,
      tempo:
        rawTac.tempo === 'balanced' || rawTac.tempo === 'high_press' || rawTac.tempo === 'counter'
          ? rawTac.tempo
          : fallback.tactics.tempo,
      passing:
        rawTac.passing === 'short' || rawTac.passing === 'long_ball'
          ? rawTac.passing
          : fallback.tactics.passing,
      defense:
        rawTac.defense === 'conservative' || rawTac.defense === 'aggressive'
          ? rawTac.defense
          : fallback.tactics.defense,
    };

    const ownedTransferIds = Array.isArray(parsed.ownedTransferIds)
      ? parsed.ownedTransferIds.filter((id: unknown): id is string => typeof id === 'string' && Boolean(getTransferPlayerById(id)))
      : [];

    const soldPlayerIds = Array.isArray(parsed.soldPlayerIds)
      ? parsed.soldPlayerIds.filter((id: unknown): id is string => typeof id === 'string')
      : [];

    const playerFitness: Record<string, number> = { ...fallback.playerFitness };
    if (parsed.playerFitness && typeof parsed.playerFitness === 'object') {
      for (const [k, v] of Object.entries(parsed.playerFitness)) {
        if (typeof v === 'number' && Number.isFinite(v)) {
          playerFitness[k] = Math.max(10, Math.min(100, Math.round(v)));
        }
      }
    }

    let marketListingIds = Array.isArray(parsed.marketListingIds)
      ? parsed.marketListingIds.filter(
          (id: unknown): id is string =>
            typeof id === 'string' && Boolean(getTransferPlayerById(id)) && !ownedTransferIds.includes(id)
        )
      : [];
    if (marketListingIds.length === 0) {
      marketListingIds = rollTransferMarketListings(ownedTransferIds, 8);
    }

    syncTransferRosterRegistry(ownedTransferIds);

    return {
      schemaVersion: 1,
      hiredCoaches,
      activeCoachId,
      tactics,
      playerFitness,
      ownedTransferIds,
      soldPlayerIds,
      marketListingIds,
    };
  } catch {
    return fallback;
  }
}

export async function saveClubManagerSave(data: ClubManagerSaveData): Promise<void> {
  const json = JSON.stringify(data);
  try {
    window.localStorage.setItem(CLUB_STORAGE_KEY, json);
  } catch {
    // sandboxed iframe
  }
  await saveSetting(CLUB_STORAGE_KEY, json);
}
