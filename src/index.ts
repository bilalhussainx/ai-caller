import express from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';

import voiceRoutes from './routes/voice';
import calendarRoutes from './routes/calendar';
import authRoutes from './routes/auth';
import dashboardRoutes from './routes/dashboard';
import { config } from './config/env';
import { testConnection } from './db';

// Load environment variables
dotenv.config();

const app = express();

// Security middleware
app.use(helmet({
  contentSecurityPolicy: false, // Disable for TwiML responses
}));

// CORS configuration
app.use(cors({
  origin: [config.frontendUrl, 'http://localhost:3001'],
  credentials: true,
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.max,
  message: { error: 'Too many requests, please try again later' },
});

const authLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.loginMax,
  message: { error: 'Too many login attempts, please try again later' },
});

// Apply rate limiting to API routes (not voice webhooks)
app.use('/api', limiter);
app.use('/auth/login', authLimiter);
app.use('/auth/register', authLimiter);

// Body parsing middleware
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Request logging
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
  next();
});

// Routes
app.use('/voice', voiceRoutes);           // Twilio voice webhooks
app.use('/calendar', calendarRoutes);      // Legacy calendar routes
app.use('/auth', authRoutes);              // Authentication
app.use('/api/dashboard', dashboardRoutes); // Dashboard API

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    business: config.business.name,
    timezone: config.business.timezone,
    version: '2.0.0',
  });
});

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    name: 'AI Appointment Scheduler',
    version: '2.0.0',
    description: 'Multi-tenant AI-powered appointment scheduling',
    endpoints: {
      health: '/health',
      auth: {
        register: 'POST /auth/register',
        login: 'POST /auth/login',
        google: 'GET /auth/google',
        me: 'GET /auth/me',
      },
      dashboard: {
        business: 'GET/PUT /api/dashboard/business',
        phone: 'GET /api/dashboard/phone',
        phoneSearch: 'GET /api/dashboard/phone/search',
        phoneProvision: 'POST /api/dashboard/phone/provision',
        calendar: 'GET /api/dashboard/calendar/status',
        appointments: 'GET /api/dashboard/appointments',
        overview: 'GET /api/dashboard/overview',
      },
      voice: {
        incoming: 'POST /voice/incoming',
        continue: 'POST /voice/continue',
      },
    },
  });
});

// Error handling middleware
app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Unhandled error:', err);
  res.status(500).json({
    error: 'Internal server error',
    message: config.nodeEnv === 'development' ? err.message : undefined,
  });
});

// Start server
async function startServer() {
  const PORT = config.port;

  // Test database connection
  const dbConnected = await testConnection();

  if (!dbConnected) {
    console.warn('Warning: Database connection failed. Some features may not work.');
  }

  app.listen(PORT, () => {
    console.log(`
╔══════════════════════════════════════════════════════╗
║     AI Appointment Scheduler v2.0                    ║
║     Multi-Tenant SaaS Edition                        ║
╠══════════════════════════════════════════════════════╣
║  Server running on port ${PORT.toString().padEnd(28)}║
║  Database: ${dbConnected ? 'Connected'.padEnd(41) : 'Disconnected'.padEnd(41)}║
║  Environment: ${config.nodeEnv.padEnd(38)}║
╚══════════════════════════════════════════════════════╝
    `);
  });
}

startServer().catch(console.error);

export default app;
