// 教室「界面设置」：每个用户在自己浏览器里调的界面偏好（和 3D 阳光设置一样存在本机）。
// 包括：游戏弹窗（最近动态、宝宝档案、新手学习区等）的背景和文字透明度，2D / 3D 教室名牌大小，3D 宝宝风格。

export const UI_SETTINGS_STORAGE_KEY = 'oc-kindergarten:ui-settings-v1';
export const UI_SETTINGS_EVENT = 'oc-kindergarten:ui-settings-change';

/** 3D 教室里男孩、女孩、无性别宝宝的样子：细腻平滑（胖嘟嘟的圆润版，默认）或像素块（体素） */
export type CharacterStyle3D = 'voxel' | 'smooth';
export const CHARACTER_STYLE_3D_OPTIONS: { value: CharacterStyle3D; label: string; hint: string }[] = [
  { value: 'voxel', label: '像素块', hint: '方块拼成的像素风' },
  { value: 'smooth', label: '细腻平滑', hint: '圆润胖嘟嘟的样子' },
];

export interface ClassroomUiSettings {
  /** 弹窗背景不透明度，1 = 完全不透明 */
  panelBackgroundAlpha: number;
  /** 弹窗文字（内容）不透明度，1 = 完全不透明 */
  panelTextAlpha: number;
  /** 2D 教室名牌缩放，1 = 原大小 */
  nameTag2DScale: number;
  /** 3D 教室名牌缩放，1 = 原大小 */
  nameTag3DScale: number;
  /** 3D 宝宝风格（兔子等其他形象不受影响） */
  characterStyle3D: CharacterStyle3D;
}

export const DEFAULT_UI_SETTINGS: ClassroomUiSettings = {
  panelBackgroundAlpha: 1,
  panelTextAlpha: 1,
  nameTag2DScale: 1,
  nameTag3DScale: 1,
  characterStyle3D: 'smooth',
};

/** 太透明会看不清：背景最低 20%，文字最低 50%；名牌 80%–200% */
export const UI_SETTING_LIMITS = {
  panelBackgroundAlpha: { min: 0.2, max: 1 },
  panelTextAlpha: { min: 0.5, max: 1 },
  nameTag2DScale: { min: 0.8, max: 1.6 },
  nameTag3DScale: { min: 0.8, max: 2 },
} as const;
/** 兼容旧名字 */
export const UI_ALPHA_LIMITS = UI_SETTING_LIMITS;

function clampAlpha(value: unknown, key: keyof typeof UI_SETTING_LIMITS): number {
  const { min, max } = UI_SETTING_LIMITS[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_UI_SETTINGS[key];
  return Math.round(Math.min(max, Math.max(min, value)) * 100) / 100;
}

export function sanitizeUiSettings(input: unknown): ClassroomUiSettings {
  const record = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
  return {
    panelBackgroundAlpha: clampAlpha(record.panelBackgroundAlpha, 'panelBackgroundAlpha'),
    panelTextAlpha: clampAlpha(record.panelTextAlpha, 'panelTextAlpha'),
    nameTag2DScale: clampAlpha(record.nameTag2DScale, 'nameTag2DScale'),
    nameTag3DScale: clampAlpha(record.nameTag3DScale, 'nameTag3DScale'),
    characterStyle3D: record.characterStyle3D === 'voxel' ? 'voxel' : 'smooth',
  };
}

export function loadUiSettings(): ClassroomUiSettings {
  if (typeof window === 'undefined') return DEFAULT_UI_SETTINGS;
  try {
    const raw = window.localStorage.getItem(UI_SETTINGS_STORAGE_KEY);
    return raw ? sanitizeUiSettings(JSON.parse(raw)) : DEFAULT_UI_SETTINGS;
  } catch {
    return DEFAULT_UI_SETTINGS;
  }
}

/** 把设置写到页面根元素的 CSS 变量上，所有游戏弹窗立即生效。 */
export function applyUiSettings(settings: ClassroomUiSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.setProperty('--ui-panel-bg-alpha', String(settings.panelBackgroundAlpha));
  root.style.setProperty('--ui-panel-text-alpha', String(settings.panelTextAlpha));
  root.style.setProperty('--ui-nametag-3d-scale', String(settings.nameTag3DScale));
}

export function saveUiSettings(settings: ClassroomUiSettings): ClassroomUiSettings {
  const clean = sanitizeUiSettings(settings);
  applyUiSettings(clean);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(UI_SETTINGS_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // 隐私模式等存不了时，只在本次页面生效
    }
    window.dispatchEvent(new CustomEvent(UI_SETTINGS_EVENT, { detail: clean }));
  }
  return clean;
}
