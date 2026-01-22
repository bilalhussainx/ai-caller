import { db } from '../db';
import { businesses, Business, NewBusiness } from '../db/schema';
import { eq } from 'drizzle-orm';

export interface BusinessUpdate {
  name?: string;
  timezone?: string;
  hoursStart?: string;
  hoursEnd?: string;
  appointmentDurationMinutes?: number;
  workingDays?: number[];
}

export class BusinessService {
  // Get business by user ID
  static async getByUserId(userId: string): Promise<Business | null> {
    const [business] = await db
      .select()
      .from(businesses)
      .where(eq(businesses.userId, userId))
      .limit(1);

    return business || null;
  }

  // Get business by ID
  static async getById(businessId: string): Promise<Business | null> {
    const [business] = await db
      .select()
      .from(businesses)
      .where(eq(businesses.id, businessId))
      .limit(1);

    return business || null;
  }

  // Create business for user
  static async create(userId: string, data: Partial<NewBusiness>): Promise<Business> {
    const [business] = await db
      .insert(businesses)
      .values({
        userId,
        name: data.name || 'My Business',
        timezone: data.timezone || 'America/New_York',
        hoursStart: data.hoursStart || '09:00',
        hoursEnd: data.hoursEnd || '17:00',
        appointmentDurationMinutes: data.appointmentDurationMinutes || 30,
        workingDays: data.workingDays || [1, 2, 3, 4, 5],
      })
      .returning();

    return business;
  }

  // Update business
  static async update(userId: string, data: BusinessUpdate): Promise<Business | null> {
    // First get the business
    const business = await this.getByUserId(userId);
    if (!business) {
      return null;
    }

    // Build update object with only provided fields
    const updateData: Partial<Business> = {
      updatedAt: new Date(),
    };

    if (data.name !== undefined) updateData.name = data.name;
    if (data.timezone !== undefined) updateData.timezone = data.timezone;
    if (data.hoursStart !== undefined) updateData.hoursStart = data.hoursStart;
    if (data.hoursEnd !== undefined) updateData.hoursEnd = data.hoursEnd;
    if (data.appointmentDurationMinutes !== undefined) {
      updateData.appointmentDurationMinutes = data.appointmentDurationMinutes;
    }
    if (data.workingDays !== undefined) {
      updateData.workingDays = data.workingDays;
    }

    const [updated] = await db
      .update(businesses)
      .set(updateData)
      .where(eq(businesses.id, business.id))
      .returning();

    return updated;
  }

  // Validate business hours
  static validateBusinessHours(hoursStart: string, hoursEnd: string): boolean {
    const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

    if (!timeRegex.test(hoursStart) || !timeRegex.test(hoursEnd)) {
      return false;
    }

    const [startHour, startMin] = hoursStart.split(':').map(Number);
    const [endHour, endMin] = hoursEnd.split(':').map(Number);

    const startMinutes = startHour * 60 + startMin;
    const endMinutes = endHour * 60 + endMin;

    return endMinutes > startMinutes;
  }

  // Validate working days
  static validateWorkingDays(days: number[]): boolean {
    if (!Array.isArray(days) || days.length === 0) {
      return false;
    }

    // Days should be 1-7 (Monday to Sunday)
    return days.every((day) => Number.isInteger(day) && day >= 1 && day <= 7);
  }

  // Get formatted business hours for display
  static formatBusinessHours(business: Business): string {
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const workingDays = (business.workingDays as number[]) || [1, 2, 3, 4, 5];

    const dayNames = workingDays.map((d) => days[d - 1]).join(', ');

    return `${dayNames}: ${business.hoursStart} - ${business.hoursEnd} (${business.timezone})`;
  }
}
