import { google, calendar_v3 } from 'googleapis';
import { config } from '../config/env';
import { TimeSlot } from '../types';
import { formatSlot } from '../utils/timeSlots';
import { db } from '../db';
import { googleOAuthTokens, appointments } from '../db/schema';
import { eq } from 'drizzle-orm';
import { TenantContext } from '../middleware/tenantResolver';

// Business context for calendar operations
export interface BusinessContext {
  timezone: string;
  hoursStart: string;
  hoursEnd: string;
  appointmentDurationMinutes: number;
  workingDays: number[];
}

// Google OAuth token context
export interface TokenContext {
  id: string;
  accessToken: string;
  refreshToken: string;
  tokenExpiry: Date | null;
  calendarId: string;
}

// Create an OAuth2 client for a specific user
export function createOAuth2Client(tokens: TokenContext) {
  const oauth2Client = new google.auth.OAuth2(
    config.google.clientId,
    config.google.clientSecret,
    config.google.redirectUri
  );

  oauth2Client.setCredentials({
    access_token: tokens.accessToken,
    refresh_token: tokens.refreshToken,
    expiry_date: tokens.tokenExpiry?.getTime(),
  });

  // Handle token refresh - update database when tokens are refreshed
  oauth2Client.on('tokens', async (newTokens) => {
    try {
      await db
        .update(googleOAuthTokens)
        .set({
          accessToken: newTokens.access_token || tokens.accessToken,
          tokenExpiry: newTokens.expiry_date ? new Date(newTokens.expiry_date) : null,
          updatedAt: new Date(),
        })
        .where(eq(googleOAuthTokens.id, tokens.id));
      console.log('OAuth tokens refreshed and saved');
    } catch (error) {
      console.error('Failed to save refreshed tokens:', error);
    }
  });

  return oauth2Client;
}

// Create a calendar client for a specific user
export function createCalendarClient(tokens: TokenContext): calendar_v3.Calendar {
  const oauth2Client = createOAuth2Client(tokens);
  return google.calendar({ version: 'v3', auth: oauth2Client });
}

// Get available slots for a specific business/user
export async function getAvailableSlots(
  tokens: TokenContext,
  business: BusinessContext,
  daysAhead: number = 7
): Promise<TimeSlot[]> {
  const calendar = createCalendarClient(tokens);

  const now = new Date();
  const endDate = new Date();
  endDate.setDate(endDate.getDate() + daysAhead);

  // Get busy times from calendar
  const busyResponse = await calendar.freebusy.query({
    requestBody: {
      timeMin: now.toISOString(),
      timeMax: endDate.toISOString(),
      timeZone: business.timezone,
      items: [{ id: tokens.calendarId }],
    },
  });

  const calendarData = busyResponse.data.calendars?.[tokens.calendarId];
  const busySlots = calendarData?.busy || [];

  // Generate available slots based on business hours
  const availableSlots: TimeSlot[] = [];
  const current = new Date(now);

  // Convert working days to JavaScript day format (0 = Sunday, 1 = Monday, etc.)
  const jsWorkingDays = business.workingDays.map((d) => (d === 7 ? 0 : d));

  while (current < endDate) {
    // Skip non-working days
    if (!jsWorkingDays.includes(current.getDay())) {
      current.setDate(current.getDate() + 1);
      current.setHours(0, 0, 0, 0);
      continue;
    }

    // Parse business hours
    const [startHour, startMin] = business.hoursStart.split(':').map(Number);
    const [endHour, endMin] = business.hoursEnd.split(':').map(Number);

    const dayStart = new Date(current);
    dayStart.setHours(startHour ?? 9, startMin ?? 0, 0, 0);

    const dayEnd = new Date(current);
    dayEnd.setHours(endHour ?? 17, endMin ?? 0, 0, 0);

    let slotStart = new Date(Math.max(dayStart.getTime(), now.getTime()));

    while (slotStart < dayEnd) {
      const slotEnd = new Date(slotStart);
      slotEnd.setMinutes(slotEnd.getMinutes() + business.appointmentDurationMinutes);

      // Check if slot conflicts with busy times
      const isAvailable = !busySlots.some((busy) => {
        if (!busy.start || !busy.end) return false;
        const busyStart = new Date(busy.start);
        const busyEnd = new Date(busy.end);
        return slotStart < busyEnd && slotEnd > busyStart;
      });

      if (isAvailable && slotEnd <= dayEnd) {
        availableSlots.push({
          start: new Date(slotStart),
          end: new Date(slotEnd),
          formatted: formatSlot(slotStart, business.timezone),
        });
      }

      slotStart.setMinutes(slotStart.getMinutes() + business.appointmentDurationMinutes);
    }

    current.setDate(current.getDate() + 1);
    current.setHours(0, 0, 0, 0);
  }

  return availableSlots.slice(0, 10); // Return top 10 slots
}

// Create an appointment for a specific business/user
export async function createAppointment(
  tokens: TokenContext,
  business: BusinessContext,
  businessId: string,
  slot: TimeSlot,
  callerName: string,
  callerPhone: string,
  purpose: string
): Promise<calendar_v3.Schema$Event> {
  const calendar = createCalendarClient(tokens);

  // Create event in Google Calendar
  const event = await calendar.events.insert({
    calendarId: tokens.calendarId,
    requestBody: {
      summary: `Appointment: ${callerName}`,
      description: `Phone: ${callerPhone}\nPurpose: ${purpose}\nBooked via AI Assistant`,
      start: {
        dateTime: slot.start.toISOString(),
        timeZone: business.timezone,
      },
      end: {
        dateTime: slot.end.toISOString(),
        timeZone: business.timezone,
      },
      reminders: {
        useDefault: false,
        overrides: [
          { method: 'email', minutes: 60 },
          { method: 'popup', minutes: 15 },
        ],
      },
    },
  });

  // Save appointment to database
  await db.insert(appointments).values({
    businessId,
    googleEventId: event.data.id || undefined,
    callerName,
    callerPhone,
    purpose,
    startTime: slot.start,
    endTime: slot.end,
    status: 'confirmed',
  });

  return event.data;
}

