import { useEffect } from 'react';
import { useLocation, useParams } from 'react-router';
import { Refused, type Order, type Show } from '../api';
import { Barcode } from '../components/Barcode';
import { Go, Heading, Loading, Missing, Title, Unreachable } from '../components/bits';
import { NeedSignIn } from '../components/NeedSignIn';
import { photoOf } from '../components/Poster';
import { refreshMe, useMe, useOrder, useShow } from '../queries';
import { count, longDate, seatFull, seatName, usd } from '../words';

export function OrderPage() {
  const { id = '' } = useParams(), me = useMe(), order = useOrder(id, me !== null), s = useShow(order.data?.event_id);
  const status = order.data?.status, justPaid = useLocation().state?.justPaid === true;
  useEffect(() => { if (status && status !== 'pending') refreshMe().catch(() => {}); }, [status]);
  if (!me) return <NeedSignIn title="Sign in to see this order" />;
  if (!order.data) return !order.isError ? <Loading /> : order.error instanceof Refused && order.error.status < 500 ? <Missing /> : <Unreachable again={() => order.refetch()} />;
  if (!s) return <Missing />;
  if (order.data.status === 'paid') return <Paid order={order.data} show={s} celebrate={justPaid} />;
  if (order.data.status === 'failed') return (
    <div className="wrap done"><Title>Payment declined</Title><Heading>The bank said no</Heading>
      <p>Nothing was taken. Choose your seats again to try another card.</p><Go className="button main" to={`/events/${s.id}/seats`}>Choose seats</Go></div>
  );
  return (
    <div className="wrap done"><Title>Confirming your payment</Title><Heading>Confirming your payment</Heading>
      <p role="status"><i className="spinner" />The bank has not answered yet. {order.data.seats.map(seatName).join(' and ')} {order.data.seats.length > 1 ? 'are' : 'is'} locked for you while we ask again, usually for under 20 seconds. You do not need to pay a second time. You can leave this page: the tickets will appear in <Go to="/tickets">My tickets</Go>.</p></div>
  );
}

function Paid({ order: o, show: s, celebrate }: { order: Order; show: Show; celebrate: boolean }) {
  return (
    <div className={celebrate ? 'wrap done new' : 'wrap done'}><Title>Booking confirmed</Title>
      <div className="confirmed"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22" /><path d="M14 25l7 7 14-15" pathLength="1" /></svg><Heading>Booking confirmed</Heading></div>
      <p>{count(o.tickets.length, 'ticket')} for {s.title}. You paid <b>{usd(o.total_cents)}</b>. Order {o.id.slice(0, 8).toUpperCase()}.</p>
      <ul>{o.tickets.map((t) => (
        <li className="ticket" key={t.code}>
          <img src={photoOf(s)} alt="" />
          <div className="body"><h3>{s.title}</h3><p>{longDate(s)}</p><p className="soft">{s.venue}, {s.city}</p><p className="where">{seatFull(t.seat)}</p></div>
          <div className="stub"><Barcode code={t.code} /><code>{t.code}</code></div>
        </li>
      ))}</ul>
      <p className="no-print"><button onClick={() => print()}>Print tickets</button> <Go className="button" to="/tickets">All my tickets</Go></p>
    </div>
  );
}
