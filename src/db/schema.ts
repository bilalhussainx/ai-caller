import { pgTable, uuid, varchar, text, boolean, timestamp, integer, decimal, jsonb, time } from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// Users table - authentication
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: varchar('email', { length: 255 }).unique().notNull(),
  passwordHash: varchar('password_hash', { length: 255 }), // NULL for OAuth-only users
  googleId: varchar('google_id', { length: 255 }).unique(),
  emailVerified: boolean('email_verified').default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

// Business profiles - one per user
export const businesses = pgTable('businesses', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).unique().notNull(),
  name: varchar('name', { length: 255 }).notNull(),
  timezone: varchar('timezone', { length: 100 }).default('America/New_York'),
  hoursStart: time('hours_start').default('09:00'),
  hoursEnd: time('hours_end').default('17:00'),
  appointmentDurationMinutes: integer('appointment_duration_minutes').default(30),
  workingDays: integer('working_days').array().default([1, 2, 3, 4, 5]), // Monday=1
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

// Phone numbers - Twilio numbers assigned to businesses
export const phoneNumbers = pgTable('phone_numbers', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').references(() => businesses.id, { onDelete: 'set null' }),
  twilioSid: varchar('twilio_sid', { length: 64 }).unique().notNull(),
  phoneNumber: varchar('phone_number', { length: 20 }).unique().notNull(),
  friendlyName: varchar('friendly_name', { length: 255 }),
  status: varchar('status', { length: 20 }).default('active'), // active, suspended, released
  monthlyCost: decimal('monthly_cost', { precision: 10, scale: 2 }),
  provisionedAt: timestamp('provisioned_at', { withTimezone: true }).defaultNow(),
  releasedAt: timestamp('released_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

// Google Calendar OAuth tokens - per user
export const googleOAuthTokens = pgTable('google_oauth_tokens', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).unique().notNull(),
  accessToken: text('access_token').notNull(),
  refreshToken: text('refresh_token').notNull(),
  tokenExpiry: timestamp('token_expiry', { withTimezone: true }),
  calendarId: varchar('calendar_id', { length: 255 }).default('primary'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

// Appointments - for tracking and analytics
export const appointments = pgTable('appointments', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').references(() => businesses.id, { onDelete: 'cascade' }).notNull(),
  googleEventId: varchar('google_event_id', { length: 255 }),
  callerName: varchar('caller_name', { length: 255 }),
  callerPhone: varchar('caller_phone', { length: 20 }),
  purpose: text('purpose'),
  startTime: timestamp('start_time', { withTimezone: true }).notNull(),
  endTime: timestamp('end_time', { withTimezone: true }).notNull(),
  status: varchar('status', { length: 20 }).default('confirmed'), // confirmed, cancelled, completed
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

// Call sessions - replaces in-memory Map
export const callSessions = pgTable('call_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  callSid: varchar('call_sid', { length: 64 }).unique().notNull(),
  businessId: uuid('business_id').references(() => businesses.id, { onDelete: 'cascade' }).notNull(),
  callerPhone: varchar('caller_phone', { length: 20 }).notNull(),
  state: jsonb('state').notNull().default({ step: 'greeting' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
});

// Subscriptions - for billing
export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).unique().notNull(),
  status: varchar('status', { length: 20 }).default('active'), // active, cancelled, past_due, trialing
  plan: varchar('plan', { length: 50 }).default('basic'),
  stripeCustomerId: varchar('stripe_customer_id', { length: 255 }),
  stripeSubscriptionId: varchar('stripe_subscription_id', { length: 255 }),
  currentPeriodStart: timestamp('current_period_start', { withTimezone: true }),
  currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

// Relations
export const usersRelations = relations(users, ({ one }) => ({
  business: one(businesses, {
    fields: [users.id],
    references: [businesses.userId],
  }),
  googleOAuthTokens: one(googleOAuthTokens, {
    fields: [users.id],
    references: [googleOAuthTokens.userId],
  }),
  subscription: one(subscriptions, {
    fields: [users.id],
    references: [subscriptions.userId],
  }),
}));

export const businessesRelations = relations(businesses, ({ one, many }) => ({
  user: one(users, {
    fields: [businesses.userId],
    references: [users.id],
  }),
  phoneNumbers: many(phoneNumbers),
  appointments: many(appointments),
  callSessions: many(callSessions),
}));

export const phoneNumbersRelations = relations(phoneNumbers, ({ one }) => ({
  business: one(businesses, {
    fields: [phoneNumbers.businessId],
    references: [businesses.id],
  }),
}));

export const appointmentsRelations = relations(appointments, ({ one }) => ({
  business: one(businesses, {
    fields: [appointments.businessId],
    references: [businesses.id],
  }),
}));

export const callSessionsRelations = relations(callSessions, ({ one }) => ({
  business: one(businesses, {
    fields: [callSessions.businessId],
    references: [businesses.id],
  }),
}));

// Type exports for use in services
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Business = typeof businesses.$inferSelect;
export type NewBusiness = typeof businesses.$inferInsert;
export type PhoneNumber = typeof phoneNumbers.$inferSelect;
export type NewPhoneNumber = typeof phoneNumbers.$inferInsert;
export type GoogleOAuthToken = typeof googleOAuthTokens.$inferSelect;
export type NewGoogleOAuthToken = typeof googleOAuthTokens.$inferInsert;
export type Appointment = typeof appointments.$inferSelect;
export type NewAppointment = typeof appointments.$inferInsert;
export type CallSession = typeof callSessions.$inferSelect;
export type NewCallSession = typeof callSessions.$inferInsert;
export type Subscription = typeof subscriptions.$inferSelect;
export type NewSubscription = typeof subscriptions.$inferInsert;
