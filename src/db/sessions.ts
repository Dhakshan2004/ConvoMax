import { and, desc, eq, isNull } from 'drizzle-orm';
import type { MeetingSessionRecord } from '../../shared/protocol.ts';
import { db } from './index.ts';
import { meetingSessions, users } from './schema.ts';

function toSessionRecord(row: {
  id: number;
  roomCode: string;
  title: string;
  startedAt: Date;
  endedAt: Date | null;
}): MeetingSessionRecord {
  return {
    id: row.id,
    roomCode: row.roomCode,
    title: row.title,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt ? row.endedAt.toISOString() : null,
  };
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null,
) {
  try {
    const cleanName = displayName ? displayName.trim().slice(0, 80) : null;
    const [row] = await db
      .insert(users)
      .values({ uid, email, displayName: cleanName })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, displayName: cleanName },
      })
      .returning();
    return row;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Unable to save user profile right now.', { cause: error });
  }
}

export async function startMeetingSession(
  uid: string,
  email: string,
  displayName: string | null | undefined,
  roomCode: string,
  title: string,
): Promise<MeetingSessionRecord> {
  try {
    const user = await getOrCreateUser(uid, email, displayName);
    const [created] = await db
      .insert(meetingSessions)
      .values({
        userId: user.id,
        roomCode,
        title,
        startedAt: new Date(),
      })
      .returning({
        id: meetingSessions.id,
        roomCode: meetingSessions.roomCode,
        title: meetingSessions.title,
        startedAt: meetingSessions.startedAt,
        endedAt: meetingSessions.endedAt,
      });
    return toSessionRecord(created);
  } catch (error) {
    if (error instanceof Error && error.message === 'Unable to save user profile right now.') {
      throw error;
    }
    console.error('Database session start failed:', error);
    throw new Error('Unable to start meeting session record.', { cause: error });
  }
}

export async function endMeetingSession(
  uid: string,
  sessionId: number,
): Promise<MeetingSessionRecord | null> {
  try {
    const [existing] = await db
      .select({
        id: meetingSessions.id,
        userId: meetingSessions.userId,
        roomCode: meetingSessions.roomCode,
        title: meetingSessions.title,
        startedAt: meetingSessions.startedAt,
        endedAt: meetingSessions.endedAt,
      })
      .from(meetingSessions)
      .innerJoin(users, eq(meetingSessions.userId, users.id))
      .where(and(eq(meetingSessions.id, sessionId), eq(users.uid, uid)))
      .limit(1);

    if (!existing) {
      return null;
    }

    if (existing.endedAt) {
      return toSessionRecord(existing);
    }

    const [updated] = await db
      .update(meetingSessions)
      .set({ endedAt: new Date() })
      .where(
        and(
          eq(meetingSessions.id, sessionId),
          eq(meetingSessions.userId, existing.userId),
          isNull(meetingSessions.endedAt),
        ),
      )
      .returning({
        id: meetingSessions.id,
        roomCode: meetingSessions.roomCode,
        title: meetingSessions.title,
        startedAt: meetingSessions.startedAt,
        endedAt: meetingSessions.endedAt,
      });

    return toSessionRecord(updated ?? existing);
  } catch (error) {
    console.error('Database session end failed:', error);
    throw new Error('Unable to update meeting session record.', { cause: error });
  }
}

export async function isSessionOwnedByUser(uid: string, sessionId: number): Promise<boolean> {
  try {
    const [existing] = await db
      .select({ id: meetingSessions.id })
      .from(meetingSessions)
      .innerJoin(users, eq(meetingSessions.userId, users.id))
      .where(and(eq(meetingSessions.id, sessionId), eq(users.uid, uid)))
      .limit(1);
    return Boolean(existing);
  } catch (error) {
    console.error('Database session ownership check failed:', error);
    throw new Error('Unable to verify session ownership.', { cause: error });
  }
}

export async function deleteMeetingSession(uid: string, sessionId: number): Promise<boolean> {
  try {
    const [user] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    if (!user) return false;

    const deleted = await db
      .delete(meetingSessions)
      .where(and(eq(meetingSessions.id, sessionId), eq(meetingSessions.userId, user.id)))
      .returning({ id: meetingSessions.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database session delete failed:', error);
    throw new Error('Unable to delete meeting session record.', { cause: error });
  }
}

export async function listSessionsForUser(uid: string): Promise<MeetingSessionRecord[]> {
  try {
    const rows = await db
      .select({
        id: meetingSessions.id,
        roomCode: meetingSessions.roomCode,
        title: meetingSessions.title,
        startedAt: meetingSessions.startedAt,
        endedAt: meetingSessions.endedAt,
      })
      .from(meetingSessions)
      .innerJoin(users, eq(meetingSessions.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(meetingSessions.startedAt))
      .limit(100);

    return rows.map(toSessionRecord);
  } catch (error) {
    console.error('Database session history query failed:', error);
    throw new Error('Unable to load meeting history right now.', { cause: error });
  }
}
