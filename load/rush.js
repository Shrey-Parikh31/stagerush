// 500 fans arrive within one second for 180 seats. Every fan taps Pay twice at the same moment.
// Not all in the same instant: macOS queues only 128 new connections and resets the rest.
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';

const BASE = __ENV.BASE || 'http://127.0.0.1:8000';
const got = new Counter('fans_with_ticket');
const soldOut = new Counter('fans_told_sold_out');
const lost = new Counter('fans_beaten_to_a_seat');
const odd = new Counter('unexpected_answers');
const note = (what, r) => { if (![200, 201, 202, 402, 409].includes(r.status)) { odd.add(1); console.warn(`${what}: ${r.status} ${r.error} ${r.body}`); } return r; };
// "Someone got there first" (409) and "card declined" (402) are correct answers, not errors.
http.setResponseCallback(http.expectedStatuses(200, 201, 202, 402, 409));

export const options = {
  scenarios: { rush: { executor: 'per-vu-iterations', vus: 500, iterations: 1, maxDuration: '50s' } },
  summaryTrendStats: ['med', 'p(95)', 'max'],
  thresholds: { http_req_failed: ['rate==0'], checks: ['rate==1'] },
};

export default function () {
  sleep(Math.random());
  const json = { 'Content-Type': 'application/json' };
  const find = () => note('look', http.get(`${BASE}/api/events/paper-comets`)).json('seats').filter((s) => s.status === 'free');
  for (let turn = 0; turn < 20; turn++) {
    const free = find();
    if (!free.length) break;
    // Most fans want the front, so they fight over the same few seats.
    const seat = free[Math.floor(Math.random() ** 3 * free.length)];
    const r = note('hold', http.post(`${BASE}/api/events/paper-comets/holds`, JSON.stringify({ seat_ids: [seat.id] }), { headers: json }));
    if (r.status !== 201) { lost.add(1); continue; }
    const hold = r.json();
    const tap = (card, key) => ({
      method: 'POST', url: `${BASE}/api/holds/${hold.id}/pay`, body: JSON.stringify({ card, gold: true }),
      params: { headers: { ...json, 'X-Hold-Token': hold.token, 'Idempotency-Key': key } },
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
  soldOut.add(1);
}
