import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config/env';
import {
  getAvailableSlotsLegacy,
  createAppointmentLegacy,
  getAvailableSlotsForTenant,
  createAppointmentForTenant
} from './calendar';
import { ConversationState, TimeSlot, ConversationResponse } from '../types';
import { TenantContext } from '../middleware/tenantResolver';

const anthropic = new Anthropic({ apiKey: config.anthropic.apiKey });

// In-memory session store (use Redis/DB in production)
const sessions = new Map<string, ConversationState>();

// Legacy single-tenant mode
export async function handleConversation(
  callSid: string,
  callerPhone: string,
  speechResult?: string
): Promise<ConversationResponse> {
  let state = sessions.get(callSid) || { step: 'greeting' as const };

  switch (state.step) {
    case 'greeting':
      state.step = 'get_name';
      sessions.set(callSid, state);
      return {
        message: `Hello! Thank you for calling ${config.business.name}. I'm an AI assistant and I can help you schedule an appointment. May I have your name please?`,
        isComplete: false
      };

    case 'get_name':
      if (speechResult) {
        state.callerName = await extractName(speechResult);
        state.step = 'get_purpose';
        sessions.set(callSid, state);
        return {
          message: `Nice to meet you, ${state.callerName}. What would you like to schedule an appointment for?`,
          isComplete: false
        };
      }
      return {
        message: "I didn't catch that. Could you please tell me your name?",
        isComplete: false
      };

    case 'get_purpose':
      if (speechResult) {
        state.purpose = speechResult;
        state.availableSlots = await getAvailableSlotsLegacy();
        state.step = 'offer_slots';
        sessions.set(callSid, state);

        const slotsMessage = state.availableSlots
          .slice(0, 3)
          .map((slot, i) => `${i + 1}: ${slot.formatted}`)
          .join('. ');

        return {
          message: `Got it. Here are some available time slots: ${slotsMessage}. Which slot works best for you? You can say the number or the time.`,
          isComplete: false
        };
      }
      return {
        message: "What would you like the appointment to be about?",
        isComplete: false
      };

    case 'offer_slots':
      if (speechResult && state.availableSlots) {
        const selectedIndex = await parseSlotSelection(speechResult, state.availableSlots);
        if (selectedIndex !== null && state.availableSlots[selectedIndex]) {
          state.selectedSlot = state.availableSlots[selectedIndex];
          state.step = 'confirm';
          sessions.set(callSid, state);
          return {
            message: `Just to confirm, you'd like to book an appointment on ${state.selectedSlot.formatted} for ${state.purpose}. Is that correct? Please say yes or no.`,
            isComplete: false
          };
        }
        return {
          message: "I couldn't understand your selection. Please say 1, 2, or 3, or tell me a specific time.",
          isComplete: false
        };
      }
      return {
        message: "Which time slot would you prefer?",
        isComplete: false
      };

    case 'confirm':
      if (speechResult) {
        const confirmed = await parseConfirmation(speechResult);
        if (confirmed && state.selectedSlot && state.callerName && state.purpose) {
          await createAppointmentLegacy(
            state.selectedSlot,
            state.callerName,
            callerPhone,
            state.purpose
          );
          sessions.delete(callSid);
          return {
            message: `Your appointment has been booked for ${state.selectedSlot.formatted}. You'll receive a confirmation text shortly. Thank you for calling!`,
            isComplete: true
          };
        } else if (state.availableSlots) {
          state.step = 'offer_slots';
          sessions.set(callSid, state);
          const slotsMessage = state.availableSlots
            .slice(0, 3)
            .map((slot, i) => `${i + 1}: ${slot.formatted}`)
            .join('. ');
          return {
            message: `No problem. Let me offer those times again: ${slotsMessage}. Which one works for you?`,
            isComplete: false
          };
        }
      }
      return {
        message: "Please confirm by saying yes or no.",
        isComplete: false
      };

    default:
      sessions.delete(callSid);
      return {
        message: "Thank you for calling. Goodbye!",
        isComplete: true
      };
  }
}

async function extractName(input: string): Promise<string> {
  const response = await anthropic.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 50,
    messages: [
      {
        role: 'user',
        content: `Extract just the person's name from this speech: "${input}". Return only the name, nothing else. If unclear, return "Caller".`
      }
    ]
  });

  const content = response.content[0];
  if (content.type === 'text') {
    return content.text.trim();
  }
  return 'Caller';
}

async function parseSlotSelection(input: string, slots: TimeSlot[]): Promise<number | null> {
  const response = await anthropic.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 10,
    messages: [
      {
        role: 'user',
        content: `User said: "${input}". Available slots: ${slots.map((s, i) => `${i}: ${s.formatted}`).join(', ')}. Return ONLY the index number (0, 1, or 2) of the slot they selected. Return -1 if unclear.`
      }
    ]
  });

  const content = response.content[0];
  if (content.type === 'text') {
    const idx = parseInt(content.text.trim(), 10);
    return idx >= 0 && idx < slots.length ? idx : null;
  }
  return null;
}

