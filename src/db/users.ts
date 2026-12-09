import { eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

export function sanitizeUserForClient<T extends Record<string, any>>(userRow: T) {
  const { passwordHash: _omitted, ...safe } = userRow;
  return safe;
}

export async function getUserById(userId: number) {
  const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return row || null;
}

export async function findUserByLogin(identifier: string) {
  const clean = identifier.trim().replace(/^@+/, '').toLowerCase();
  if (!clean) return null;
  const rows = await db
    .select()
    .from(users)
    .where(sql`lower(${users.username}) = ${clean} OR lower(${users.email}) = ${clean}`)
    .limit(1);
  return rows[0] || null;
}

export async function registerPasswordUser(params: {
  username: string;
  passwordHash: string;
  displayName?: string;
  email?: string;
}) {
  const existing = await findUserByLogin(params.username);
  if (existing) {
    throw new Error('That username is already taken.');
  }

  // First custom username account (or owner email) receives Security Desk privileges
  const existingPasswordUsers = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`${users.passwordHash} IS NOT NULL`)
    .limit(1);

  const normalizedEmail = (params.email || `${params.username}@campus.local`).trim().toLowerCase();
  const isOwner =
    normalizedEmail === 'saikrishnanaik637@gmail.com' || existingPasswordUsers.length === 0;

  const uid = `user-${params.username}`;
  const displayName = (params.displayName || params.username).trim().slice(0, 80);
  const hashNum = Math.abs(uid.split('').reduce((a, c) => a + c.charCodeAt(0), 0)) % 9000 + 1000;

  const [created] = await db
    .insert(users)
    .values({
      uid,
      username: params.username,
      passwordHash: params.passwordHash,
      email: normalizedEmail,
      displayName,
      role: isOwner ? 'security_admin' : 'member',
      campusId: `NB-2026-${hashNum}`,
      department: isOwner ? 'Security Dispatch & Administration' : 'Community Member',
      avatarColor: '#b45309',
      preferredHandoff: 'smart_locker',
      verifiedPerson: true,
      recoveriesCount: 0,
    })
    .returning();

  return created;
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
