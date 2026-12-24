import type { CSSProperties } from 'react';
import { useViewTransitionState } from 'react-router';
import type { Show } from '../api';
import { usd, shortDate } from '../words';
import { Countdown, Go } from './bits';

const photos = import.meta.glob<string>('../photos/*.webp', { eager: true, query: '?url', import: 'default' });
export const photoOf = (s: Show) => photos[`../photos/${s.id}.webp`];

// How each title is set on its poster: lines, size (percent of the width), letter width, weight, and top or bottom.
type Set = { lines: string[]; size: number; wide: number; weight: number; at?: 'top' };
const titles: Record<string, Set> = {
  'paper-comets': { lines: ['Paper', 'Comets'], size: 22, wide: 78, weight: 800 },
  'lake-letters': { lines: ['The Lake', 'Letters'], size: 15, wide: 100, weight: 300, at: 'top' },
  'gravel-sunday': { lines: ['Gravel', 'Sunday'], size: 22, wide: 100, weight: 800 },
  'midnight-freeway': { lines: ['Midnight', 'Freeway'], size: 15, wide: 125, weight: 600, at: 'top' },
  'moon-heist': { lines: ['The Moon', 'Heist'], size: 19, wide: 75, weight: 700 },
  'last-local': { lines: ['The Last', 'Local'], size: 21, wide: 75, weight: 600, at: 'top' },
  'salt-road': { lines: ['Salt Road'], size: 15, wide: 125, weight: 300, at: 'top' },
  'map-maker': { lines: ['The Map', 'Maker'], size: 17, wide: 100, weight: 500 },
};

/** The show's photo with its title on it. The title is always written nearby too, so this is decoration. */
export function Poster({ show, name }: { show: Show; name?: string }) {
  const t = titles[show.id] ?? { lines: [show.title], size: 12, wide: 100, weight: 600 };
  const style = { '--size': `${t.size}cqw`, fontStretch: `${t.wide}%`, fontWeight: t.weight } as CSSProperties;
  return (
    <div className={`poster ${t.at ?? 'bottom'}`} style={{ viewTransitionName: name }} aria-hidden="true">
      {photoOf(show) && <img src={photoOf(show)} alt="" />}
      <p style={style}>{t.lines.map((l) => <span key={l}>{l}</span>)}</p>
    </div>
  );
}

// The card that was tapped. Only its picture grows into the next page: two pictures with one name cancel the effect.
let tapped = '';
export const tapCard = (id: string) => { tapped = id; };

function ShowCard({ show, shelf, onTap }: { show: Show; shelf: string; onTap?: () => void }) {
  const to = `/events/${show.id}`, moving = useViewTransitionState(to), me = `${shelf}:${show.id}`;
  return (
    <li>
      <Go className="show" to={to} onClick={() => { tapCard(me); onTap?.(); }}>
        <Poster show={show} name={moving && tapped === me ? 'poster' : undefined} />
        <h3>{show.title}</h3>
        <p>{shortDate(show)}</p>
        <p className="soft">{show.venue}, {show.city}</p>
        <p className="price">{!show.seats_left ? 'Sold out' : show.opensAt > Date.now() ? <>Sale opens in <Countdown until={show.opensAt} /></> : `From ${usd(show.from_cents)}`}</p>
      </Go>
    </li>
  );
}
export const Shelf = ({ shows, name, scroll = false, onTap }: { shows: Show[]; name: string; scroll?: boolean; onTap?: () => void }) => (
  <ul className={scroll ? 'shows scroll' : 'shows'}>{shows.map((s) => <ShowCard key={s.id} show={s} shelf={name} onTap={onTap} />)}</ul>
);
