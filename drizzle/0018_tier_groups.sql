-- 等级系统改版（docs/product/tier-system-plan.md）：用户 / 宝宝两套分组，名称和等级数量放在数据库里。
-- 这个文件可以重复运行：建表、建索引、加约束前都先判断，初始数据用固定 id + ON CONFLICT DO NOTHING。
CREATE TABLE IF NOT EXISTS "member_tier_groups" (
	"key" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"label" text NOT NULL,
	"icon" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"level_suffix" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_system" boolean DEFAULT false NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"user_selectable" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "member_tier_groups_scope_check" CHECK ("member_tier_groups"."scope" in ('user', 'baby')),
	CONSTRAINT "member_tier_groups_system_active_check" CHECK (not ("member_tier_groups"."is_system" and "member_tier_groups"."archived_at" is not null)),
	CONSTRAINT "member_tier_groups_default_active_check" CHECK (not ("member_tier_groups"."is_default" and "member_tier_groups"."archived_at" is not null))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "member_tier_levels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_key" text NOT NULL,
	"label" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"is_free" boolean DEFAULT true NOT NULL,
	"upgrade_price_cents" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "member_tier_levels_price_check" CHECK ("member_tier_levels"."upgrade_price_cents" is null or "member_tier_levels"."upgrade_price_cents" >= 0),
	CONSTRAINT "member_tier_levels_default_active_check" CHECK (not ("member_tier_levels"."is_default" and "member_tier_levels"."archived_at" is not null))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "character_access_rules" (
	"variant" text NOT NULL,
	"group_key" text NOT NULL,
	"min_level_id" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "member_tier_groups_default_uq" ON "member_tier_groups" USING btree ("scope") WHERE "member_tier_groups"."is_default";
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "member_tier_groups_scope_idx" ON "member_tier_groups" USING btree ("scope","sort_order");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "member_tier_levels_group_id_uq" ON "member_tier_levels" USING btree ("group_key","id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "member_tier_levels_default_uq" ON "member_tier_levels" USING btree ("group_key") WHERE "member_tier_levels"."is_default";
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "member_tier_levels_group_idx" ON "member_tier_levels" USING btree ("group_key","sort_order");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "character_access_rules_variant_group_uq" ON "character_access_rules" USING btree ("variant","group_key");
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'member_tier_levels_group_key_member_tier_groups_key_fk') THEN
		ALTER TABLE "member_tier_levels" ADD CONSTRAINT "member_tier_levels_group_key_member_tier_groups_key_fk" FOREIGN KEY ("group_key") REFERENCES "public"."member_tier_groups"("key") ON DELETE no action ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'character_access_rules_variant_character_access_variant_fk') THEN
		ALTER TABLE "character_access_rules" ADD CONSTRAINT "character_access_rules_variant_character_access_variant_fk" FOREIGN KEY ("variant") REFERENCES "public"."character_access"("variant") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'character_access_rules_min_level_fk') THEN
		ALTER TABLE "character_access_rules" ADD CONSTRAINT "character_access_rules_min_level_fk" FOREIGN KEY ("group_key","min_level_id") REFERENCES "public"."member_tier_levels"("group_key","id") ON DELETE no action ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
-- 初始分组：用户 园长（系统分组）/ 老师 / 家长（默认）；宝宝 上学（默认，后缀「宝宝」）/ 小助教（后缀「小助教」）
INSERT INTO "member_tier_groups" ("key", "scope", "label", "icon", "description", "level_suffix", "sort_order", "is_system", "is_default") VALUES
	('principal', 'user', '园长', '🏫', '总管理员，管理整个幼儿园', NULL, 1, true, false),
	('teacher', 'user', '老师', '🍎', '管理员，带班、审核课程和反馈', NULL, 2, false, false),
	('parent', 'user', '家长', '👪', '带自己的宝宝来上学', NULL, 3, false, true),
	('class', 'baby', '上学', '🎒', '在幼儿园上学的宝宝', '宝宝', 1, false, true),
	('assistant', 'baby', '小助教', '🧑‍🏫', '帮老师照顾其他宝宝的宝宝', '小助教', 2, false, false)
ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
-- 初始等级（固定 id，迁移映射和测试都靠它）；上学的托班免费，小班以上以后做充值升级
INSERT INTO "member_tier_levels" ("id", "group_key", "label", "sort_order", "is_default", "is_free") VALUES
	('7e7a0000-0000-4000-8000-000000000001', 'principal', '园长', 1, true, true),
	('7e7a0000-0000-4000-8000-000000000011', 'teacher', '助教老师', 1, true, true),
	('7e7a0000-0000-4000-8000-000000000012', 'teacher', '带班老师', 2, false, true),
	('7e7a0000-0000-4000-8000-000000000013', 'teacher', '主任老师', 3, false, true),
	('7e7a0000-0000-4000-8000-000000000021', 'parent', '家长', 1, true, true),
	('7e7a0000-0000-4000-8000-000000000031', 'class', '托班', 1, true, true),
	('7e7a0000-0000-4000-8000-000000000032', 'class', '小班', 2, false, false),
	('7e7a0000-0000-4000-8000-000000000033', 'class', '中班', 3, false, false),
	('7e7a0000-0000-4000-8000-000000000034', 'class', '大班', 4, false, false),
	('7e7a0000-0000-4000-8000-000000000035', 'class', '学前班', 5, false, false),
	('7e7a0000-0000-4000-8000-000000000041', 'assistant', '初级', 1, true, true),
	('7e7a0000-0000-4000-8000-000000000042', 'assistant', '中级', 2, false, true),
	('7e7a0000-0000-4000-8000-000000000043', 'assistant', '高级', 3, false, true)
