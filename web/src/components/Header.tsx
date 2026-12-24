import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { api, forgetFan } from '../api';
import { useOnce } from '../hooks';
import icon from '../icon.svg';
import { useMe, useUpcoming } from '../queries';
import { useVisit } from '../visit';
import { matches } from '../search';
import { phoneName, shortDate } from '../words';
import { Go } from './bits';
import { photoOf } from './Poster';
import { toast } from './Toast';

export function Header() {
  const { pathname, search } = useLocation(), navigate = useNavigate(), shows = useUpcoming();
  const home = pathname === '/', here = new URLSearchParams(home ? search : '');
  const cities = [...new Set(shows.map((s) => s.city))].sort();

  function filter(change: Record<string, string>, typing = false) {
    const next = new URLSearchParams(here);
    for (const [k, v] of Object.entries(change)) if (v) next.set(k, v); else next.delete(k);
    const to = `/${next.size ? `?${next}` : ''}`;
    // Typing changes the address in place, or Back would step through every letter.
    navigate(to, typing ? { replace: true, preventScrollReset: true } : { viewTransition: true });
  }
  return (
    <header>
      <div className="wrap">
        <Go className="logo" to="/" aria-label="StageRush home"><img src={icon} alt="" width="26" height="26" />StageRush</Go>
        <Search home={home} q={here.get('q') ?? ''} filter={filter} />
        <label className="city">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 18s6-5.300 6-10A6 6 0 0 0 4 8c0 4.700 6 10 6 10z" /><circle cx="10" cy="8" r="2.200" /></svg>
          <select aria-label="City" value={here.get('city') ?? ''} onChange={(e) => filter({ city: e.target.value })}>
            <option value="">All cities</option>
            {cities.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <nav aria-label="Main">
          {[['concert', 'Concerts'], ['movie', 'Movies']].map(([type, name]) => {
            const link = new URLSearchParams({ type, ...(here.get('city') && { city: here.get('city')! }) }), on = here.get('type') === type;
            return <Go key={type} to={`/?${link}`} aria-current={on ? 'page' : undefined}>{name}{on && <i className="tab" />}</Go>;
          })}
        </nav>
        <Account />
      </div>
    </header>
  );
}

function Search({ home, q, filter }: { home: boolean; q: string; filter: (change: Record<string, string>, typing?: boolean) => void }) {
  const [typed, setTyped] = useState(q), [open, setOpen] = useState(false), box = useRef<HTMLInputElement>(null);
  const shows = useUpcoming();
  useEffect(() => { if (document.activeElement !== box.current) setTyped(q); }, [q, home]);
  // The home page itself filters as you type. Other pages offer the matching shows under the box.
  const found = !home && open && typed.trim() ? matches(shows, typed).slice(0, 5) : [];
  return (
    <form id="search" role="search"
      onSubmit={(e) => { e.preventDefault(); setOpen(false); box.current?.blur(); filter({ q: typed.trim() }); }}
      onFocus={() => setOpen(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
      onKeyDown={(e) => { if (e.key === 'Escape' && found.length) { e.preventDefault(); setOpen(false); box.current?.focus(); } }}>
      <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="6" /><path d="M13.5 13.5 18 18" /></svg>
      <input ref={box} name="q" type="search" placeholder="Search shows, movies and venues" aria-label="Search shows, movies and venues" autoComplete="off"
        value={typed} onChange={(e) => { setTyped(e.target.value); setOpen(true); if (home) filter({ q: e.target.value.trim() }, true); }} />
      {found.length > 0 && (
        // Safari takes focus from the box before a click lands, which would close this list too early.
        <ul className="found" aria-label="Matching shows" onMouseDown={(e) => e.preventDefault()}>
          {found.map((s) => (
            <li key={s.id}><Go to={`/events/${s.id}`} onClick={() => { setOpen(false); setTyped(''); }}>
              <img src={photoOf(s)} alt="" /><span><b>{s.title}</b><span>{shortDate(s)}, {s.city}</span></span>
            </Go></li>
          ))}
        </ul>
      )}
    </form>
  );
}

function Account() {
  const me = useMe(), visit = useVisit(), navigate = useNavigate(), { pathname, key } = useLocation();
  const menu = useRef<HTMLDetailsElement>(null);
  const close = () => menu.current?.removeAttribute('open');
  useEffect(close, [key]);
  useEffect(() => {
    const outside = (e: Event) => { if (!menu.current?.contains(e.target as Node)) close(); };
    document.addEventListener('click', outside);
    return () => document.removeEventListener('click', outside);
  }, []);
  const [signOut] = useOnce(async () => {
    try { await api('/sign-out', { method: 'POST' }); } catch {
      return toast('You are still signed in, because we could not reach StageRush. Please try again.');
    }
    forgetFan();
    visit.clearPicks();
    toast('You are signed out.');
    navigate('/', { viewTransition: true });
  });
  if (!me) return <div id="account"><button id="sign-in" onClick={() => { if (pathname !== '/sign-in') visit.askSignIn(); }}>Sign in</button></div>;
  return (
    <div id="account">
      <details ref={menu} onKeyDown={(e) => { if (e.key === 'Escape') { close(); menu.current?.querySelector('summary')?.focus(); } }}>
        <summary>My account</summary>
        <div className="menu"><p>{phoneName(me.phone)}</p><Go to="/tickets">My tickets</Go><button onClick={signOut}>Sign out</button></div>
      </details>
    </div>
  );
}
