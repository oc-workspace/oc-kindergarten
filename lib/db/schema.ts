import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgSequence,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const agentProfileRevisionSequence = pgSequence(
  'agent_profile_revision_seq',
  { startWith: 1 },
);

export const parentUsers = pgTable(
  'parent_users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    oidcIssuer: text('oidc_issuer').notNull(),
    oidcSubject: text('oidc_subject').notNull(),
    email: text('email'),
    displayName: text('display_name').notNull(),
    avatarUrl: text('avatar_url'),
    timezone: text('timezone'),
    language: text('language'),
    // 用户组：园长（总管理员）/ 老师（管理员）/ 学员（普通用户）；等级见 lib/member-level-contract.ts
    memberGroup: text('member_group').notNull().default('student'),
    memberLevel: integer('member_level').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('parent_users_oidc_identity_uq').on(
      table.oidcIssuer,
      table.oidcSubject,
    ),
    index('parent_users_member_group_idx').on(table.memberGroup),
    check(
      'parent_users_member_group_check',
      sql`${table.memberGroup} in ('principal', 'teacher', 'student')`,
    ),
    check('parent_users_member_level_check', sql`${table.memberLevel} between 1 and 9`),
  ],
);

export const betaParticipants = pgTable(
  'beta_participants',
  {
    parentUserId: uuid('parent_user_id')
      .primaryKey()
      .references(() => parentUsers.id, { onDelete: 'cascade' }),
    cohort: text('cohort').notNull(),
    migrationEligible: boolean('migration_eligible').notNull().default(false),
    // profile：只迁移主人基础资料；agents：连同宝宝和成长资料一起迁移（需按 2026-12-05-v2 告知同意）
    migrationScope: text('migration_scope').notNull().default('profile'),
    noticeVersion: text('notice_version').notNull(),
    acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('beta_participants_cohort_eligible_idx').on(
      table.cohort,
      table.migrationEligible,
    ),
    check('beta_participants_cohort_length', sql`char_length(${table.cohort}) BETWEEN 3 AND 64`),
    check(
      'beta_participants_notice_version_length',
      sql`char_length(${table.noticeVersion}) BETWEEN 3 AND 64`,
    ),
    check(
      'beta_participants_migration_scope_check',
      sql`${table.migrationScope} IN ('profile', 'agents')`,
    ),
    check(
      'beta_participants_ack_required_when_eligible',
      sql`NOT ${table.migrationEligible} OR ${table.acknowledgedAt} IS NOT NULL`,
    ),
  ],
);

export const agentEnrollments = pgTable(
  'agent_enrollments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    parentUserId: uuid('parent_user_id')
      .notNull()
      .references(() => parentUsers.id),
    status: text('status').notNull(),
    draftProfile: jsonb('draft_profile'),
    provider: text('provider'),
    runtimeInstanceId: text('runtime_instance_id'),
    nativeAgentId: text('native_agent_id'),
    pairingCodeHash: text('pairing_code_hash'),
    pairingExpiresAt: timestamp('pairing_expires_at', { withTimezone: true }),
    pairedAt: timestamp('paired_at', { withTimezone: true }),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    // 主人是否允许别人在教室宝宝档案里看到主人昵称；默认不允许（显示「神秘人」）
    ownerVisible: boolean('owner_visible').notNull().default(false),
    // 主人在入园页选的 AI 应用（workbuddy / qwenwork / deepseek / codex / other），决定名牌 logo
    clientApp: text('client_app'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('agent_enrollments_parent_idx').on(table.parentUserId),
    index('agent_enrollments_runtime_identity_idx').on(
      table.provider,
      table.runtimeInstanceId,
      table.nativeAgentId,
    ),
    uniqueIndex('agent_enrollments_pairing_hash_uq').on(table.pairingCodeHash),
  ],
);