ON CONFLICT ("id") DO NOTHING;
--> statement-breakpoint
-- 新用户 / 新宝宝的默认分组和默认等级（后台改了默认值马上生效）
CREATE OR REPLACE FUNCTION member_tier_default_group(p_scope text) RETURNS text LANGUAGE sql STABLE AS $$
	SELECT "key" FROM "member_tier_groups"
	WHERE "scope" = p_scope AND "is_default" AND "archived_at" IS NULL
	LIMIT 1
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION member_tier_default_level(p_scope text) RETURNS uuid LANGUAGE sql STABLE AS $$
	SELECT l."id" FROM "member_tier_levels" l
	JOIN "member_tier_groups" g ON g."key" = l."group_key"
	WHERE g."scope" = p_scope AND g."is_default" AND g."archived_at" IS NULL AND l."is_default" AND l."archived_at" IS NULL
	LIMIT 1
$$;
--> statement-breakpoint
-- 用户：去掉只允许 principal / teacher / student 的旧约束，改为引用分组和等级 id
ALTER TABLE "parent_users" DROP CONSTRAINT IF EXISTS "parent_users_member_group_check";
--> statement-breakpoint
ALTER TABLE "parent_users" ADD COLUMN IF NOT EXISTS "member_level_id" uuid;
--> statement-breakpoint
-- 旧数据映射：principal → 园长；teacher 第 1/2/3 级 → 助教老师 / 带班老师 / 主任老师；student 和其他 → 家长
DO $$ BEGIN
	IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'parent_users' AND column_name = 'member_level') THEN
		UPDATE "parent_users" SET "member_level_id" = (CASE
			WHEN "member_group" = 'principal' THEN '7e7a0000-0000-4000-8000-000000000001'
			WHEN "member_group" = 'teacher' AND "member_level" = 2 THEN '7e7a0000-0000-4000-8000-000000000012'
			WHEN "member_group" = 'teacher' AND "member_level" >= 3 THEN '7e7a0000-0000-4000-8000-000000000013'
			WHEN "member_group" = 'teacher' THEN '7e7a0000-0000-4000-8000-000000000011'
			ELSE '7e7a0000-0000-4000-8000-000000000021'
		END)::uuid
		WHERE "member_level_id" IS NULL;
	END IF;
END $$;
--> statement-breakpoint
UPDATE "parent_users" SET "member_group" = 'parent', "member_level_id" = '7e7a0000-0000-4000-8000-000000000021'
WHERE "member_group" NOT IN (SELECT "key" FROM "member_tier_groups" WHERE "scope" = 'user');
--> statement-breakpoint
UPDATE "parent_users" SET "member_level_id" = member_tier_default_level('user'), "member_group" = member_tier_default_group('user')
WHERE "member_level_id" IS NULL;
--> statement-breakpoint
ALTER TABLE "parent_users" ALTER COLUMN "member_group" SET DEFAULT member_tier_default_group('user');
--> statement-breakpoint
ALTER TABLE "parent_users" ALTER COLUMN "member_level_id" SET DEFAULT member_tier_default_level('user');
--> statement-breakpoint
ALTER TABLE "parent_users" ALTER COLUMN "member_level_id" SET NOT NULL;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'parent_users_member_tier_fk') THEN
		ALTER TABLE "parent_users" ADD CONSTRAINT "parent_users_member_tier_fk" FOREIGN KEY ("member_group","member_level_id") REFERENCES "public"."member_tier_levels"("group_key","id") ON DELETE no action ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
-- 宝宝：已有的宝宝全部进「上学」分组、托班（默认等级）
ALTER TABLE "agent_profiles" ADD COLUMN IF NOT EXISTS "baby_group" text DEFAULT member_tier_default_group('baby') NOT NULL;
--> statement-breakpoint
ALTER TABLE "agent_profiles" ADD COLUMN IF NOT EXISTS "baby_level_id" uuid DEFAULT member_tier_default_level('baby') NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agent_profiles_baby_group_idx" ON "agent_profiles" USING btree ("baby_group");
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_profiles_baby_tier_fk') THEN
		ALTER TABLE "agent_profiles" ADD CONSTRAINT "agent_profiles_baby_tier_fk" FOREIGN KEY ("baby_group","baby_level_id") REFERENCES "public"."member_tier_levels"("group_key","id") ON DELETE no action ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
-- 形象开放规则：旧的「学员第 N 级以上」→「上学」分组第 N 个等级以上；旧的开放给老师不再适用（形象是宝宝的属性）。
-- 兔子原来只给园长，没有规则，继续只给主人是园长的宝宝。
DO $$ BEGIN
	IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'character_access' AND column_name = 'allowed_groups') THEN
		INSERT INTO "character_access_rules" ("variant", "group_key", "min_level_id")
		SELECT ca."variant", 'class', l."id"
		FROM "character_access" ca
		JOIN "member_tier_levels" l ON l."group_key" = 'class' AND l."sort_order" = ca."min_student_level"
		WHERE 'student' = ANY(ca."allowed_groups")
		ON CONFLICT ("variant", "group_key") DO NOTHING;
	END IF;
END $$;
--> statement-breakpoint
INSERT INTO "character_access" ("variant") VALUES ('rabbit') ON CONFLICT ("variant") DO NOTHING;
