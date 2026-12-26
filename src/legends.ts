import { loadSetting, saveSetting } from './platform';
import { DifficultyLevel, PlayerRole, PlayerStats, RobeStyleId, WeatherType } from './types';
import { TeamId } from './tournaments';

export type LegendId = 'carlos' | 'elise' | 'marcus';

export type SpecialShotRequirement = 'none' | 'power' | 'finesse' | 'any_special';

export interface LegendStageConfig {
  id: string;
  legendId: LegendId;
  stageNum: 1 | 2 | 3;
  titleZh: string;
  titleEn: string;
  descZh: string;
  objectiveZh: string;
  startHomeScore: number;
  startAwayScore: number;
  timeLimitSec: number; // e.g., 150, 135, 120
  weather: WeatherType;
  lockWeather: boolean;
  timeOfDay: 'morning' | 'dusk' | 'night';
  difficulty: DifficultyLevel;
  opponentTeam: TeamId;
  requiredSpecialShot: SpecialShotRequirement;
  rewardCoins: number;
}

export interface LegendChapterConfig {
  id: LegendId;
  playerId: string;
  zhName: string;
  enName: string;
  shortEn: string;
  titleZh: string;
  specialtyZh: string;
  role: PlayerRole;
  roleAbbr: 'FWD' | 'GK' | 'STH';
  roleZh: string;
  ovr: number;
  number: number;
  robeHint: RobeStyleId;
  accentHex: string;
  secondaryHex: string;
  bannerGradient: string;
  stats: PlayerStats;
  stages: [LegendStageConfig, LegendStageConfig, LegendStageConfig];
}

