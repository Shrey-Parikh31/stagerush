import { QueryClient } from '@tanstack/react-query';

// Tries once and says so if it fails: a fan should see "Try again" at once, not a long spinner.
export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, networkMode: 'always' }, mutations: { networkMode: 'always' } },
});
