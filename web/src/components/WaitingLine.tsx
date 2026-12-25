import { useEffect, type ReactNode } from 'react';
import { api, wordsFor, type Line, type Show } from '../api';
import { queryClient } from '../client';
import { useNow, useOnce } from '../hooks';
import { lineQuery, refreshMe, useMe } from '../queries';
import { count } from '../words';
import { useVisit } from '../visit';
import { Back, Countdown, Go, Heading, Title } from './bits';
import { toast } from './Toast';

export function WaitingLine({ show: s, line }: { show: Show; line: Line | null }) {
  const me = useMe(), { task, askSignIn } = useVisit(), now = useNow(), open = s.opensAt <= now;
  const [join, joining] = useOnce(async () => {
    if (!me) return askSignIn('join');
    try {
      await api(`/events/${s.id}/line`, { method: 'POST' });
      await queryClient.fetchQuery({ ...lineQuery(s.id), staleTime: 0 });
      await refreshMe();
    } catch (e) { toast(wordsFor(e)); }
  });
  // Back from signing in: join without asking for a second tap.
  useEffect(() => {
    if (!me || task.current !== 'join') return;
    task.current = null;
    if (!line) join();
  }, [me, line, task, join]);

  const button = (words: string) => <button className="main" id="join" disabled={joining} onClick={join}>{me ? words : 'Sign in to join'}</button>;
  let title: string, body: ReactNode, note = 'Each turn lasts 5 minutes. One person has one place and up to 4 tickets.';
  const saved = 'Your place is saved to your account. You can look around the site, refresh, or open it on another device.';
  if (line?.state === 'soon' && line.until <= now) {
    title = 'The sale is opening'; note = saved;
    body = <p>Finding your place in line. This takes a few seconds, and being first to see it does not matter.</p>;
  } else if (line?.state === 'soon') {
    title = 'You have joined the line'; note = saved;
    body = <><p className="big"><Countdown until={line.until} /></p><p>until tickets go on sale. Then everyone who joined early gets a random place in line. Be on the site when it opens, so you do not miss your turn.</p></>;
  } else if (line?.state === 'waiting') {
    const free = `${count(line.seats_left ?? 0, 'seat')} free right now. This page lets you in on its own.`;
    title = line.ahead ? 'You are in line' : 'You are next'; note = saved;
    body = line.ahead
      ? <><p className="big" key={line.ahead}>{line.ahead}</p><p>{line.ahead === 1 ? 'person' : 'people'} ahead of you at most. {free}</p></>
      : <p>As soon as someone choosing seats is done, it is your turn. {free}</p>;
  } else if (line?.state === 'sold_out') {
    title = 'Sold out';
    body = <><p>Every seat has been paid for, so there is no reason to keep waiting.</p><Go className="button main" to="/">See other shows</Go></>;
  } else if (line?.state === 'over' && !line.can_buy) {
    title = 'You have all 4 of your tickets';
    body = <><p>That is the most one person can have for this show.</p><Go className="button main" to="/tickets">See my tickets</Go></>;
  } else if (line?.state === 'over') {
    title = 'Your turn has ended';
    body = <><p>You can still buy {count(line.can_buy ?? 0, 'ticket')}. Joining again puts you at the back of the line.</p>{button('Join again')}</>;
  } else if (!s.seats_left) {
    title = 'Sold out'; note = '';
    body = <><p>Every seat is sold or being paid for. If someone does not finish paying, a seat can come back, so look again in a few minutes.</p><Go className="button main" to="/">See other shows</Go></>;
  } else {
    title = 'Join the waiting line';
    body = <>{open ? <p>Tickets are on sale now. You will join at the back of the line.</p> : <><p className="big"><Countdown until={s.opensAt} /></p><p>until tickets go on sale. You can join the line now, but nobody can buy yet. Places are random, so joining first does not put you ahead.</p></>}{button('Join the line')}</>;
  }
  return (
    <div className="wrap"><Title>{`Waiting line for ${s.title}`}</Title><Back to={`/events/${s.id}`}>{s.title}</Back>
      <section className="line" key={title}><Heading>{title}</Heading>{body}<p className="note soft">{note} <Go to="/how-it-works">How it works</Go></p></section>
    </div>
  );
}
