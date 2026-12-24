import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { api, LOST, Refused, wordsFor, type Order, type Quote } from '../api';
import { queryClient } from '../client';
import { Back, Countdown, Fold, Go, Heading, Loading, Message, Missing, Title, Unreachable } from '../components/bits';
import { NeedSignIn } from '../components/NeedSignIn';
import { Poster } from '../components/Poster';
import { toast } from '../components/Toast';
import { useNow, useOnce } from '../hooks';
import { lineQuery, refreshMe, useHold, useMe, useShow } from '../queries';
import { count, seatFull, shortDate, usd } from '../words';
import { cameFromInside, useVisit } from '../visit';

const PROMO = 'COMET10';
const banks = [
  ['works', 'Approves it', 'The normal case'],
  ['declined', 'Declines it', 'It says no and takes nothing'],
  ['lost-reply', 'Goes silent', 'It takes the money, but its answer never reaches us'],
];

/** The server decides every price and whether the seats are still held. */
export function CheckoutPage() {
  const { id = '' } = useParams(), me = useMe(), navigate = useNavigate(), now = useNow(), { setPicks } = useVisit();
  const hold = useHold(id, me !== null), h = hold.data, s = useShow(h?.event_id);
  const [total, setTotal] = useState<Quote | null>(null), [code, setCode] = useState<string | null>(null), [gold, setGold] = useState(false);
  const [bank, setBank] = useState('works'), [codeError, setCodeError] = useState(''), [payError, setPayError] = useState('');
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);

  const lookAgain = () => Promise.all([hold.refetch(), refreshMe().catch(() => {})]);
  const [price, pricing] = useOnce(async (newCode: string | null, newGold: boolean) => {
    setGold(newGold); // shown at once, and undone if the server says no
    try {
      setTotal(await api<Quote>(`/holds/${id}/quote?gold=${newGold}${newCode ? `&code=${encodeURIComponent(newCode)}` : ''}`));
      setCode(newCode); setCodeError('');
    } catch (e) {
      if (e instanceof Refused && e.status === 410) return lookAgain();
      setGold(gold);
      setCodeError(wordsFor(e));
    }
  });
  const [pay, paying] = useOnce(async () => {
    setPayError('');
    let order: Order;
    try {
      // A new key each tap is safe: the server allows one live order per hold and answers with that one.
      order = await api<Order>(`/holds/${id}/pay`, { method: 'POST', body: { card: bank, code, gold }, headers: { 'Idempotency-Key': crypto.randomUUID() } });
    } catch (e) {
      if (!(e instanceof Refused)) return setPayError('We lost the connection before the answer came. Tap Pay again. You cannot be charged twice for these seats.');
      if (e.status === 410) return lookAgain();
      return setPayError(e.status === 402 ? 'The bank said no and took nothing. Your seats are still held, so you can try again.' : e.message);
    }
    setPicks(order.event_id, []);
    queryClient.setQueryData(['order', order.id], order);
    await Promise.all([refreshMe(), s?.has_line && queryClient.fetchQuery({ ...lineQuery(s.id), staleTime: 0 })]).catch(() => {});
    if (here.current) navigate(`/orders/${order.id}`, { replace: true, viewTransition: true, state: { justPaid: true } });
    else toast('Your payment was sent. See My tickets.');
  });
  const [drop] = useOnce(async () => {
    if (paying) return;
    try { await api(`/holds/${id}`, { method: 'DELETE' }); } catch (e) { if (!(e instanceof Refused)) return setPayError(LOST); }
    if (h) setPicks(h.event_id, []);
    await refreshMe().catch(() => {});
    toast('Your seats are free for someone else now.');
    if (!here.current) return;
    // Going back, or the next Back would open the same page again.
    if (cameFromInside()) navigate(-1); else navigate(h ? `/events/${h.event_id}/seats` : '/', { replace: true });
  });
  // Time ran out: ask the server, which knows for sure.
  const late = h !== undefined && h.until < now && !paying && !hold.isFetching && !hold.isError;
  useEffect(() => { if (late) lookAgain(); });

  if (!me) return <NeedSignIn title="Sign in to finish paying" />;
  if (hold.error instanceof Refused && hold.error.status === 410) return (
    <Message title="These seats are no longer held for you"><p>The time ran out or they were given back. You were not charged.</p><Go className="button main" to={h ? `/events/${h.event_id}/seats` : '/'}>Choose seats again</Go></Message>
  );
  if (!h) return !hold.isError ? <Loading /> : hold.error instanceof Refused && hold.error.status < 500 ? <Missing /> : <Unreachable again={() => hold.refetch()} />;
  if (h.order) return <Navigate to={`/orders/${h.order.id}`} replace />;
  if (!s) return <Missing />;

  const sum = total ?? h.quote!;
  const typedCode = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const typed = String(new FormData(e.currentTarget).get('code')).trim().toUpperCase();
    if (typed) price(typed, gold);
  };
  return (
    <div className="wrap"><Title>Checkout</Title><Back to={`/events/${s.id}/seats`}>Change seats</Back>
      <div className="pay">
        <div>
          <Heading>Checkout</Heading>
          <fieldset><legend>Payment method</legend>
            <label className="choice"><input type="radio" name="card" checked={!gold} onChange={() => price(code, false)} /><i className="card" /><span><b>Demo card ending 4242</b><span>Saved for this demo</span></span></label>
            <label className="choice"><input type="radio" name="card" checked={gold} onChange={() => price(code, true)} /><i className="card gold" /><span><b>Demo Gold card ending 8888</b><span>$5 off this order</span></span></label>
          </fieldset>
          <h2>Promo code</h2>
          {code
            ? <p className="promo applied"><span><b>{code}</b> is applied.</span><button className="link" onClick={() => price(null, gold)}>Remove</button></p>
            : <form className="promo" onSubmit={typedCode}><input type="text" name="code" aria-label="Promo code" maxLength={20} autoComplete="off" /><button>Apply</button></form>}
          <p className="error" role="alert">{codeError}</p>
          <Fold title="Demo options">
            <p>No real money moves here, and we never ask for a card number. Choose what the pretend bank does when you pay.</p>
            <fieldset aria-label="What the bank does">{banks.map(([key, name, what]) => (
              <label className="choice" key={key}><input type="radio" name="bank" checked={bank === key} onChange={() => setBank(key)} /><span><b>{name}</b><span>{what}</span></span></label>
            ))}</fieldset>
            {code !== PROMO && <p><button className="link" onClick={() => price(PROMO, gold)}>Use the promo code {PROMO}</button> for 10% off.</p>}
          </Fold>
        </div>
        <aside className="panel" aria-label="Order summary">
          <p className="timer"><span>Seats held for</span><Countdown until={h.until} /></p>
          <div className="mini"><Poster show={s} name="poster" /><div><h3>{s.title}</h3><p className="soft">{shortDate(s)}<br />{s.venue}, {s.city}</p></div></div>
          <ul className="lines">{h.seats.map((q) => <li key={q.id}><span>{seatFull(q)}</span><span>{usd(q.price_cents)}</span></li>)}</ul>
          <div className="sum">
            <div><span>{count(h.seats.length, 'ticket')}</span><span>{usd(sum.subtotal_cents)}</span></div>
            {sum.discount_cents > 0 && <div className="off"><span>Discounts</span><span>−{usd(sum.discount_cents)}</span></div>}
            <div><span>Fees</span><span>{usd(0)}</span></div>
            <div className="total"><span>Total</span><span key={sum.total_cents}>{usd(sum.total_cents)}</span></div>
          </div>
          <p className="error" role="alert">{payError}</p>
          <button className="main wide" id="pay" disabled={paying || pricing /* or it could charge a price it does not show */} onClick={pay}>{paying ? <><i className="spinner" />Paying</> : `Pay ${usd(sum.total_cents)}`}</button>
          <p className="under"><button className="link" id="drop" onClick={drop}>Cancel and release seats</button></p>
        </aside>
      </div>
    </div>
  );
}
