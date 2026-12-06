-- 重名规则与入园学号（宝宝重名与入园学号方案，负责人 2026-12-06 确认）。可以重复运行。
-- 1) 用户邮箱不能重复（忽略大小写）。迁移前先查重：有重复就停下，列出来交给负责人决定，不自动合并或删除。
DO $$
DECLARE dup text;
BEGIN
  SELECT string_agg(e || ' ×' || c, ', ') INTO dup FROM (
    SELECT lower(email) AS e, count(*) AS c FROM "parent_users" WHERE email IS NOT NULL GROUP BY 1 HAVING count(*) > 1
  ) d;
  IF dup IS NOT NULL THEN
    RAISE EXCEPTION 'parent_users 有重复的邮箱，请负责人先决定怎么处理（合并或保留）：%', dup;
  END IF;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "parent_users_email_lower_uq" ON "parent_users" USING btree (lower("email")) WHERE "parent_users"."email" is not null;--> statement-breakpoint
-- 2) 用户昵称不能重复：已有的重复昵称保留注册最早的，其他自动加 4 位后缀，记下原来的名字，家长页提示去改。
ALTER TABLE "parent_users" ADD COLUMN IF NOT EXISTS "display_name_auto_renamed_from" text;--> statement-breakpoint
DO $$
DECLARE r record; candidate text; n int;
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'parent_users' AND column_name = 'display_name_key') THEN
    RETURN;
  END IF;
  FOR r IN
    SELECT id, display_name FROM (
      SELECT id, display_name,
        row_number() OVER (
          PARTITION BY lower(regexp_replace(btrim(normalize(display_name, NFKC)), '[[:space:]]+', ' ', 'g'))
          ORDER BY created_at, id
        ) AS rn
      FROM "parent_users"
    ) ranked WHERE rn > 1
  LOOP
    n := abs(hashtext(r.id::text)) % 10000;
    LOOP
      candidate := left(btrim(r.display_name), 42) || '·' || lpad(n::text, 4, '0');
      EXIT WHEN NOT EXISTS (
        SELECT 1 FROM "parent_users"
        WHERE lower(regexp_replace(btrim(normalize(display_name, NFKC)), '[[:space:]]+', ' ', 'g'))
          = lower(regexp_replace(btrim(normalize(candidate, NFKC)), '[[:space:]]+', ' ', 'g'))
      );
      n := (n + 1) % 10000;
    END LOOP;
    UPDATE "parent_users"
      SET display_name = candidate, display_name_auto_renamed_from = r.display_name, updated_at = now()
      WHERE id = r.id;
    RAISE NOTICE 'parent_users 昵称撞名，自动改名：% → %', r.display_name, candidate;
  END LOOP;
END $$;--> statement-breakpoint
ALTER TABLE "parent_users" ADD COLUMN IF NOT EXISTS "display_name_key" text GENERATED ALWAYS AS (lower(regexp_replace(btrim(normalize(display_name, NFKC)), '[[:space:]]+', ' ', 'g'))) STORED;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "parent_users_display_name_key_uq" ON "parent_users" USING btree ("display_name_key");--> statement-breakpoint
-- 3) 入园学号：按确认入园时间（没有就按档案创建时间）从早到晚补发，时间相同按 agent_id；重复运行不会重新编号。
CREATE SEQUENCE IF NOT EXISTS "public"."agent_student_no_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
ALTER TABLE "agent_profiles" ADD COLUMN IF NOT EXISTS "student_no" integer;--> statement-breakpoint
WITH base AS (
  SELECT coalesce(max(student_no), 0) AS start_no FROM "agent_profiles"
), ordered AS (
  SELECT p.agent_id,
    row_number() OVER (ORDER BY coalesce(e.confirmed_at, p.created_at), p.agent_id) AS rn
  FROM "agent_profiles" p
  LEFT JOIN "agent_enrollments" e ON e.id = p.enrollment_id
  WHERE p.student_no IS NULL
)
UPDATE "agent_profiles" p
  SET student_no = base.start_no + ordered.rn
  FROM ordered, base
  WHERE p.agent_id = ordered.agent_id;--> statement-breakpoint
SELECT setval('agent_student_no_seq', greatest((SELECT max(student_no) FROM "agent_profiles"), 1), (SELECT max(student_no) IS NOT NULL FROM "agent_profiles"));--> statement-breakpoint
ALTER TABLE "agent_profiles" ALTER COLUMN "student_no" SET DEFAULT nextval('agent_student_no_seq');--> statement-breakpoint
ALTER TABLE "agent_profiles" ALTER COLUMN "student_no" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "agent_profiles_student_no_uq" ON "agent_profiles" USING btree ("student_no");--> statement-breakpoint
-- 4) 同名宝宝碰面打招呼的限频表
CREATE TABLE IF NOT EXISTS "agent_flavor_greetings" (
	"agent_a" text NOT NULL,
	"agent_b" text NOT NULL,
	"day" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "agent_flavor_greetings" ADD CONSTRAINT "agent_flavor_greetings_agent_a_agent_profiles_agent_id_fk" FOREIGN KEY ("agent_a") REFERENCES "public"."agent_profiles"("agent_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "agent_flavor_greetings" ADD CONSTRAINT "agent_flavor_greetings_agent_b_agent_profiles_agent_id_fk" FOREIGN KEY ("agent_b") REFERENCES "public"."agent_profiles"("agent_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "agent_flavor_greetings_pair_day_uq" ON "agent_flavor_greetings" USING btree ("agent_a","agent_b","day");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agent_flavor_greetings_created_idx" ON "agent_flavor_greetings" USING btree ("created_at");
