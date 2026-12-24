import type { Show } from './api';

/** Shows whose title, venue, city or description has the words. */
export const matches = (shows: Show[], words: string) =>
  shows.filter((s) => `${s.title} ${s.venue} ${s.city} ${s.details}`.toLowerCase().includes(words.trim().toLowerCase()));
