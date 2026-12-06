'use client';

import { useCallback, useEffect, useState } from 'react';

import { notifyError, notifySuccess } from '@/components/ActionToast';
import {
  MEMBER_GROUPS,
  MEMBER_GROUP_DESCRIPTIONS,
  MEMBER_GROUP_ICONS,
  MEMBER_GROUP_LABELS,
  MEMBER_LEVEL_NAMES,
  type MemberGroup,
  type MemberView,
} from '@/lib/member-level-contract';

interface AdminMember extends MemberView {
  id: string;
  displayName: string;
  email: string | null;
  agentCount: number;
  createdAt: string;
}

interface CharacterSetting {
  variant: string;
  label: string;
  allowedGroups: MemberGroup[];
  minStudentLevel: number;
  lockLabel: string;
  activeAgents: number;
}

async function sendJson(url: string, method: string, body: unknown) {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok) throw new Error(result.error ?? '保存失败');
  return result;
}

function MemberRow({ member, onSaved }: { member: AdminMember; onSaved: () => void }) {
  const [group, setGroup] = useState<MemberGroup>(member.group);
  const [level, setLevel] = useState(member.level);
  const [saving, setSaving] = useState(false);
  const dirty = group !== member.group || level !== member.level;
  const levels = MEMBER_LEVEL_NAMES[group];

  const save = async () => {
    if (group === 'principal' && member.group !== 'principal' && !window.confirm(`把「${member.displayName}」设为园长？园长能用所有形象。`)) return;
    setSaving(true);
    try {
      await sendJson(`/api/admin/users/${member.id}`, 'PATCH', { group, level });
      notifySuccess(`已把「${member.displayName}」设为 ${MEMBER_GROUP_LABELS[group]} · ${levels[level - 1] ?? ''}`);
      onSaved();
    } catch (error) {
      notifyError(error, '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <tr className={`is-${member.group}`}>
      <td>
        <strong>{member.displayName}</strong>
        {member.email ? <small>{member.email}</small> : null}
      </td>
      <td>
        <span className={`memberBadge is-${member.group}`}>{member.badge}</span>
      </td>
      <td>{member.agentCount}</td>
      <td>{new Date(member.createdAt).toLocaleDateString('zh-CN')}</td>
      <td className="adminMemberControls">
        <select
          value={group}
          aria-label="用户组"
          onChange={(event) => {
            setGroup(event.target.value as MemberGroup);
            setLevel(1);
          }}
        >
          {MEMBER_GROUPS.map((option) => (
            <option key={option} value={option}>
              {MEMBER_GROUP_ICONS[option]} {MEMBER_GROUP_LABELS[option]}
            </option>
          ))}
        </select>
        <select value={level} aria-label="等级" disabled={levels.length <= 1} onChange={(event) => setLevel(Number(event.target.value))}>
          {levels.map((name, index) => (
            <option key={name} value={index + 1}>
              {index + 1}. {name}
            </option>
          ))}
        </select>
        <button type="button" className="parentPrimaryAction" disabled={!dirty || saving} onClick={() => void save()}>
          保存
        </button>
      </td>
    </tr>
  );
}

function CharacterRow({ item, onSaved }: { item: CharacterSetting; onSaved: () => void }) {
  const [groups, setGroups] = useState<MemberGroup[]>(item.allowedGroups);
  const [minLevel, setMinLevel] = useState(item.minStudentLevel);
  const [saving, setSaving] = useState(false);
  const dirty =
    minLevel !== item.minStudentLevel ||
    groups.length !== item.allowedGroups.length ||
    groups.some((group) => !item.allowedGroups.includes(group));

  const toggle = (group: MemberGroup) =>
    setGroups((current) => (current.includes(group) ? current.filter((value) => value !== group) : [...current, group]));

  const save = async () => {
    setSaving(true);
    try {
      const result = await sendJson('/api/admin/character-access', 'PUT', {
        variant: item.variant,
        allowedGroups: groups,
        minStudentLevel: minLevel,
      });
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
          <input type="checkbox" checked disabled /> 🏫 园长（总是能用）
        </label>
        {(['teacher', 'student'] as const).map((group) => (
          <label key={group}>
            <input type="checkbox" checked={groups.includes(group)} onChange={() => toggle(group)} />
            {MEMBER_GROUP_ICONS[group]} {MEMBER_GROUP_LABELS[group]}
          </label>
        ))}
        {groups.includes('student') ? (
          <label>
            学员最低
            <select value={minLevel} onChange={(event) => setMinLevel(Number(event.target.value))}>
              {MEMBER_LEVEL_NAMES.student.map((name, index) => (
                <option key={name} value={index + 1}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <button type="button" className="parentPrimaryAction" disabled={!dirty || saving} onClick={() => void save()}>
          保存
        </button>
      </div>
    </li>
  );
}

export default function AdminMemberBoard() {
  const [query, setQuery] = useState('');
  const [members, setMembers] = useState<AdminMember[] | null>(null);
  const [characters, setCharacters] = useState<CharacterSetting[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadMembers = useCallback(async (keyword: string) => {
    try {
      const response = await fetch(`/api/admin/users${keyword ? `?q=${encodeURIComponent(keyword)}` : ''}`, { cache: 'no-store' });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.ok) throw new Error(body.error ?? '用户列表读取失败');
      setMembers(body.members as AdminMember[]);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : '用户列表读取失败');
    }
  }, []);

  const loadCharacters = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/character-access', { cache: 'no-store' });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.ok) throw new Error(body.error ?? '形象设置读取失败');
      setCharacters(body.characters as CharacterSetting[]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : '形象设置读取失败');
    }
  }, []);

  useEffect(() => {
    void loadMembers('');
    void loadCharacters();
  }, [loadMembers, loadCharacters]);

  return (
    <>
      <section className="familySection adminMemberBoard" aria-labelledby="admin-member-title">
        <div className="familySectionHeading">
          <div>
            <p className="eyebrow">Principal</p>
            <h1 id="admin-member-title">用户管理</h1>
          </div>
        </div>
        <ul className="adminMemberLegend">
          {MEMBER_GROUPS.map((group) => (
            <li key={group}>
              <strong>
                {MEMBER_GROUP_ICONS[group]} {MEMBER_GROUP_LABELS[group]}
              </strong>
              ：{MEMBER_GROUP_DESCRIPTIONS[group]}。等级：{MEMBER_LEVEL_NAMES[group].join(' → ')}
            </li>
          ))}
        </ul>
        <p className="agentHelpTip">
          现在用户组只决定徽章和能用哪些宝宝形象，还不会给后台权限（后台仍用管理员口令登录）。新用户默认是「学员 · 托班」。
        </p>
        <form
          className="adminMemberSearch"
          onSubmit={(event) => {
            event.preventDefault();
            void loadMembers(query);
          }}
        >
          <input value={query} placeholder="按昵称或邮箱搜索" onChange={(event) => setQuery(event.target.value)} />
          <button type="submit" className="parentSecondaryAction">搜索</button>
        </form>
        {error ? <p className="feedbackError">{error}</p> : null}
        {members === null && !error ? <p className="familyEmptyState">正在读取用户…</p> : null}
        {members && members.length === 0 ? <p className="familyEmptyState">没有找到用户。</p> : null}
        {members && members.length > 0 ? (
          <div className="adminMemberTableWrap">
            <table className="adminMemberTable">
              <thead>
                <tr>
                  <th>用户</th>
                  <th>现在的身份</th>
                  <th>宝宝</th>
                  <th>注册</th>
                  <th>改成</th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <MemberRow key={`${member.id}:${member.group}:${member.level}`} member={member} onSaved={() => void loadMembers(query)} />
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
          男孩、女孩、无性别三个形象所有人都能用。下面这些形象可以指定开放给哪些用户组，学员还可以要求最低等级。
          以后新增的形象没设置之前只有园长能用。已经在用的宝宝不受影响，只是换形象时会检查。
        </p>
        {characters === null && !error ? <p className="familyEmptyState">正在读取…</p> : null}
        <ul className="adminCharacterList">
          {(characters ?? []).map((item) => (
            <CharacterRow key={`${item.variant}:${item.allowedGroups.join(',')}:${item.minStudentLevel}`} item={item} onSaved={() => void loadCharacters()} />
          ))}
        </ul>
      </section>
    </>
  );
}