export const agentProfiles = pgTable(
  'agent_profiles',
  {
    agentId: text('agent_id').primaryKey(),
    schemaVersion: integer('schema_version').notNull().default(1),
    enrollmentId: uuid('enrollment_id')
      .unique()
      .references(() => agentEnrollments.id),
    ownerId: uuid('owner_id').references(() => parentUsers.id),
    legacyOwnerId: text('legacy_owner_id'),
    source: text('source').notNull().default('runtime'),
    displayName: text('display_name').notNull(),
    characterVariant: text('character_variant').notNull(),
    appearancePreset: text('appearance_preset').notNull().default('classic'),
    registeredBy: text('registered_by').notNull(),
    role: text('role'),
    personalitySummary: text('personality_summary'),
    capabilities: jsonb('capabilities'),
    color: text('color'),
    revision: bigint('revision', { mode: 'number' })
      .notNull()
      .default(sql`nextval('agent_profile_revision_seq')`),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (table) => [
    index('agent_profiles_owner_idx').on(table.ownerId),
    index('agent_profiles_active_idx').on(table.archivedAt),
    index('agent_profiles_source_idx').on(table.source),
  ],
);

export const providerAgentBindings = pgTable(
  'provider_agent_bindings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    provider: text('provider').notNull(),
    nativeAgentId: text('native_agent_id').notNull(),
    agentId: text('agent_id').references(() => agentProfiles.agentId),
    runtimeInstanceId: text('runtime_instance_id').notNull(),
    adapterVersion: text('adapter_version'),
    // MCP 客户端在 initialize 时自报的名字（如 WorkBuddy），只用来在教室里显示对应 logo
    clientName: text('client_name'),
    discoveryDraft: jsonb('discovery_draft'),
    status: text('status').notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('provider_agent_bindings_runtime_identity_uq').on(
      table.provider,
      table.runtimeInstanceId,
      table.nativeAgentId,
    ),
    index('provider_agent_bindings_agent_idx').on(table.agentId),
  ],
);

export const runtimeCredentials = pgTable(
  'runtime_credentials',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    bindingId: uuid('binding_id')
      .notNull()
      .references(() => providerAgentBindings.id),
    tokenHash: text('token_hash').notNull(),
    status: text('status').notNull().default('active'),
    runtimeInstanceId: text('runtime_instance_id').notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('runtime_credentials_token_hash_uq').on(table.tokenHash),
    index('runtime_credentials_binding_idx').on(table.bindingId),
    index('runtime_credentials_status_idx').on(table.status),
  ],
);

