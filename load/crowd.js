// How many people can wait at once? Each pretend person asks exactly what a waiting page asks, as often as it does.
// PEOPLE must already be in line and signed in as pretend-1 to pretend-PEOPLE (see docs/metrics.md).
// Each worker is one connection. WORKERS=PEOPLE is the closest to real life: one connection each.
// PACE=old asks as often as pages did before the server started telling them when to ask again.
import http from 'k6/http';
import { sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const BASE = __ENV.BASE || 'http://127.0.0.1:8020';
const PEOPLE = Number(__ENV.PEOPLE || 1000), OLD = __ENV.PACE === 'old', SECONDS = 45, WORKERS = Number(__ENV.WORKERS || 400);
const asked = new Counter('asked'), failed = new Counter('failed'), time = new Trend('ms'), late = new Trend('late_ms');

export const options = {
  scenarios: { crowd: { executor: 'constant-vus', vus: Math.min(WORKERS, PEOPLE), duration: `${SECONDS}s`, gracefulStop: '5s' } },
};

const pages = [
  { path: '/events/paper-comets/line/check', method: 'POST', old: 2, now: 20 },
  { path: '/me', method: 'GET', old: 10, now: 30 },
  { path: '/events', method: 'GET', old: 15, now: 60 },
];
let jobs, end; // everything this worker's people will ask, and when

export default function () {
  if (!jobs) {
    jobs = [];
    end = Date.now() + SECONDS * 1000;
    // People open the page at different moments, so their first questions are spread out too.
    for (let p = __VU; p <= PEOPLE; p += Math.min(WORKERS, PEOPLE)) for (const page of pages) jobs.push({ p, page, at: Date.now() + Math.random() * 1000 * (OLD ? page.old : page.now) });
  }
  const job = jobs.reduce((a, b) => (b.at < a.at ? b : a));
  // k6 cuts off anyone still asleep at the end, which would look like a failed question.
  if (job.at > end) return sleep(Math.max(0, end - Date.now()) / 1000 + 0.1);
  const wait = job.at - Date.now();
  if (wait > 0) sleep(wait / 1000);
  late.add(Date.now() - job.at);
  const r = http.request(job.page.method, `${BASE}/api${job.page.path}`, null, { headers: { Cookie: `stagerush=pretend-${job.p}` }, timeout: '10s' });
  asked.add(1);
  time.add(r.timings.duration);
  if (r.status !== 200) { failed.add(1); console.warn(`${r.status} ${r.error}`); }
  const next = OLD ? job.page.old : (job.page.method === 'POST' && r.status === 200 && r.json('ask_in')) || (job.page.method === 'POST' ? 2 : job.page.now);
  job.at = Date.now() + next * 1000;
}

export function handleSummary({ metrics: m }) {
  const n = (name, stat) => (m[name] ? m[name].values[stat] : 0);
  const cells = [OLD ? 'old' : 'new', PEOPLE, Math.round(n('asked', 'count') / SECONDS), n('failed', 'count'), n('ms', 'med').toFixed(0), n('ms', 'p(95)').toFixed(0), n('late_ms', 'p(95)').toFixed(0)];
  return { stdout: `${cells.map((c) => String(c).padStart(14)).join('')}\n` };
}
