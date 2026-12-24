// The frame around every page: header, the bar that follows a fan, footer, and the check that keeps places in line.
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { Outlet, ScrollRestoration, useLocation } from 'react-router';
import { meQuery, showsQuery, useLine, useMe, useShow } from '../queries';
import { VisitProvider } from '../visit';
import { Go, Loading, Unreachable } from './bits';
import { Header } from './Header';
import { HoldBar } from './HoldBar';
import { Toast, toast } from './Toast';

export function Frame() {
  const shows = useQuery(showsQuery), me = useQuery(meQuery), main = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  const ready = shows.data !== undefined && me.data !== undefined;
  const failed = !ready && (shows.isError || me.isError) && !shows.isFetching && !me.isFetching;
  return (
    <VisitProvider>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); main.current?.focus(); }}>Skip to content</a>
      <div className={pathname === '/' ? 'site home' : 'site'}>
        <Header />
        {ready && <HoldBar />}
        <main id="main" ref={main} tabIndex={-1}>
          {ready ? <Outlet /> : failed ? <Unreachable again={() => { shows.refetch(); me.refetch(); }} /> : <Loading />}
        </main>
        <footer><div className="wrap">
          <p><b>StageRush</b> is a demo. The shows, the bank and the money are pretend.</p>
          <nav aria-label="More"><Go to="/how-it-works">How the waiting line works</Go><Go to="/tickets">My tickets</Go></nav>
        </div></footer>
      </div>
      {ready && me.data?.lines.map((id) => <KeepPlace key={id} id={id} />)}
      <Toast />
      <ScrollRestoration />
    </VisitProvider>
  );
}

/** Draws nothing. Keeps telling the server this fan is still here, whatever page they are on. */
function KeepPlace({ id }: { id: string }) {
  const state = useLine(id, useMe() !== null, true).data?.state, title = useShow(id)?.title, before = useRef(state);
  useEffect(() => {
    if (state === 'in' && before.current && before.current !== 'in') toast(`It is your turn for ${title}.`);
    before.current = state;
  }, [state, title]);
  return null;
}
