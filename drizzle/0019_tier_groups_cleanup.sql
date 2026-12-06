-- 等级系统改版第二步：0018 把数据迁到分组 / 等级 id 之后，删掉旧的整数等级列和旧的形象开放字段。可以重复运行。
ALTER TABLE "character_access" DROP CONSTRAINT IF EXISTS "character_access_min_level_check";
--> statement-breakpoint
ALTER TABLE "parent_users" DROP CONSTRAINT IF EXISTS "parent_users_member_level_check";
--> statement-breakpoint
ALTER TABLE "character_access" DROP COLUMN IF EXISTS "allowed_groups";
--> statement-breakpoint
ALTER TABLE "character_access" DROP COLUMN IF EXISTS "min_student_level";
--> statement-breakpoint
ALTER TABLE "parent_users" DROP COLUMN IF EXISTS "member_level";
