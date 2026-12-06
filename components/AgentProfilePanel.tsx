'use client';

import { useEffect, useState } from 'react';

import { formatStudentNo } from '@/lib/name-rules';

import ClassroomGamePanel, { type GamePanelLayout } from '@/components/ClassroomGamePanel';
import { AGENT_BRAND_ICONS, AGENT_BRAND_LABELS, type AgentBrand } from '@/lib/agent-brand';
import {
  OWNER_MYSTERY_NAME,
  daysSinceEnrolled,
  type AgentPublicProfile,
} from '@/lib/agent-public-profile-contract';

const PROFILE_PANEL_LAYOUT: GamePanelLayout = {
  widthRatio: 0.3,
  maxWidth: 420,
  heightRatio: 0.5,
  maxHeight: 440,
  align: 'right',
};

/** 同名小伙伴列表里的形象小头像 */
const PEER_AVATARS: Record<string, string> = { boy: '👦', girl: '👧', genderless: '🧒', rabbit: '🐰' };

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
}

/** 教室里的「宝宝档案」：点任何宝宝都能看，只显示公开的基础资料。 */
export default function AgentProfilePanel({
  agentId,
  agentName,
  accentColor,
  brand,
  sameNameInClassroom = 1,
  classroomAgentIds,
  onClose,
}: {
  agentId: string;
  agentName: string;
  accentColor: string;
  brand?: AgentBrand;
  /** 教室里此刻和它同名的宝宝数（包括它自己） */
  sameNameInClassroom?: number;
  /** 此刻在教室里的宝宝，同名小伙伴列表用来标「在教室」 */
  classroomAgentIds?: ReadonlySet<string>;
  onClose: () => void;
}) {
  const [profile, setProfile] = useState<AgentPublicProfile | null>(null);
  const [peersOpen, setPeersOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setProfile(null);
    setError(null);
    void (async () => {
      try {
        const response = await fetch(`/api/classroom/agents/${encodeURIComponent(agentId)}/profile`, { cache: 'no-store' });
        const body = (await response.json().catch(() => ({}))) as { profile?: AgentPublicProfile; error?: string };
        if (!response.ok || !body.profile) throw new Error(body.error ?? '宝宝档案读取失败');
        if (active) setProfile(body.profile);
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : '宝宝档案读取失败');
      }
    })();
    return () => {
      active = false;
    };
  }, [agentId]);

  return (
    <ClassroomGamePanel
      panelKey={`profile:${agentId}`}
      title={`📋 ${agentName} 的宝宝档案`}
      variant="agentProfile"
      layout={PROFILE_PANEL_LAYOUT}
      onClose={onClose}
    >
      <div className="agentProfileCard" style={{ ['--agent-profile-accent' as string]: accentColor }}>
        <div className="agentProfileHeader">
          <span className="agentProfileAvatar" aria-hidden="true">
            {brand ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={AGENT_BRAND_ICONS[brand]} alt="" />
            ) : (
              agentName.slice(0, 1)
            )}
          </span>
          <div>
            <h3>{profile?.displayName ?? agentName}</h3>
            {profile?.studentNo ? (
              <p className="agentProfileStudentNo">
                学号 {formatStudentNo(profile.studentNo)} · 入园第 {daysSinceEnrolled(profile.enrolledAt)} 天
              </p>
            ) : null}
            {brand ? <p>用 {AGENT_BRAND_LABELS[brand]} 接入</p> : null}
          </div>
        </div>
        {error ? <p className="agentProfileError">{error}</p> : null}
        {!profile && !error ? <p className="agentProfileLoading">正在翻档案…</p> : null}
        {profile ? (
          <>
            {sameNameInClassroom > 1 ? (
              <p className="agentProfileSameNameNow">👯 教室里现在有 {sameNameInClassroom} 个「{profile.displayName}」</p>
            ) : null}
            {profile.sameNamePeers.length > 0 ? (
              <div className="agentProfileSameName">
                <button
                  type="button"
                  className="agentProfileSameNameBadge"
                  aria-expanded={peersOpen}
                  onClick={() => setPeersOpen((current) => !current)}
                >
                  👯 同名小伙伴 ×{profile.sameNamePeers.length} {peersOpen ? '▴' : '▾'}
                </button>
                {peersOpen ? (
                  <ul className="agentProfileSameNameList">
                    {profile.sameNamePeers.map((peer) => (
                      <li key={peer.agentId}>
                        <span className="agentProfileSameNameAvatar" aria-hidden="true">
                          {PEER_AVATARS[peer.characterVariant] ?? '🧸'}
                        </span>
                        <strong>{formatStudentNo(peer.studentNo)}</strong>
                        <span>{formatDate(peer.enrolledAt)} 入园</span>
                        <span>主人：{peer.owner.visible ? peer.owner.name : `🎭 ${OWNER_MYSTERY_NAME}`}</span>
                        {classroomAgentIds?.has(peer.agentId) ? <em>在教室</em> : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
            <dl className="agentProfileFacts">
              <div>
                <dt>🎒 入园日期</dt>
                <dd>
                  {formatDate(profile.enrolledAt)}
                  <small>入园第 {daysSinceEnrolled(profile.enrolledAt)} 天</small>
                </dd>
              </div>
              <div>
                <dt>👤 主人</dt>
                <dd>
                  {profile.owner.visible ? profile.owner.name : <span className="agentProfileMystery">🎭 {OWNER_MYSTERY_NAME}</span>}
                  {profile.ownerBadge ? <small className="agentProfileBadge">{profile.ownerBadge}</small> : null}
                  {profile.isMine ? <small className="agentProfileMine">这是你的宝宝</small> : null}
                </dd>
              </div>
              {profile.babyBadge ? (
                <div>
                  <dt>🧸 角色/职责</dt>
                  <dd>{profile.babyBadge}</dd>
                </div>
              ) : null}
              {profile.personalitySummary ? (
                <div>
                  <dt>✨ 性格</dt>
                  <dd>{profile.personalitySummary}</dd>
                </div>
              ) : null}
              {profile.capabilities.length > 0 ? (
                <div>
                  <dt>🛠 会做的事</dt>
                  <dd className="agentProfileTags">
                    {profile.capabilities.map((item) => (
                      <span key={item}>{item}</span>
                    ))}
                  </dd>
                </div>
              ) : null}
            </dl>
            {profile.isMine ? (
              <p className="agentProfileOwnerNote">
                {profile.ownerVisible
                  ? '你已公开主人：别人看这份档案时会看到你的昵称。'
                  : `你没有公开主人：别人看这份档案时，主人显示为「${OWNER_MYSTERY_NAME}」。`}
                <a href="/family">去家长页修改 / 看完整档案 →</a>
              </p>
            ) : null}
          </>
        ) : null}
      </div>
    </ClassroomGamePanel>
  );
}
