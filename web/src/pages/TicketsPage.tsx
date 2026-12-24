import type { Order } from '../api';
import { Go, Heading, Loading, Title, Unreachable } from '../components/bits';
import { NeedSignIn } from '../components/NeedSignIn';
import { Poster } from '../components/Poster';
import { useMe, useOrders, useShow } from '../queries';
import { count, seatName, shortDate } from '../words';

export function TicketsPage() {
  const me = useMe(), orders = useOrders(me !== null);
  if (!me) return <NeedSignIn title="Sign in to see your tickets" />;
  if (!orders.data) return orders.isError ? <Unreachable again={() => orders.refetch()} /> : <Loading />;
  return (
    <div className="wrap done"><Title>My tickets</Title><Heading>My tickets</Heading>
      {orders.data.length
        ? <ul className="orders">{orders.data.map((o) => <OrderRow key={o.id} order={o} />)}</ul>
        : <><p>You have not bought any tickets yet.</p><Go className="button main" to="/">Find a show</Go></>}
    </div>
  );
}
function OrderRow({ order: o }: { order: Order }) {
  const s = useShow(o.event_id);
  if (!s) return null;
  return (
    <li><Go to={`/orders/${o.id}`}>
      <Poster show={s} />
      <div><h3>{s.title}</h3><p>{shortDate(s)}</p><p className="soft">{s.venue}, {s.city}</p><p>{o.seats.map(seatName).join(' and ')}</p></div>
      <span className={o.status === 'paid' ? 'tag' : 'tag wait'}>{o.status === 'paid' ? count(o.tickets.length, 'ticket') : 'Confirming payment'}</span>
    </Go></li>
  );
}
