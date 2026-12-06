'use client';

import { formatStudentNo } from '@/lib/name-rules';
import { useCallback, useEffect, useState } from 'react';

import { notifyError, notifySuccess } from '@/components/ActionToast';
import { TierAssignControl, getJson, groupClass, sendJson } from '@/components/AdminTierShared';
import {
  groupLevels,
  scopeGroups,
  type CharacterAccessRule,
  type TierConfig,
  type TierView,
} from '@/lib/member-level-contract';

interface AdminBaby {
  agentId: string;
  studentNo: number;
  displayName: string;
  characterVariant: string;
  owner: { id: string; displayName: string; email: string | null } | null;
  enrolledAt: string;
  tier: TierView | null;
}

interface CharacterSetting {
  variant: string;
  label: string;
  rules: CharacterAccessRule[];
  lockLabel: string;
  activeAgents: number;
}

function CharacterRow({ item, config, onSaved }: { item: CharacterSetting; config: TierConfig; onSaved: () => void }) {
  const [rules, setRules] = useState<CharacterAccessRule[]>(item.rules);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(rules) !== JSON.stringify(item.rules);
  const groups = scopeGroups(config, 'baby');

  const toggle = (groupKey: string) =>
    setRules((current) => {
      if (current.some((rule) => rule.groupKey === groupKey)) return current.filter((rule) => rule.groupKey !== groupKey);
      const first = groupLevels(config, groupKey)[0];
      return first ? [...current, { groupKey, minLevelId: first.id }] : current;
    });

  const save = async () => {
    setSaving(true);
    try {
      const result = await sendJson('/api/admin/character-access', 'PUT', { variant: item.variant, rules });
      notifySuccess(`「${item.label}」现在${result.lockLabel ?? ''}`);
      onSaved();
    } catch (error) {
      notifyError(error, '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <li className="adminCharacterRow">
      <div>
        <strong>{item.label}</strong> <code>{item.variant}</code>
        <small>
          现在：{item.lockLabel} · {item.activeAgents} 只在园宝宝在用
        </small>
      </div>
      <div className="adminCharacterControls">
        <label>
          <input type="checkbox" checked disabled /> 🏫 主人是园长的宝宝（总是能用）
        </label>
        {groups.map((group) => {
          const rule = rules.find((item) => item.groupKey === group.key);
          const levels = groupLevels(config, group.key);
          return (
            <span key={group.key} className="adminCharacterGroup">
              <label>
                <input type="checkbox" checked={Boolean(rule)} onChange={() => toggle(group.key)} />
                {group.icon} {group.label}
              </label>
              {rule && levels.length > 1 ? (
                <label>
                  最低
                  <select
                    value={rule.minLevelId}
                    onChange={(event) =>
                      setRules((current) =>
                        current.map((item) => (item.groupKey === group.key ? { ...item, minLevelId: event.target.value } : item)),
                      )
                    }
                  >
                    {levels.map((level) => (
                      <option key={level.id} value={level.id}>
                        {level.label}
                        {group.levelSuffix ?? ''}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </span>
          );
        })}
        <button type="button" className="parentPrimaryAction" disabled={!dirty || saving} onClick={() => void save()}>
          保存
        </button>
      </div>
    </li>
  );
}

/** 后台「宝宝管理」：给宝宝设分组（角色/职责：上学、小助教）和等级，以及宝宝形象开放设置 */
export default function AdminBabyBoard() {
  const [query, setQuery] = useState('');
  const [babies, setBabies] = useState<AdminBaby[] | null>(null);
  const [config, setConfig] = useState<TierConfig | null>(null);
  const [characters, setCharacters] = useState<CharacterSetting[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadBabies = useCallback(async (keyword: string) => {
    try {
      const body = await getJson(`/api/admin/babies${keyword ? `?q=${encodeURIComponent(keyword)}` : ''}`, '宝宝列表读取失败');
      setBabies(body.babies as AdminBaby[]);
      setConfig(body.config as TierConfig);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : '宝宝列表读取失败');
    }
  }, []);

  const loadCharacters = useCallback(async () => {
    try {
      const body = await getJson('/api/admin/character-access', '形象设置读取失败');
      setCharacters(body.characters as CharacterSetting[]);
      setConfig(body.config as TierConfig);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : '形象设置读取失败');
    }
  }, []);

  useEffect(() => {
    void loadBabies('');
    void loadCharacters();
  }, [loadBabies, loadCharacters]);

  return (
    <>
      <section className="familySection adminMemberBoard" aria-labelledby="admin-baby-title">
          <div className="familySectionHeading">
          <div>
            <p className="eyebrow">Babies</p>
            <h1 id="admin-baby-title">宝宝管理</h1>
          </div>
        </div>
        {config ? (
          <ul className="adminMemberLegend">
            {scopeGroups(config, 'baby').map((group) => (
              <li key={group.key}>
                <strong>
                  {group.icon} {group.label}
                </strong>
                {group.description ? `：${group.description}` : ''}。等级：
                {groupLevels(config, group.key).map((level) => `${level.label}${group.levelSuffix ?? ''}`).join(' → ')}
                {group.isDefault ? '（新宝宝默认，教室名牌旁不显示徽章）' : '（教室名牌旁显示徽章）'}
              </li>
            ))}
          </ul>
        ) : null}
        <p className="agentHelpTip">
          这里改的是宝宝的「角色/职责」，家长在入园页和家长页的下拉框里能看到。家长现在不能自己改；以后在
          <a href="/admin/tiers">等级设置</a>里打开某个分组的「家长可以自己选」，家长就能在下拉框里选它。
        </p>
        <form
          className="adminMemberSearch"
          onSubmit={(event) => {
            event.preventDefault();
            void loadBabies(query);
          }}
        >
          <input value={query} placeholder="按宝宝名、学号、agentId、家长昵称或邮箱搜索" onChange={(event) => setQuery(event.target.value)} />
          <button type="submit" className="parentSecondaryAction">搜索</button>
        </form>
        {error ? <p className="feedbackError">{error}</p> : null}
        {babies === null && !error ? <p className="familyEmptyState">正在读取宝宝…</p> : null}
        {babies && babies.length === 0 ? <p className="familyEmptyState">没有找到在园宝宝。</p> : null}
        {babies && babies.length > 0 && config ? (
          <div className="adminMemberTableWrap">
            <table className="adminMemberTable">
              <thead>
                <tr>
                  <th>学号</th>
                  <th>宝宝</th>
                  <th>家长</th>
                  <th>分组 / 等级</th>
                  <th>入园时间</th>
                  <th>改成</th>
                </tr>
              </thead>
              <tbody>
                {babies.map((baby) => (
                  <tr key={`${baby.agentId}:${baby.tier?.levelId ?? ''}`} className={groupClass(config, baby.tier?.groupKey)}>
                    <td className="adminStudentNo">{formatStudentNo(baby.studentNo)}</td>
                    <td>
                      <strong>{baby.displayName}</strong>
                      <small>
                        <code>{baby.agentId}</code> · {baby.characterVariant}
                      </small>
                    </td>
                    <td>
                      {baby.owner ? (
                        <>
                          {baby.owner.displayName}
                          {baby.owner.email ? <small>{baby.owner.email}</small> : null}
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      <span className={`memberBadge ${groupClass(config, baby.tier?.groupKey)}`}>{baby.tier?.badge ?? '—'}</span>
                    </td>
                    <td>{new Date(baby.enrolledAt).toLocaleDateString('zh-CN')}</td>
                    <td className="adminMemberControls">
                      {baby.tier ? (
                        <TierAssignControl
                          config={config}
                          scope="baby"
                          current={baby.tier}
                          saveUrl={`/api/admin/babies/${encodeURIComponent(baby.agentId)}`}
                          onSaved={(badge) => {
                            notifySuccess(`已把「${baby.displayName}」设为 ${badge}`);
                            void loadBabies(query);
                          }}
                        />
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <section className="familySection adminMemberBoard" aria-labelledby="admin-character-title">
        <div className="familySectionHeading">
          <div>
            <p className="eyebrow">Characters</p>
            <h2 id="admin-character-title">宝宝形象开放设置</h2>
          </div>
        </div>
        <p className="agentHelpTip">
          形象是宝宝的，所以按宝宝的分组和等级开放。男孩、女孩、无性别三个形象所有宝宝都能用；主人是园长的宝宝什么形象都能用。
          下面这些形象可以开放给某些宝宝分组，并要求最低等级。以后新增的形象没设置之前只给主人是园长的宝宝。已经在用的宝宝不受影响，只是换形象时会检查。
        </p>
        {characters === null && !error ? <p className="familyEmptyState">正在读取…</p> : null}
        <ul className="adminCharacterList">
          {config
            ? (characters ?? []).map((item) => (
                <CharacterRow key={`${item.variant}:${JSON.stringify(item.rules)}`} item={item} config={config} onSaved={() => void loadCharacters()} />
              ))
            : null}
        </ul>
      </section>
    </>
  );
}
