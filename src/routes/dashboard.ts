import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { google } from 'googleapis';
import { requireAuth, requireAuthWithBusiness } from '../middleware/auth';
import { BusinessService } from '../services/business.service';
import { PhoneService } from '../services/phone.service';
import { db } from '../db';
import { appointments, googleOAuthTokens, phoneNumbers, businesses } from '../db/schema';
import { eq, desc, and, gte, lte } from 'drizzle-orm';
import { config } from '../config/env';

const router = Router();

// All dashboard routes require authentication
router.use(requireAuth);

// ============================================
// Business Settings
// ============================================

// GET /api/dashboard/business - Get business settings
router.get('/business', async (req: Request, res: Response) => {
  try {
    const business = await BusinessService.getByUserId(req.user!.id);

    if (!business) {
      res.status(404).json({ error: 'Business not found' });
      return;
    }

    res.json({ business });
  } catch (error) {
    console.error('Get business error:', error);
    res.status(500).json({ error: 'Failed to get business' });
  }
});

// PUT /api/dashboard/business - Update business settings
router.put('/business', async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(255).optional(),
      timezone: z.string().optional(),
      hoursStart: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/).optional(),
      hoursEnd: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/).optional(),
      appointmentDurationMinutes: z.number().min(15).max(480).optional(),
      workingDays: z.array(z.number().min(1).max(7)).optional(),
    });

    const parsed = schema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        error: 'Validation failed',
        details: parsed.error.issues,
      });
      return;
    }

    // Validate business hours if both provided
    if (parsed.data.hoursStart && parsed.data.hoursEnd) {
      if (!BusinessService.validateBusinessHours(parsed.data.hoursStart, parsed.data.hoursEnd)) {
        res.status(400).json({ error: 'End time must be after start time' });
        return;
      }
    }

    const business = await BusinessService.update(req.user!.id, parsed.data);

    if (!business) {
      res.status(404).json({ error: 'Business not found' });
      return;
    }

    res.json({ business });
  } catch (error) {
    console.error('Update business error:', error);
    res.status(500).json({ error: 'Failed to update business' });
  }
});

// ============================================
// Phone Numbers
// ============================================

// GET /api/dashboard/phone/search - Search available phone numbers
router.get('/phone/search', async (req: Request, res: Response) => {
  try {
    const { areaCode, country } = req.query;

    if (!areaCode || typeof areaCode !== 'string') {
      res.status(400).json({ error: 'Area code is required' });
      return;
    }

    const numbers = await PhoneService.searchAvailableNumbers(
      areaCode,
      (typeof country === 'string' ? country : 'US')
    );

    res.json({ numbers });
  } catch (error) {
    console.error('Search numbers error:', error);
    res.status(500).json({ error: 'Failed to search available numbers' });
  }
});

// POST /api/dashboard/phone/provision - Provision a phone number
router.post('/phone/provision', async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      phoneNumber: z.string().regex(/^\+[1-9]\d{1,14}$/),
    });

    const parsed = schema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        error: 'Validation failed',
        details: parsed.error.issues,
      });
      return;
    }

    const business = await BusinessService.getByUserId(req.user!.id);

    if (!business) {
      res.status(404).json({ error: 'Business not found' });
      return;
    }

    const number = await PhoneService.provisionNumber(business.id, parsed.data.phoneNumber);

    res.status(201).json({ number });
  } catch (error: any) {
    console.error('Provision number error:', error);
    res.status(400).json({ error: error.message || 'Failed to provision number' });
  }
});

// GET /api/dashboard/phone - Get user's phone numbers
router.get('/phone', async (req: Request, res: Response) => {
  try {
    const business = await BusinessService.getByUserId(req.user!.id);

    if (!business) {
      res.status(404).json({ error: 'Business not found' });
      return;
    }

    const numbers = await PhoneService.getBusinessNumbers(business.id);

    res.json({ numbers });
  } catch (error) {
    console.error('Get phone numbers error:', error);
    res.status(500).json({ error: 'Failed to get phone numbers' });
  }
});

// DELETE /api/dashboard/phone/:id - Release a phone number
router.delete('/phone/:id', async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;

    const business = await BusinessService.getByUserId(req.user!.id);

    if (!business) {
      res.status(404).json({ error: 'Business not found' });
      return;
    }

    await PhoneService.releaseNumber(id, business.id);

    res.json({ success: true });
  } catch (error: any) {
    console.error('Release number error:', error);
    res.status(400).json({ error: error.message || 'Failed to release number' });
  }
});

// ============================================
// Google Calendar
// ============================================

// GET /api/dashboard/calendar/auth-url - Get Google OAuth URL
router.get('/calendar/auth-url', (req: Request, res: Response) => {
  const oauth2Client = new google.auth.OAuth2(
    config.google.clientId,
    config.google.clientSecret,
    `${config.baseUrl}/api/dashboard/calendar/callback`
  );

  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: [
      'https://www.googleapis.com/auth/calendar.readonly',
      'https://www.googleapis.com/auth/calendar.events',
    ],
    prompt: 'consent',
    state: req.user!.id, // Pass user ID in state
  });

  res.json({ authUrl });
});