export const LEGEND_CHAPTERS: LegendChapterConfig[] = [
  {
    id: 'carlos',
    playerId: 'p_legend_carlos',
    zhName: '卡洛斯・風行者',
    enName: 'K. WINDRUNNER',
    shortEn: 'WINDRUNNER',
    titleZh: '極速獵星王',
    specialtyZh: '高速度＋追星與遠射專精（PAC 96 / SHO 92 / AGI 93）',
    role: 'starhunter',
    roleAbbr: 'STH',
    roleZh: '追星手',
    ovr: 97,
    number: 99,
    robeHint: 'captain',
    accentHex: '#00e5ff',
    secondaryHex: '#ffd447',
    bannerGradient: 'linear-gradient(135deg, rgba(0, 148, 204, 0.94) 0%, rgba(10, 24, 52, 0.96) 60%, rgba(255, 212, 71, 0.34) 100%)',
    stats: { pace: 96, sho: 92, pas: 87, agi: 93, def: 82, phy: 91 },
    stages: [
      {
        id: 'carlos_s1',
        legendId: 'carlos',
        stageNum: 1,
        titleZh: '第一戰：逆風追擊',
        titleEn: 'STAGE 1 • WIND CHASE',
        descZh: '開局落後 0–20，在 2 分 30 秒內發揮極速推進並反超取勝。',
        objectiveZh: '限時 2:30 內逆轉獲勝',
        startHomeScore: 0,
        startAwayScore: 20,
        timeLimitSec: 150,
        weather: 'clear',
        lockWeather: false,
        timeOfDay: 'dusk',
        difficulty: 'varsity',
        opponentTeam: 'AURA',
        requiredSpecialShot: 'none',
        rewardCoins: 600,
      },
      {
        id: 'carlos_s2',
        legendId: 'carlos',
        stageNum: 2,
        titleZh: '第二戰：雷暴遠射',
        titleEn: 'STAGE 2 • STORM SNIPER',
        descZh: '鎖定雷雨天氣且開局落後 0–30！以至少 1 記 Power Shot 重砲破門並贏下比賽。',
        objectiveZh: '雷雨天氣 • 至少 1 記 Power Shot 進球並逆轉勝',
        startHomeScore: 0,
        startAwayScore: 30,
        timeLimitSec: 135,
        weather: 'storm',
        lockWeather: true,
        timeOfDay: 'night',
        difficulty: 'varsity',
        opponentTeam: 'BUL',
        requiredSpecialShot: 'power',
        rewardCoins: 1000,
      },
      {
        id: 'carlos_s3',
        legendId: 'carlos',
        stageNum: 3,
        titleZh: '最終戰：極速傳奇逆轉',
        titleEn: 'STAGE 3 • LEGEND COMEBACK',
        descZh: '開局落後 0–40！面對世界級菁英強敵，限定 2 分鐘內完成驚天大逆轉！',
        objectiveZh: '限時 2:00 內克服 0–40 落後並反勝',
        startHomeScore: 0,
        startAwayScore: 40,
        timeLimitSec: 120,
        weather: 'storm',
        lockWeather: true,
        timeOfDay: 'night',
        difficulty: 'worldcup',
        opponentTeam: 'JPN',
        requiredSpecialShot: 'none',
        rewardCoins: 1800,
      },
    ],
  },
  {
    id: 'elise',
    playerId: 'p_legend_elise',
    zhName: '艾莉絲・星弧',
    enName: 'E. STARARC',
    shortEn: 'STARARC',
    titleZh: '星穹弧線女王',
    specialtyZh: '高射門 SHO＋極致 3D 弧線搓射專精（SHO 97 / PAS 91 / AGI 92）',
    role: 'striker',
    roleAbbr: 'FWD',
    roleZh: '前鋒',
    ovr: 97,
    number: 10,
    robeHint: 'captain',
    accentHex: '#ff5268',
    secondaryHex: '#ffd447',
    bannerGradient: 'linear-gradient(135deg, rgba(204, 28, 72, 0.94) 0%, rgba(36, 12, 34, 0.96) 60%, rgba(255, 212, 71, 0.36) 100%)',
    stats: { pace: 91, sho: 97, pas: 91, agi: 92, def: 78, phy: 88 },
    stages: [
      {
        id: 'elise_s1',
        legendId: 'elise',
        stageNum: 1,
        titleZh: '第一戰：弧線初鳴',
        titleEn: 'STAGE 1 • ARC AWAKENING',
        descZh: '開局落後 0–20，在 2 分 30 秒內撕裂防線並以精準射門逆轉局勢。',
        objectiveZh: '限時 2:30 內逆轉獲勝',
        startHomeScore: 0,
        startAwayScore: 20,
        timeLimitSec: 150,
        weather: 'clear',
        lockWeather: false,
        timeOfDay: 'morning',
        difficulty: 'varsity',
        opponentTeam: 'AQUAR',
        requiredSpecialShot: 'none',
        rewardCoins: 600,
      },
      {
        id: 'elise_s2',
        legendId: 'elise',
        stageNum: 2,
        titleZh: '第二戰：暴雨星弧',
        titleEn: 'STAGE 2 • FINESSE TEMPEST',
        descZh: '鎖定雷雨天氣且開局落後 0–30！施展至少 1 記 Finesse 弧線搓射破門並逆轉取勝。',
        objectiveZh: '雷雨天氣 • 至少 1 記 Finesse 搓射進球並逆轉勝',
        startHomeScore: 0,
        startAwayScore: 30,
        timeLimitSec: 135,
        weather: 'storm',
        lockWeather: true,
        timeOfDay: 'dusk',
        difficulty: 'varsity',
        opponentTeam: 'FRA',
        requiredSpecialShot: 'finesse',
        rewardCoins: 1000,
      },
      {
        id: 'elise_s3',
        legendId: 'elise',
        stageNum: 3,
        titleZh: '最終戰：星穹絕殺',
        titleEn: 'STAGE 3 • STARARC FINALE',
        descZh: '開局落後 0–40！限定 2 分鐘內對抗世界盃強權，憑藉頂尖火力逆轉封神！',
        objectiveZh: '限時 2:00 內克服 0–40 落後並反勝',
        startHomeScore: 0,
        startAwayScore: 40,
        timeLimitSec: 120,
        weather: 'clear',
        lockWeather: false,
        timeOfDay: 'night',
        difficulty: 'worldcup',
        opponentTeam: 'BRA',
        requiredSpecialShot: 'none',
        rewardCoins: 1800,
      },
    ],
  },
  {
    id: 'marcus',
    playerId: 'p_legend_marcus',
    zhName: '馬庫斯・鐵壁',
    enName: 'M. IRONWALL',
    shortEn: 'IRONWALL',
    titleZh: '三環鋼鐵守護神',
    specialtyZh: '高防守 DEF＋高體格 PHY 鐵壁專精（DEF 96 / PHY 97 / SHO 85）',
    role: 'guardian',
    roleAbbr: 'GK',
    roleZh: '守門員',
    ovr: 97,
    number: 1,
    robeHint: 'captain',
    accentHex: '#38ffb3',
    secondaryHex: '#ffd447',
    bannerGradient: 'linear-gradient(135deg, rgba(16, 132, 92, 0.94) 0%, rgba(12, 26, 38, 0.96) 60%, rgba(255, 212, 71, 0.34) 100%)',
    stats: { pace: 84, sho: 85, pas: 89, agi: 90, def: 96, phy: 97 },
    stages: [
      {
        id: 'marcus_s1',
        legendId: 'marcus',
        stageNum: 1,
        titleZh: '第一戰：鋼鐵防線',
        titleEn: 'STAGE 1 • IRON BASTION',
        descZh: '開局落後 0–20，在 2 分 30 秒內穩守反擊並扭轉戰局。',
        objectiveZh: '限時 2:30 內逆轉獲勝',
        startHomeScore: 0,
        startAwayScore: 20,
        timeLimitSec: 150,
        weather: 'clear',
        lockWeather: false,
        timeOfDay: 'morning',
        difficulty: 'varsity',
        opponentTeam: 'TERRA',
        requiredSpecialShot: 'none',
        rewardCoins: 600,
      },
      {
        id: 'marcus_s2',
        legendId: 'marcus',
        stageNum: 2,
        titleZh: '第二戰：雷霆反擊',
        titleEn: 'STAGE 2 • THUNDER COUNTER',
        descZh: '鎖定雷雨天氣且開局落後 0–30！轟出至少 1 記 Power Shot 或 Finesse 搓射破門並反勝。',
        objectiveZh: '雷雨天氣 • 至少 1 記 Power / Finesse 進球並逆轉勝',
        startHomeScore: 0,
        startAwayScore: 30,
        timeLimitSec: 135,
        weather: 'storm',
        lockWeather: true,
        timeOfDay: 'night',
        difficulty: 'varsity',
        opponentTeam: 'GBR',
        requiredSpecialShot: 'any_special',
        rewardCoins: 1000,
      },
      {
        id: 'marcus_s3',
        legendId: 'marcus',
        stageNum: 3,
        titleZh: '最終戰：不滅鐵壁奇蹟',
        titleEn: 'STAGE 3 • UNBREAKABLE WALL',
        descZh: '開局落後 0–40！限定 2 分鐘內力抗世界盃頂級強敵，上演熱血逆轉勝！',
        objectiveZh: '限時 2:00 內克服 0–40 落後並反勝',
        startHomeScore: 0,
        startAwayScore: 40,
        timeLimitSec: 120,
        weather: 'storm',
        lockWeather: true,
        timeOfDay: 'night',
        difficulty: 'worldcup',
        opponentTeam: 'IRL',
        requiredSpecialShot: 'none',
        rewardCoins: 1800,
      },
    ],
  },
];

