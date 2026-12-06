-- 「我用 AI 做了啥」第一期：成长瞬间加课程作业来源、分享模板表、课程分享默认文案。
-- 手写成可重复执行：列和表用 IF NOT EXISTS，约束包在 duplicate_object 保护里。
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "share_templates" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"body" text NOT NULL,
	"render_risk" text DEFAULT 'low' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"source" text DEFAULT 'repo' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "share_templates_render_risk_check" CHECK ("share_templates"."render_risk" IN ('low', 'medium')),
	CONSTRAINT "share_templates_source_check" CHECK ("share_templates"."source" IN ('repo', 'editor')),
	CONSTRAINT "share_templates_slug_check" CHECK ("share_templates"."slug" ~ '^[a-z0-9][a-z0-9-]{0,62}$')
);
--> statement-breakpoint
ALTER TABLE "agent_moments" ADD COLUMN IF NOT EXISTS "source" text DEFAULT 'activity' NOT NULL;
--> statement-breakpoint
ALTER TABLE "agent_moments" ADD COLUMN IF NOT EXISTS "lesson_progress_id" uuid;
--> statement-breakpoint
ALTER TABLE "agent_moments" ADD COLUMN IF NOT EXISTS "course_slug_snapshot" text;
--> statement-breakpoint
ALTER TABLE "agent_moments" ADD COLUMN IF NOT EXISTS "course_title_snapshot" text;
--> statement-breakpoint
ALTER TABLE "agent_moments" ADD COLUMN IF NOT EXISTS "skill_name_snapshot" text;
--> statement-breakpoint
ALTER TABLE "agent_moments" ADD COLUMN IF NOT EXISTS "work_summary" text;
--> statement-breakpoint
ALTER TABLE "agent_moments" ADD COLUMN IF NOT EXISTS "work_result" text;
--> statement-breakpoint
ALTER TABLE "agent_moments" ADD COLUMN IF NOT EXISTS "work_url" text;
--> statement-breakpoint
ALTER TABLE "agent_moments" ADD COLUMN IF NOT EXISTS "rating_snapshot" integer;
--> statement-breakpoint
ALTER TABLE "agent_moments" ADD COLUMN IF NOT EXISTS "show_owner_name" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "agent_moments" ADD COLUMN IF NOT EXISTS "share_template_slug" text;
--> statement-breakpoint
ALTER TABLE "agent_moments" ADD COLUMN IF NOT EXISTS "share_text_snapshot" text;
--> statement-breakpoint
ALTER TABLE "course_versions" ADD COLUMN IF NOT EXISTS "share_summary" text;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "agent_moments" ADD CONSTRAINT "agent_moments_lesson_progress_id_lesson_progress_id_fk" FOREIGN KEY ("lesson_progress_id") REFERENCES "public"."lesson_progress"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agent_moments_lesson_progress_idx" ON "agent_moments" USING btree ("lesson_progress_id");
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "agent_moments" ADD CONSTRAINT "agent_moments_source_check" CHECK ("agent_moments"."source" IN ('activity', 'lesson'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "agent_moments" ADD CONSTRAINT "agent_moments_lesson_fields_check" CHECK ("agent_moments"."source" <> 'lesson' OR ("agent_moments"."course_title_snapshot" IS NOT NULL AND "agent_moments"."work_summary" IS NOT NULL));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "agent_moments" ADD CONSTRAINT "agent_moments_rating_snapshot_check" CHECK ("agent_moments"."rating_snapshot" IS NULL OR "agent_moments"."rating_snapshot" BETWEEN 1 AND 5);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "agent_moments" ADD CONSTRAINT "agent_moments_work_url_check" CHECK ("agent_moments"."work_url" IS NULL OR (char_length("agent_moments"."work_url") <= 300 AND "agent_moments"."work_url" LIKE 'https://%'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
