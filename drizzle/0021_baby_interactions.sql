-- 宝宝互动（负责人确认）：宝宝是否开放互动、主人对两类互动的公开设置。可以重复运行。
ALTER TABLE "agent_profiles" ADD COLUMN IF NOT EXISTS "interaction_open" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "parent_users" ADD COLUMN IF NOT EXISTS "interaction_animation_public" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "parent_users" ADD COLUMN IF NOT EXISTS "interaction_ai_public" boolean DEFAULT false NOT NULL;