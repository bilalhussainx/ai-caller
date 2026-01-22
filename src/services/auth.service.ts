import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { db } from '../db';
import { users, businesses, User, NewUser } from '../db/schema';
import { eq } from 'drizzle-orm';
import { config } from '../config/env';

interface AuthResult {
  user?: {
    id: string;
    email: string;
    emailVerified: boolean;
  };
  token?: string;
  error?: string;
}

interface TokenPayload {
  userId: string;
  email: string;
}

export class AuthService {
  // Generate JWT token
  static generateToken(user: { id: string; email: string }): string {
    const payload: TokenPayload = {
      userId: user.id,
      email: user.email,
    };

    return jwt.sign(payload, config.auth.jwtSecret, {
      expiresIn: config.auth.jwtExpiry as string,
    } as jwt.SignOptions);
  }

  // Verify JWT token
  static verifyToken(token: string): TokenPayload | null {
    try {
      return jwt.verify(token, config.auth.jwtSecret) as TokenPayload;
    } catch {
      return null;
    }
  }

  // Hash password
  static async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, config.auth.bcryptRounds);
  }

  // Verify password
  static async verifyPassword(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(password, hash);
  }

  // Register new user with email/password
  static async register(email: string, password: string, businessName?: string): Promise<AuthResult> {
    try {
      // Check if user already exists
      const [existingUser] = await db
        .select()
        .from(users)
        .where(eq(users.email, email.toLowerCase()))
        .limit(1);

      if (existingUser) {
        return { error: 'Email already registered' };
      }

      // Hash password
      const passwordHash = await this.hashPassword(password);

      // Create user
      const [newUser] = await db
        .insert(users)
        .values({
          email: email.toLowerCase(),
          passwordHash,
          emailVerified: false,
        })
        .returning();

      // Create default business profile
      await db.insert(businesses).values({
        userId: newUser.id,
        name: businessName || 'My Business',
        timezone: config.business.timezone,
        hoursStart: config.business.hoursStart,
        hoursEnd: config.business.hoursEnd,
        appointmentDurationMinutes: config.business.appointmentDuration,
      });

      // Generate token
      const token = this.generateToken(newUser);

      return {
        user: {
          id: newUser.id,
          email: newUser.email,
          emailVerified: newUser.emailVerified!,
        },
        token,
      };
    } catch (error) {
      console.error('Registration error:', error);
      return { error: 'Registration failed' };
    }
  }

  // Login with email/password
  static async login(email: string, password: string): Promise<AuthResult> {
    try {
      // Find user
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, email.toLowerCase()))
        .limit(1);

      if (!user) {
        return { error: 'Invalid email or password' };
      }

      // Check if user has password (might be OAuth-only)
      if (!user.passwordHash) {
        return { error: 'Please login with Google' };
      }

      // Verify password
      const isValid = await this.verifyPassword(password, user.passwordHash);
      if (!isValid) {
        return { error: 'Invalid email or password' };
      }

      // Generate token
      const token = this.generateToken(user);

      return {
        user: {
          id: user.id,
          email: user.email,
          emailVerified: user.emailVerified!,
        },
        token,
      };
    } catch (error) {
      console.error('Login error:', error);
      return { error: 'Login failed' };
    }
  }

  // Login or register with Google OAuth
  static async googleAuth(googleId: string, email: string): Promise<AuthResult> {
    try {
      // Check if user exists by Google ID
      let [user] = await db
        .select()
        .from(users)
        .where(eq(users.googleId, googleId))
        .limit(1);

      if (!user) {
        // Check if email exists (user registered with email, now linking Google)
        [user] = await db
          .select()
          .from(users)
          .where(eq(users.email, email.toLowerCase()))
          .limit(1);

        if (user) {
          // Link Google ID to existing user
          await db
            .update(users)
            .set({
              googleId,
              emailVerified: true,
              updatedAt: new Date(),
            })
            .where(eq(users.id, user.id));
        } else {
          // Create new user
          [user] = await db
            .insert(users)
            .values({
              email: email.toLowerCase(),
              googleId,
              emailVerified: true, // Google emails are verified
            })
            .returning();

          // Create default business profile
          await db.insert(businesses).values({
            userId: user.id,
            name: 'My Business',
            timezone: config.business.timezone,
            hoursStart: config.business.hoursStart,
            hoursEnd: config.business.hoursEnd,
            appointmentDurationMinutes: config.business.appointmentDuration,
          });
        }
      }

      // Generate token
      const token = this.generateToken(user);

      return {
        user: {
          id: user.id,
          email: user.email,
          emailVerified: user.emailVerified!,
        },
        token,
      };
    } catch (error) {
      console.error('Google auth error:', error);
      return { error: 'Google authentication failed' };
    }
  }

  // Get user by ID
  static async getUserById(userId: string): Promise<User | null> {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    return user || null;
  }

  // Update password
  static async updatePassword(userId: string, currentPassword: string, newPassword: string): Promise<{ success: boolean; error?: string }> {
    try {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      if (!user || !user.passwordHash) {
        return { success: false, error: 'User not found or uses OAuth' };
      }

      // Verify current password
      const isValid = await this.verifyPassword(currentPassword, user.passwordHash);
      if (!isValid) {
        return { success: false, error: 'Current password is incorrect' };
      }

      // Hash new password
      const newPasswordHash = await this.hashPassword(newPassword);

      // Update password
      await db
        .update(users)
        .set({
          passwordHash: newPasswordHash,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));

      return { success: true };
    } catch (error) {
      console.error('Update password error:', error);
      return { success: false, error: 'Failed to update password' };
    }
  }
}
