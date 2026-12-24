// How prices, dates, seats and phone numbers are written.
import type { Seat, Show } from './api';

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', trailingZeroDisplay: 'stripIfInteger' });
export const usd = (cents: number) => dollars.format(cents / 100);
export const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Always on the clock of the city the show is in, wherever the fan is.
const when = (s: Show, options: Intl.DateTimeFormatOptions) =>
  new Date(s.starts_at).toLocaleString('en-US', { timeZone: s.timezone, hour: 'numeric', minute: '2-digit', ...options });
export const shortDate = (s: Show) => when(s, { weekday: 'short', month: 'short', day: 'numeric' });
export const longDate = (s: Show) => when(s, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZoneName: 'short' });

export const clock = (until: number, now: number) => {
  const s = Math.max(0, Math.floor((until - now) / 1000));
  return s >= 3600 ? `${Math.floor(s / 3600)} hr ${Math.floor((s % 3600) / 60)} min` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const areaNames: Record<string, string> = { floor: 'Floor', left: 'Left side', right: 'Right side', balcony: 'Balcony', front: 'Front', middle: 'Middle', back: 'Back' };
export const special = { none: '', wheelchair: 'wheelchair space', companion: 'companion seat' };
export const seatName = (s: Seat) => `${areaNames[s.area] || s.area}, ${s.row}${s.number}`;
export const seatFull = (s: Seat) => seatName(s) + (special[s.access] && ` (${special[s.access]})`);

export const ticketLimit = (s: Show) => (s.has_line ? 4 : 6);

/** (212) 555-0123. A number that starts with + is left as it was typed. */
export const phoneShape = (typed: string) => {
  if (typed.trim().startsWith('+')) return typed;
  const d = typed.replace(/\D/g, '').replace(/^1/, '').slice(0, 10);
  if (d.length < 4) return d;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}${d.length > 6 ? `-${d.slice(6)}` : ''}`;
};
export const phoneName = (saved: string) => (saved.startsWith('+1') ? phoneShape(saved.slice(2)) : saved.replace(/^(\+91)(.{5})/, '$1 $2 '));
