'use client';

import { useCallback, useEffect, useState } from 'react';

import { notifySuccess } from '@/components/ActionToast';
import { AdminTierNav, TierAssignControl, getJson, groupClass } from '@/components/AdminTierShared';
import {
  PRINCIPAL_GROUP_KEY,
  defaultTierRef,
  groupLevels,
  scopeGroups,
  type TierConfig,
  type TierView,
} from '@/lib/member-level-contract';

interface AdminMember {
  id: string;
  displayName: string;
  email: string | null;
  agentCount: number;
  createdAt: string;
  tier: TierView | null;
}

/** 后台「用户管理」：只管人（园长 / 老师 / 家长），宝宝在「宝宝管理」里改 */
export default function AdminMemberBoard() {
  const [query, setQuery] = useState('');
  const [members, setMembers] = useState<AdminMember[] | null>(null);
  const [config, setConfig] = useState<TierConfig | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (keyword: string) => {
    try {
      const body = await getJson(`/api/admin/users${keyword ? `?q=${encodeURIComponent(keyword)}` : ''}`, '用户列表读取失败');
      setMembers(body.members as AdminMember[]);
      setConfig(body.config as TierConfig);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : '用户列表读取失败');
    }
  }, []);

  useEffect(() => {
    void load('');
  }, [load]);

  const defaultRef = config ? defaultTierRef(config, 'user') : null;

  return (
    <section className="familySection adminMemberBoard" aria-labelledby="admin-member-title">
      <AdminTierNav current="/admin/users" />
      <div className="familySectionHeading">
        <div>
          <p className="eyebrow">Principal</p>
          <h1 id="admin-member-title">用户管理</h1>
        </div>
      </div>
      {config ? (
        <ul className="adminMemberLegend">
          {scopeGroups(config, 'user').map((group) => (
            <li key={group.key}>
              <strong>
                {group.icon} {group.label}
              </strong>
              {group.description ? `：${group.description}` : ''}。等级：
              {groupLevels(config, group.key).map((level) => level.label).join(' → ')}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="agentHelpTip">
        这里只管人；宝宝的「角色/职责」（上学、小助教）在<a href="/admin/babies">宝宝管理</a>里改，分组和等级的名字、数量在
        <a href="/admin/tiers">等级设置</a>里改。现在分组只决定徽章和宝宝能用哪些形象，还不会给后台权限（后台仍用管理员口令登录）。
        {defaultRef && config ? ` 新用户默认是「${scopeGroups(config, 'user').find((group) => group.key === defaultRef.groupKey)?.label ?? ''}」。` : ''}
      </p>
      <form
        className="adminMemberSearch"
        onSubmit={(event) => {
          event.preventDefault();
          void load(query);
        }}
      >
        <input value={query} placeholder="按昵称或邮箱搜索" onChange={(event) => setQuery(event.target.value)} />
        <button type="submit" className="parentSecondaryAction">搜索</button>
      </form>
      {error ? <p className="feedbackError">{error}</p> : null}
      {members === null && !error ? <p className="familyEmptyState">正在读取用户…</p> : null}
      {members && members.length === 0 ? <p className="familyEmptyState">没有找到用户。</p> : null}
      {members && members.length > 0 && config ? (
        <div className="adminMemberTableWrap">
          <table className="adminMemberTable">
            <thead>
              <tr>
                <th>用户</th>
                <th>角色 / 等级 / 职责</th>
                <th>宝宝数</th>
                <th>注册时间</th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <tr key={`${member.id}:${member.tier?.levelId ?? ''}`} className={groupClass(config, member.tier?.groupKey)}>
                  <td>
                    <strong>{member.displayName}</strong>
                    {member.email ? <small>{member.email}</small> : null}
                  </td>
                  <td className="adminMemberControls">
                    <span className={`memberBadge ${groupClass(config, member.tier?.groupKey)}`}>{member.tier?.badge ?? '—'}</span>
                    {member.tier ? (
                      <TierAssignControl
                        config={config}
                        scope="user"
                        current={member.tier}
                        saveUrl={`/api/admin/users/${member.id}`}
                        confirmText={(next) =>
                          next.groupKey === PRINCIPAL_GROUP_KEY && member.tier?.groupKey !== PRINCIPAL_GROUP_KEY
                            ? `把「${member.displayName}」设为园长？园长的宝宝能用所有形象。`
                            : null
                        }
                        onSaved={(badge) => {
                          notifySuccess(`已把「${member.displayName}」设为 ${badge}`);
                          void load(query);
                        }}
                      />
                    ) : null}
                  </td>
                  <td>{member.agentCount}</td>
                  <td>{new Date(member.createdAt).toLocaleDateString('zh-CN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
