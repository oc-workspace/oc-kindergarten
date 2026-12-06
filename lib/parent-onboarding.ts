import { eq } from 'drizzle-orm';

import { DisplayNameTakenError, isDisplayNameUniqueViolation } from './parent-users';
import {
  betaParticipationRowToView,
  betaParticipationUpsert,
  type BetaParticipationInput,
  type BetaParticipationView,
} from './beta-participation';
import { getDatabaseClient } from './db/client';
import { betaParticipants, parentUsers } from './db/schema';
import type { ParentProfilePatch } from './parent-profile-contract';
import type { ParentUserView } from './parent-users';

function parentRowToView(row: typeof parentUsers.$inferSelect): ParentUserView {
  return {
    id: row.id,
    ...(row.email ? { email: row.email } : {}),
    displayName: row.displayName,
    ...(row.avatarUrl ? { avatarUrl: row.avatarUrl } : {}),
    ...(row.timezone ? { timezone: row.timezone } : {}),
    ...(row.language ? { language: row.language } : {}),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function updateParentOnboarding(
  parentUserId: string,
  patch: ParentProfilePatch,
  betaInput: BetaParticipationInput,
): Promise<{
  parent: ParentUserView;
  betaParticipation: BetaParticipationView;
} | null> {
  const now = new Date();
  const profileUpdates: Partial<typeof parentUsers.$inferInsert> = {
    updatedAt: now,
  };
  if (patch.displayName !== undefined) {
    profileUpdates.displayName = patch.displayName;
    profileUpdates.displayNameAutoRenamedFrom = null;
  }
  if (patch.avatarUrl !== undefined) profileUpdates.avatarUrl = patch.avatarUrl;
  if (patch.timezone !== undefined) profileUpdates.timezone = patch.timezone;
  if (patch.language !== undefined) profileUpdates.language = patch.language;

  const { database } = getDatabaseClient();
  try {
    return await updateOnboardingTransaction();
  } catch (error) {
    if (isDisplayNameUniqueViolation(error)) throw new DisplayNameTakenError();
    throw error;
  }
  async function updateOnboardingTransaction() {
  return database.transaction(async (transaction) => {
    const parentRows = await transaction
      .update(parentUsers)
      .set(profileUpdates)
      .where(eq(parentUsers.id, parentUserId))
      .returning();
    const parentRow = parentRows[0];
    if (!parentRow) return null;

    const upsert = betaParticipationUpsert(parentUserId, betaInput, now);
    const betaRows = await transaction
      .insert(betaParticipants)
      .values(upsert.values)
      .onConflictDoUpdate({ target: betaParticipants.parentUserId, set: upsert.set })
      .returning();
    const betaRow = betaRows[0];
    if (!betaRow) throw new Error('内测迁移选择写入后未返回记录');
    return {
      parent: parentRowToView(parentRow),
      betaParticipation: betaParticipationRowToView(betaRow),
    };
  });
  }
}
