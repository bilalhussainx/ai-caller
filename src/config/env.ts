import dotenv from 'dotenv';

dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  baseUrl: process.env.BASE_URL || 'http://localhost:3000',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3001',
  nodeEnv: process.env.NODE_ENV || 'development',

  // Database
  database: {
    url: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/ai_caller',
  },

  // Authentication
  auth: {
    jwtSecret: process.env.JWT_SECRET || 'change-this-in-production',
    jwtExpiry: '7d',
    tokenEncryptionKey: process.env.TOKEN_ENCRYPTION_KEY || 'change-this-32-byte-key-in-prod',
    bcryptRounds: 12,
  },

  // Google OAuth (app-level credentials)
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    redirectUri: process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/calendar/auth/callback',
    // Legacy single-user tokens (to be removed after migration)
    refreshToken: process.env.GOOGLE_REFRESH_TOKEN || '',
    calendarId: process.env.CALENDAR_ID || 'primary'
  },

  // Twilio (app owner's account for provisioning)
  twilio: {
    accountSid: process.env.TWILIO_ACCOUNT_SID || '',
    authToken: process.env.TWILIO_AUTH_TOKEN || '',
    // Legacy single-user config (to be removed after migration)
    phoneNumber: process.env.TWILIO_PHONE_NUMBER || '',
    userPhoneNumber: process.env.USER_PHONE_NUMBER || ''
  },

  anthropic: {
    apiKey: process.env.ANTHROPIC_API_KEY || ''
  },

  // Default business settings (used as defaults for new users)
  business: {
    name: process.env.BUSINESS_NAME || 'Our Business',
    appointmentDuration: parseInt(process.env.APPOINTMENT_DURATION_MINUTES || '30', 10),
    hoursStart: process.env.BUSINESS_HOURS_START || '09:00',
    hoursEnd: process.env.BUSINESS_HOURS_END || '17:00',
    timezone: process.env.TIMEZONE || 'America/New_York'
  },

  // Rate limiting
  rateLimit: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // requests per window
    loginMax: 5, // login attempts per window
  }
};
