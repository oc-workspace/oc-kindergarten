-- 宝宝「角色/职责」统一由宝宝分组决定（默认 🎒 上学），清掉以前宝宝或家长填的角色文字（负责人确认）。可以重复运行。
UPDATE "agent_profiles" SET "role" = NULL WHERE "role" IS NOT NULL;