export function getLegendChapter(id: LegendId): LegendChapterConfig {
  return LEGEND_CHAPTERS.find((c) => c.id === id) || LEGEND_CHAPTERS[0];
}

export function getLegendStage(stageId: string): LegendStageConfig | null {
  for (const ch of LEGEND_CHAPTERS) {
    const found = ch.stages.find((s) => s.id === stageId);
    if (found) return found;
  }
  return null;
}

export interface LegendsSaveData {
  schemaVersion: number;
  completedStages: string[];
  unlockedLegends: LegendId[];
}

export const LEGENDS_STORAGE_KEY = 'sky_magic_legends_v1';

export function createDefaultLegendsSave(): LegendsSaveData {
  return {
    schemaVersion: 1,
    completedStages: [],
    unlockedLegends: [],
  };
}

export function isLegendStageUnlocked(save: LegendsSaveData, stage: LegendStageConfig): boolean {
  if (stage.stageNum === 1) return true;
  const ch = getLegendChapter(stage.legendId);
  const prev = ch.stages[stage.stageNum - 2];
  return Boolean(prev && save.completedStages.includes(prev.id));
}

export function getLegendProgressCount(save: LegendsSaveData, legendId: LegendId): number {
  const ch = getLegendChapter(legendId);
  return ch.stages.filter((s) => save.completedStages.includes(s.id)).length;
}

