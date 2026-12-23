import { relations } from 'drizzle-orm';
import { index, integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// Stores only meeting session metadata and start/end timestamps (no chat message content).
export const meetingSessions = pgTable(
  'meeting_sessions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    roomCode: text('room_code').notNull(),
    title: text('title').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('meeting_sessions_user_started_idx').on(table.userId, table.startedAt)],
);

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(meetingSessions),
}));

export const meetingSessionsRelations = relations(meetingSessions, ({ one }) => ({
  user: one(users, {
    fields: [meetingSessions.userId],
    references: [users.id],
  }),
}));
