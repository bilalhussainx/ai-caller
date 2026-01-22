import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { google } from 'googleapis';
import { AuthService } from '../services/auth.service';
import { requireAuth } from '../middleware/auth';
import { config } from '../config/env';

const router = Router();

// Validation schemas
const registerSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  businessName: z.string().min(1).max(255).optional(),
});

const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

// POST /auth/register - Email/password registration
router.post('/register', async (req: Request, res: Response) => {
  try {
    const parsed = registerSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        error: 'Validation failed',
        details: parsed.error.issues,
      });
      return;
    }

    const { email, password, businessName } = parsed.data;
    const result = await AuthService.register(email, password, businessName);

    if (result.error) {
      res.status(400).json({ error: result.error });
      return;
    }

    res.status(201).json({
      user: result.user,
      token: result.token,
    });
  } catch (error) {
    console.error('Register endpoint error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /auth/login - Email/password login
router.post('/login', async (req: Request, res: Response) => {
  try {
    const parsed = loginSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        error: 'Validation failed',
        details: parsed.error.issues,
      });
      return;
    }

    const { email, password } = parsed.data;
    const result = await AuthService.login(email, password);

    if (result.error) {
      res.status(401).json({ error: result.error });
      return;
    }

    res.json({
      user: result.user,
      token: result.token,
    });
  } catch (error) {
    console.error('Login endpoint error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /auth/google - Initiate Google OAuth
router.get('/google', (req: Request, res: Response) => {
  const oauth2Client = new google.auth.OAuth2(
    config.google.clientId,
    config.google.clientSecret,
    `${config.baseUrl}/auth/google/callback`
  );

  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: [
      'https://www.googleapis.com/auth/userinfo.email',
      'https://www.googleapis.com/auth/userinfo.profile',
    ],
    prompt: 'consent',
  });

  res.redirect(authUrl);
});

// GET /auth/google/callback - Google OAuth callback
router.get('/google/callback', async (req: Request, res: Response) => {
  try {
    const { code } = req.query;

    if (!code || typeof code !== 'string') {
      res.redirect(`${config.frontendUrl}/auth/error?message=No authorization code`);
      return;
    }

    const oauth2Client = new google.auth.OAuth2(
      config.google.clientId,
      config.google.clientSecret,
      `${config.baseUrl}/auth/google/callback`
    );

    // Exchange code for tokens
    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    // Get user info
    const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
    const { data: userInfo } = await oauth2.userinfo.get();

    if (!userInfo.id || !userInfo.email) {
      res.redirect(`${config.frontendUrl}/auth/error?message=Failed to get user info`);
      return;
    }

    // Authenticate user
    const result = await AuthService.googleAuth(userInfo.id, userInfo.email);

    if (result.error) {
      res.redirect(`${config.frontendUrl}/auth/error?message=${encodeURIComponent(result.error)}`);
      return;
    }

    // Redirect to frontend with token
    res.redirect(`${config.frontendUrl}/auth/callback?token=${result.token}`);
  } catch (error) {
    console.error('Google callback error:', error);
    res.redirect(`${config.frontendUrl}/auth/error?message=Authentication failed`);
  }
});

// GET /auth/me - Get current user
router.get('/me', requireAuth, async (req: Request, res: Response) => {
  res.json({ user: req.user });
});

// POST /auth/change-password - Change password
router.post('/change-password', requireAuth, async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8),
    });

    const parsed = schema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        error: 'Validation failed',
        details: parsed.error.issues,
      });
      return;
    }

    const { currentPassword, newPassword } = parsed.data;
    const result = await AuthService.updatePassword(req.user!.id, currentPassword, newPassword);

    if (!result.success) {
      res.status(400).json({ error: result.error });
      return;
    }

    res.json({ message: 'Password updated successfully' });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
