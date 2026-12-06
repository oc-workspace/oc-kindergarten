CREATE TABLE "character_access" (
	"variant" text PRIMARY KEY NOT NULL,
	"allowed_groups" text[] DEFAULT '{}'::text[] NOT NULL,
	"min_student_level" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "character_access_min_level_check" CHECK ("character_access"."min_student_level" between 1 and 9)
);
--> statement-breakpoint
ALTER TABLE "agent_enrollments" ADD COLUMN "client_app" text;--> statement-breakpoint
ALTER TABLE "parent_users" ADD COLUMN "member_group" text DEFAULT 'student' NOT NULL;--> statement-breakpoint
ALTER TABLE "parent_users" ADD COLUMN "member_level" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
CREATE INDEX "parent_users_member_group_idx" ON "parent_users" USING btree ("member_group");--> statement-breakpoint
ALTER TABLE "parent_users" ADD CONSTRAINT "parent_users_member_group_check" CHECK ("parent_users"."member_group" in ('principal', 'teacher', 'student'));--> statement-breakpoint
ALTER TABLE "parent_users" ADD CONSTRAINT "parent_users_member_level_check" CHECK ("parent_users"."member_level" between 1 and 9);--> statement-breakpoint
-- 兔子形象先只开放给园长
INSERT INTO "character_access" ("variant", "allowed_groups", "min_student_level") VALUES ('rabbit', ARRAY['principal']::text[], 1) ON CONFLICT ("variant") DO NOTHING;
