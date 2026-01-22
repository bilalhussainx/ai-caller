import { config } from '../config/env';
import { TimeSlot } from '../types';

export function formatSlot(date: Date, timezone?: string): string {
  return date.toLocaleString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: timezone || config.business.timezone
  });
}

export function parseBusinessHours(timeStr: string): { hour: number; minute: number } {
  const [hour, minute] = timeStr.split(':').map(Number);
  return { hour: hour ?? 0, minute: minute ?? 0 };
}

export function isWithinBusinessHours(date: Date): boolean {
  const start = parseBusinessHours(config.business.hoursStart);
  const end = parseBusinessHours(config.business.hoursEnd);

  const hour = date.getHours();
  const minute = date.getMinutes();

  const timeInMinutes = hour * 60 + minute;
  const startInMinutes = start.hour * 60 + start.minute;
  const endInMinutes = end.hour * 60 + end.minute;

  return timeInMinutes >= startInMinutes && timeInMinutes < endInMinutes;
}

export function isWeekend(date: Date): boolean {
  const day = date.getDay();
  return day === 0 || day === 6;
}

export function generateTimeSlots(
  startDate: Date,
  endDate: Date,
  durationMinutes: number,
  busySlots: Array<{ start: string; end: string }>
): TimeSlot[] {
  const slots: TimeSlot[] = [];
  const current = new Date(startDate);

  while (current < endDate) {
    if (isWeekend(current)) {
      current.setDate(current.getDate() + 1);
      current.setHours(0, 0, 0, 0);
      continue;
    }

    const { hour: startHour, minute: startMin } = parseBusinessHours(config.business.hoursStart);
    const { hour: endHour, minute: endMin } = parseBusinessHours(config.business.hoursEnd);

    const dayStart = new Date(current);
    dayStart.setHours(startHour, startMin, 0, 0);

    const dayEnd = new Date(current);
    dayEnd.setHours(endHour, endMin, 0, 0);

    let slotStart = new Date(Math.max(dayStart.getTime(), startDate.getTime()));

    while (slotStart < dayEnd) {
      const slotEnd = new Date(slotStart);
      slotEnd.setMinutes(slotEnd.getMinutes() + durationMinutes);

      const isAvailable = !busySlots.some(busy => {
        const busyStart = new Date(busy.start);
        const busyEnd = new Date(busy.end);
        return slotStart < busyEnd && slotEnd > busyStart;
      });

      if (isAvailable && slotEnd <= dayEnd) {
        slots.push({
          start: new Date(slotStart),
          end: new Date(slotEnd),
          formatted: formatSlot(slotStart)
        });
      }

      slotStart.setMinutes(slotStart.getMinutes() + durationMinutes);
    }

    current.setDate(current.getDate() + 1);
    current.setHours(0, 0, 0, 0);
  }

  return slots;
}
