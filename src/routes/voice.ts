import { Router, Request, Response } from 'express';
import { generateTwiML, generateGoodbye, sendSMS } from '../services/twilio';
import { handleConversation, handleConversationWithTenant } from '../services/ai-agent';
import { config } from '../config/env';
import { TwilioWebhookBody } from '../types';
import { resolveTenant, TenantContext } from '../middleware/tenantResolver';
import { db } from '../db';
import { phoneNumbers, businesses, googleOAuthTokens, users } from '../db/schema';
import { eq } from 'drizzle-orm';

const router = Router();

// Helper to try to resolve tenant, but don't fail if not found
async function tryResolveTenant(toNumber: string): Promise<TenantContext | null> {
  try {
    if (!toNumber) return null;

    const normalizedNumber = toNumber.startsWith('+') ? toNumber : `+${toNumber}`;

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

    if (result.length === 0) return null;

    const row = result[0];

    return {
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
  } catch (error) {
    console.error('Error resolving tenant:', error);
    return null;
  }
}

// Initial incoming call - start AI assistant directly
router.post('/incoming', async (req: Request<{}, {}, TwilioWebhookBody>, res: Response) => {
  const callSid = req.body.CallSid;
  const callerPhone = req.body.From;
  const toNumber = req.body.To || req.body.Called;

  console.log('Incoming call from:', callerPhone, 'to:', toNumber);

  try {
    // Try to resolve tenant (multi-tenant mode)
    const tenant = toNumber ? await tryResolveTenant(toNumber) : null;

    let message: string;

    if (tenant) {
      // Multi-tenant mode - use tenant's business
      console.log(`Tenant resolved: ${tenant.business.name}`);
      const result = await handleConversationWithTenant(callSid, callerPhone, undefined, tenant);
      message = result.message;
    } else {
      // Legacy single-tenant mode
      console.log('No tenant found, using legacy mode');
      const result = await handleConversation(callSid, callerPhone);
      message = result.message;
    }

    res.type('text/xml');
    res.send(
      generateTwiML(message, {
        action: `${config.baseUrl}/voice/continue`,
        input: 'speech',
        timeout: 5,
        speechTimeout: 'auto'
      })
    );
  } catch (error) {
    console.error('Error starting conversation:', error);
    res.type('text/xml');
    res.send(
      generateGoodbye(
        "I'm sorry, we're experiencing technical difficulties. Please try again later."
      )
    );
  }
});

// Called if user doesn't answer - start AI assistant
router.post('/no-answer', async (req: Request<{}, {}, TwilioWebhookBody>, res: Response) => {
  const dialStatus = req.body.DialCallStatus;

  // If user answered, call is done
  if (dialStatus === 'completed') {
    res.type('text/xml');
    res.send(generateGoodbye(''));
    return;
  }

  const callSid = req.body.CallSid;
  const callerPhone = req.body.From;
  const toNumber = req.body.To || req.body.Called;

  try {
    const tenant = toNumber ? await tryResolveTenant(toNumber) : null;

    let message: string;

    if (tenant) {
      const result = await handleConversationWithTenant(callSid, callerPhone, undefined, tenant);
      message = result.message;
    } else {
      const result = await handleConversation(callSid, callerPhone);
      message = result.message;
    }

    res.type('text/xml');
    res.send(
      generateTwiML(message, {
        action: `${config.baseUrl}/voice/continue`,
        input: 'speech',
        timeout: 5,
        speechTimeout: 'auto'
      })
    );
  } catch (error) {
    console.error('Error starting conversation:', error);
    res.type('text/xml');
    res.send(
      generateGoodbye(
        "I'm sorry, we're experiencing technical difficulties. Please try again later."
      )
    );
  }
});

// Continue conversation based on caller's speech
router.post('/continue', async (req: Request<{}, {}, TwilioWebhookBody>, res: Response) => {
  const callSid = req.body.CallSid;
  const callerPhone = req.body.From;
  const speechResult = req.body.SpeechResult;
  const toNumber = req.body.To || req.body.Called;

  console.log('Speech received:', speechResult);

  try {
    const tenant = toNumber ? await tryResolveTenant(toNumber) : null;

    let message: string;
    let isComplete: boolean;
    let businessName: string;

    if (tenant) {
      const result = await handleConversationWithTenant(callSid, callerPhone, speechResult, tenant);
      message = result.message;
      isComplete = result.isComplete;
      businessName = tenant.business.name;
    } else {
      const result = await handleConversation(callSid, callerPhone, speechResult);
      message = result.message;
      isComplete = result.isComplete;
      businessName = config.business.name;
    }

    res.type('text/xml');

    if (isComplete) {
      // Send confirmation SMS
      try {
        await sendSMS(
          callerPhone,
          `Your appointment has been confirmed. Thank you for booking with ${businessName}!`
        );
      } catch (smsError) {
        console.error('SMS failed:', smsError);
      }
      res.send(generateGoodbye(message));
    } else {
      res.send(
        generateTwiML(message, {
          action: `${config.baseUrl}/voice/continue`,
          input: 'speech',
          timeout: 5,
          speechTimeout: 'auto'
        })
      );
    }
  } catch (error) {
    console.error('Error in conversation:', error);
    res.type('text/xml');
    res.send(
      generateGoodbye(
        "I'm sorry, something went wrong. Please try calling again."
      )
    );
  }
});

// Status callback for call events
router.post('/status', (req: Request<{}, {}, TwilioWebhookBody>, res: Response) => {
  console.log('Call status update:', {
    callSid: req.body.CallSid,
    status: req.body.CallStatus
  });
  res.sendStatus(200);
});

export default router;
