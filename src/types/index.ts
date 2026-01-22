export interface TimeSlot {
  start: Date;
  end: Date;
  formatted: string;
}

export interface ConversationState {
  step: 'greeting' | 'get_name' | 'get_purpose' | 'offer_slots' | 'confirm' | 'complete';
  callerName?: string;
  purpose?: string;
  selectedSlot?: TimeSlot;
  availableSlots?: TimeSlot[];
}

export interface TwilioWebhookBody {
  CallSid: string;
  From: string;
  To: string;
  Called?: string;
  CallStatus: string;
  Direction: string;
  DialCallStatus?: string;
  SpeechResult?: string;
  Digits?: string;
}

export interface GatherOptions {
  action: string;
  input?: 'speech' | 'dtmf' | 'speech dtmf';
  timeout?: number;
  speechTimeout?: string;
}

export interface ConversationResponse {
  message: string;
  isComplete: boolean;
}
