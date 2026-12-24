// What this visit remembers between pages and nowhere else: chosen seats, and what the fan was about to do.
import { createContext, use, useCallback, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useLocation, useNavigate } from 'react-router';

type Task = 'join' | 'hold' | null;
type Visit = {
  picks: Record<string, number[]>;
  /** The seats chosen this instant, even if the screen has not caught up with a very fast tap. */
  pickedNow: (show: string) => number[];
  setPicks: (show: string, seats: number[]) => void;
  clearPicks: () => void;
  task: RefObject<Task>;
  /** Signs in, comes back to this page, then does the task without another tap. */
  askSignIn: (task?: Task) => void;
};
const Context = createContext<Visit | null>(null);
export const useVisit = () => use(Context)!;

export function VisitProvider({ children }: { children: ReactNode }) {
  const [picks, setAll] = useState<Record<string, number[]>>({});
  const task = useRef<Task>(null), latest = useRef(picks);
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const setPicks = useCallback((show: string, seats: number[]) => setAll(latest.current = { ...latest.current, [show]: seats }), []);
  const value = useMemo(() => ({
    picks, setPicks, task,
    pickedNow: (show: string) => latest.current[show] ?? [],
    clearPicks: () => setAll(latest.current = {}),
    askSignIn: (next: Task = null) => {
      task.current = next;
      navigate(`/sign-in?next=${encodeURIComponent(pathname + search)}`, { viewTransition: true });
    },
  }), [picks, setPicks, navigate, pathname, search]);
  return <Context value={value}>{children}</Context>;
}

/** True when the page before this one was ours, so going back stays on the site. */
export const cameFromInside = () => (history.state?.idx ?? 0) > 0;
