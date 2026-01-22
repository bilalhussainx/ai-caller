import { Router, Request, Response } from 'express';
import { google } from 'googleapis';
import { getAvailableSlotsLegacy, oauth2Client } from '../services/calendar';
import { config } from '../config/env';

const router = Router();

// Get available appointment slots (legacy single-user mode)
router.get('/slots', async (req: Request, res: Response) => {
  try {
    const daysAhead = parseInt(req.query.days as string, 10) || 7;
    const slots = await getAvailableSlotsLegacy(daysAhead);
    res.json({
      success: true,
      slots,
      timezone: config.business.timezone
    });
  } catch (error) {
    console.error('Error fetching slots:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch available slots'
    });
  }
});

// OAuth callback for Google Calendar authorization
router.get('/auth/callback', async (req: Request, res: Response) => {
  const code = req.query.code as string;

  if (!code) {
    res.status(400).json({ error: 'Authorization code required' });
    return;
  }

  try {
    const { tokens } = await oauth2Client.getToken(code);
    console.log('Refresh token:', tokens.refresh_token);
    res.json({
      success: true,
      message: 'Authorization successful! Save the refresh token to your .env file.',
      refreshToken: tokens.refresh_token
    });
  } catch (error) {
    console.error('OAuth error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to exchange authorization code'
    });
  }
});

// Generate OAuth authorization URL
router.get('/auth/url', (req: Request, res: Response) => {
  const scopes = ['https://www.googleapis.com/auth/calendar'];

  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: scopes,
    prompt: 'consent'
  });

  res.json({
    success: true,
    authUrl
  });
});

export default router;
