import { memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import type { LiveSeat, Show } from '../api';
import { areaNames, seatFull, usd } from '../words';

const icons = {
  none: null,
  wheelchair: <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="3.5" r="1.6" /><path d="M10 8v6h6l3 6M10 10.5h5M7.5 11.6a5.200 5.200 0 1 0 6.800 6.400" /></svg>,
  companion: <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="7" r="3" /><path d="M3 20c0-5 2.500-7 6-7s6 2 6 7M19 8v6M16 11h6" /></svg>,
};
type Spot = [left: number, top: number];
type Area = { label: Spot; seat: (row: number, n: number) => Spot; letter: Spot };
type Plan = { wide: number; high: number; stage: { left: number; wide: number; high?: number; name: string }; areas: Record<string, Area> };
// Where each area sits, in seats across and down. Side areas are turned to face the stage.
const plans: Record<Show['kind'], Plan> = {
  concert: { wide: 19.5, high: 17.2, stage: { left: 3.9, wide: 11.9, high: 1.3, name: 'Stage' }, areas: {
    floor: { label: [9.8, 1.7], seat: (r, n) => [4.9 + n, 3.2 + r - ((n - 4.5) / 4.5) ** 2 * 0.35], letter: [-0.95, 0] },
    left: { label: [1.9, 1.55], seat: (r, n) => [3 - r, 3.2 + n * 0.98], letter: [0, -0.85] },
    right: { label: [17.5, 1.55], seat: (r, n) => [15.6 + r, 3.2 + n * 0.98], letter: [0, -0.85] },
    balcony: { label: [9.8, 12.2], seat: (r, n) => [3.9 + n, 13.5 + r - ((n - 5.5) / 5.5) ** 2 * 0.45], letter: [-0.95, 0] },
  } },
  movie: { wide: 14.6, high: 14.2, stage: { left: 1.8, wide: 11, name: 'Screen this way' }, areas: {
    front: { label: [7.3, 1.5], seat: (r, n) => [1.3 + n, 2.6 + r], letter: [-0.95, 0] },
    middle: { label: [7.3, 5], seat: (r, n) => [2.3 + n, 6.1 + r], letter: [-0.95, 0] },
    back: { label: [7.3, 9.5], seat: (r, n) => [2.3 + n, 10.6 + r], letter: [-0.95, 0] },
  } },
};
const words = { free: 'available', held: 'someone is paying for it', taken: 'sold' };

type Props = { kind: Show['kind']; seats: LiveSeat[]; mine: number[]; isFree: (q: LiveSeat) => boolean; onTap: (q: LiveSeat) => void };
export function SeatMap({ kind, seats, mine, isFree, onTap }: Props) {
  const plan = plans[kind], box = useRef<HTMLDivElement>(null), [room, setRoom] = useState(0);
  const [area, setArea] = useState<string | null>(null), [over, setOver] = useState<number | null>(null), [stop, setStop] = useState(seats[0].id);
  // As big as fits, but never smaller than a finger can tap. On a phone the map scrolls sideways.
  const step = Math.min(35, Math.max(28, room / plan.wide)), px = (n: number) => `${(n * step).toFixed(1)}px`;

  useLayoutEffect(() => {
    const watch = new ResizeObserver(([e]) => setRoom(e.contentRect.width));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  useLayoutEffect(() => { if (room) box.current!.scrollLeft = (plan.wide * step - room) / 2 + 12; }, [room > 0]);

  const spots = useMemo(() => {
    const rows: Record<string, string[]> = {};
    for (const q of seats) { const r = (rows[q.area] ??= []); if (!r.includes(q.row)) r.push(q.row); }
    return new Map(seats.map((q) => [q.id, plan.areas[q.area].seat(rows[q.area].indexOf(q.row), q.number - 1)]));
  }, [seats, plan]);
  const seatAt = (e: { target: EventTarget }) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-seat]');
    return b && seats.find((q) => q.id === Number(b.dataset.seat));
  };
  const moveTo = (id: number) => {
    setStop(id);
    const b = box.current!.querySelector<HTMLElement>(`[data-seat="${id}"]`)!;
    b.focus({ preventScroll: true });
    b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  function arrow(e: KeyboardEvent) {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], from = seatAt(e);
    if (!way || !from) return;
    e.preventDefault();
    const [x, y] = spots.get(from.id)!;
    let best: number | null = null, least = Infinity;
    for (const [id, [left, top]] of spots) {
      const dx = left - x, dy = top - y, ahead = dx * way[0] + dy * way[1], aside = Math.abs(dx * way[1]) + Math.abs(dy * way[0]);
      if (ahead > 0.3 && ahead + aside * 2 < least) { least = ahead + aside * 2; best = id; }
    }
    if (best !== null) moveTo(best);
  }
  function showArea(name: string) {
    const next = area === name ? null : name;
    setArea(next);
    if (next) box.current!.scrollTo({ left: plan.areas[next].label[0] * step - room / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  const areas = Object.keys(plan.areas).map((name) => ({ name, first: seats.find((q) => q.area === name) })).filter((a) => a.first);
  const tip = seats.find((q) => q.id === over);
  return (
    <>
      <div className="areas" role="group" aria-label="Show one area">
        {areas.map(({ name, first }) => <button key={name} aria-pressed={area === name} onClick={() => showArea(name)}>{areaNames[name]} <span>{usd(first!.price_cents)}</span></button>)}
      </div>
      <div className="plan" ref={box}>
        <div role="group" aria-label="Seat map. Use the arrow keys to move." style={{ '--seat': `${(step - 4).toFixed(1)}px`, width: px(plan.wide), height: px(plan.high), visibility: room ? undefined : 'hidden' } as CSSProperties}
          onClick={(e) => { const q = seatAt(e); if (q) { moveTo(q.id); onTap(q); } }} onKeyDown={arrow}
          onPointerOver={(e) => setOver(e.pointerType === 'mouse' ? seatAt(e)?.id ?? null : null)} onPointerLeave={() => setOver(null)}>
          <div className={`stage ${kind}`} style={{ left: px(plan.stage.left), width: px(plan.stage.wide), height: plan.stage.high && px(plan.stage.high) }}><span>{plan.stage.name}</span></div>
          {areas.map(({ name, first }) => <p key={name} className="name" style={{ left: px(plan.areas[name].label[0]), top: px(plan.areas[name].label[1]) }}>{areaNames[name]} <span>{usd(first!.price_cents)}</span></p>)}
          {seats.map((q) => {
            const [left, top] = spots.get(q.id)!, letter = plan.areas[q.area].letter;
            return [
              q.number === 1 && <span key={`row${q.id}`} className="row" aria-hidden="true" style={{ left: px(left + letter[0]), top: px(top + letter[1]) }}>{q.row}</span>,
              <SeatButton key={q.id} id={q.id} left={px(left)} top={px(top)} access={q.access} number={q.number} stop={q.id === stop} dim={area !== null && area !== q.area}
                on={mine.includes(q.id)} state={isFree(q) ? 'free' : q.status} name={`${seatFull(q)}, ${usd(q.price_cents)}`} />,
            ];
          })}
          {tip && <p className="tip" aria-hidden="true" style={{ left: px(Math.min(plan.wide - 3, Math.max(3, spots.get(tip.id)![0] + 0.45))), top: px(spots.get(tip.id)![1]) }}><b>{usd(tip.price_cents)}</b> {seatFull(tip)}{isFree(tip) ? '' : `, ${words[tip.status]}`}</p>}
        </div>
      </div>
    </>
  );
}

type SeatProps = { id: number; left: string; top: string; access: LiveSeat['access']; number: number; stop: boolean; dim: boolean; on: boolean; state: LiveSeat['status']; name: string };
const SeatButton = memo(({ id, left, top, access, number, stop, dim, on, state, name }: SeatProps) => (
  <button data-seat={id} tabIndex={stop ? 0 : -1} className={`seat ${on ? 'mine' : state}${dim ? ' dim' : ''}`} style={{ left, top }}
    aria-pressed={on} aria-disabled={state !== 'free'} aria-label={`${name}, ${words[state]}`}>{icons[access] ?? number}</button>
));

export const SeatKey = () => (
  <ul className="key">
    <li><span className="seat" />Available</li><li><span className="seat mine" />Selected</li><li><span className="seat held" />Someone is paying</li><li><span className="seat taken" />Sold</li>
    <li><span className="seat">{icons.wheelchair}</span>Wheelchair space</li><li><span className="seat">{icons.companion}</span>Companion seat</li>
  </ul>
);
