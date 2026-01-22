import twilio from 'twilio';
import { config } from '../config/env';
import { GatherOptions } from '../types';

const client = twilio(config.twilio.accountSid, config.twilio.authToken);
const VoiceResponse = twilio.twiml.VoiceResponse;

export function generateTwiML(message: string, gatherOptions?: GatherOptions): string {
  const response = new VoiceResponse();

  if (gatherOptions) {
    const gather = response.gather({
      input: ['speech'] as const,
      action: gatherOptions.action,
      method: 'POST',
      timeout: gatherOptions.timeout || 5,
      speechTimeout: gatherOptions.speechTimeout || 'auto',
      language: 'en-US'
    });
    gather.say({ voice: 'Polly.Joanna' }, message);
  } else {
    response.say({ voice: 'Polly.Joanna' }, message);
  }

  return response.toString();
}

export function generateGoodbye(message: string): string {
  const response = new VoiceResponse();
  if (message) {
    response.say({ voice: 'Polly.Joanna' }, message);
  }
  response.hangup();
  return response.toString();
}

export function generateCallForward(): string {
  const response = new VoiceResponse();

  const dial = response.dial({
    action: `${config.baseUrl}/voice/no-answer`,
    method: 'POST',
    timeout: 20
  });

  dial.number(config.twilio.userPhoneNumber);

  return response.toString();
}

export async function sendSMS(to: string, message: string): Promise<void> {
  await client.messages.create({
    body: message,
    from: config.twilio.phoneNumber,
    to
  });
}

export { client };
