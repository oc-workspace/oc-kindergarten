'use client';

import { useCallback, useEffect, useState } from 'react';

import { notifyError, notifySuccess } from '@/components/ActionToast';
import { AdminTierNav, getJson, sendJson } from '@/components/AdminTierShared';
import {
  TIER_SCOPES,
  TIER_SCOPE_LABELS,
  groupLevels,
  scopeGroups,
  tierBadge,
  type TierConfig,
  type TierGroup,
  type TierLevel,
  type TierScope,
} from '@/lib/member-level-contract';

type Usage = { members: number; active: number; rules: number };
interface TierUsage {
  groups: Record<string, Usage>;
  levels: Record<string, Usage>;
}
const ZERO: Usage = { members: 0, active: 0, rules: 0 };
/** 发一个修改请求；成功返回 true（失败已经弹提示），之后都会重新读取 */
type Act = (url: string, method: string, body: unknown, done: string) => Promise<boolean>;

/** 金额：后台输入「元」，接口存「分」 */
const yuanToCents = (value: string): number | null => {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return Math.round(Number(trimmed) * 100);
};
const centsToYuan = (cents: number | null) => (cents === null ? '' : String(cents / 100));

function usageText(scope: TierScope, usage: Usage): string {
  const who = scope === 'user' ? '人' : '只宝宝';
  const parts = [`${usage.members} ${who}`];
  if (scope === 'baby' && usage.members !== usage.active) parts.push(`其中在园 ${usage.active}`);
  if (usage.rules) parts.push(`${usage.rules} 条形象规则`);
  return parts.join('，');
}

function LevelRow({
  config,
  group,
  level,
  index,
  count,
  usage,
  act,
}: {
  config: TierConfig;
  group: TierGroup;
  level: TierLevel;
  index: number;
  count: number;
  usage: Usage;
  act: Act;
}) {
  const [label, setLabel] = useState(level.label);
  const [price, setPrice] = useState(centsToYuan(level.upgradePriceCents));
  const url = `/api/admin/tiers/levels/${level.id}`;
  const dirty = label.trim() !== level.label || price.trim() !== centsToYuan(level.upgradePriceCents);
  return (
    <li className={`adminTierLevel${level.archived ? ' is-archived' : ''}`}>
      <span className="adminTierBadgePreview">{tierBadge(config, group, level)}</span>
      <input value={label} maxLength={12} aria-label="等级名" onChange={(event) => setLabel(event.target.value)} />
      <label className="adminTierInline">
        <input
          type="checkbox"
          checked={level.isFree}
          onChange={(event) => void act(url, 'PATCH', { isFree: event.target.checked }, event.target.checked ? '已设为免费' : '已设为收费')}
        />
        免费
      </label>
      <label className="adminTierInline">
        升级价
        <input
          className="adminTierPrice"
          inputMode="decimal"
          value={price}
          placeholder="元"
          aria-label="升级价格（元）"
          onChange={(event) => setPrice(event.target.value)}
        />
      </label>
      <button
        type="button"
        className="parentPrimaryAction"
        disabled={!dirty}
        onClick={() => {
          const cents = yuanToCents(price);
          if (cents !== null && !Number.isFinite(cents)) {
            notifyError(new Error('升级价格要是数字'), '保存失败');
            return;
          }
          void act(url, 'PATCH', { label, upgradePriceCents: cents }, '等级已保存');
        }}
      >
        保存
      </button>
      <small>{usageText(group.scope, usage)}</small>
      <span className="adminTierActions">
        {level.isDefault ? (
          <strong className="adminTierTag">默认</strong>
        ) : (
          <button type="button" disabled={level.archived} onClick={() => void act(url, 'PATCH', { isDefault: true }, `「${level.label}」已设为默认等级`)}>
            设为默认
          </button>
        )}
        <button type="button" disabled={index === 0} onClick={() => void act(url, 'PATCH', { move: 'up' }, '已上移')} aria-label="上移">↑</button>
        <button type="button" disabled={index === count - 1} onClick={() => void act(url, 'PATCH', { move: 'down' }, '已下移')} aria-label="下移">↓</button>
        <button type="button" onClick={() => void act(url, 'PATCH', { archived: !level.archived }, level.archived ? '已恢复' : '已停用')}>
          {level.archived ? '恢复' : '停用'}
        </button>
        <button
          type="button"
          onClick={() => {
            if (window.confirm(`删除等级「${level.label}」？只有没人用的等级才能删。`)) void act(url, 'DELETE', undefined, '已删除');
          }}
        >
          删除
        </button>
      </span>
    </li>
  );
}

