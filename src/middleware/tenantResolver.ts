import { Request, Response, NextFunction } from 'express';
import { db } from '../db';
import { phoneNumbers, businesses, googleOAuthTokens, users } from '../db/schema';
import { eq } from 'drizzle-orm';
import VoiceResponse from 'twilio/lib/twiml/VoiceResponse';

// Tenant context attached to request
export interface TenantContext {
  business: {
    id: string;
    userId: string;
    name: string;
    timezone: string;
    hoursStart: string;
    hoursEnd: string;
    appointmentDurationMinutes: number;
    workingDays: number[];
  };
  phoneNumber: {
    id: string;
    phoneNumber: string;
    twilioSid: string;
  };
  googleTokens: {
    id: string;
    accessToken: string;
    refreshToken: string;
    tokenExpiry: Date | null;
    calendarId: string;
  } | null;
  user: {
    id: string;
    email: string;
  };
}

// Extend Express Request
declare global {
  namespace Express {
    interface Request {
      tenant?: TenantContext;
    }
  }
}

// Generate error TwiML response
function generateErrorTwiML(message: string): string {
  const response = new VoiceResponse();
  response.say({ voice: 'Polly.Joanna' }, message);
  response.hangup();
  return response.toString();
}

// Middleware to resolve tenant from incoming phone number
export async function resolveTenant(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const toNumber = req.body.To || req.body.Called;

    if (!toNumber) {
      console.error('Tenant resolution failed: No To/Called number in request');
      res.status(400).type('text/xml').send(
        generateErrorTwiML('Invalid request. Please try again later.')
      );
      return;
    }

    // Normalize phone number (ensure it has + prefix)
    const normalizedNumber = toNumber.startsWith('+') ? toNumber : `+${toNumber}`;

    // Lookup: phone number -> business -> user -> google tokens
    const result = await db
      .select({
        phoneNumber: {
          id: phoneNumbers.id,
          phoneNumber: phoneNumbers.phoneNumber,
          twilioSid: phoneNumbers.twilioSid,
        },
        business: {
          id: businesses.id,
          userId: businesses.userId,
          name: businesses.name,
          timezone: businesses.timezone,
          hoursStart: businesses.hoursStart,
          hoursEnd: businesses.hoursEnd,
          appointmentDurationMinutes: businesses.appointmentDurationMinutes,
          workingDays: businesses.workingDays,
        },
        user: {
          id: users.id,
          email: users.email,
        },
        googleTokens: {
          id: googleOAuthTokens.id,
          accessToken: googleOAuthTokens.accessToken,
          refreshToken: googleOAuthTokens.refreshToken,
          tokenExpiry: googleOAuthTokens.tokenExpiry,
          calendarId: googleOAuthTokens.calendarId,
        },
      })
      .from(phoneNumbers)
      .innerJoin(businesses, eq(phoneNumbers.businessId, businesses.id))
      .innerJoin(users, eq(businesses.userId, users.id))
      .leftJoin(googleOAuthTokens, eq(users.id, googleOAuthTokens.userId))
      .where(eq(phoneNumbers.phoneNumber, normalizedNumber))
      .limit(1);

    if (result.length === 0) {
      console.error(`Tenant resolution failed: No business found for number ${normalizedNumber}`);
      res.status(404).type('text/xml').send(
        generateErrorTwiML('This number is not configured. Goodbye.')
      );
      return;
    }

    const row = result[0];

    // Validate business has connected calendar if needed
    // (We'll allow calls even without calendar, just won't be able to book)

    req.tenant = {
      business: {
        id: row.business.id,
        userId: row.business.userId,
        name: row.business.name!,
        timezone: row.business.timezone!,
        hoursStart: row.business.hoursStart!,
        hoursEnd: row.business.hoursEnd!,
        appointmentDurationMinutes: row.business.appointmentDurationMinutes!,
        workingDays: row.business.workingDays as number[],
      },
      phoneNumber: {
        id: row.phoneNumber.id,
        phoneNumber: row.phoneNumber.phoneNumber,
        twilioSid: row.phoneNumber.twilioSid,
      },
      googleTokens: row.googleTokens?.id ? {
        id: row.googleTokens.id,
        accessToken: row.googleTokens.accessToken!,
        refreshToken: row.googleTokens.refreshToken!,
        tokenExpiry: row.googleTokens.tokenExpiry,
        calendarId: row.googleTokens.calendarId!,
      } : null,
      user: {
        id: row.user.id,
        email: row.user.email,
      },
    };

    console.log(`Tenant resolved: ${req.tenant.business.name} (${req.tenant.phoneNumber.phoneNumber})`);
    next();
  } catch (error) {
    console.error('Tenant resolution error:', error);
    res.status(500).type('text/xml').send(
      generateErrorTwiML('We are experiencing technical difficulties. Please try again later.')
    );
  }
}

// Middleware to validate Twilio webhook signature (security)
export function validateTwilioSignature(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  // In development, skip validation
  if (process.env.NODE_ENV === 'development') {
    next();
    return;
  }

  // TODO: Implement Twilio signature validation
  // const twilio = require('twilio');
  // const signature = req.headers['x-twilio-signature'] as string;
  // const url = `${config.baseUrl}${req.originalUrl}`;
  // const isValid = twilio.validateRequest(config.twilio.authToken, signature, url, req.body);

  next();
}
