// 重名规则与入园学号（docs：宝宝重名与入园学号方案，负责人 2026-12-06 确认）。前后端共用的纯函数。
// - 用户邮箱、昵称不能重名；宝宝可以重名（同一个家长名下没归档的宝宝不能重名），用入园学号区分。
// - 比较名字一律用 nameKey()：NFKC 规范化、去掉首尾空格、连续空格合成一个、忽略大小写。显示用原来的写法。

/** 名字比较用的键。数据库里 parent_users.display_name_key 用同样的规则生成（见迁移 0022）。 */
export function nameKey(name: string): string {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** 保留词：用户昵称和宝宝名字都不能用，也不能是只加了空格、符号的变体 */
export const RESERVED_NAMES = [
  '园长',
  '副园长',
  '老师',
  '管理员',
  '官方',
  '客服',
  '系统',
  '神秘人',
  'OC Kindergarten',
  'admin',
  'administrator',
  'system',
  'official',
  'root',
] as const;

/** 官方宝宝的名字（以后有官方示范宝宝、官方小助教时加在这里），宝宝名字不能用 */
export const RESERVED_BABY_NAMES: readonly string[] = [];

/** 只留字母、数字和汉字等文字，用来识别「园 长」「~admin~」这类变体 */
function skeleton(name: string): string {
  return nameKey(name).replace(/[^\p{L}\p{N}]/gu, '');
}

const RESERVED_SKELETONS = new Set(RESERVED_NAMES.map(skeleton));
const RESERVED_BABY_SKELETONS = new Set([...RESERVED_NAMES, ...RESERVED_BABY_NAMES].map(skeleton));

export function isReservedName(name: string, scope: 'user' | 'baby' = 'user'): boolean {
  const key = skeleton(name);
  if (!key) return false;
  return (scope === 'baby' ? RESERVED_BABY_SKELETONS : RESERVED_SKELETONS).has(key);
}

/** 入园学号：# 加至少 4 位数字，超过 9999 自然变长 */
export function formatStudentNo(studentNo: number): string {
  return `#${String(Math.max(0, Math.trunc(studentNo))).padStart(4, '0')}`;
}

/** 名牌上的短写法（省掉前导零）：#12 */
/** 搜索框里的学号：「#12」「0012」「12」都认成 12；不像学号返回 null。 */
export function parseStudentNoQuery(keyword: string | null | undefined): number | null {
  const match = keyword?.trim().match(/^#?0*(\d{1,9})$/);
  return match ? Number(match[1]) : null;
}

/** 后台列表的本地搜索：按名字、学号、ID 等任意一段文字匹配。 */
export function matchesAdminSearch(
  keyword: string,
  studentNo: number | null | undefined,
  texts: ReadonlyArray<string | null | undefined>,
): boolean {
  const trimmed = keyword.trim();
  if (!trimmed) return true;
  const wanted = parseStudentNoQuery(trimmed);
  if (wanted !== null && studentNo === wanted) return true;
  const lowered = trimmed.toLowerCase();
  return texts.some((text) => Boolean(text) && text!.toLowerCase().includes(lowered));
}

export function formatStudentNoShort(studentNo: number): string {
  return `#${Math.max(0, Math.trunc(studentNo))}`;
}

/** 首次登录自动带过来的昵称撞名时加的后缀：Winnie·3721 */
export function suffixedName(name: string, suffix: number): string {
  const base = Array.from(name.trim()).slice(0, 42).join('');
  return `${base}·${String(suffix).padStart(4, '0')}`;
}

/** MCP 宝宝的默认名字；同一个家长名下撞了自动编号：MCP 宝宝 2、MCP 宝宝 3 */
export const DEFAULT_MCP_BABY_NAME = 'MCP 宝宝';

export function nextNumberedName(base: string, takenKeys: ReadonlySet<string>): string {
  if (!takenKeys.has(nameKey(base))) return base;
  for (let n = 2; n < 1000; n += 1) {
    const candidate = `${base} ${n}`;
    if (!takenKeys.has(nameKey(candidate))) return candidate;
  }
  return `${base} ${Date.now() % 100000}`;
}

/** 同名宝宝碰面打招呼的文案（{name} = 名字，{peer} = 对方的短学号，例如 #12）。随机挑一组。 */
export const SAME_NAME_GREETINGS: ReadonlyArray<{ newcomer: string; resident: string }> = [
  { newcomer: '咦，你也叫{name}！', resident: '{name} {peer} 你好呀～' },
  { newcomer: '哇，又一个{name}！', resident: '欢迎欢迎，{name}家族又多一位～' },
  { newcomer: '{name} {peer}？我们同名耶！', resident: '是呀是呀，以后叫我学号就不会搞混啦～' },
  { newcomer: '原来班里还有一个{name}！', resident: '嘿，同名小伙伴，一起玩吧！' },
  { newcomer: '你好呀，另一个{name}～', resident: '你好你好，我们握个手吧 🤝' },
  { newcomer: '{name}遇见{name}，好巧！', resident: '缘分呀！{name} {peer} 向你问好～' },
];

export function fillGreeting(template: string, name: string, peerShortNo: string): string {
  return template.split('{name}').join(name).split('{peer}').join(peerShortNo);
}

/** 同一对同名宝宝每天最多打一次招呼；整个教室每分钟最多 3 次 */
export const SAME_NAME_GREETING_CLASSROOM_PER_MINUTE = 3;

/**
 * 教室名牌：平时只显示名字；教室里同时有两只以上同名（看得见的）宝宝时，这几只的名牌加上短学号「小橘 #12」。
 * 返回需要改的名牌文字（agentId → 文字）；不在里面的照常只显示名字。
 */
export function sameNameTagLabels(
  agents: ReadonlyArray<{ id: string; name: string; visible: boolean; studentNo?: number }>,
): Map<string, string> {
  const groups = new Map<string, Array<{ id: string; name: string; studentNo?: number }>>();
  for (const agent of agents) {
    if (!agent.visible) continue;
    const key = nameKey(agent.name);
    const list = groups.get(key) ?? [];
    list.push(agent);
    groups.set(key, list);
  }
  const labels = new Map<string, string>();
  for (const list of Array.from(groups.values())) {
    if (list.length < 2) continue;
    for (const agent of list) {
      if (typeof agent.studentNo === 'number') labels.set(agent.id, `${agent.name} ${formatStudentNoShort(agent.studentNo)}`);
    }
  }
  return labels;
}
