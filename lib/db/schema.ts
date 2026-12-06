import {
  bigint,
  boolean,
  check,
  foreignKey,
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

// 入园学号（宝宝重名与入园学号方案）：确认入园、创建宝宝档案时发，永远不变，也不回收。
export const agentStudentNoSequence = pgSequence('agent_student_no_seq', { startWith: 1 });

// 等级系统（docs/product/tier-system-plan.md）：用户（园长 / 老师 / 家长）和宝宝（上学 / 小助教）两套分组，
// 分组名、图标、等级名和等级数量都在后台改。人和宝宝按等级 id 记，改名、调顺序不影响已有的人和宝宝。
// 新用户 / 新宝宝的默认分组和默认等级由数据库函数 member_tier_default_group / member_tier_default_level 给出。
export const memberTierGroups = pgTable(
  'member_tier_groups',
  {
    key: text('key').primaryKey(),
    scope: text('scope').notNull(),
    label: text('label').notNull(),
    icon: text('icon').notNull().default(''),
    description: text('description').notNull().default(''),
    // 只给宝宝分组用：徽章 = 图标 + 等级名 + 后缀，例如「🎒 托班宝宝」
    levelSuffix: text('level_suffix'),
    sortOrder: integer('sort_order').notNull().default(0),
    // 园长分组：最高权限，不能停用、删除
    isSystem: boolean('is_system').notNull().default(false),
    // 每个 scope 恰好一个默认分组（用户 parent，宝宝 class）
    isDefault: boolean('is_default').notNull().default(false),
    // 预留：家长可以在入园页 / 家长页「角色/职责」下拉框里自己选这个宝宝分组（现在都是 false，只有管理员能改）
    userSelectable: boolean('user_selectable').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('member_tier_groups_default_uq').on(table.scope).where(sql`${table.isDefault}`),
    index('member_tier_groups_scope_idx').on(table.scope, table.sortOrder),
    check('member_tier_groups_scope_check', sql`${table.scope} in ('user', 'baby')`),
    check('member_tier_groups_system_active_check', sql`not (${table.isSystem} and ${table.archivedAt} is not null)`),
    check('member_tier_groups_default_active_check', sql`not (${table.isDefault} and ${table.archivedAt} is not null)`),
  ],
);

export const memberTierLevels = pgTable(
  'member_tier_levels',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    groupKey: text('group_key')
      .notNull()
      .references(() => memberTierGroups.key),
    label: text('label').notNull(),
    // 同一分组内的顺序，「最低等级」比较用它
    sortOrder: integer('sort_order').notNull().default(0),
    // 每个分组一个默认等级，新人或新宝宝进这个分组时用
    isDefault: boolean('is_default').notNull().default(false),
    // 预留给充值升级，先只存不接支付
    isFree: boolean('is_free').notNull().default(true),
    upgradePriceCents: integer('upgrade_price_cents'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (table) => [
    // 让人 / 宝宝 / 形象规则可以用（分组, 等级）复合外键，保证等级属于这个分组
    uniqueIndex('member_tier_levels_group_id_uq').on(table.groupKey, table.id),
    uniqueIndex('member_tier_levels_default_uq').on(table.groupKey).where(sql`${table.isDefault}`),
    index('member_tier_levels_group_idx').on(table.groupKey, table.sortOrder),
    check('member_tier_levels_price_check', sql`${table.upgradePriceCents} is null or ${table.upgradePriceCents} >= 0`),
    check('member_tier_levels_default_active_check', sql`not (${table.isDefault} and ${table.archivedAt} is not null)`),
  ],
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
    // 用户分组（园长 / 老师 / 家长……，scope = user）和等级 id，见 member_tier_groups / member_tier_levels
    memberGroup: text('member_group').notNull().default(sql`member_tier_default_group('user')`),
    memberLevelId: uuid('member_level_id').notNull().default(sql`member_tier_default_level('user')`),
    // 宝宝互动：这个主人的宝宝参与的互动，别人能不能看到（动画气泡默认能，以后的 AI 对话默认只有双方）
    interactionAnimationPublic: boolean('interaction_animation_public').notNull().default(true),
    interactionAiPublic: boolean('interaction_ai_public').notNull().default(false),
    // 昵称不能重名：比较用的键由数据库生成（NFKC、去首尾空格、合并空格、小写），和 lib/name-rules.ts 的 nameKey() 一致
    displayNameKey: text('display_name_key').generatedAlwaysAs(
      sql`lower(regexp_replace(btrim(normalize(display_name, NFKC)), '[[:space:]]+', ' ', 'g'))`,
    ),
    // 首次登录或迁移时昵称撞名被自动加了后缀：记下原来的名字，家长页提示去改；主人改过昵称后清空
    displayNameAutoRenamedFrom: text('display_name_auto_renamed_from'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('parent_users_oidc_identity_uq').on(
      table.oidcIssuer,
      table.oidcSubject,
    ),
    index('parent_users_member_group_idx').on(table.memberGroup),
    uniqueIndex('parent_users_display_name_key_uq').on(table.displayNameKey),
    uniqueIndex('parent_users_email_lower_uq')
      .on(sql`lower(${table.email})`)
      .where(sql`${table.email} is not null`),
    foreignKey({
      name: 'parent_users_member_tier_fk',
      columns: [table.memberGroup, table.memberLevelId],
      foreignColumns: [memberTierLevels.groupKey, memberTierLevels.id],
    }),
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
    // 主人在入园页选的 AI 应用（workbuddy / qwenwork / deepseek / doubao / codex / other），决定名牌 logo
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
    // 宝宝分组（上学 / 小助教……，scope = baby）和等级 id。现在一个宝宝一个分组；
    // 以后要一个宝宝多个分组时，改成单独的关系表（agent_id, group_key, level_id）。
    babyGroup: text('baby_group').notNull().default(sql`member_tier_default_group('baby')`),
    babyLevelId: uuid('baby_level_id').notNull().default(sql`member_tier_default_level('baby')`),
    // 宝宝互动：主人（园长，或园长开放后的老师）允许其他宝宝和它互动
    interactionOpen: boolean('interaction_open').notNull().default(false),
    // 入园学号：显示成 #0012（lib/name-rules.ts 的 formatStudentNo）
    studentNo: integer('student_no').notNull().default(sql`nextval('agent_student_no_seq')`),
  },
  (table) => [
    index('agent_profiles_owner_idx').on(table.ownerId),
    uniqueIndex('agent_profiles_student_no_uq').on(table.studentNo),
    index('agent_profiles_baby_group_idx').on(table.babyGroup),
    foreignKey({
      name: 'agent_profiles_baby_tier_fk',
      columns: [table.babyGroup, table.babyLevelId],
      foreignColumns: [memberTierLevels.groupKey, memberTierLevels.id],
    }),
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
    // 来源：activity = 从宝宝动态里挑 1–2 条；lesson = 课程作业分享（没有动态条目）。
    source: text('source').notNull().default('activity'),
    lessonProgressId: uuid('lesson_progress_id').references(() => lessonProgress.id, {
      onDelete: 'set null',
    }),
    // 以下都是生成分享那一刻的快照：课程改名、园长换模板，已经生成的分享都不变。
    courseSlugSnapshot: text('course_slug_snapshot'),
    courseTitleSnapshot: text('course_title_snapshot'),
    skillNameSnapshot: text('skill_name_snapshot'),
    workSummary: text('work_summary'),
    workResult: text('work_result'),
    workUrl: text('work_url'),
    ratingSnapshot: integer('rating_snapshot'),
    showOwnerName: boolean('show_owner_name').notNull().default(false),
    shareTemplateSlug: text('share_template_slug'),
    shareTextSnapshot: text('share_text_snapshot'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('agent_moments_share_slug_uq').on(table.shareSlug),
    index('agent_moments_lesson_progress_idx').on(table.lessonProgressId),
    check('agent_moments_source_check', sql`${table.source} IN ('activity', 'lesson')`),
    check(
      'agent_moments_lesson_fields_check',
      sql`${table.source} <> 'lesson' OR (${table.courseTitleSnapshot} IS NOT NULL AND ${table.workSummary} IS NOT NULL)`,
    ),
    check(
      'agent_moments_rating_snapshot_check',
      sql`${table.ratingSnapshot} IS NULL OR ${table.ratingSnapshot} BETWEEN 1 AND 5`,
    ),
    check(
      'agent_moments_work_url_check',
      sql`${table.workUrl} IS NULL OR (char_length(${table.workUrl}) <= 300 AND ${table.workUrl} LIKE 'https://%')`,
    ),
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
// 「我用 AI 做了啥」分享文案模板：仓库 content/share-templates 导入（source = 'repo'）。
// 当前使用哪一套存在 classroom_settings['share.lessonTemplate']。
export const shareTemplates = pgTable(
  'share_templates',
  {
    slug: text('slug').primaryKey(),
    // lesson：宝宝学会并合格后推荐这门课（带作业）；course：学习区直接推荐一门课
    kind: text('kind').notNull().default('lesson'),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    body: text('body').notNull(),
    renderRisk: text('render_risk').notNull().default('low'),
    enabled: boolean('enabled').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    source: text('source').notNull().default('repo'),
    version: integer('version').notNull().default(1),
    // 后台删除只做标记：旧分享记着模板代号，导入脚本也不会把删掉的模板加回来
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check('share_templates_kind_check', sql`${table.kind} IN ('lesson', 'course')`),
    check('share_templates_render_risk_check', sql`${table.renderRisk} IN ('low', 'medium')`),
    check('share_templates_source_check', sql`${table.source} IN ('repo', 'editor')`),
    check('share_templates_slug_check', sql`${table.slug} ~ '^[a-z0-9][a-z0-9-]{0,62}$'`),
  ],
);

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
    // 分享作业时「做了啥」的默认值（course.json 的 shareSummary）。
    shareSummary: text('share_summary'),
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

// 设置过开放规则的宝宝形象（男孩、女孩、无性别以外的，例如兔子），具体规则在 character_access_rules。
// 没有规则的形象只有主人是园长的宝宝能用。
export const characterAccess = pgTable('character_access', {
  variant: text('variant').primaryKey(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 形象开放规则：这个形象开放给哪个宝宝分组、最低哪一级（按等级 sort_order 比较）。
// 一个形象可以对多个宝宝分组分别设；没有规则的形象只有主人是园长的宝宝能用。
export const characterAccessRules = pgTable(
  'character_access_rules',
  {
    variant: text('variant')
      .notNull()
      .references(() => characterAccess.variant, { onDelete: 'cascade' }),
    groupKey: text('group_key').notNull(),
    minLevelId: uuid('min_level_id').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('character_access_rules_variant_group_uq').on(table.variant, table.groupKey),
    foreignKey({
      name: 'character_access_rules_min_level_fk',
      columns: [table.groupKey, table.minLevelId],
      foreignColumns: [memberTierLevels.groupKey, memberTierLevels.id],
    }),
  ],
);

// 同名宝宝碰面打招呼的限频：同一对宝宝（agent_a < agent_b）每天最多一次；教室每分钟上限按 created_at 统计
export const agentFlavorGreetings = pgTable(
  'agent_flavor_greetings',
  {
    agentA: text('agent_a')
      .notNull()
      .references(() => agentProfiles.agentId, { onDelete: 'cascade' }),
    agentB: text('agent_b')
      .notNull()
      .references(() => agentProfiles.agentId, { onDelete: 'cascade' }),
    day: text('day').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('agent_flavor_greetings_pair_day_uq').on(table.agentA, table.agentB, table.day),
    index('agent_flavor_greetings_created_idx').on(table.createdAt),
  ],
);
