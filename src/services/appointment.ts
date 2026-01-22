import { TimeSlot } from '../types';
import { getAvailableSlotsLegacy, createAppointmentLegacy } from './calendar';
import { sendSMS } from './twilio';
import { config } from '../config/env';

export interface AppointmentDetails {
  callerName: string;
  callerPhone: string;
  purpose: string;
  slot: TimeSlot;
}

export async function bookAppointment(details: AppointmentDetails): Promise<boolean> {
  try {
    // Create the calendar event
    await createAppointmentLegacy(
      details.slot,
      details.callerName,
      details.callerPhone,
      details.purpose
    );

    // Send confirmation SMS
    const confirmationMessage = `Your appointment at ${config.business.name} has been confirmed for ${details.slot.formatted}. Purpose: ${details.purpose}. Thank you!`;

    await sendSMS(details.callerPhone, confirmationMessage);

    return true;
  } catch (error) {
    console.error('Error booking appointment:', error);
    return false;
  }
}

export async function getNextAvailableSlots(count: number = 3): Promise<TimeSlot[]> {
  const slots = await getAvailableSlotsLegacy();
  return slots.slice(0, count);
}

export function formatSlotsForSpeech(slots: TimeSlot[]): string {
  return slots
    .map((slot, index) => `Option ${index + 1}: ${slot.formatted}`)
    .join('. ');
}