export function recordLegendStageResult(
  save: LegendsSaveData,
  stage: LegendStageConfig,
  homeScore: number,
  awayScore: number,
  powerGoals: number,
  finesseGoals: number
): {
  state: LegendsSaveData;
  cleared: boolean;
  firstClear: boolean;
  newlyUnlockedLegend: LegendChapterConfig | null;
  coinsAwarded: number;
  failReasonZh: string;
} {
  const next: LegendsSaveData = {
    schemaVersion: 1,
    completedStages: [...save.completedStages],
    unlockedLegends: [...save.unlockedLegends],
  };

  const won = homeScore > awayScore;
  let specialOk = true;
  if (stage.requiredSpecialShot === 'power') {
    specialOk = powerGoals >= 1;
  } else if (stage.requiredSpecialShot === 'finesse') {
    specialOk = finesseGoals >= 1;
  } else if (stage.requiredSpecialShot === 'any_special') {
    specialOk = powerGoals + finesseGoals >= 1;
  }

  const cleared = won && specialOk;
  let firstClear = false;
  let newlyUnlockedLegend: LegendChapterConfig | null = null;
  let coinsAwarded = 0;
  let failReasonZh = '';

  if (cleared) {
    if (!next.completedStages.includes(stage.id)) {
      next.completedStages.push(stage.id);
      firstClear = true;
      coinsAwarded = stage.rewardCoins;
    } else {
      coinsAwarded = Math.round(stage.rewardCoins * 0.35);
    }

    const ch = getLegendChapter(stage.legendId);
    const allCleared = ch.stages.every((s) => next.completedStages.includes(s.id));
    if (allCleared && !next.unlockedLegends.includes(ch.id)) {
      next.unlockedLegends.push(ch.id);
      newlyUnlockedLegend = ch;
    }
  } else {
    coinsAwarded = 150; // participation bonus
    if (!won) {
      failReasonZh = '未能在限時內反超比分，再試一次！';
    } else if (stage.requiredSpecialShot === 'power') {
      failReasonZh = '已贏下比賽，但未達成「至少 1 記 Power Shot 破門」條件！';
    } else if (stage.requiredSpecialShot === 'finesse') {
      failReasonZh = '已贏下比賽，但未達成「至少 1 記 Finesse 弧線搓射破門」條件！';
    } else {
      failReasonZh = '已贏下比賽，但未達成「至少 1 記 Power / Finesse 特效進球」條件！';
    }
  }

  return {
    state: next,
    cleared,
    firstClear,
    newlyUnlockedLegend,
    coinsAwarded,
    failReasonZh,
  };
}

export async function loadLegendsSave(): Promise<LegendsSaveData> {
  const fallback = createDefaultLegendsSave();
  try {
    let rawStr = await loadSetting(LEGENDS_STORAGE_KEY);
    if (!rawStr) {
      try {
        rawStr = window.localStorage.getItem(LEGENDS_STORAGE_KEY);
      } catch {
        // sandboxed iframe
      }
    }
    if (!rawStr) return fallback;
    const parsed = JSON.parse(rawStr);
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      schemaVersion: 1,
      completedStages: Array.isArray(parsed.completedStages)
        ? parsed.completedStages.filter((x: unknown): x is string => typeof x === 'string')
        : [],
      unlockedLegends: Array.isArray(parsed.unlockedLegends)
        ? parsed.unlockedLegends.filter(
            (x: unknown): x is LegendId => x === 'carlos' || x === 'elise' || x === 'marcus'
          )
        : [],
    };
  } catch {
    return fallback;
  }
}

export async function saveLegendsSave(data: LegendsSaveData): Promise<void> {
  const json = JSON.stringify(data);
  try {
    window.localStorage.setItem(LEGENDS_STORAGE_KEY, json);
  } catch {
    // sandboxed iframe
  }
  await saveSetting(LEGENDS_STORAGE_KEY, json);
}
