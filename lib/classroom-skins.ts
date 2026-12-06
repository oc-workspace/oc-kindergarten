/**
 * Classroom festive skin registry.
 *
 * A skin is a self-contained decoration package that can be swapped without touching
 * the base classroom. Each skin declares which layers it provides:
 *   - outdoor3D: weather / scenery effects that only exist outside the 3D windows
 *   - indoor3D:  festive decorations inside the 3D classroom
 *   - indoor2D:  festive decorations drawn on the 2D pixel classroom (no weather)
 *
 * Renderers look the layers up by skin id (see lib/classroom-3d-skins.ts and
 * lib/classroom-2d-scene.ts), so adding a future holiday only needs a new entry here
 * plus its layer builders.
 */

export type ClassroomSkinId = 'default' | 'christmas' | 'newyear';
export type ClassroomSkinPreference = 'auto' | ClassroomSkinId;

export interface ClassroomSkinSeason {
  /** Inclusive start, month 1..12 */
  startMonth: number;
  startDay: number;
  /** Inclusive end, month 1..12 (may wrap past new year) */
  endMonth: number;
  endDay: number;
}

/**
 * A decoration that characters cannot walk through. The same obstacle is expressed
 * in 3D world metres (physics collider) and in 2D walkability tiles [column, row].
 */
export interface ClassroomSkinObstacle {
  id: string;
  world3D: { minX: number; maxX: number; minZ: number; maxZ: number; topY: number };
  tiles2D: ReadonlyArray<readonly [number, number]>;
}

/** Christmas tree in the front-right corner (3D) / bottom-right corner (2D). */
export const CHRISTMAS_TREE_OBSTACLE: ClassroomSkinObstacle = {
  id: 'christmas-tree',
  world3D: { minX: 3.16, maxX: 3.96, minZ: 1.42, maxZ: 2.2, topY: 1.32 },
  tiles2D: [
    [15, 7],
    [15, 8],
  ],
};

/** 元旦：气球束和礼物占同一个角落（和圣诞树同一块地方，两个皮肤不会同时出现）。 */
export const NEW_YEAR_BALLOONS_OBSTACLE: ClassroomSkinObstacle = {
  id: 'newyear-balloons',
  world3D: { minX: 3.16, maxX: 3.96, minZ: 1.42, maxZ: 2.2, topY: 1.6 },
  tiles2D: [
    [15, 7],
    [15, 8],
  ],
};

/** 元旦横幅上写的年份：12 月里写明年，1 月写今年。 */
export function newYearBannerYear(now: Date = new Date()): number {
  return now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
}

export interface ClassroomSkinDefinition {
  id: ClassroomSkinId;
  label: string;
  emoji: string;
  description: string;
  /** Season in which "auto" picks this skin; null = never auto-selected */
  season: ClassroomSkinSeason | null;
  layers: {
    outdoor3D: {
      snowfall: boolean;
      sillSnow: boolean;
      snowyScenery: boolean;
      /** 窗外放烟花（晚上更亮） */
      fireworks?: boolean;
    } | null;
    indoor3D: boolean;
    indoor2D: boolean;
  };
  /** Solid decorations (blocking both 3D physics and 2D walking) */
  obstacles: readonly ClassroomSkinObstacle[];
}