export const agentEventCursors = pgTable(
  'agent_event_cursors',
  {
    source: text('source').notNull(),
    agentId: text('agent_id')
      .notNull()
      .references(() => agentProfiles.agentId),
    lastSequence: bigint('last_sequence', { mode: 'number' }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('agent_event_cursors_source_agent_uq').on(
      table.source,
      table.agentId,
    ),
  ],
);

export const agentLatestStates = pgTable('agent_latest_states', {
  agentId: text('agent_id')
    .primaryKey()
    .references(() => agentProfiles.agentId),
  presenceSource: text('presence_source'),
  presenceLogId: bigint('presence_log_id', { mode: 'number' }),
  presenceSequence: bigint('presence_sequence', { mode: 'number' }),
  presenceEventId: text('presence_event_id').unique(),
  presenceAction: text('presence_action'),
  scenePointId: text('scene_point_id'),
  presenceObservedAt: timestamp('presence_observed_at', { withTimezone: true }),
  presencePayload: jsonb('presence_payload'),
  stateSource: text('state_source'),
  stateLogId: bigint('state_log_id', { mode: 'number' }),
  stateSequence: bigint('state_sequence', { mode: 'number' }),
  stateEventId: text('state_event_id').unique(),
  state: text('state'),
  taskSummary: text('task_summary'),
  stateObservedAt: timestamp('state_observed_at', { withTimezone: true }),
  statePayload: jsonb('state_payload'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const agentEventLog = pgTable(
  'agent_event_log',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedByDefaultAsIdentity(),
    eventId: text('event_id').notNull().unique(),
    agentId: text('agent_id')
      .notNull()
      .references(() => agentProfiles.agentId),
    source: text('source').notNull(),
    sourceSequence: bigint('source_sequence', { mode: 'number' }).notNull(),
    eventType: text('event_type').notNull(),
    payload: jsonb('payload').notNull(),
    observedAt: timestamp('observed_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('agent_event_log_source_sequence_uq').on(
      table.source,
      table.agentId,
      table.sourceSequence,
    ),
    index('agent_event_log_agent_created_idx').on(table.agentId, table.id),
  ],
);

export const agentShareSettings = pgTable(
  'agent_share_settings',
  {
    agentId: text('agent_id')
      .primaryKey()
      .references(() => agentProfiles.agentId, { onDelete: 'cascade' }),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => parentUsers.id, { onDelete: 'cascade' }),
    profileVisibility: text('profile_visibility')
      .notNull()
      .default('private'),
    allowReplyExcerpt: boolean('allow_reply_excerpt').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('agent_share_settings_owner_idx').on(table.ownerId),
    check(
      'agent_share_settings_profile_visibility_check',
      sql`${table.profileVisibility} IN ('private', 'public')`,
    ),
  ],
);

export const agentMoments = pgTable(
  'agent_moments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => parentUsers.id, { onDelete: 'cascade' }),
    agentId: text('agent_id')
      .notNull()
      .references(() => agentProfiles.agentId, { onDelete: 'cascade' }),
    shareSlug: text('share_slug'),
    title: text('title').notNull(),
    ownerCaption: text('owner_caption'),
    template: text('template').notNull(),
    visibility: text('visibility').notNull().default('private'),
    status: text('status').notNull().default('draft'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('agent_moments_share_slug_uq').on(table.shareSlug),
    index('agent_moments_owner_created_idx').on(
      table.ownerId,
      table.createdAt,
      table.id,
    ),
    index('agent_moments_agent_created_idx').on(
      table.agentId,
      table.createdAt,
      table.id,
    ),
    index('agent_moments_public_feed_idx').on(
      table.status,
      table.visibility,
      table.publishedAt,
      table.id,
    ),
    check(
      'agent_moments_title_length_check',
      sql`char_length(${table.title}) BETWEEN 1 AND 80`,
    ),
    check(
      'agent_moments_owner_caption_length_check',
      sql`${table.ownerCaption} IS NULL OR char_length(${table.ownerCaption}) <= 280`,
    ),
    check(
      'agent_moments_template_check',
      sql`${table.template} IN ('daily', 'quote', 'progress', 'achievement', 'recovery')`,
    ),
    check(
      'agent_moments_visibility_check',
      sql`${table.visibility} IN ('private', 'unlisted', 'public')`,
    ),
    check(
      'agent_moments_status_check',
      sql`${table.status} IN ('draft', 'published', 'revoked')`,
    ),
    check(
      'agent_moments_share_slug_length_check',
      sql`${table.shareSlug} IS NULL OR char_length(${table.shareSlug}) = 32`,
    ),
    check(
      'agent_moments_published_fields_check',
      sql`${table.status} <> 'published' OR (${table.shareSlug} IS NOT NULL AND ${table.publishedAt} IS NOT NULL AND ${table.visibility} IN ('unlisted', 'public'))`,
    ),
    check(
      'agent_moments_revoked_fields_check',
      sql`${table.status} <> 'revoked' OR ${table.revokedAt} IS NOT NULL`,
    ),
  ],
);

export const agentMomentItems = pgTable(
  'agent_moment_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    momentId: uuid('moment_id')
      .notNull()
      .references(() => agentMoments.id, { onDelete: 'cascade' }),
    sourceEventLogId: bigint('source_event_log_id', { mode: 'number' }).references(
      () => agentEventLog.id,
      { onDelete: 'set null' },
    ),
    position: integer('position').notNull(),
    kind: text('kind').notNull(),
    titleSnapshot: text('title_snapshot').notNull(),
    detailSnapshot: text('detail_snapshot').notNull(),
    occurredAtSnapshot: timestamp('occurred_at_snapshot', {
      withTimezone: true,
    }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('agent_moment_items_position_uq').on(
      table.momentId,
      table.position,
    ),
    uniqueIndex('agent_moment_items_source_event_uq').on(
      table.momentId,
      table.sourceEventLogId,
    ),
    index('agent_moment_items_moment_idx').on(table.momentId),
    check(
      'agent_moment_items_position_check',
      sql`${table.position} IN (1, 2)`,
    ),
    check(
      'agent_moment_items_kind_check',
      sql`${table.kind} IN ('task', 'command', 'completion', 'error', 'reply')`,
    ),
    check(
      'agent_moment_items_title_length_check',
      sql`char_length(${table.titleSnapshot}) BETWEEN 1 AND 80`,
    ),
    check(
      'agent_moment_items_detail_length_check',
      sql`char_length(${table.detailSnapshot}) BETWEEN 1 AND 280`,
    ),
  ],
);

export const agentActionCommands = pgTable(
  'agent_action_commands',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    requestId: text('request_id').notNull().unique(),
    agentId: text('agent_id')
      .notNull()
      .references(() => agentProfiles.agentId),
    actorType: text('actor_type').notNull(),
    actorParentUserId: uuid('actor_parent_user_id').references(
      () => parentUsers.id,
    ),
    action: text('action').notNull(),
    status: text('status').notNull().default('accepted'),
    eventId: text('event_id').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('agent_action_commands_agent_created_idx').on(
      table.agentId,
      table.createdAt,
    ),
    index('agent_action_commands_parent_idx').on(table.actorParentUserId),
  ],
);

export const eventOutbox = pgTable(
  'event_outbox',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedByDefaultAsIdentity(),
    topic: text('topic').notNull(),
    aggregateId: text('aggregate_id').notNull(),
    payload: jsonb('payload').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    attemptCount: integer('attempt_count').notNull().default(0),
    lastErrorCode: text('last_error_code'),
  },
  (table) => [
    index('event_outbox_pending_idx').on(table.publishedAt, table.id),
    index('event_outbox_topic_idx').on(table.topic, table.id),
  ],
);

