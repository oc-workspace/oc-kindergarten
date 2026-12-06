import {
  AGENT_MOMENT_SCHEMA_VERSION,
  type AgentMomentStatus,
  type AgentMomentTemplate,
  type AgentMomentVisibility,
  type AgentShareProfileVisibility,
} from './agent-moment-contract';

export interface OwnerAgentShareSettings {
  schemaVersion: typeof AGENT_MOMENT_SCHEMA_VERSION;
  enrollmentId: string;
  profileVisibility: AgentShareProfileVisibility;
  allowReplyExcerpt: boolean;
}

export interface OwnerAgentMomentItem {
  position: 1 | 2;
  kind: string;
  title: string;
  detail: string;
  occurredAt: string;
  sourceCursor: string | null;
}

export interface OwnerAgentMoment {
  schemaVersion: typeof AGENT_MOMENT_SCHEMA_VERSION;
  id: string;
  enrollmentId: string;
  agent: {
    displayName: string;
    characterVariant: string;
    appearancePreset: string;
    color?: string;
  };
  title: string;
  ownerCaption?: string;
  template: AgentMomentTemplate;
  visibility: AgentMomentVisibility;
  status: AgentMomentStatus;
  shareSlug?: string;
  publishedAt?: string;
  revokedAt?: string;
  createdAt: string;
  updatedAt: string;
  items: OwnerAgentMomentItem[];
  /** activity = 从动态里挑的；lesson = 课程作业分享（没有动态条目，不能编辑，只能下架）。 */
  source: 'activity' | 'lesson';
  lesson?: {
    courseSlug: string | null;
    courseTitle: string;
    workUrl?: string;
    /** 生成时的分享文案，主人可以再复制一次。 */
    shareText?: string;
  };
}

export interface OwnerAgentMomentPage {
  items: OwnerAgentMoment[];
  nextCursor: string | null;
}