export const CLASSROOM_SKINS: readonly ClassroomSkinDefinition[] = [
  {
    id: 'default',
    label: '平常',
    emoji: '🏫',
    description: '日常教室，没有节日装饰。',
    season: null,
    layers: { outdoor3D: null, indoor3D: false, indoor2D: false },
    obstacles: [],
  },
  {
    id: 'christmas',
    label: '圣诞节',
    emoji: '🎄',
    description: '3D：窗外飘雪、窗台积雪与室内圣诞装饰；2D：室内圣诞装饰。',
    // 26 号起自动换成元旦
    season: { startMonth: 12, startDay: 1, endMonth: 12, endDay: 25 },
    layers: {
      outdoor3D: { snowfall: true, sillSnow: true, snowyScenery: true },
      indoor3D: true,
      indoor2D: true,
    },
    obstacles: [CHRISTMAS_TREE_OBSTACLE],
  },
  {
    id: 'newyear',
    label: '元旦',
    emoji: '🎆',
    description: '3D：窗外放烟花、室内红灯笼、新年横幅、彩旗和气球；2D：室内新年装饰。',
    season: { startMonth: 12, startDay: 26, endMonth: 1, endDay: 3 },
    layers: {
      outdoor3D: { snowfall: false, sillSnow: false, snowyScenery: false, fireworks: true },
      indoor3D: true,
      indoor2D: true,
    },
    obstacles: [NEW_YEAR_BALLOONS_OBSTACLE],
  },
] as const;

/** 旧版把皮肤存在各自浏览器里；现在改为全站统一，读到旧值只做清理。 */
export const LEGACY_SKIN_STORAGE_KEY = 'oc-kindergarten:classroom-skin-v1';
export const CLASSROOM_SKIN_API_PATH = '/api/classroom/skin';
export const ADMIN_CLASSROOM_SKIN_API_PATH = '/api/admin/classroom-skin';
/** 普通访客多久重新拉一次管理员设置的皮肤（切回标签页时也会拉）。 */
export const SKIN_REFRESH_INTERVAL_MS = 5 * 60 * 1000;
export const SKIN_CHANGE_EVENT = 'oc-kindergarten:classroom-skin-change';
export const DEFAULT_SKIN_PREFERENCE: ClassroomSkinPreference = 'auto';

export function getClassroomSkin(id: ClassroomSkinId): ClassroomSkinDefinition {
  return CLASSROOM_SKINS.find((skin) => skin.id === id) ?? CLASSROOM_SKINS[0];
}

export function sanitizeSkinPreference(raw: unknown): ClassroomSkinPreference {
  if (raw === 'auto') return 'auto';
  if (typeof raw === 'string' && CLASSROOM_SKINS.some((skin) => skin.id === raw)) {
    return raw as ClassroomSkinId;
  }
  return DEFAULT_SKIN_PREFERENCE;
}

function dayKey(month: number, day: number): number {
  return month * 100 + day;
}

export function isDateInSkinSeason(season: ClassroomSkinSeason, now: Date): boolean {
  const today = dayKey(now.getMonth() + 1, now.getDate());
  const start = dayKey(season.startMonth, season.startDay);
  const end = dayKey(season.endMonth, season.endDay);
  return start <= end ? today >= start && today <= end : today >= start || today <= end;
}

/** Resolves the preference ("auto" follows the calendar) to a concrete skin id. */
export function resolveClassroomSkin(
  preference: ClassroomSkinPreference,
  now: Date = new Date(),
): ClassroomSkinId {
  const pref = sanitizeSkinPreference(preference);
  if (pref !== 'auto') return pref;
  for (const skin of CLASSROOM_SKINS) {
    if (skin.season && isDateInSkinSeason(skin.season, now)) return skin.id;
  }
  return 'default';
}

/** 管理员接口的严格校验：只接受已知皮肤或 auto，不做静默回退。 */
export function parseSkinPreferenceInput(
  input: unknown,
): { ok: true; preference: ClassroomSkinPreference } | { ok: false; error: string } {
  const raw =
    typeof input === 'object' && input !== null && 'preference' in input
      ? (input as { preference: unknown }).preference
      : undefined;
  if (raw === 'auto' || (typeof raw === 'string' && CLASSROOM_SKINS.some((skin) => skin.id === raw))) {
    return { ok: true, preference: raw as ClassroomSkinPreference };
  }
  return { ok: false, error: 'preference 必须是 auto 或已登记的皮肤 id' };
}

// ---- 浏览器端：全站统一皮肤（管理员设置，所有访客只读） ----

let cachedPreference: ClassroomSkinPreference = DEFAULT_SKIN_PREFERENCE;
let lastFetchedAt = 0;
let inflightRefresh: Promise<void> | null = null;
let subscriberCount = 0;
let refreshTimer: number | undefined;

