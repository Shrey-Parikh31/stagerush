// Talking to the server. The server decides every price and who holds which seat.
import { queryClient } from './client';

export type Show = {
  id: string; kind: 'concert' | 'movie'; title: string; venue: string; city: string; details: string; about: string;
  starts_at: string; timezone: string; has_line: boolean; opens_in: number | null; seats_left: number; from_cents: number;
  opensAt: number;
};
export type Seat = { id: number; area: string; row: string; number: number; access: 'none' | 'wheelchair' | 'companion'; price_cents: number };
export type LiveSeat = Seat & { status: 'free' | 'held' | 'taken' };
export type Held = { id: string; event_id: string; seat_ids: number[]; seconds: number; until: number };
export type Me = { phone: string; holds: Held[]; lines: string[] };
export type Line = {
  state: 'soon' | 'waiting' | 'in' | 'over' | 'sold_out';
  seconds?: number; ahead?: number; seats_left?: number; can_buy?: number; ask_in?: number; until: number;
};
export type Order = {
  id: string; status: 'pending' | 'paid' | 'failed'; event_id: string; total_cents: number;
  seats: Seat[]; tickets: { code: string; seat: Seat }[];
};
export type Hold = { id: string; event_id: string; seconds: number; seats: Seat[]; order: Order | null; until: number };
export type Quote = { subtotal_cents: number; discount_cents: number; total_cents: number };

export const LOST = 'We lost the connection. Please try again.';

/** The server answered, and the answer was no. Anything else that is thrown means no answer came. */
export class Refused extends Error {
  constructor(readonly status: number, readonly body: { message?: string; nearby?: Seat[] }) {
    super(body.message || 'That did not work. Please try again.');
  }
}
export const wordsFor = (e: unknown) => (e instanceof Refused ? e.message : LOST);

type Options = { method?: string; body?: unknown; headers?: Record<string, string> };
export async function api<T = void>(path: string, { method = 'GET', body, headers }: Options = {}): Promise<T> {
  const r = await fetch(`/api${path}`, {
    method,
    headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const answer = r.status === 204 ? undefined : await r.json().catch(() => ({}));
  if (r.ok) return answer as T;
  if (r.status === 401) forgetFan();
  throw new Refused(r.status, answer ?? {});
}

/** Removes everything private from this browser's memory, so Back after signing out shows none of it. */
export function forgetFan() {
  queryClient.setQueryData(['me'], null);
  for (const key of ['line', 'hold', 'order', 'orders']) queryClient.removeQueries({ queryKey: [key] });
}
