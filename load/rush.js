// 500 fans sign in, join the waiting line, then buy when it is their turn. Every fan taps Pay twice at once.
// They arrive within one second: macOS queues only 128 new connections and resets the rest.
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const BASE = __ENV.BASE || 'http://127.0.0.1:8000';
const SHOW = `${BASE}/api/events/paper-comets`;
const got = new Counter('fans_with_ticket');
const soldOut = new Counter('fans_told_sold_out');
const lost = new Counter('times_beaten_to_a_seat');
const odd = new Counter('unexpected_answers');
const waited = new Trend('seconds_from_opening_to_turn');
const note = (what, r) => { if (![200, 201, 202, 204, 402, 409].includes(r.status)) { odd.add(1); console.warn(`${what}: ${r.status} ${r.error} ${r.body}`); } return r; };
// "Someone got there first" (409) and "card declined" (402) are correct answers, not errors.
http.setResponseCallback(http.expectedStatuses(200, 201, 202, 204, 402, 409));

export const options = {
  scenarios: { rush: { executor: 'per-vu-iterations', vus: 500, iterations: 1, maxDuration: '58s' } },
  summaryTrendStats: ['med', 'p(95)', 'max'],
  thresholds: { http_req_failed: ['rate==0'], checks: ['rate==1'] },
};

export default function () {
  sleep(Math.random());
  // Each fan is a separate account. Their sign-in cookie is kept by k6 and sent from here on.
  const json = { 'Content-Type': 'application/json' };
  const phone = `9${String(__VU).padStart(9, '0')}`;
  const code = note('code', http.post(`${BASE}/api/sign-in/code`, JSON.stringify({ phone }), { headers: json })).json('demo_code');
  note('sign in', http.post(`${BASE}/api/sign-in`, JSON.stringify({ phone, code }), { headers: json }));
  note('join', http.post(`${SHOW}/line`));
  let opened = null;
  for (;;) {
    const s = note('line', http.post(`${SHOW}/line/check`)).json();
    if (s.state !== 'soon') opened = opened || Date.now();
    if (s.state === 'sold_out') { soldOut.add(1); return; }
    if (s.state === 'in') break;
    sleep(0.7 + Math.random() * 0.6);
  }
  waited.add((Date.now() - opened) / 1000);
  for (let turn = 0; turn < 20; turn++) {
    const free = note('look', http.get(SHOW)).json('seats').filter((s) => s.status === 'free');
    if (!free.length) { sleep(1); continue; }
    // Most fans want the front, so they fight over the same few seats.
    const seat = free[Math.floor(Math.random() ** 3 * free.length)];
    const r = note('hold', http.post(`${SHOW}/holds`, JSON.stringify({ seat_ids: [seat.id] }), { headers: json }));
    if (r.status !== 201) { lost.add(1); continue; }
    const hold = r.json();
    const tap = (card, key) => ({
      method: 'POST', url: `${BASE}/api/holds/${hold.id}/pay`, body: JSON.stringify({ card, gold: true }),
      params: { headers: { ...json, 'Idempotency-Key': key } },
    });
    // One fan in ten has a card that is declined first; one in ten has a bank reply that gets lost.
    if (__VU % 10 === 0) check(http.batch([tap('declined', `first-card-${__VU}-${turn}`)])[0], { declined: (x) => x.status === 402 });
    const card = __VU % 10 === 1 ? 'lost-reply' : 'works';
    const two = http.batch([tap(card, `second-card-${__VU}-${turn}`), tap(card, `second-card-${__VU}-${turn}`)]);
    two.forEach((x) => note('pay', x));
    const good = check(two, {
      'both taps got the same order': (x) => x.every((y) => y.status === 200 || y.status === 202) && x[0].json('id') === x[1].json('id'),
    });
    if (good) got.add(1);
    return;
  }
}
