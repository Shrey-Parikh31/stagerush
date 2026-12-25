// Everything the pages read from the server, kept fresh in one place.
import { useQuery } from '@tanstack/react-query';
import { api, Refused, type Hold, type Line, type LiveSeat, type Me, type Order, type Quote, type Show } from './api';
import { queryClient } from './client';

const until = (seconds: number | null | undefined) => Date.now() + (seconds || 0) * 1000;

export const showsQuery = {
  queryKey: ['shows'],
  queryFn: async () => {
    const old = new Map(queryClient.getQueryData<Show[]>(['shows'])?.map((s) => [s.id, s.opensAt]));
    return (await api<Show[]>('/events')).map((s) => {
      const opensAt = until(s.opens_in), before = old.get(s.id);
      // The server counts in whole seconds, so small jumps are only rounding.
      return { ...s, opensAt: before && Math.abs(before - opensAt) < 2000 ? before : opensAt };
    });
  },
  refetchInterval: 60_000, // opening another page also asks
};
export const meQuery = {
  queryKey: ['me'],
  queryFn: async () => {
    const me = await api<Me | null>('/me');
    return me && { ...me, holds: me.holds.map((h) => ({ ...h, until: until(h.seconds) })) };
  },
  refetchInterval: 30_000,
};
// The frame waits for both of these before it opens any page, so pages can count on them.
export const useShows = () => useQuery(showsQuery).data ?? [];
export const started = (s: Show) => Date.parse(s.starts_at) <= Date.now();
/** Shows that can still be bought. Tickets for past shows still need useShows. */
export const useUpcoming = () => useShows().filter((s) => !started(s));
export const useMe = () => useQuery(meQuery).data ?? null;
export const useShow = (id: string | undefined) => useShows().find((s) => s.id === id);
export const refreshMe = () => queryClient.fetchQuery({ ...meQuery, staleTime: 0 });

const active = (line: Line | null | undefined) => line != null && ['soon', 'waiting', 'in'].includes(line.state);
export const lineQuery = (id: string) => ({
  queryKey: ['line', id],
  queryFn: async () => {
    try {
      const line = await api<Omit<Line, 'until'>>(`/events/${id}/line/check`, { method: 'POST' });
      return { ...line, until: until(line.seconds) } as Line;
    } catch (e) {
      if (e instanceof Refused && e.status === 404) return null; // not in this line
      throw e;
    }
  },
});
/** A fan's place. The server says when to ask again: people far back ask less often, so more people fit. Asked even while the tab is hidden, or someone who looks away would seem to have left. */
export const useLine = (id: string, on: boolean, keepAsking: boolean) =>
  useQuery({
    ...lineQuery(id),
    enabled: on,
    refetchInterval: (q) => (keepAsking && (active(q.state.data) || q.state.error) ? (q.state.data?.ask_in ?? 2) * 1000 : false),
    refetchIntervalInBackground: true,
  });

// shortcut: asks every 2 seconds. Move to server-sent events when many people watch one show.
export const seatsQuery = (id: string) => ({ queryKey: ['seats', id], queryFn: async () => (await api<{ seats: LiveSeat[] }>(`/events/${id}`)).seats });
export const useSeats = (id: string) => useQuery({ ...seatsQuery(id), refetchInterval: 2000 });
export const useHold = (id: string, on: boolean) =>
  useQuery({
    queryKey: ['hold', id],
    enabled: on,
    gcTime: 0, // never shown from memory: it may have run out
    queryFn: async () => {
      const h = await api<Hold>(`/holds/${id}`);
      return { ...h, until: until(h.seconds), quote: h.order ? null : await api<Quote>(`/holds/${id}/quote`) };
    },
  });
export const useOrder = (id: string, on: boolean) =>
  useQuery({ queryKey: ['order', id], enabled: on, queryFn: () => api<Order>(`/orders/${id}`), refetchInterval: (q) => (q.state.data?.status === 'pending' ? 2000 : false) });
export const useOrders = (on: boolean) =>
  useQuery({ queryKey: ['orders'], enabled: on, queryFn: () => api<Order[]>('/orders'), refetchInterval: (q) => (q.state.data?.some((o) => o.status === 'pending') ? 2000 : false) });
