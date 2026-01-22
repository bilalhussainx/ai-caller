import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { db } from '../db';
import { users, businesses } from '../db/schema';
import { eq } from 'drizzle-orm';
import { config } from '../config/env';

// Extend Express Request to include user
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        emailVerified: boolean | null;
      };
      business?: {
        id: string;
        name: string;
        timezone: string;
        hoursStart: string;
        hoursEnd: string;
        appointmentDurationMinutes: number;
      };
    }
  }
}

interface JwtPayload {
  userId: string;
  email: string;
  iat: number;
  exp: number;
}

// Middleware to require authentication
export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Unauthorized - No token provided' });
      return;
    }

    const token = authHeader.slice(7);

    const payload = jwt.verify(token, config.auth.jwtSecret) as JwtPayload;

    // Fetch user from database
    const [user] = await db
      .select({
        id: users.id,
        email: users.email,
        emailVerified: users.emailVerified,
      })
      .from(users)
      .where(eq(users.id, payload.userId))
      .limit(1);

    if (!user) {
      res.status(401).json({ error: 'Unauthorized - User not found' });
      return;
    }

    req.user = user;
    next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      res.status(401).json({ error: 'Unauthorized - Invalid token' });
      return;
    }
    if (error instanceof jwt.TokenExpiredError) {
      res.status(401).json({ error: 'Unauthorized - Token expired' });
      return;
    }
    console.error('Auth middleware error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}

// Middleware to require authentication AND load business
export async function requireAuthWithBusiness(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  // First run the base auth
  await requireAuth(req, res, async () => {
    if (!req.user) {
      return; // requireAuth already sent response
    }

    try {
      // Load user's business
      const [business] = await db
        .select({
          id: businesses.id,
          name: businesses.name,
          timezone: businesses.timezone,
          hoursStart: businesses.hoursStart,
          hoursEnd: businesses.hoursEnd,
          appointmentDurationMinutes: businesses.appointmentDurationMinutes,
        })
        .from(businesses)
        .where(eq(businesses.userId, req.user.id))
        .limit(1);

      if (!business) {
        res.status(404).json({ error: 'Business profile not found' });
        return;
      }

      req.business = {
        id: business.id,
        name: business.name!,
        timezone: business.timezone!,
        hoursStart: business.hoursStart!,
        hoursEnd: business.hoursEnd!,
        appointmentDurationMinutes: business.appointmentDurationMinutes!,
      };

      next();
    } catch (error) {
      console.error('Load business error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });
}

// Optional auth - doesn't fail if no token, just doesn't set req.user
export async function optionalAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith('Bearer ')) {
      next();
      return;
    }

    const token = authHeader.slice(7);
    const payload = jwt.verify(token, config.auth.jwtSecret) as JwtPayload;

    const [user] = await db
      .select({
        id: users.id,
        email: users.email,
        emailVerified: users.emailVerified,
      })
      .from(users)
      .where(eq(users.id, payload.userId))
      .limit(1);

    if (user) {
      req.user = user;
    }

    next();
  } catch {
    // Token invalid/expired, continue without user
    next();
  }
}