// 家长「告诉老师」反馈。问题类型可由管理员增减；反馈保存类型名快照，改名/停用不影响历史记录。
export const feedbackCategories = pgTable(
  'feedback_categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    label: text('label').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('feedback_categories_order_idx').on(table.enabled, table.sortOrder),
  ],
);

export const parentFeedback = pgTable(
  'parent_feedback',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    parentUserId: uuid('parent_user_id')
      .notNull()
      .references(() => parentUsers.id),
    categoryId: uuid('category_id').references(() => feedbackCategories.id, {
      onDelete: 'set null',
    }),
    categoryLabel: text('category_label').notNull(),
    // 不设外键：宝宝被彻底删除后，相关反馈仍需保留。
    agentId: text('agent_id'),
    agentName: text('agent_name'),
    message: text('message').notNull(),
    context: jsonb('context').notNull().default({}),
    screenshots: jsonb('screenshots').notNull().default([]),
    status: text('status').notNull().default('open'),
    teacherReply: text('teacher_reply'),
    internalNote: text('internal_note'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    repliedAt: timestamp('replied_at', { withTimezone: true }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (table) => [
    index('parent_feedback_status_created_idx').on(table.status, table.createdAt),
    index('parent_feedback_parent_created_idx').on(
      table.parentUserId,
      table.createdAt,
    ),
    check(
      'parent_feedback_status_check',
      sql`${table.status} in ('open', 'in_progress', 'resolved')`,
    ),
  ],
);

// 全站共享的教室设置（目前只有节日皮肤）。所有访客读取同一份，只有管理员能修改。
export const classroomSettings = pgTable('classroom_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// ---- 第一阶段：课程与 Skill ----
// 课程和 Skill 先由仓库 content/ 导入（source = 'repo'），以后可由后台编辑器创建（source = 'editor'）。
// 状态、作者、审核人等字段为编辑与审核流程预留；导入脚本只更新 source = 'repo' 的记录。

export const courses = pgTable(
  'courses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull().unique(),
    source: text('source').notNull().default('repo'),
    status: text('status').notNull().default('draft'),
    area: text('area').notNull().default('beginner'),
    kind: text('kind').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    currentVersionId: uuid('current_version_id'),
    createdBy: uuid('created_by').references(() => parentUsers.id),
    updatedBy: uuid('updated_by').references(() => parentUsers.id),
    reviewedBy: uuid('reviewed_by').references(() => parentUsers.id),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('courses_status_order_idx').on(table.status, table.sortOrder),
    check('courses_source_check', sql`${table.source} in ('repo', 'editor')`),
    check(
      'courses_status_check',
      sql`${table.status} in ('draft', 'in_review', 'published', 'archived')`,
    ),
    check('courses_area_check', sql`${table.area} in ('beginner', 'advanced', 'expert')`),
    check('courses_kind_check', sql`${table.kind} in ('foundation', 'capability')`),
  ],
);

// 课程的每个版本都单独保存且不再修改，学习记录指向当时学的版本。
export const courseVersions = pgTable(
  'course_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id),
    version: integer('version').notNull(),
    schemaVersion: integer('schema_version').notNull().default(1),
    title: text('title').notNull(),
    summary: text('summary').notNull(),
    tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
    suitableAgents: text('suitable_agents').array().notNull().default(sql`'{}'::text[]`),
    estimatedMinutes: integer('estimated_minutes'),
    ownerView: text('owner_view').notNull(),
    agentView: text('agent_view').notNull(),
    checkpoints: text('checkpoints').array().notNull().default(sql`'{}'::text[]`),
    contentHash: text('content_hash').notNull(),
    changeNote: text('change_note'),
    createdBy: uuid('created_by').references(() => parentUsers.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('course_versions_course_version_uq').on(table.courseId, table.version),
  ],
);

export const skills = pgTable(
  'skills',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull().unique(),
    source: text('source').notNull().default('repo'),
    status: text('status').notNull().default('draft'),
    origin: text('origin').notNull(),
    name: text('name').notNull(),
    summary: text('summary').notNull(),
    description: text('description').notNull().default(''),
    tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
    suitableAgents: text('suitable_agents').array().notNull().default(sql`'{}'::text[]`),
    sourceUrl: text('source_url').notNull(),
    sourceCommit: text('source_commit'),
    license: text('license').notNull(),
    licenseNote: text('license_note'),
    author: text('author').notNull(),
    authorUrl: text('author_url'),
    sortOrder: integer('sort_order').notNull().default(0),
    contentHash: text('content_hash'),
    // 幼儿园自制 Skill 的文件（相对路径 → 文本），由网站直接提供下载；第三方 Skill 为空，只从原仓库安装。
    bundle: jsonb('bundle'),
    submittedBy: uuid('submitted_by').references(() => parentUsers.id),
    reviewedBy: uuid('reviewed_by').references(() => parentUsers.id),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('skills_status_order_idx').on(table.status, table.sortOrder),
    check('skills_source_check', sql`${table.source} in ('repo', 'editor', 'github_import', 'submission')`),
    check(
      'skills_status_check',
      sql`${table.status} in ('draft', 'in_review', 'published', 'archived')`,
    ),
    check('skills_origin_check', sql`${table.origin} in ('official', 'third_party', 'community')`),
  ],
);

export const courseSkills = pgTable(
  'course_skills',
  {
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id),
    skillId: uuid('skill_id')
      .notNull()
      .references(() => skills.id),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [
    uniqueIndex('course_skills_pair_uq').on(table.courseId, table.skillId),
    index('course_skills_skill_idx').on(table.skillId),
  ],
);

// 每只宝宝每门课一条学习记录。agent_id 不设外键：宝宝被删除后记录仍保留。
export const lessonProgress = pgTable(
  'lesson_progress',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    parentUserId: uuid('parent_user_id')
      .notNull()
      .references(() => parentUsers.id),
    agentId: text('agent_id').notNull(),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id),
    courseVersion: integer('course_version').notNull(),
    ownerRole: text('owner_role').notNull(),
    status: text('status').notNull(),
    rating: integer('rating'),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    learnedAt: timestamp('learned_at', { withTimezone: true }),
    passedAt: timestamp('passed_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('lesson_progress_agent_course_uq').on(table.agentId, table.courseId),
    index('lesson_progress_parent_idx').on(table.parentUserId),
    index('lesson_progress_course_idx').on(table.courseId, table.status),
    check(
      'lesson_progress_status_check',
      sql`${table.status} in ('learning', 'learned', 'passed', 'exempted', 'unsuitable', 'failed')`,
    ),
    check(
      'lesson_progress_role_check',
      sql`${table.ownerRole} in ('observer', 'assistant', 'co_learner')`,
    ),
    check(
      'lesson_progress_rating_check',
      sql`${table.rating} is null or (${table.rating} between 1 and 5 and ${table.status} = 'passed')`,
    ),
  ],
);