function GroupCard({
  config,
  group,
  index,
  count,
  usage,
  act,
}: {
  config: TierConfig;
  group: TierGroup;
  index: number;
  count: number;
  usage: TierUsage;
  act: Act;
}) {
  const [label, setLabel] = useState(group.label);
  const [icon, setIcon] = useState(group.icon);
  const [description, setDescription] = useState(group.description);
  const [suffix, setSuffix] = useState(group.levelSuffix ?? '');
  const [newLevel, setNewLevel] = useState('');
  const url = `/api/admin/tiers/groups/${group.key}`;
  const dirty =
    label.trim() !== group.label ||
    icon.trim() !== group.icon ||
    description.trim() !== group.description ||
    (group.scope === 'baby' && suffix.trim() !== (group.levelSuffix ?? ''));
  const levels = groupLevels(config, group.key, true);
  return (
    <li className={`adminTierGroup${group.archived ? ' is-archived' : ''}`}>
      <div className="adminTierGroupHead">
        <strong>
          {group.icon} {group.label}
        </strong>
        <code>{group.key}</code>
        {group.isSystem ? <span className="adminTierTag">系统</span> : null}
        {group.isDefault ? <span className="adminTierTag">默认</span> : null}
        {group.archived ? <span className="adminTierTag">已停用</span> : null}
        {group.userSelectable ? <span className="adminTierTag">家长可选</span> : null}
        <small>{usageText(group.scope, usage.groups[group.key] ?? ZERO)}</small>
      </div>
      <div className="adminTierFields">
        <label>
          图标
          <input value={icon} maxLength={4} className="adminTierIcon" onChange={(event) => setIcon(event.target.value)} />
        </label>
        <label>
          名字
          <input value={label} maxLength={12} onChange={(event) => setLabel(event.target.value)} />
        </label>
        {group.scope === 'baby' ? (
          <label>
            徽章后缀
            <input value={suffix} maxLength={8} placeholder="例如 宝宝" onChange={(event) => setSuffix(event.target.value)} />
          </label>
        ) : null}
        <label className="adminTierWide">
          说明
          <input value={description} maxLength={60} onChange={(event) => setDescription(event.target.value)} />
        </label>
        <button
          type="button"
          className="parentPrimaryAction"
          disabled={!dirty}
          onClick={() =>
            void act(
              url,
              'PATCH',
              { label, icon, description, ...(group.scope === 'baby' ? { levelSuffix: suffix } : {}) },
              '分组已保存',
            )
          }
        >
          保存
        </button>
      </div>
      <div className="adminTierActions">
        {!group.isDefault ? (
          <button type="button" disabled={group.archived} onClick={() => void act(url, 'PATCH', { isDefault: true }, `「${group.label}」已设为默认分组`)}>
            设为默认
          </button>
        ) : null}
        {group.scope === 'baby' ? (
          <label className="adminTierInline">
            <input
              type="checkbox"
              checked={group.userSelectable}
              onChange={(event) =>
                void act(url, 'PATCH', { userSelectable: event.target.checked }, event.target.checked ? '家长现在可以自己选这个分组' : '家长不能再自己选这个分组')
              }
            />
            家长可以自己选
          </label>
        ) : null}
        <button type="button" disabled={index === 0} onClick={() => void act(url, 'PATCH', { move: 'up' }, '已上移')} aria-label="上移">↑</button>
        <button type="button" disabled={index === count - 1} onClick={() => void act(url, 'PATCH', { move: 'down' }, '已下移')} aria-label="下移">↓</button>
        {!group.isSystem ? (
          <button type="button" onClick={() => void act(url, 'PATCH', { archived: !group.archived }, group.archived ? '已恢复' : '已停用')}>
            {group.archived ? '恢复' : '停用'}
          </button>
        ) : null}
        {!group.isSystem && !group.isDefault ? (
          <button
            type="button"
            onClick={() => {
              if (window.confirm(`删除分组「${group.label}」和它的所有等级？只有没人用的分组才能删。`)) void act(url, 'DELETE', undefined, '已删除');
            }}
          >
            删除
          </button>
        ) : null}
      </div>
      <ol className="adminTierLevels">
        {levels.map((level, levelIndex) => (
          <LevelRow
            key={`${level.id}:${level.label}:${level.upgradePriceCents}`}
            config={config}
            group={group}
            level={level}
            index={levelIndex}
            count={levels.length}
            usage={usage.levels[level.id] ?? ZERO}
            act={act}
          />
        ))}
      </ol>
      <form
        className="adminTierAdd"
        onSubmit={(event) => {
          event.preventDefault();
          void act('/api/admin/tiers/levels', 'POST', { groupKey: group.key, label: newLevel }, `已加等级「${newLevel.trim()}」`).then((ok) => ok && setNewLevel(''));
        }}
      >
        <input value={newLevel} maxLength={12} placeholder="新等级名（加在最后）" onChange={(event) => setNewLevel(event.target.value)} />
        <button type="submit" className="parentSecondaryAction" disabled={!newLevel.trim()}>加等级</button>
      </form>
    </li>
  );
}

