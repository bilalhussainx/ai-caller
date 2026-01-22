import twilio from 'twilio';
import { db } from '../db';
import { phoneNumbers, businesses } from '../db/schema';
import { eq, and } from 'drizzle-orm';
import { config } from '../config/env';

const client = twilio(config.twilio.accountSid, config.twilio.authToken);

export interface AvailableNumber {
  phoneNumber: string;
  friendlyName: string;
  locality: string | null;
  region: string | null;
  capabilities: {
    voice: boolean;
    sms: boolean;
    mms: boolean;
  };
}

export interface ProvisionedNumber {
  id: string;
  phoneNumber: string;
  friendlyName: string | null;
  status: string;
  provisionedAt: Date;
}

export class PhoneService {
  // Search for available phone numbers by area code
  static async searchAvailableNumbers(
    areaCode: string,
    country: string = 'US'
  ): Promise<AvailableNumber[]> {
    try {
      let available;

      if (country === 'CA') {
        available = await client.availablePhoneNumbers('CA')
          .local
          .list({
            areaCode: parseInt(areaCode),
            voiceEnabled: true,
            smsEnabled: true,
            limit: 10,
          });
      } else {
        available = await client.availablePhoneNumbers('US')
          .local
          .list({
            areaCode: parseInt(areaCode),
            voiceEnabled: true,
            smsEnabled: true,
            limit: 10,
          });
      }

      return available.map((n) => ({
        phoneNumber: n.phoneNumber,
        friendlyName: n.friendlyName,
        locality: n.locality || null,
        region: n.region || null,
        capabilities: {
          voice: n.capabilities.voice,
          sms: n.capabilities.sms,
          mms: n.capabilities.mms,
        },
      }));
    } catch (error) {
      console.error('Error searching available numbers:', error);
      throw new Error('Failed to search available numbers');
    }
  }

  // Provision (purchase) a phone number for a business
  static async provisionNumber(
    businessId: string,
    phoneNumber: string
  ): Promise<ProvisionedNumber> {
    try {
      // Verify business exists
      const [business] = await db
        .select()
        .from(businesses)
        .where(eq(businesses.id, businessId))
        .limit(1);

      if (!business) {
        throw new Error('Business not found');
      }

      // Check if business already has a phone number
      const [existingNumber] = await db
        .select()
        .from(phoneNumbers)
        .where(
          and(
            eq(phoneNumbers.businessId, businessId),
            eq(phoneNumbers.status, 'active')
          )
        )
        .limit(1);

      if (existingNumber) {
        throw new Error('Business already has an active phone number');
      }

      // Purchase the number from Twilio
      const purchased = await client.incomingPhoneNumbers.create({
        phoneNumber,
        voiceUrl: `${config.baseUrl}/voice/incoming`,
        voiceMethod: 'POST',
        smsUrl: `${config.baseUrl}/sms/incoming`,
        smsMethod: 'POST',
        statusCallback: `${config.baseUrl}/voice/status`,
        statusCallbackMethod: 'POST',
        friendlyName: `${business.name} - AI Line`,
      });

      // Save to database
      const [saved] = await db
        .insert(phoneNumbers)
        .values({
          businessId,
          twilioSid: purchased.sid,
          phoneNumber: purchased.phoneNumber,
          friendlyName: purchased.friendlyName,
          status: 'active',
          monthlyCost: '1.15', // Standard Twilio local number cost
        })
        .returning();

      return {
        id: saved.id,
        phoneNumber: saved.phoneNumber,
        friendlyName: saved.friendlyName,
        status: saved.status!,
        provisionedAt: saved.provisionedAt!,
      };
    } catch (error: any) {
      console.error('Error provisioning number:', error);

      // Handle specific Twilio errors
      if (error.code === 21422) {
        throw new Error('Phone number is not available');
      }
      if (error.code === 21452) {
        throw new Error('Invalid phone number');
      }

      throw new Error(error.message || 'Failed to provision phone number');
    }
  }

  // Get phone numbers for a business
  static async getBusinessNumbers(businessId: string): Promise<ProvisionedNumber[]> {
    const numbers = await db
      .select()
      .from(phoneNumbers)
      .where(eq(phoneNumbers.businessId, businessId));

    return numbers.map((n) => ({
      id: n.id,
      phoneNumber: n.phoneNumber,
      friendlyName: n.friendlyName,
      status: n.status!,
      provisionedAt: n.provisionedAt!,
    }));
  }

  // Release (delete) a phone number
  static async releaseNumber(phoneNumberId: string, businessId: string): Promise<void> {
    try {
      // Get the phone number
      const [number] = await db
        .select()
        .from(phoneNumbers)
        .where(
          and(
            eq(phoneNumbers.id, phoneNumberId),
            eq(phoneNumbers.businessId, businessId)
          )
        )
        .limit(1);

      if (!number) {
        throw new Error('Phone number not found');
      }

      // Release from Twilio
      await client.incomingPhoneNumbers(number.twilioSid).remove();

      // Update database - mark as released
      await db
        .update(phoneNumbers)
        .set({
          status: 'released',
          releasedAt: new Date(),
          businessId: null, // Disassociate from business
        })
        .where(eq(phoneNumbers.id, phoneNumberId));
    } catch (error: any) {
      console.error('Error releasing number:', error);
      throw new Error(error.message || 'Failed to release phone number');
    }
  }

  // Update webhook URLs for a phone number (useful when ngrok URL changes)
  static async updateWebhooks(phoneNumberId: string, baseUrl: string): Promise<void> {
    try {
      const [number] = await db
        .select()
        .from(phoneNumbers)
        .where(eq(phoneNumbers.id, phoneNumberId))
        .limit(1);

      if (!number) {
        throw new Error('Phone number not found');
      }

      await client.incomingPhoneNumbers(number.twilioSid).update({
        voiceUrl: `${baseUrl}/voice/incoming`,
        voiceMethod: 'POST',
        smsUrl: `${baseUrl}/sms/incoming`,
        smsMethod: 'POST',
        statusCallback: `${baseUrl}/voice/status`,
        statusCallbackMethod: 'POST',
      });
    } catch (error: any) {
      console.error('Error updating webhooks:', error);
      throw new Error(error.message || 'Failed to update webhooks');
    }
  }

  // Update webhooks for all active phone numbers (batch update)
  static async updateAllWebhooks(baseUrl: string): Promise<number> {
    try {
      const activeNumbers = await db
        .select()
        .from(phoneNumbers)
        .where(eq(phoneNumbers.status, 'active'));

      let updated = 0;
      for (const number of activeNumbers) {
        try {
          await client.incomingPhoneNumbers(number.twilioSid).update({
            voiceUrl: `${baseUrl}/voice/incoming`,
            voiceMethod: 'POST',
            smsUrl: `${baseUrl}/sms/incoming`,
            smsMethod: 'POST',
            statusCallback: `${baseUrl}/voice/status`,
            statusCallbackMethod: 'POST',
          });
          updated++;
        } catch (error) {
          console.error(`Failed to update webhooks for ${number.phoneNumber}:`, error);
        }
      }

      return updated;
    } catch (error) {
      console.error('Error updating all webhooks:', error);
      throw new Error('Failed to update webhooks');
    }
  }
}
