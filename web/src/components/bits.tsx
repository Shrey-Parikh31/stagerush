// Small pieces used on many pages.
import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { useNow } from '../hooks';
import { clock } from '../words';

export const Countdown = ({ until }: { until: number }) => <time>{clock(until, useNow())}</time>;

/** A link that fades between pages. */
export const Go = (props: ComponentProps<typeof Link>) => <Link viewTransition {...props} />;

export const Title = ({ children }: { children?: string }) => <title>{children ? `${children} | StageRush` : 'StageRush: concert and movie tickets'}</title>;

let greeted = '';
/** The page's heading. It takes focus once per page, so screen readers announce the new page. */
export function Heading({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null), { key } = useLocation();
  useEffect(() => {
    if (greeted === key) return;
    greeted = key;
    if (!(document.activeElement instanceof HTMLInputElement)) ref.current?.focus({ preventScroll: true });
  }, [key]);
  return <h1 ref={ref} tabIndex={-1}>{children}</h1>;
}

export const Back = ({ to, children }: { to: string; children: ReactNode }) => <p className="crumb"><Go to={to}>{children}</Go></p>;

export function Message({ title, children }: { title: string; children: ReactNode }) {
  return <div className="wrap empty"><Title>{title}</Title><Heading>{title}</Heading>{children}</div>;
}
export const Unreachable = ({ again }: { again: () => void }) => (
  <Message title="We cannot reach StageRush"><p>Check your connection. Anything you have paid for is safe.</p><button onClick={again}>Try again</button></Message>
);
export const Missing = () => (
  <Message title="We could not find that page"><p>The link may be old, or the show may be over.</p><Go className="button main" to="/">See what is on</Go></Message>
);
/** Grey shapes in the size of what is coming. They only appear if the wait is long enough to notice. */
export const Loading = () => <div className="wrap waiting" role="status" aria-label="Loading"><i /><i /><i /></div>;

export function Fold({ title, children }: { title: string; children: ReactNode }) {
  return <details className="fold"><summary>{title}</summary><div>{children}</div></details>;
}