function NewGroupForm({ scope, act }: { scope: TierScope; act: Act }) {
  const [key, setKey] = useState('');
  const [label, setLabel] = useState('');
  const [icon, setIcon] = useState('');
  const [firstLevel, setFirstLevel] = useState('');
  return (
    <form
      className="adminTierAdd adminTierNewGroup"
      onSubmit={(event) => {
        event.preventDefault();
        void act(
          '/api/admin/tiers/groups',
          'POST',
          { scope, key, label, icon, firstLevelLabel: firstLevel || label, ...(scope === 'baby' ? { levelSuffix: label } : {}) },
          `已加分组「${label.trim()}」`,
        ).then((ok) => {
          if (!ok) return;
          setKey('');
          setLabel('');
          setIcon('');
          setFirstLevel('');
        });
      }}
    >
      <strong>新增{TIER_SCOPE_LABELS[scope]}分组</strong>
      <input value={icon} maxLength={4} className="adminTierIcon" placeholder="图标" onChange={(event) => setIcon(event.target.value)} />
      <input value={label} maxLength={12} placeholder="分组名" onChange={(event) => setLabel(event.target.value)} />
      <input value={key} maxLength={32} placeholder="英文标识，例如 volunteer" onChange={(event) => setKey(event.target.value.toLowerCase())} />
      <input value={firstLevel} maxLength={12} placeholder="第一个等级名（不填同分组名）" onChange={(event) => setFirstLevel(event.target.value)} />
      <button type="submit" className="parentSecondaryAction" disabled={!key || !label.trim()}>加分组</button>
    </form>
  );
}

/** 后台「等级设置」：用户和宝宝两套分组、每个分组的等级，名字、图标、数量、顺序、默认、收费都在这里改 */
export default function AdminTierBoard() {
  const [config, setConfig] = useState<TierConfig | null>(null);
  const [usage, setUsage] = useState<TierUsage>({ groups: {}, levels: {} });
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const body = await getJson('/api/admin/tiers', '等级设置读取失败');
      setConfig(body.config as TierConfig);
      setUsage(body.usage as TierUsage);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : '等级设置读取失败');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = useCallback<Act>(
    async (url, method, body, done) => {
      try {
        await sendJson(url, method, body);
        notifySuccess(done);
        return true;
      } catch (actError) {
        notifyError(actError, '保存失败');
        return false;
      } finally {
        await load();
      }
    },
    [load],
  );

  return (
    <section className="familySection adminMemberBoard" aria-labelledby="admin-tier-title">
      <AdminTierNav current="/admin/tiers" />
      <div className="familySectionHeading">
        <div>
          <p className="eyebrow">Tiers</p>
          <h1 id="admin-tier-title">等级设置</h1>
        </div>
      </div>
      <p className="agentHelpTip">
        左边是用户（人）的分组，右边是宝宝的分组（「角色/职责」）。分组和等级按 id 记，改名字、调顺序不会影响已经设好的人和宝宝。
        有人在用的分组和等级只能停用不能删；停用后不能再选，已经在用的不受影响。园长是系统分组，不能停用或删除。
        「免费」和「升级价」是给以后充值升级预留的，现在只是记下来。
      </p>
      {error ? <p className="feedbackError">{error}</p> : null}
      {config === null && !error ? <p className="familyEmptyState">正在读取…</p> : null}
      {config ? (
        <div className="adminTierColumns">
          {TIER_SCOPES.map((scope) => {
            const groups = scopeGroups(config, scope, true);
            return (
              <div key={scope} className="adminTierColumn">
                <h2>{TIER_SCOPE_LABELS[scope]}分组</h2>
                <ul className="adminTierGroups">
                  {groups.map((group, index) => (
                    <GroupCard
                      key={`${group.key}:${group.label}:${group.icon}:${group.description}:${group.levelSuffix}`}
                      config={config}
                      group={group}
                      index={index}
                      count={groups.length}
                      usage={usage}
                      act={act}
                    />
                  ))}
                </ul>
                <NewGroupForm scope={scope} act={act} />
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