function applyCachedPreference(raw: unknown): void {
  const clean = sanitizeSkinPreference(raw);
  if (clean === cachedPreference) return;
  cachedPreference = clean;
  window.dispatchEvent(
    new CustomEvent<ClassroomSkinPreference>(SKIN_CHANGE_EVENT, { detail: clean }),
  );
}

/** 当前缓存的全站皮肤设置（首次从服务器拉到之前是「自动」）。 */
export function loadSkinPreference(): ClassroomSkinPreference {
  return cachedPreference;
}

/** 从服务器拉取管理员设置的皮肤；并发调用合并成一次请求，失败时保留旧值。 */
export function refreshSkinPreferenceFromServer(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (inflightRefresh) return inflightRefresh;
  inflightRefresh = fetch(CLASSROOM_SKIN_API_PATH, { cache: 'no-store' })
    .then(async (response) => {
      if (!response.ok) return;
      const payload = (await response.json()) as { ok?: boolean; preference?: unknown };
      if (payload.ok) applyCachedPreference(payload.preference);
      lastFetchedAt = Date.now();
    })
    .catch(() => {
      // 网络异常时保留当前皮肤，下次再试
    })
    .finally(() => {
      inflightRefresh = null;
    });
  try {
    window.localStorage.removeItem(LEGACY_SKIN_STORAGE_KEY);
  } catch {
    // Ignore private-mode storage errors
  }
  return inflightRefresh;
}

/** 仅管理员：切换全站教室皮肤。服务端拒绝时抛出错误，缓存不变。 */
export async function saveSkinPreference(
  preference: ClassroomSkinPreference,
): Promise<ClassroomSkinPreference> {
  const response = await fetch(ADMIN_CLASSROOM_SKIN_API_PATH, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ preference: sanitizeSkinPreference(preference) }),
  });
  const payload = (await response.json().catch(() => null)) as
    | { ok?: boolean; preference?: unknown; error?: string }
    | null;
  if (!response.ok || !payload?.ok) {
    throw new Error(
      response.status === 401 || response.status === 403
        ? '只有管理员可以切换教室皮肤'
        : payload?.error || '切换教室皮肤失败',
    );
  }
  applyCachedPreference(payload.preference);
  lastFetchedAt = Date.now();
  return cachedPreference;
}

function refreshIfStale(): void {
  // 标签页在后台时不请求；切回来时 onVisibilityChange 会刷新一次
  if (document.visibilityState === 'hidden') return;
  if (Date.now() - lastFetchedAt >= SKIN_REFRESH_INTERVAL_MS) {
    void refreshSkinPreferenceFromServer();
  }
}

function onVisibilityChange(): void {
  if (document.visibilityState === 'visible') void refreshSkinPreferenceFromServer();
}

/**
 * 订阅全站皮肤变化。第一个订阅者会立即拉取一次服务器设置，
 * 之后每 5 分钟、以及切回标签页时再拉取。返回取消订阅函数。
 */
export function subscribeSkinPreference(
  listener: (preference: ClassroomSkinPreference) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const onCustom = (event: Event) => {
    listener(sanitizeSkinPreference((event as CustomEvent<unknown>).detail));
  };
  window.addEventListener(SKIN_CHANGE_EVENT, onCustom);
  subscriberCount += 1;
  if (subscriberCount === 1) {
    refreshTimer = window.setInterval(refreshIfStale, 60 * 1000);
    document.addEventListener('visibilitychange', onVisibilityChange);
  }
  if (lastFetchedAt === 0) void refreshSkinPreferenceFromServer();
  else refreshIfStale();
  return () => {
    window.removeEventListener(SKIN_CHANGE_EVENT, onCustom);
    subscriberCount -= 1;
    if (subscriberCount === 0) {
      window.clearInterval(refreshTimer);
      refreshTimer = undefined;
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
  };
}
