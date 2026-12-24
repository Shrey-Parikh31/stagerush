// How many "where am I in line?" questions a second can one computer answer? Rises until it cannot keep up.
// Needs 2,000 people already signed in as pretend-1 to pretend-2000 (see docs/metrics.md for the command).
import http from 'k6/http';
import { Counter, Trend } from 'k6/metrics';

const BASE = __ENV.BASE || 'http://127.0.0.1:8020';
const steps = (__ENV.STEPS || '250,500,1000,1500,2000').split(',').map(Number);
const stats = Object.fromEntries(steps.map((n) => [n, { ok: new Counter(`ok_${n}`), bad: new Counter(`bad_${n}`), time: new Trend(`ms_${n}`) }]));

export const options = {
  scenarios: Object.fromEntries(steps.map((rate, i) => [`rate_${rate}`, {
    executor: 'constant-arrival-rate', rate, timeUnit: '1s', duration: '8s', startTime: `${i * 11}s`, gracefulStop: '2s',
    preAllocatedVUs: 400, maxVUs: 400, env: { RATE: String(rate) },
  }])),
};

export default function () {
  const s = stats[__ENV.RATE];
  const fan = 1 + Math.floor(Math.random() * 2000);
  const r = http.post(`${BASE}/api/events/paper-comets/line/check`, null, { headers: { Cookie: `stagerush=pretend-${fan}` }, timeout: '5s' });
  (r.status === 200 ? s.ok : s.bad).add(1);
  s.time.add(r.timings.duration);
}

export function handleSummary({ metrics: m }) {
  const n = (name, stat) => (m[name] ? m[name].values[stat] : 0);
  const rows = steps.map((rate) => [rate, Math.round(n(`ok_${rate}`, 'count') / 8), n(`bad_${rate}`, 'count'), n(`ms_${rate}`, 'med').toFixed(1), n(`ms_${rate}`, 'p(95)').toFixed(1)]);
  const line = (cells) => cells.map((c) => String(c).padStart(18)).join('');
  return { stdout: `\n${[['asked per second', 'answered per s', 'failed', 'middle ms', '95 of 100 ms'], ...rows].map(line).join('\n')}\n` };
}
