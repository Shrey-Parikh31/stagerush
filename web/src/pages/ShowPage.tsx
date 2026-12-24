import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { queryClient } from '../client';
import { Back, Countdown, Go, Heading, Missing, Title } from '../components/bits';
import { Poster, Shelf } from '../components/Poster';
import { seatsQuery, started, useLine, useMe, useShow, useUpcoming } from '../queries';
import { count, longDate, ticketLimit, usd } from '../words';

export function ShowPage() {
  const { id = '' } = useParams(), s = useShow(id), shows = useUpcoming(), me = useMe();
  const state = useLine(id, me !== null && Boolean(s?.has_line), false).data?.state;
  // Fetched early, so the seat map is ready by the time it is wanted.
  useEffect(() => { queryClient.prefetchQuery(seatsQuery(id)); }, [id]);
  // When another show's card is tapped, that card is the picture that grows, not this one.
  const [left, setLeft] = useState('');
  if (!s) return <Missing />;
  const over = started(s);
  const words = !s.has_line || state === 'in' ? 'Select seats' : state === 'soon' || state === 'waiting' ? 'See your place in line' : 'Join the waiting line';
  const others = shows.filter((x) => x.id !== id).sort((a, b) => Number(b.kind === s.kind) - Number(a.kind === s.kind)).slice(0, 4);
  return (
    <div className="wrap"><Title>{s.title}</Title>
      <Back to="/">All shows</Back>
      <div className="event">
        <Poster key={id} show={s} name={left === id ? undefined : 'poster'} />
        <div>
          <Heading>{s.title}</Heading>
          <p className="soft">{s.details}</p>
          <dl className="facts">
            <div><dt>Date</dt><dd>{longDate(s)}</dd></div>
            <div><dt>Venue</dt><dd>{s.venue}, {s.city}</dd></div>
          </dl>
          <h2>About</h2><p>{s.about}</p>
          <h2>Good to know</h2>
          <ul>
            <li>One person can have up to {ticketLimit(s)} tickets.</li>
            <li>Seats are held for 2 minutes while you pay.</li>
            {s.has_line && <li>This show uses a <Go to="/how-it-works">waiting line</Go>, so being first to click does not matter.</li>}
            <li>Wheelchair spaces and companion seats are marked on the seat map.</li>
          </ul>
        </div>
        <aside className="panel">
          <p className="soft">Tickets from</p><p className="from">{usd(s.from_cents)}</p>
          <p>{over ? 'This show has already started' : s.seats_left ? `${count(s.seats_left, 'seat')} left` : 'Every seat is sold or held'}</p>
          {s.opensAt > Date.now() && <p>Sale opens in <Countdown until={s.opensAt} /></p>}
          {s.seats_left && !over ? <Go className="button main wide" to={`/events/${id}/seats`}>{words}</Go> : <button className="wide" disabled>{over ? 'Sale closed' : 'Sold out'}</button>}
        </aside>
      </div>
      <section className="shelf"><div className="shelf-head"><h2>More to see</h2></div><Shelf shows={others} name="more" scroll onTap={() => setLeft(id)} /></section>
    </div>
  );
}
