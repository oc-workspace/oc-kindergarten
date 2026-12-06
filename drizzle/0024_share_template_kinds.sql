-- 分享模板分两类（lesson：合格后推荐这门课；course：学习区直接推荐课程），后台可以删除（只做标记）。可重复执行。
ALTER TABLE "share_templates" ADD COLUMN IF NOT EXISTS "kind" text DEFAULT 'lesson' NOT NULL;--> statement-breakpoint
ALTER TABLE "share_templates" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "share_templates" ADD CONSTRAINT "share_templates_kind_check" CHECK ("share_templates"."kind" IN ('lesson', 'course'));
EXCEPTION
	WHEN duplicate_object THEN null;
END $$;