async function parseConfirmation(input: string): Promise<boolean> {
  const response = await anthropic.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 10,
    messages: [
      {
        role: 'user',
        content: `Did the user confirm? They said: "${input}". Return only "yes" or "no".`
      }
    ]
  });

  const content = response.content[0];
  if (content.type === 'text') {
    return content.text.trim().toLowerCase() === 'yes';
  }
  return false;
}

export function clearSession(callSid: string): void {
  sessions.delete(callSid);
}

// Multi-tenant mode - uses tenant context for business name and calendar
export async function handleConversationWithTenant(
  callSid: string,
  callerPhone: string,
  speechResult: string | undefined,
  tenant: TenantContext
): Promise<ConversationResponse> {
  let state = sessions.get(callSid) || { step: 'greeting' as const };

  const businessName = tenant.business.name;

  switch (state.step) {
    case 'greeting':
      state.step = 'get_name';
      sessions.set(callSid, state);
      return {
        message: `Hello! Thank you for calling ${businessName}. I'm an AI assistant and I can help you schedule an appointment. May I have your name please?`,
        isComplete: false
      };

    case 'get_name':
      if (speechResult) {
        state.callerName = await extractName(speechResult);
        state.step = 'get_purpose';
        sessions.set(callSid, state);
        return {
          message: `Nice to meet you, ${state.callerName}. What would you like to schedule an appointment for?`,
          isComplete: false
        };
      }
      return {
        message: "I didn't catch that. Could you please tell me your name?",
        isComplete: false
      };

    case 'get_purpose':
      if (speechResult) {
        state.purpose = speechResult;

        // Check if calendar is connected
        if (!tenant.googleTokens) {
          sessions.delete(callSid);
          return {
            message: `I'm sorry, but ${businessName} hasn't connected their calendar yet. Please try again later or contact them directly. Goodbye!`,
            isComplete: true
          };
        }

        try {
          state.availableSlots = await getAvailableSlotsForTenant(tenant);
        } catch (error) {
          console.error('Error getting slots:', error);
          sessions.delete(callSid);
          return {
            message: "I'm having trouble accessing the calendar. Please try again later. Goodbye!",
            isComplete: true
          };
        }

        if (state.availableSlots.length === 0) {
          sessions.delete(callSid);
          return {
            message: `I'm sorry, but there are no available appointments in the next week. Please try again later. Goodbye!`,
            isComplete: true
          };
        }

        state.step = 'offer_slots';
        sessions.set(callSid, state);

        const slotsMessage = state.availableSlots
          .slice(0, 3)
          .map((slot, i) => `${i + 1}: ${slot.formatted}`)
          .join('. ');

        return {
          message: `Got it. Here are some available time slots: ${slotsMessage}. Which slot works best for you? You can say the number or the time.`,
          isComplete: false
        };
      }
      return {
        message: "What would you like the appointment to be about?",
        isComplete: false
      };

    case 'offer_slots':
      if (speechResult && state.availableSlots) {
        const selectedIndex = await parseSlotSelection(speechResult, state.availableSlots);
        if (selectedIndex !== null && state.availableSlots[selectedIndex]) {
          state.selectedSlot = state.availableSlots[selectedIndex];
          state.step = 'confirm';
          sessions.set(callSid, state);
          return {
            message: `Just to confirm, you'd like to book an appointment on ${state.selectedSlot.formatted} for ${state.purpose}. Is that correct? Please say yes or no.`,
            isComplete: false
          };
        }
        return {
          message: "I couldn't understand your selection. Please say 1, 2, or 3, or tell me a specific time.",
          isComplete: false
        };
      }
      return {
        message: "Which time slot would you prefer?",
        isComplete: false
      };

    case 'confirm':
      if (speechResult) {
        const confirmed = await parseConfirmation(speechResult);
        if (confirmed && state.selectedSlot && state.callerName && state.purpose) {
          try {
            await createAppointmentForTenant(
              tenant,
              state.selectedSlot,
              state.callerName,
              callerPhone,
              state.purpose
            );
          } catch (error) {
            console.error('Error creating appointment:', error);
            sessions.delete(callSid);
            return {
              message: "I'm sorry, there was an error booking your appointment. Please try again later. Goodbye!",
              isComplete: true
            };
          }

          sessions.delete(callSid);
          return {
            message: `Your appointment has been booked for ${state.selectedSlot.formatted}. You'll receive a confirmation text shortly. Thank you for calling ${businessName}!`,
            isComplete: true
          };
        } else if (state.availableSlots) {
          state.step = 'offer_slots';
          sessions.set(callSid, state);
          const slotsMessage = state.availableSlots
            .slice(0, 3)
            .map((slot, i) => `${i + 1}: ${slot.formatted}`)
            .join('. ');
          return {
            message: `No problem. Let me offer those times again: ${slotsMessage}. Which one works for you?`,
            isComplete: false
          };
        }
      }
      return {
        message: "Please confirm by saying yes or no.",
        isComplete: false
      };

    default:
      sessions.delete(callSid);
      return {
        message: "Thank you for calling. Goodbye!",
        isComplete: true
      };
  }
}
