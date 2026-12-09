import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string,
  role: 'member' | 'security_admin' = 'member'
) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName || email.split('@')[0] || 'Campus Member',
        role,
        campusId: `NB-2026-${String(Math.abs(uid.split('').reduce((a, c) => a + c.charCodeAt(0), 0)) % 9000 + 1000)}`,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          ...(displayName ? { displayName } : {}),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Failed to synchronize user profile.', { cause: error });
  }
}

export async function updateUserProfile(
  userId: number,
  updates: {
    displayName?: string;
    campusId?: string;
    department?: string;
    phone?: string;
    bio?: string;
    avatarColor?: string;
    preferredHandoff?: string;
  }
) {
  const safeSet: Record<string, unknown> = {};
  if (typeof updates.displayName === 'string' && updates.displayName.trim()) {
    safeSet.displayName = updates.displayName.trim().slice(0, 80);
  }
  if (typeof updates.campusId === 'string' && updates.campusId.trim()) {
    safeSet.campusId = updates.campusId.trim().slice(0, 32);
  }
  if (typeof updates.department === 'string' && updates.department.trim()) {
    safeSet.department = updates.department.trim().slice(0, 80);
  }
  if (typeof updates.phone === 'string') {
    safeSet.phone = updates.phone.trim().slice(0, 32);
  }
  if (typeof updates.bio === 'string') {
    safeSet.bio = updates.bio.trim().slice(0, 280);
  }
  if (typeof updates.avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(updates.avatarColor)) {
    safeSet.avatarColor = updates.avatarColor;
  }
  if (
    updates.preferredHandoff === 'smart_locker' ||
    updates.preferredHandoff === 'security_desk' ||
    updates.preferredHandoff === 'supervised_meetup'
  ) {
    safeSet.preferredHandoff = updates.preferredHandoff;
  }

  if (Object.keys(safeSet).length === 0) {
    const [existing] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    return existing;
  }

  const [updated] = await db
    .update(users)
    .set(safeSet)
    .where(eq(users.id, userId))
    .returning();

  return updated;
}