// 一次上课（或卸载）：一次性上课地址 + 亮灯进度。只保存地址里口令的哈希。
export const lessonSessions = pgTable(
  'lesson_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tokenHash: text('token_hash').notNull().unique(),
    kind: text('kind').notNull(),
    parentUserId: uuid('parent_user_id')
      .notNull()
      .references(() => parentUsers.id),
    agentId: text('agent_id').notNull(),
    courseId: uuid('course_id').references(() => courses.id),
    courseVersion: integer('course_version'),
    skillId: uuid('skill_id').references(() => skills.id),
    ownerRole: text('owner_role').notNull(),
    checkpointKeys: text('checkpoint_keys').array().notNull(),
    checkpoints: jsonb('checkpoints').notNull().default({}),
    status: text('status').notNull().default('open'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('lesson_sessions_agent_idx').on(table.agentId, table.createdAt),
    index('lesson_sessions_parent_idx').on(table.parentUserId, table.createdAt),
    check('lesson_sessions_kind_check', sql`${table.kind} in ('learn', 'uninstall')`),
    check(
      'lesson_sessions_status_check',
      sql`${table.status} in ('open', 'completed', 'unsuitable', 'failed', 'cancelled')`,
    ),
  ],
);

// 宝宝身上装了哪些 Skill，与宝宝实际回报（或主人确认）的结果同步。
export const agentSkills = pgTable(
  'agent_skills',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    parentUserId: uuid('parent_user_id')
      .notNull()
      .references(() => parentUsers.id),
    agentId: text('agent_id').notNull(),
    skillId: uuid('skill_id')
      .notNull()
      .references(() => skills.id),
    status: text('status').notNull(),
    sourceCommit: text('source_commit'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('agent_skills_agent_skill_uq').on(table.agentId, table.skillId),
    index('agent_skills_parent_idx').on(table.parentUserId),
    check(
      'agent_skills_status_check',
      sql`${table.status} in ('installed', 'uninstalled', 'install_failed')`,
    ),
  ],
);

export const skillLikes = pgTable(
  'skill_likes',
  {
    skillId: uuid('skill_id')
      .notNull()
      .references(() => skills.id),
    parentUserId: uuid('parent_user_id')
      .notNull()
      .references(() => parentUsers.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('skill_likes_pair_uq').on(table.skillId, table.parentUserId),
  ],
);

// 宝宝形象（男孩、女孩、无性别以外的，例如兔子）开放给哪些用户组；学员还可以要求最低等级。
// 没有记录的形象只有园长能用。
export const characterAccess = pgTable(
  'character_access',
  {
    variant: text('variant').primaryKey(),
    allowedGroups: text('allowed_groups').array().notNull().default(sql`'{}'::text[]`),
    minStudentLevel: integer('min_student_level').notNull().default(1),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check('character_access_min_level_check', sql`${table.minStudentLevel} between 1 and 9`),
  ],
);