// Helper function to get slots using tenant context
export async function getAvailableSlotsForTenant(
  tenant: TenantContext,
  daysAhead: number = 7
): Promise<TimeSlot[]> {
  if (!tenant.googleTokens) {
    throw new Error('Google Calendar not connected');
  }

  return getAvailableSlots(
    tenant.googleTokens,
    {
      timezone: tenant.business.timezone,
      hoursStart: tenant.business.hoursStart,
      hoursEnd: tenant.business.hoursEnd,
      appointmentDurationMinutes: tenant.business.appointmentDurationMinutes,
      workingDays: tenant.business.workingDays,
    },
    daysAhead
  );
}

// Helper function to create appointment using tenant context
export async function createAppointmentForTenant(
  tenant: TenantContext,
  slot: TimeSlot,
  callerName: string,
  callerPhone: string,
  purpose: string
): Promise<calendar_v3.Schema$Event> {
  if (!tenant.googleTokens) {
    throw new Error('Google Calendar not connected');
  }

  return createAppointment(
    tenant.googleTokens,
    {
      timezone: tenant.business.timezone,
      hoursStart: tenant.business.hoursStart,
      hoursEnd: tenant.business.hoursEnd,
      appointmentDurationMinutes: tenant.business.appointmentDurationMinutes,
      workingDays: tenant.business.workingDays,
    },
    tenant.business.id,
    slot,
    callerName,
    callerPhone,
    purpose
  );
}

// ============================================
// Legacy support - single user mode (for backward compatibility)
// ============================================

const legacyOAuth2Client = new google.auth.OAuth2(
  config.google.clientId,
  config.google.clientSecret,
  config.google.redirectUri
);

legacyOAuth2Client.setCredentials({
  refresh_token: config.google.refreshToken,
});

const legacyCalendar = google.calendar({ version: 'v3', auth: legacyOAuth2Client });

// Legacy getAvailableSlots for backward compatibility
export async function getAvailableSlotsLegacy(daysAhead: number = 7): Promise<TimeSlot[]> {
  const now = new Date();
  const endDate = new Date();
  endDate.setDate(endDate.getDate() + daysAhead);

  const busyResponse = await legacyCalendar.freebusy.query({
    requestBody: {
      timeMin: now.toISOString(),
      timeMax: endDate.toISOString(),
      items: [{ id: config.google.calendarId }],
    },
  });

  const calendarData = busyResponse.data.calendars?.[config.google.calendarId];
  const busySlots = calendarData?.busy || [];

  const availableSlots: TimeSlot[] = [];
  const current = new Date(now);

  while (current < endDate) {
    if (current.getDay() === 0 || current.getDay() === 6) {
      current.setDate(current.getDate() + 1);
      current.setHours(0, 0, 0, 0);
      continue;
    }

    const [startHour, startMin] = config.business.hoursStart.split(':').map(Number);
    const [endHour, endMin] = config.business.hoursEnd.split(':').map(Number);

    const dayStart = new Date(current);
    dayStart.setHours(startHour ?? 9, startMin ?? 0, 0, 0);

    const dayEnd = new Date(current);
    dayEnd.setHours(endHour ?? 17, endMin ?? 0, 0, 0);

    let slotStart = new Date(Math.max(dayStart.getTime(), now.getTime()));

    while (slotStart < dayEnd) {
      const slotEnd = new Date(slotStart);
      slotEnd.setMinutes(slotEnd.getMinutes() + config.business.appointmentDuration);

      const isAvailable = !busySlots.some((busy) => {
        if (!busy.start || !busy.end) return false;
        const busyStart = new Date(busy.start);
        const busyEnd = new Date(busy.end);
        return slotStart < busyEnd && slotEnd > busyStart;
      });

      if (isAvailable && slotEnd <= dayEnd) {
        availableSlots.push({
          start: new Date(slotStart),
          end: new Date(slotEnd),
          formatted: formatSlot(slotStart, config.business.timezone),
        });
      }

      slotStart.setMinutes(slotStart.getMinutes() + config.business.appointmentDuration);
    }

    current.setDate(current.getDate() + 1);
    current.setHours(0, 0, 0, 0);
  }

  return availableSlots.slice(0, 10);
}

export async function createAppointmentLegacy(
  slot: TimeSlot,
  callerName: string,
  callerPhone: string,
  purpose: string
): Promise<calendar_v3.Schema$Event> {
  const event = await legacyCalendar.events.insert({
    calendarId: config.google.calendarId,
    requestBody: {
      summary: `Appointment: ${callerName}`,
      description: `Phone: ${callerPhone}\nPurpose: ${purpose}\nBooked via AI Assistant`,
      start: {
        dateTime: slot.start.toISOString(),
        timeZone: config.business.timezone,
      },
      end: {
        dateTime: slot.end.toISOString(),
        timeZone: config.business.timezone,
      },
      reminders: {
        useDefault: false,
        overrides: [
          { method: 'email', minutes: 60 },
          { method: 'popup', minutes: 15 },
        ],
      },
    },
  });

  return event.data;
}

export { legacyOAuth2Client as oauth2Client };
