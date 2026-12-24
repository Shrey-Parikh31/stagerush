import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { api, LOST, Refused, type Hold, type Line, type LiveSeat, type Show } from '../api';
import { useNow, useOnce } from '../hooks';
import { refreshMe, useMe, useSeats } from '../queries';
import { count, seatFull, seatName, shortDate, special, usd } from '../words';
import { useVisit } from '../visit';
import { Back, Countdown, Heading, Loading, Title, Unreachable } from './bits';
import { SeatKey, SeatMap } from './SeatMap';
import { toast } from './Toast';

const none: number[] = [];

export function SeatPicker({ show: s, line }: { show: Show; line: Line | null }) {
  const me = useMe(), now = useNow(), navigate = useNavigate(), live = useSeats(s.id), seats = live.data;
  const { picks, pickedNow, setPicks, task, askSignIn } = useVisit(), mine = picks[s.id] ?? none;
  const [note, setNote] = useState(''), opened = useRef(Date.now()), heldBefore = useRef<string | null>(null);
  const hold = me?.holds.find((h) => h.event_id === s.id && h.until > now);
  const limit = s.has_line ? line?.can_buy ?? 4 : 6;
  const isFree = (q: LiveSeat) => q.status === 'free' || Boolean(hold?.seat_ids.includes(q.id));
  const checkout = (id: string) => navigate(`/checkout/${id}`, { viewTransition: true });

  const [take, taking] = useOnce(async () => {
    if (!me) return askSignIn('hold');
    if (hold && hold.seat_ids.length === mine.length && mine.every((n) => hold.seat_ids.includes(n))) return checkout(hold.id);
    try {
      const got = await api<Hold>(`/events/${s.id}/holds`, { method: 'POST', body: { seat_ids: mine } });
      await refreshMe().catch(() => {});
      checkout(got.id);
    } catch (e) {
      if (!(e instanceof Refused)) return setNote(LOST);
      if (e.status === 401) return askSignIn('hold');
      const fresh = (await live.refetch()).data ?? [];
      setPicks(s.id, mine.filter((n) => fresh.some((q) => q.id === n && isFree(q))));
      const near = e.body.nearby ?? [];
      setNote(e.message + (near.length ? ` The closest free seats are ${near.map(seatName).join(' and ')}.` : ''));
    }
  });
  const [drop] = useOnce(async () => {
    try { await api(`/holds/${hold!.id}`, { method: 'DELETE' }); } catch (e) { if (!(e instanceof Refused)) return setNote(LOST); }
    heldBefore.current = null;
    setPicks(s.id, []);
    await Promise.all([refreshMe().catch(() => {}), live.refetch()]);
    toast('Your seats are free for someone else now.');
  });

  // Seats already held for this fan start out chosen. When the time runs out they are let go.
  useEffect(() => {
    if (hold && heldBefore.current !== hold.id) { heldBefore.current = hold.id; setPicks(s.id, hold.seat_ids); }
    if (!hold && heldBefore.current) { heldBefore.current = null; setPicks(s.id, []); setNote('Time ran out, so your seats were released. Choose again.'); }
  }, [hold, s.id, setPicks]);
  // Someone else took a chosen seat. Only believed from an answer newer than this page.
  useEffect(() => {
    if (!seats || taking || live.dataUpdatedAt < opened.current) return;
    const lost = mine.map((n) => seats.find((q) => q.id === n)!).filter((q) => !q || !isFree(q));
    if (!lost.length) return;
    setPicks(s.id, mine.filter((n) => !lost.some((q) => q?.id === n)));
    setNote(`${lost.filter(Boolean).map(seatName).join(' and ')} ${lost.length > 1 ? 'were' : 'was'} just taken. Please choose again.`);
  });
  // Back from signing in: hold the chosen seats without asking for a second tap.
  useEffect(() => {
    if (!me || !seats || task.current !== 'hold') return;
    task.current = null;
    if (mine.length) take();
  }, [me, seats, mine, task, take]);

  if (!seats) return live.isError ? <Unreachable again={() => live.refetch()} /> : <Loading />;

  function tap(q: LiveSeat) {
    const mine = pickedNow(s.id);
    if (!isFree(q)) return setNote(`${seatName(q)} is ${q.status === 'held' ? 'being paid for by someone else' : 'already sold'}.`);
    if (mine.includes(q.id)) { setPicks(s.id, mine.filter((n) => n !== q.id)); return setNote(''); }
    if (mine.length >= limit) return setNote(`You can choose up to ${limit} for this show. Remove one to swap it.`);
    setPicks(s.id, [...mine, q.id]);
    setNote('');
    if (special[q.access]) toast(`This is a ${special[q.access]}. Please choose it only if you need it.`);
  }
  const chosen = seats.filter((q) => mine.includes(q.id)), any = seats.some(isFree);
  const sum = chosen.reduce((a, q) => a + q.price_cents, 0);
  return (
    <div className="wrap"><Title>{`Choose seats for ${s.title}`}</Title><Back to={`/events/${s.id}`}>{s.title}</Back>
      <div className="pick">
        <div>
          <div className="pick-head"><Heading>Choose your seats</Heading><p className="soft">{shortDate(s)}, {s.venue}, {s.city}</p></div>
          {line && <p className="timer"><span>Your turn</span><span><Countdown until={line.until} /> left</span></p>}
          <SeatMap kind={s.kind} seats={seats} mine={mine} isFree={isFree} onTap={tap} />
          <SeatKey />
        </div>
        <aside className="panel" aria-label="Your selection">
          <h2>{chosen.length ? count(chosen.length, 'ticket') : any ? 'No seats selected' : 'No seats left'}</h2>
          {chosen.length ? (
            <ul className="lines">{chosen.map((q) => (
              <li key={q.id}><span>{seatFull(q)}</span><span><span className="price">{usd(q.price_cents)} </span><button className="link" aria-label={`Remove ${seatName(q)}`} onClick={() => tap(q)}>Remove</button></span></li>
            ))}</ul>
          ) : <p className="hint soft">{any ? `Tap any green seat on the map. You can choose up to ${limit}.` : 'Every seat is sold or being paid for. If someone does not finish paying, the seat turns green here.'}</p>}
          <p className="error" role="alert">{note}</p>
          <button className="main wide" id="next" disabled={!chosen.length || taking} onClick={take}>{taking && <i className="spinner" />}{chosen.length ? `Continue, ${usd(sum)}` : 'Continue'}</button>
          {hold ? <p className="under"><button className="link" onClick={drop}>Release my held seats</button></p> : <p className="hint soft under">You are not charged yet.</p>}
        </aside>
      </div>
    </div>
  );
}
