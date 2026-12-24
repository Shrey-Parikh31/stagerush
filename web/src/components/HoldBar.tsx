import { useQueries } from '@tanstack/react-query';
import { useLocation } from 'react-router';
import { useNow } from '../hooks';
import { lineQuery, useMe, useShows } from '../queries';
import { count } from '../words';
import { Countdown, Go } from './bits';

/** Seats being held, a turn, or a place in line: always one tap away, whatever page the fan is on. */
export function HoldBar() {
  const me = useMe(), shows = useShows(), now = useNow(), { pathname } = useLocation();
  const ids = me?.lines ?? [];
  // Reads what the frame's own checks last heard. It never asks the server itself.
  const lines = useQueries({ queries: ids.map((id) => ({ ...lineQuery(id), enabled: false })) }).map((r) => r.data);
  const show = (id: string | undefined) => shows.find((s) => s.id === id);
  const hold = me?.holds.find((h) => h.until > now);
  const turn = ids.findIndex((_, i) => lines[i]?.state === 'in');
  const wait = ids.findIndex((_, i) => lines[i]?.state === 'soon' || lines[i]?.state === 'waiting');

  let text, link;
  if (hold) {
    if (pathname === `/checkout/${hold.id}`) return null;
    text = <>{count(hold.seat_ids.length, 'seat')} held for {show(hold.event_id)?.title}, <Countdown until={hold.until} /> left</>;
    link = <Go to={`/checkout/${hold.id}`}>Continue to payment</Go>;
  } else if (turn >= 0) {
    if (pathname === `/events/${ids[turn]}/seats` || pathname.startsWith('/orders/')) return null;
    text = <>It is your turn for {show(ids[turn])?.title}, <Countdown until={lines[turn]!.until} /> left</>;
    link = <Go to={`/events/${ids[turn]}/seats`}>Choose seats</Go>;
  } else if (wait >= 0) {
    if (pathname === `/events/${ids[wait]}/seats`) return null;
    text = <>You are in line for {show(ids[wait])?.title}</>;
    link = <Go to={`/events/${ids[wait]}/seats`}>See your place</Go>;
  } else return null;
  return <div id="bar"><div className="wrap"><span>{text}</span>{link}</div></div>;
}
