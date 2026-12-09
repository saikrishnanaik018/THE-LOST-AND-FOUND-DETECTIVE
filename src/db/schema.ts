import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  vector,
} from 'drizzle-orm/pg-core';

export interface HiddenDetail {
  id: string;
  label: string;
  answer: string;
  questionPrompt: string;
}

export interface VerificationQuestion {
  id: string;
  question: string;
  targetDetailLabel: string;
  hint?: string;
}

export interface VerificationMessage {
  id: string;
  role: 'agent' | 'claimant';
  text: string;
  timestamp: string;
  questionId?: string;
  evaluation?: {
    passed: boolean;
    score: number;
    feedback: string;
  };
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  username: text('username'),
  passwordHash: text('password_hash'),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('Campus Member'),
  role: text('role').notNull().default('member'), // 'member' | 'security_admin'
  campusId: text('campus_id').notNull().default('NB-2026-0104'),
  department: text('department').notNull().default('Computer Science & Design'),
  phone: text('phone').notNull().default(''),
  bio: text('bio').notNull().default('Active community member.'),
  avatarColor: text('avatar_color').notNull().default('#b45309'),
  preferredHandoff: text('preferred_handoff').notNull().default('smart_locker'),
  verifiedPerson: boolean('verified_person').notNull().default(true),
  recoveriesCount: integer('recoveries_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const watchlistAlerts = pgTable('watchlist_alerts', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  zoneId: text('zone_id').notNull(),
  itemId: integer('item_id'),
  label: text('label').notNull(),
  notifyLiveLocation: boolean('notify_live_location').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const items = pgTable('items', {
  id: serial('id').primaryKey(),
  caseCode: text('case_code').notNull().unique(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  type: text('type').notNull(), // 'lost' | 'found'
  status: text('status').notNull().default('scanning'), // 'scanning' | 'matched' | 'verifying' | 'recovered' | 'disputed'
  title: text('title').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(),
  brand: text('brand').notNull().default('Unbranded'),
  primaryColor: text('primary_color').notNull().default('Unknown'),
  secondaryColor: text('secondary_color').notNull().default('None'),
  distinguishingMarks: text('distinguishing_marks').notNull().default(''),
  serialNumber: text('serial_number').notNull().default(''),
  condition: text('condition').notNull().default('Good'),
  estimatedValueUsd: integer('estimated_value_usd').notNull().default(50),
  highValue: boolean('high_value').notNull().default(false),
  aiTags: jsonb('ai_tags').$type<string[]>().notNull().default([]),
  hiddenDetails: jsonb('hidden_details').$type<HiddenDetail[]>().notNull().default([]),
  imageUrl: text('image_url').notNull(),
  locationZone: text('location_zone').notNull(),
  locationName: text('location_name').notNull(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  occurredAt: timestamp('occurred_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const embeddings = pgTable('embeddings', {
  id: serial('id').primaryKey(),
  itemId: integer('item_id')
    .references(() => items.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  model: text('model').notNull().default('gemini-embedding-2'),
  embedding: vector('embedding', { dimensions: 768 }).notNull(),
  summaryText: text('summary_text').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const matches = pgTable('matches', {
  id: serial('id').primaryKey(),
  lostItemId: integer('lost_item_id')
    .references(() => items.id, { onDelete: 'cascade' })
    .notNull(),
  foundItemId: integer('found_item_id')
    .references(() => items.id, { onDelete: 'cascade' })
    .notNull(),
  confidenceScore: integer('confidence_score').notNull(),
  visualSimilarity: integer('visual_similarity').notNull(),
  spatialScore: integer('spatial_score').notNull(),
  temporalScore: integer('temporal_score').notNull(),
  reasoning: text('reasoning').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'verifying' | 'verified' | 'rejected' | 'disputed'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const verificationSessions = pgTable('verification_sessions', {
  id: serial('id').primaryKey(),
  matchId: integer('match_id')
    .references(() => matches.id, { onDelete: 'cascade' })
    .notNull(),
  claimantUserId: integer('claimant_user_id')
    .references(() => users.id)
    .notNull(),
  status: text('status').notNull().default('in_progress'), // 'in_progress' | 'passed' | 'failed' | 'escalated' | 'resolved'
  questions: jsonb('questions').$type<VerificationQuestion[]>().notNull().default([]),
  messages: jsonb('messages').$type<VerificationMessage[]>().notNull().default([]),
  currentQuestionIndex: integer('current_question_index').notNull().default(0),
  score: integer('score').notNull().default(0),
  handoffType: text('handoff_type').notNull().default('smart_locker'), // 'security_desk' | 'smart_locker' | 'supervised_meetup'
  handoffLocation: text('handoff_location').notNull().default('Northbridge Central Security Desk · Locker Bank B'),
  handoffCode: text('handoff_code'),
  handoffScheduledAt: timestamp('handoff_scheduled_at'),
  disputeNote: text('dispute_note'),
  unlockedAt: timestamp('unlocked_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  items: many(items),
  verificationSessions: many(verificationSessions),
  watchlistAlerts: many(watchlistAlerts),
}));

export const watchlistAlertsRelations = relations(watchlistAlerts, ({ one }) => ({
  user: one(users, {
    fields: [watchlistAlerts.userId],
    references: [users.id],
  }),
}));

export const itemsRelations = relations(items, ({ one, many }) => ({
  author: one(users, {
    fields: [items.userId],
    references: [users.id],
  }),
  embeddingRecord: one(embeddings, {
    fields: [items.id],
    references: [embeddings.itemId],
  }),
  lostMatches: many(matches, { relationName: 'lostItemMatches' }),
  foundMatches: many(matches, { relationName: 'foundItemMatches' }),
}));

export const embeddingsRelations = relations(embeddings, ({ one }) => ({
  item: one(items, {
    fields: [embeddings.itemId],
    references: [items.id],
  }),
}));

export const matchesRelations = relations(matches, ({ one, many }) => ({
  lostItem: one(items, {
    fields: [matches.lostItemId],
    references: [items.id],
    relationName: 'lostItemMatches',
  }),
  foundItem: one(items, {
    fields: [matches.foundItemId],
    references: [items.id],
    relationName: 'foundItemMatches',
  }),
  verificationSessions: many(verificationSessions),
}));

export const verificationSessionsRelations = relations(verificationSessions, ({ one }) => ({
  match: one(matches, {
    fields: [verificationSessions.matchId],
    references: [matches.id],
  }),
  claimant: one(users, {
    fields: [verificationSessions.claimantUserId],
    references: [users.id],
  }),
}));
