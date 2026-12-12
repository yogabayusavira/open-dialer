export type DndOptions = { enabled: boolean; until: number | null; snoozeUntil: number | null; schedule: boolean; start: string; end: string; days: number[]; calls: boolean; sms: boolean; email: boolean; voicemail: boolean; reminders: boolean; allowStarred: boolean; showPopups: boolean; allowNumbers: string; repeatCallers: boolean };
export const defaultDnd: DndOptions = { enabled: false, until: null, snoozeUntil: null, schedule: false, start: '22:00', end: '08:00', days: [0,1,2,3,4,5,6], calls: false, sms: false, email: false, voicemail: false, reminders: false, allowStarred: false, showPopups: false, allowNumbers: '', repeatCallers: false };
export function dndActive(settings: DndOptions, now = new Date()): boolean {
  if (settings.enabled && (!settings.until || settings.until > now.getTime())) return true;
  if (settings.snoozeUntil && settings.snoozeUntil > now.getTime()) return false;
  if (!settings.schedule || !/^\d{2}:\d{2}$/.test(settings.start) || !/^\d{2}:\d{2}$/.test(settings.end)) return false;
  const minutes = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = settings.start.split(':').map(Number); const [eh, em] = settings.end.split(':').map(Number);
  const start = sh * 60 + sm; const end = eh * 60 + em;
  if (start === end) return false;
  if (start < end) return settings.days.includes(now.getDay()) && minutes >= start && minutes < end;
  return minutes >= start ? settings.days.includes(now.getDay()) : minutes < end && settings.days.includes((now.getDay() + 6) % 7);
}
export function dndScheduleEnd(settings: DndOptions, now = new Date()): number | null {
  if (!dndActive({ ...settings, enabled: false, snoozeUntil: null }, now)) return null;
  const [sh, sm] = settings.start.split(':').map(Number); const [eh, em] = settings.end.split(':').map(Number);
  const end = new Date(now); end.setHours(eh, em, 0, 0);
  if (sh * 60 + sm > eh * 60 + em && now.getHours() * 60 + now.getMinutes() >= sh * 60 + sm) end.setDate(end.getDate() + 1);
  return end.getTime();
}
export function dndAllowsNumber(settings: DndOptions, number: string): boolean {
  const address = number.trim().toLowerCase();
  if (address.includes('@')) return settings.allowNumbers.split(/[\n,;]+/).some((item) => item.trim().toLowerCase() === address);
  const normalize = (value: string) => { const digits = value.replace(/\D/g, ''); return digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits; };
  const digits = normalize(number); if (!digits) return false;
  return settings.allowNumbers.split(/[\n,;]+/).some((item) => { const value = normalize(item); return value.length >= 7 && value === digits; });
}
export function dndAllowsAlert(settings: DndOptions, active: boolean, type: 'calls' | 'sms' | 'email' | 'voicemail' | 'reminders', from = '', starred = false, repeat = false): boolean {
  return !active || settings[type] || dndAllowsNumber(settings, from) || (settings.allowStarred && starred) || (type === 'calls' && settings.repeatCallers && repeat);
}