// GET /api/dashboard/calendar/callback - Google OAuth callback
router.get('/calendar/callback', async (req: Request, res: Response) => {
  try {
    const { code, state: userId } = req.query;

    if (!code || typeof code !== 'string') {
      res.redirect(`${config.frontendUrl}/dashboard/calendar?error=no_code`);
      return;
    }

    const oauth2Client = new google.auth.OAuth2(
      config.google.clientId,
      config.google.clientSecret,
      `${config.baseUrl}/api/dashboard/calendar/callback`
    );

    // Exchange code for tokens
    const { tokens } = await oauth2Client.getToken(code);

    if (!tokens.refresh_token) {
      res.redirect(`${config.frontendUrl}/dashboard/calendar?error=no_refresh_token`);
      return;
    }

    // Save tokens to database
    await db
      .insert(googleOAuthTokens)
      .values({
        userId: userId as string,
        accessToken: tokens.access_token!,
        refreshToken: tokens.refresh_token,
        tokenExpiry: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
        calendarId: 'primary',
      })
      .onConflictDoUpdate({
        target: googleOAuthTokens.userId,
        set: {
          accessToken: tokens.access_token!,
          refreshToken: tokens.refresh_token,
          tokenExpiry: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
          updatedAt: new Date(),
        },
      });

    res.redirect(`${config.frontendUrl}/dashboard/calendar?success=true`);
  } catch (error) {
    console.error('Calendar callback error:', error);
    res.redirect(`${config.frontendUrl}/dashboard/calendar?error=auth_failed`);
  }
});

// GET /api/dashboard/calendar/status - Check calendar connection status
router.get('/calendar/status', async (req: Request, res: Response) => {
  try {
    const [tokens] = await db
      .select()
      .from(googleOAuthTokens)
      .where(eq(googleOAuthTokens.userId, req.user!.id))
      .limit(1);

    res.json({
      connected: !!tokens,
      calendarId: tokens?.calendarId || null,
    });
  } catch (error) {
    console.error('Calendar status error:', error);
    res.status(500).json({ error: 'Failed to get calendar status' });
  }
});

// DELETE /api/dashboard/calendar/disconnect - Disconnect Google Calendar
router.delete('/calendar/disconnect', async (req: Request, res: Response) => {
  try {
    await db
      .delete(googleOAuthTokens)
      .where(eq(googleOAuthTokens.userId, req.user!.id));

    res.json({ success: true });
  } catch (error) {
    console.error('Disconnect calendar error:', error);
    res.status(500).json({ error: 'Failed to disconnect calendar' });
  }
});

// ============================================
// Appointments
// ============================================

// GET /api/dashboard/appointments - Get appointments
router.get('/appointments', async (req: Request, res: Response) => {
  try {
    const business = await BusinessService.getByUserId(req.user!.id);

    if (!business) {
      res.status(404).json({ error: 'Business not found' });
      return;
    }

    const { from, to, status } = req.query;

    let query = db
      .select()
      .from(appointments)
      .where(eq(appointments.businessId, business.id))
      .orderBy(desc(appointments.startTime));

    // Apply filters - this is a simplified version
    // In production, you'd use proper query building
    const result = await query.limit(100);

    res.json({ appointments: result });
  } catch (error) {
    console.error('Get appointments error:', error);
    res.status(500).json({ error: 'Failed to get appointments' });
  }
});

// ============================================
// Analytics / Overview
// ============================================

// GET /api/dashboard/overview - Get dashboard overview stats
router.get('/overview', async (req: Request, res: Response) => {
  try {
    const business = await BusinessService.getByUserId(req.user!.id);

    if (!business) {
      res.status(404).json({ error: 'Business not found' });
      return;
    }

    // Get phone number
    const [phone] = await db
      .select()
      .from(phoneNumbers)
      .where(
        and(
          eq(phoneNumbers.businessId, business.id),
          eq(phoneNumbers.status, 'active')
        )
      )
      .limit(1);

    // Get calendar status
    const [calendarToken] = await db
      .select()
      .from(googleOAuthTokens)
      .where(eq(googleOAuthTokens.userId, req.user!.id))
      .limit(1);

    // Get appointment count (last 30 days)
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const appointmentList = await db
      .select()
      .from(appointments)
      .where(
        and(
          eq(appointments.businessId, business.id),
          gte(appointments.createdAt, thirtyDaysAgo)
        )
      );

    res.json({
      business: {
        name: business.name,
        timezone: business.timezone,
        hours: `${business.hoursStart} - ${business.hoursEnd}`,
      },
      phone: phone ? {
        number: phone.phoneNumber,
        status: phone.status,
      } : null,
      calendar: {
        connected: !!calendarToken,
      },
      stats: {
        appointmentsLast30Days: appointmentList.length,
        upcomingAppointments: appointmentList.filter(
          (a) => new Date(a.startTime) > new Date()
        ).length,
      },
    });
  } catch (error) {
    console.error('Get overview error:', error);
    res.status(500).json({ error: 'Failed to get overview' });
  }
});

export default router;
