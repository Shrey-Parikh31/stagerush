import { poster, scene } from './posters.js';

const $ = (selector, root = document) => root.querySelector(selector);
const main = $('#main');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', trailingZeroDisplay: 'stripIfInteger' });
const usd = (cents) => dollars.format(cents / 100);
const when = (iso, options) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', ...options });
const shortDate = (s) => when(s.starts_at, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const longDate = (s) => when(s.starts_at, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const clock = (until) => {
  const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
  return s >= 3600 ? `${Math.floor(s / 3600)} hr ${Math.floor((s % 3600) / 60)} min` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const time = (until) => `<time data-until="${until}">${clock(until)}</time>`;

let me = null; // the signed-in fan and what they are holding, or null
let shows = [];
let lines = {}; // show id: the fan's place in that line
let picks = {}; // show id: Set of seat ids chosen but not held yet
let afterSignIn = null; // what the fan was trying to do when they were asked to sign in
let page = {}; // the open page's own `poll`
let visit = 0; // goes up with every page, so a slow answer cannot draw over a newer page

/* Talking to the server */
async function api(path, method = 'GET', body = undefined, headers = {}) {
  const r = await fetch(`/api${path}`, { method, headers: { ...(body && { 'Content-Type': 'application/json' }), ...headers }, body: body && JSON.stringify(body) });
  const answer = r.status === 204 ? null : await r.json().catch(() => ({}));
  if (r.status === 401 && me) { me = null; lines = {}; drawAccount(); }
  return { status: r.status, ok: r.ok, body: answer, message: answer?.message || 'That did not work. Please try again.' };
}
async function loadShows() {
  const r = await api('/events');
  if (!r.ok) throw new Error(r.message);
  shows = r.body.map((s) => ({ ...s, opensAt: Date.now() + (s.opens_in || 0) * 1000 }));
}
async function loadMe() {
  const r = await api('/me');
  if (r.ok) me = r.body && { ...r.body, holds: r.body.holds.map((h) => ({ ...h, until: Date.now() + h.seconds * 1000 })) };
  drawAccount();
}
async function checkLine(id) {
  const r = await api(`/events/${id}/line/check`, 'POST');
  const before = lines[id]?.state;
  if (r.ok) lines[id] = { ...r.body, until: Date.now() + (r.body.seconds || 0) * 1000 };
  else if (r.status === 404 || r.status === 401) delete lines[id];
  if (lines[id]?.state === 'in' && before && before !== 'in') toast(`It is your turn for ${showOf(id).title}.`);
}
const showOf = (id) => shows.find((s) => s.id === id);
const inLine = (s) => ['soon', 'waiting'].includes(lines[s.id]?.state);

let toastTimer;
function toast(text) {
  $('#toast').textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('#toast').textContent = ''; }, 6000);
}

/* Moving between pages. Every page has its own address, so Back, Forward, refresh and links all work. */
const routes = [
  [/^\/$/, homePage],
  [/^\/events\/([\w-]+)$/, showPage],
  [/^\/events\/([\w-]+)\/seats$/, seatsPage],
  [/^\/checkout\/([\w-]+)$/, checkoutPage],
  [/^\/orders\/([\w-]+)$/, orderPage],
  [/^\/tickets$/, ticketsPage],
  [/^\/sign-in$/, signInPage],
  [/^\/how-it-works$/, howPage],
];
history.scrollRestoration = 'manual';
function go(url, { replace = false } = {}) {
  if (replace) history.replaceState(history.state, '', url);
  else {
    history.replaceState({ ...history.state, y: scrollY }, '');
    history.pushState({ inApp: true }, '', url);
  }
  return render();
}
async function render(y = 0) {
  const mine = ++visit;
  page = {};
  document.body.classList.toggle('home', location.pathname === '/');
  const [, open, args] = routes.map(([path, f]) => [path, f, location.pathname.match(path)]).find(([, , found]) => found) || [null, missingPage, []];
  $('#account details')?.removeAttribute('open');
  try {
    await open(...args.slice(1), () => mine === visit);
  } catch (e) {
    if (mine !== visit) return;
    unreachable(e);
  }
  if (mine !== visit) return;
  drawHeader();
  drawBar();
  $('h1', main)?.setAttribute('tabindex', '-1');
  if (!main.contains(document.activeElement) || document.activeElement === main) $('h1', main)?.focus({ preventScroll: true });
  scrollTo(0, y);
}
function unreachable(e) {
  console.error(e);
  draw('Something went wrong', '<div class="wrap empty"><h1>We cannot reach StageRush</h1><p>Check your connection. Anything you have paid for is safe.</p><button id="again">Try again</button></div>');
  $('#again').onclick = () => start();
  drawHeader();
}
function draw(title, html) {
  document.title = title ? `${title} | StageRush` : 'StageRush: concert and movie tickets';
  main.innerHTML = html;
}
document.addEventListener('click', (e) => {
  if (!e.target.closest('#account details')) $('#account details')?.removeAttribute('open');
  const a = e.target.closest('a[href^="/"]');
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  go(a.getAttribute('href'));
});
document.addEventListener('keydown', (e) => {
  const menu = $('#account details[open]');
  if (e.key === 'Escape' && menu) { menu.removeAttribute('open'); $('summary', menu).focus(); }
});
$('.skip').onclick = (e) => { e.preventDefault(); main.focus(); };
addEventListener('popstate', () => render(history.state?.y || 0));
const askSignIn = (then = null) => {
  afterSignIn = then;
  go(`/sign-in?next=${encodeURIComponent(location.pathname + location.search)}`);
};

/* The frame around every page */
function drawAccount() {
  const box = $('#account');
  const shape = me ? me.phone : '';
  if (box.dataset.who === shape && box.children.length) return;
  box.dataset.who = shape;
  box.innerHTML = me
    ? `<details><summary>My account</summary><div class="menu"><p>${esc(prettyPhone(me.phone))}</p><a href="/tickets">My tickets</a><button id="sign-out">Sign out</button></div></details>`
    : '<a href="/sign-in" id="sign-in">Sign in</a>';
  if (!me) $('#sign-in').onclick = (e) => { e.preventDefault(); if (location.pathname !== '/sign-in') askSignIn(); };
  else $('#sign-out').onclick = async () => {
    const r = await api('/sign-out', 'POST').catch(() => ({}));
    if (!r.ok) return toast('You are still signed in, because we could not reach StageRush. Please try again.');
    me = null; lines = {}; picks = {};
    drawAccount();
    toast('You are signed out.');
    go('/');
  };
}
const prettyPhone = (p) => `${p.slice(0, 3)} ${p.slice(3, 8)} ${p.slice(8)}`;
function drawHeader() {
  const here = new URLSearchParams(location.pathname === '/' ? location.search : '');
  const cities = [...new Set(shows.map((s) => s.city))].sort();
  $('#city').innerHTML = ['', ...cities].map((c) => `<option value="${esc(c)}">${esc(c || 'All cities')}</option>`).join('');
  $('#city').value = here.get('city') || '';
  if (document.activeElement !== $('#search input')) $('#search input').value = here.get('q') || '';
  for (const a of document.querySelectorAll('header nav a')) {
    a.toggleAttribute('aria-current', new URL(a.href).searchParams.get('type') === here.get('type'));
    const link = new URLSearchParams({ type: new URL(a.href).searchParams.get('type') });
    if (here.get('city')) link.set('city', here.get('city'));
    a.setAttribute('href', `/?${link}`);
  }
}
let barSays = '';
function drawBar() {
  const hold = me?.holds.find((h) => h.until > Date.now());
  const turn = shows.find((s) => lines[s.id]?.state === 'in');
  const wait = shows.find(inLine);
  const at = (path) => location.pathname === path;
  let html = '';
  if (hold && !at(`/checkout/${hold.id}`)) html = `<span>${count(hold.seat_ids.length, 'seat')} held for ${esc(showOf(hold.event_id).title)}, ${time(hold.until)} left</span><a href="/checkout/${hold.id}">Continue to payment</a>`;
  else if (!hold && turn && !at(`/events/${turn.id}/seats`) && !location.pathname.startsWith('/orders/')) html = `<span>It is your turn for ${esc(turn.title)}, ${time(turn && lines[turn.id].until)} left</span><a href="/events/${turn.id}/seats">Choose seats</a>`;
  else if (!hold && !turn && wait && !at(`/events/${wait.id}/seats`)) html = `<span>You are in line for ${esc(wait.title)}</span><a href="/events/${wait.id}/seats">See your place</a>`;
  const says = html.replace(/<time.*?<\/time>/, '');
  if (says === barSays) return;
  barSays = says;
  $('#bar').hidden = !html;
  $('#bar').innerHTML = `<div class="wrap">${html}</div>`;
}
$('#city').onchange = (e) => filter({ city: e.target.value });
$('#search').onsubmit = (e) => { e.preventDefault(); filter({ q: $('#search input').value.trim() }); };
$('#search input').oninput = (e) => { if (location.pathname === '/') filter({ q: e.target.value.trim() }, true); };
function filter(change, quietly = false) {
  const now = new URLSearchParams(location.pathname === '/' ? location.search : '');
  for (const [k, v] of Object.entries(change)) v ? now.set(k, v) : now.delete(k);
  const url = `/${now.size ? `?${now}` : ''}`;
  if (!quietly) return go(url);
  history.replaceState(history.state, '', url);
  homePage(() => true, true); // keeps the typing cursor where it is
  drawHeader();
}

/* Home */
const priceLine = (s) => !s.seats_left ? 'Sold out' : s.opensAt > Date.now() ? `Sale opens in ${time(s.opensAt)}` : `From ${usd(s.from_cents)}`;
const card = (s) => `<li><a class="show" href="/events/${esc(s.id)}">${poster(s)}<h3>${esc(s.title)}</h3><p>${shortDate(s)}</p><p class="soft">${esc(s.venue)}, ${esc(s.city)}</p><p class="price">${priceLine(s)}</p></a></li>`;
const grid = (list) => `<ul class="shows">${list.map(card).join('')}</ul>`;
async function homePage(stillHere, typing = false) {
  if (!typing) await loadShows();
  if (!stillHere()) return;
  const want = new URLSearchParams(location.search);
  const type = want.get('type'), city = want.get('city'), q = (want.get('q') || '').toLowerCase();
  const kinds = { concert: 'Concerts', movie: 'Movies' };
  if (!shows.length) return draw('', '<div class="wrap empty"><h1>No shows are on sale yet</h1><p>Run make reset to add the pretend ones.</p></div>');
  if (type || city || q) {
    const found = shows.filter((s) => (!type || s.kind === type) && (!city || s.city === city) && `${s.title} ${s.venue} ${s.city} ${s.details}`.toLowerCase().includes(q));
    const title = `${kinds[type] || 'Shows'}${city ? ` in ${city}` : ''}${q ? ` matching “${want.get('q')}”` : ''}`;
    return draw(title, `<div class="wrap shelf"><div class="shelf-head"><h1>${esc(title)}</h1><a href="/">See everything</a></div>${found.length ? grid(found) : '<div class="empty"><h2>Nothing matches yet</h2><p>Try a different word, or another city.</p><a class="button" href="/">See everything</a></div>'}</div>`);
  }
  const top = shows.find((s) => s.has_line) || shows[0];
  draw('', `<section class="feature">${scene(top, "xMidYMin")}<div class="wrap"><h1>${esc(top.title)}</h1><p>${longDate(top)}<br>${esc(top.venue)}, ${esc(top.city)}</p><a class="button main" href="/events/${esc(top.id)}">Get tickets</a></div></section>
    ${Object.entries(kinds).map(([k, name]) => `<section class="wrap shelf"><div class="shelf-head"><h2>${name}</h2><a href="/?type=${k}">See all ${name.toLowerCase()}</a></div>${grid(shows.filter((s) => s.kind === k))}</section>`).join('')}`);
}

/* One show */
const limitOf = (s) => (s.has_line ? 4 : 6);
async function showPage(id, stillHere) {
  await loadShows();
  if (!stillHere()) return;
  const s = showOf(id);
  if (!s) return missingPage();
  const button = !s.seats_left ? ['Sold out', false] : !s.has_line || lines[id]?.state === 'in' ? ['Select seats', true] : inLine(s) ? ['See your place in line', true] : ['Join the waiting line', true];
  draw(s.title, `<div class="wrap"><p class="crumb"><a href="/">All shows</a></p><div class="event">${poster(s)}
    <div><h1>${esc(s.title)}</h1><p class="soft">${esc(s.details)}</p>
      <dl class="facts"><div><dt>Date</dt><dd>${longDate(s)}</dd></div><div><dt>Venue</dt><dd>${esc(s.venue)}, ${esc(s.city)}</dd></div></dl>
      <h2>About</h2><p>${esc(s.about)}</p>
      <h2>Good to know</h2><ul><li>One person can have up to ${limitOf(s)} tickets.</li><li>Seats are held for 2 minutes while you pay.</li>${s.has_line ? '<li>This show uses a <a href="/how-it-works">waiting line</a>, so being first to click does not matter.</li>' : ''}<li>Wheelchair spaces and companion seats are marked on the seat map.</li></ul></div>
    <aside class="panel"><p class="soft">Tickets from</p><p class="from">${usd(s.from_cents)}</p><p>${s.seats_left ? `${count(s.seats_left, 'seat')} left` : 'Every seat is sold or held'}</p>
      ${s.opensAt > Date.now() ? `<p>Sale opens in ${time(s.opensAt)}</p>` : ''}
      ${button[1] ? `<a class="button main wide" href="/events/${esc(id)}/seats">${button[0]}</a>` : `<button class="wide" disabled>${button[0]}</button>`}</aside></div></div>`);
}

/* Choosing seats */
const areaNames = { floor: 'Floor', left: 'Left side', right: 'Right side', balcony: 'Balcony', front: 'Front', middle: 'Middle', back: 'Back' };
const special = { wheelchair: 'wheelchair space', companion: 'companion seat' };
const seatName = (s) => `${areaNames[s.area] || s.area}, ${s.row}${s.number}`;
const seatFull = (s) => seatName(s) + (special[s.access] ? ` (${special[s.access]})` : '');
const icons = {
  wheelchair: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="3.5" r="1.6"/><path d="M10 8v6h6l3 6M10 10.5h5M7.5 11.6a5.2 5.2 0 1 0 6.8 6.4"/></svg>',
  companion: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="7" r="3"/><path d="M3 20c0-5 2.500-7 6-7s6 2 6 7M19 8v6M16 11h6"/></svg>',
};
// Where each area sits, in seats across and down. Side areas are turned to face the stage.
const plans = {
  concert: { wide: 19.5, high: 17.2, stage: [3.9, 11.9, 1.3, 'Stage'], at: {
    floor: { label: [9.8, 1.7], seat: (r, n) => [4.9 + n, 3.2 + r - ((n - 4.5) / 4.5) ** 2 * 0.35], letter: [-0.95, 0] },
    left: { label: [1.9, 1.55], seat: (r, n) => [3 - r, 3.2 + n * 0.98], letter: [0, -0.85] },
    right: { label: [17.5, 1.55], seat: (r, n) => [15.6 + r, 3.2 + n * 0.98], letter: [0, -0.85] },
    balcony: { label: [9.8, 12.2], seat: (r, n) => [3.9 + n, 13.5 + r - ((n - 5.5) / 5.5) ** 2 * 0.45], letter: [-0.95, 0] },
  } },
  movie: { wide: 14.6, high: 14.2, stage: [1.8, 11, 0, 'Screen this way'], at: {
    front: { label: [7.3, 1.5], seat: (r, n) => [1.3 + n, 2.6 + r], letter: [-0.95, 0] },
    middle: { label: [7.3, 5], seat: (r, n) => [2.3 + n, 6.1 + r], letter: [-0.95, 0] },
    back: { label: [7.3, 9.5], seat: (r, n) => [2.3 + n, 10.6 + r], letter: [-0.95, 0] },
  } },
};

async function seatsPage(id, stillHere) {
  await loadShows();
  if (!stillHere()) return;
  const s = showOf(id);
  if (!s) return missingPage();
  const resume = afterSignIn;
  afterSignIn = null;
  if (me) await loadMe();
  if (me && s.has_line) await checkLine(id);
  if (!stillHere()) return;
  if (me && s.has_line && resume === 'join' && !lines[id]) await joinLine(id);
  if (s.has_line && lines[id]?.state !== 'in') return linePage(s, stillHere);

  const r = await api(`/events/${id}`);
  if (!stillHere()) return;
  if (!r.ok) throw new Error(r.message);
  let seats = r.body.seats;
  const held = () => me?.holds.find((h) => h.event_id === id && h.until > Date.now());
  const seatOf = (n) => seats.find((x) => x.id === n);
  const mine = (picks[id] ??= new Set());
  if (held()) { mine.clear(); held().seat_ids.forEach((n) => mine.add(n)); }
  const free = (x) => x.status === 'free' || Boolean(held()?.seat_ids.includes(x.id));
  for (const n of mine) if (!seatOf(n) || !free(seatOf(n))) mine.delete(n);
  const limit = () => (s.has_line ? lines[id]?.can_buy ?? 4 : 6);

  draw(`Choose seats for ${s.title}`, `<div class="wrap"><p class="crumb"><a href="/events/${esc(id)}">${esc(s.title)}</a></p>
    <div class="pick"><div><div class="pick-head"><h1>Choose your seats</h1><p class="soft">${shortDate(s)}, ${esc(s.venue)}, ${esc(s.city)}</p></div>
      ${s.has_line ? `<p class="timer"><span>Your turn</span><span>${time(lines[id].until)} left</span></p>` : ''}
      <div class="plan" tabindex="-1"><div role="group" aria-label="Seat map. Use the arrow keys to move."></div></div>
      <ul class="key"><li><span class="seat"></span>Available</li><li><span class="seat mine"></span>Selected</li><li><span class="seat held"></span>Someone is paying</li><li><span class="seat taken"></span>Sold</li><li><span class="seat">${icons.wheelchair}</span>Wheelchair space</li><li><span class="seat">${icons.companion}</span>Companion seat</li></ul></div>
    <aside class="panel" aria-label="Your selection"></aside></div></div>`);

  const plan = plans[s.kind], map = $('.plan > div');
  // As big as fits, but never smaller than a finger can tap. On a phone the map scrolls sideways.
  const room = getComputedStyle($('.plan')), wide = $('.plan').clientWidth - parseFloat(room.paddingLeft) * 2;
  const step = Math.min(35, Math.max(28, wide / plan.wide));
  const px = (n) => `${(n * step).toFixed(1)}px`;
  map.style.setProperty('--seat', `${(step - 4).toFixed(1)}px`);
  map.style.width = px(plan.wide);
  map.style.height = px(plan.high);
  const [x, w, h, label] = plan.stage;
  map.innerHTML = `<div class="stage ${s.kind}" style="left:${px(x)};width:${px(w)};${h ? `height:${px(h)}` : ''}"><span>${label}</span></div>`;
  for (const [area, a] of Object.entries(plan.at)) {
    const here = seats.filter((q) => q.area === area);
    const rows = [...new Set(here.map((q) => q.row))];
    map.insertAdjacentHTML('beforeend', `<p class="name" style="left:${px(a.label[0])};top:${px(a.label[1])}">${areaNames[area]} <span>${usd(here[0].price_cents)}</span></p>`);
    for (const q of here) {
      const [left, top] = a.seat(rows.indexOf(q.row), q.number - 1);
      if (q.number === 1) map.insertAdjacentHTML('beforeend', `<span class="row" aria-hidden="true" style="left:${px(left + a.letter[0])};top:${px(top + a.letter[1])}">${q.row}</span>`);
      map.insertAdjacentHTML('beforeend', `<button data-seat="${q.id}" tabindex="-1" style="left:${px(left)};top:${px(top)}"></button>`);
    }
  }
  $('.plan').scrollLeft = (map.offsetWidth - $('.plan').clientWidth) / 2 + 24;

  const words = { free: 'available', held: 'someone is paying for it', taken: 'sold' };
  const dress = (q) => {
    const b = $(`[data-seat="${q.id}"]`), on = mine.has(q.id), state = free(q) ? 'free' : q.status;
    b.className = `seat ${on ? 'mine' : state}`;
    b.innerHTML = icons[q.access] || q.number;
    b.setAttribute('aria-pressed', on);
    b.setAttribute('aria-disabled', state !== 'free');
    b.setAttribute('aria-label', `${seatFull(q)}, ${usd(q.price_cents)}, ${words[state]}`);
    b.title = `${seatFull(q)}, ${usd(q.price_cents)}`;
  };
  const panel = (error = '') => {
    const list = seats.filter((q) => mine.has(q.id));
    const any = seats.some(free);
    const sum = list.reduce((a, q) => a + q.price_cents, 0);
    $('.pick .panel').innerHTML = `<h2>${list.length ? count(list.length, 'ticket') : any ? 'No seats selected' : 'No seats left'}</h2>
      ${list.length ? `<ul class="lines">${list.map((q) => `<li><span>${seatFull(q)}</span><span><span class="price">${usd(q.price_cents)} </span><button class="link" data-remove="${q.id}" aria-label="Remove ${seatName(q)}">Remove</button></span></li>`).join('')}</ul>` : `<p class="hint soft" style="margin-top:6px">${any ? `Tap any green seat on the map. You can choose up to ${limit()}.` : 'Every seat is sold or being paid for. If someone does not finish paying, the seat turns green here.'}</p>`}
      <p class="error" role="alert">${esc(error)}</p>
      <button class="main wide" id="next" ${list.length ? '' : 'disabled'}>${list.length ? `Continue, ${usd(sum)}` : 'Continue'}</button>
      ${held() ? `<p style="margin-top:12px"><button class="link" id="drop">Release my held seats</button></p>` : '<p class="hint soft" style="margin-top:12px">You are not charged yet.</p>'}`;
  };
  seats.forEach(dress);
  $('[data-seat]').tabIndex = 0;
  panel();

  const toggle = (q) => {
    if (!free(q)) return panel(`${seatName(q)} is ${q.status === 'held' ? 'being paid for by someone else' : 'already sold'}.`);
    if (!mine.delete(q.id)) {
      if (mine.size >= limit()) return panel(`You can choose up to ${limit()} for this show. Remove one to swap it.`);
      mine.add(q.id);
      if (special[q.access]) toast(`This is a ${special[q.access]}. Please choose it only if you need it.`);
    }
    dress(q);
    panel();
  };
  map.onclick = (e) => { const b = e.target.closest('[data-seat]'); if (b) { rove(b); toggle(seatOf(+b.dataset.seat)); } };
  const rove = (b) => { $('[data-seat][tabindex="0"]').tabIndex = -1; b.tabIndex = 0; b.focus({ preventScroll: true }); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); };
  map.onkeydown = (e) => {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const from = e.target.closest('[data-seat]');
    if (!way || !from) return;
    e.preventDefault();
    let best = null, least = Infinity;
    for (const b of map.querySelectorAll('[data-seat]')) {
      const dx = b.offsetLeft - from.offsetLeft, dy = b.offsetTop - from.offsetTop;
      const ahead = dx * way[0] + dy * way[1], aside = Math.abs(dx * way[1]) + Math.abs(dy * way[0]);
      if (ahead > 10 && ahead + aside * 2 < least) { least = ahead + aside * 2; best = b; }
    }
    if (best) rove(best);
  };

  const takeSeats = once(async () => {
    if (!me) return askSignIn('hold');
    const now = held();
    if (now && now.seat_ids.length === mine.size && now.seat_ids.every((n) => mine.has(n))) return go(`/checkout/${now.id}`);
    const got = await api(`/events/${id}/holds`, 'POST', { seat_ids: [...mine] });
    if (got.status === 401) return askSignIn('hold');
    if (got.ok) { delete picks[id]; await loadMe(); return go(`/checkout/${got.body.id}`); }
    await update();
    const near = got.body.nearby;
    panel(got.message + (near?.length ? ` The closest free seats are ${near.map(seatName).join(' and ')}.` : ''));
  }, () => panel('We lost the connection. Please try again.'));
  $('.pick .panel').onclick = async (e) => {
    const b = e.target.closest('button');
    if (b?.dataset.remove) { const q = seatOf(+b.dataset.remove); toggle(q); $(`[data-seat="${q.id}"]`).focus({ preventScroll: true }); }
    else if (b?.id === 'next') takeSeats();
    else if (b?.id === 'drop') {
      await api(`/holds/${held().id}`, 'DELETE');
      mine.clear();
      await loadMe(); await update(); seats.forEach(dress); panel(); drawBar();
      toast('Your seats are free for someone else now.');
    }
  };
  async function update() {
    const fresh = await api(`/events/${id}`);
    if (!fresh.ok || !stillHere()) return;
    const before = new Map(seats.map((q) => [q.id, q.status]));
    seats = fresh.body.seats;
    const lost = [...mine].filter((n) => !free(seatOf(n)));
    lost.forEach((n) => mine.delete(n));
    seats.filter((q) => before.get(q.id) !== q.status || lost.includes(q.id)).forEach(dress);
    if (lost.length) panel(`${lost.map((n) => seatName(seatOf(n))).join(' and ')} ${lost.length > 1 ? 'were' : 'was'} just taken. Please choose again.`);
  }
  let hadHold = Boolean(held());
  // shortcut: asks every 2 seconds. Move to server-sent events when many people watch one show.
  page.poll = async () => {
    if (s.has_line && lines[id]?.state !== 'in') return render(scrollY);
    if (hadHold && !held()) { hadHold = false; mine.clear(); seats.forEach(dress); panel('Time ran out, so your seats were released. Choose again.'); }
    await update();
  };
  if (resume === 'hold' && me && mine.size) await takeSeats();
}

/* The waiting line */
async function joinLine(id) {
  const r = await api(`/events/${id}/line`, 'POST');
  if (r.ok) await checkLine(id); else toast(r.message);
}
function linePage(s, stillHere) {
  const at = lines[s.id], open = s.opensAt <= Date.now(), state = at?.state;
  const join = (words) => `<button class="main" id="join">${me ? words : 'Sign in to join'}</button>`;
  const body = state === 'soon' ? `<h1>You are in the draw</h1><p class="big">${time(at.until)}</p><p>until the sale opens. Then we shuffle everyone and give each person a random place. Clicking faster does not help.</p>`
    : state === 'waiting' ? `<h1>You are in line</h1><p class="big">${at.ahead}</p><p>${at.ahead === 1 ? 'person' : 'people'} ahead of you at most. ${count(at.seats_left, 'seat')} free right now. This page lets you in on its own.</p>`
    : state === 'sold_out' ? `<h1>Sold out</h1><p>Every seat has been paid for, so there is no reason to keep waiting.</p><a class="button main" href="/">See other shows</a>`
    : state === 'over' && !at.can_buy ? `<h1>You have all 4 of your tickets</h1><p>That is the most one person can have for this show.</p><a class="button main" href="/tickets">See my tickets</a>`
    : state === 'over' ? `<h1>Your turn has ended</h1><p>You can still buy ${count(at.can_buy, 'ticket')}. Joining again puts you at the back of the line.</p>${join('Join again')}`
    : !s.seats_left ? `<h1>Sold out</h1><p>Every seat is sold or being paid for. If someone does not finish paying, a seat can come back, so look again in a few minutes.</p><a class="button main" href="/">See other shows</a>`
    : `<h1>Join the waiting line</h1>${open ? '<p>The sale is open. You will join at the back.</p>' : `<p class="big">${time(s.opensAt)}</p><p>until the sale opens. Join any time before then and you are in the same fair draw as everyone else.</p>`}${join('Join the line')}`;
  draw(`Waiting line for ${s.title}`, `<div class="wrap"><p class="crumb"><a href="/events/${esc(s.id)}">${esc(s.title)}</a></p><section class="line">${body}
    <p class="note soft">${!at && !s.seats_left ? '' : inLine(s) ? 'Your place is saved to your account. You can look around the site, refresh, or open it on another device.' : 'Each turn lasts 5 minutes. One person has one place and up to 4 tickets.'} <a href="/how-it-works">How it works</a></p></section></div>`);
  if ($('#join')) $('#join').onclick = once(async () => {
    if (!me) return askSignIn('join');
    await joinLine(s.id);
    if (stillHere()) await render(scrollY);
  });
  const shown = JSON.stringify([state, at?.ahead, at?.seats_left]);
  let wasOpen = open;
  page.poll = async () => {
    const now = lines[s.id], opened = !now && !wasOpen && s.opensAt <= Date.now();
    if (now?.state === 'in') return render();
    if (opened || shown !== JSON.stringify([now?.state, now?.ahead, now?.seats_left])) { linePage(s, stillHere); drawBar(); }
  };
}

/* Paying. The server decides every price and whether a seat is still held. */
const cards = [
  ['works', 'Test card that works', 'The payment goes through'],
  ['declined', 'Test card that is declined', 'The bank says no and takes nothing'],
  ['lost-reply', 'Test card with a lost reply', 'The bank takes the money, but its answer never reaches us'],
];
async function checkoutPage(id, stillHere) {
  if (!me) return needSignIn('Sign in to finish paying');
  const r = await api(`/holds/${id}`);
  if (!stillHere()) return;
  if (r.status === 410) return draw('Seats released', `<div class="wrap empty"><h1>These seats are no longer held for you</h1><p>The time ran out or they were given back. You were not charged.</p><a class="button main" href="${lastShow ? `/events/${lastShow}/seats` : '/'}">Choose seats again</a></div>`);
  if (!r.ok) return missingPage();
  if (r.body.order) return go(`/orders/${r.body.order.id}`, { replace: true });
  const hold = { ...r.body, until: Date.now() + r.body.seconds * 1000 }, s = showOf(hold.event_id);
  lastShow = s.id;
  let code = null, gold = false, total = (await api(`/holds/${id}/quote`)).body;
  if (!stillHere()) return;

  draw('Checkout', `<div class="wrap"><p class="crumb"><a href="/events/${esc(s.id)}/seats">Change seats</a></p><div class="pay"><div><h1>Checkout</h1>
      <h2>Offers</h2><form class="promo" id="promo"></form><p class="error" id="code-error" role="alert"></p>
      <label class="choice"><input type="checkbox" id="gold"><span><b>Gold card offer</b><span>$5 off this order</span></span></label>
      <fieldset><legend>Payment method</legend>${cards.map(([k, name, what], i) => `<label class="choice"><input type="radio" name="card" value="${k}" ${i ? '' : 'checked'}><span><b>${name}</b><span>${what}</span></span></label>`).join('')}</fieldset>
      <p class="soft">This is a demo with a pretend bank. No real money moves, and we never ask for a card number.</p></div>
    <aside class="panel" aria-label="Order summary"><p class="timer"><span>Seats held for</span>${time(hold.until)}</p>
      <div class="mini">${poster(s)}<div><h3>${esc(s.title)}</h3><p class="soft">${shortDate(s)}<br>${esc(s.venue)}</p></div></div>
      <ul class="lines">${hold.seats.map((q) => `<li><span>${seatFull(q)}</span><span>${usd(q.price_cents)}</span></li>`).join('')}</ul>
      <div class="sum" id="sum"></div><p class="error" id="pay-error" role="alert"></p>
      <button class="main wide" id="pay"></button><p style="margin-top:12px;text-align:center"><button class="link" id="drop">Cancel and release seats</button></p></aside></div></div>`);

  const gone = async () => { await loadMe(); if (stillHere()) render(); };
  const drawSum = () => {
    $('#sum').innerHTML = `<div><span>${count(hold.seats.length, 'ticket')}</span><span>${usd(total.subtotal_cents)}</span></div>${total.discount_cents ? `<div><span>Offers</span><span>−${usd(total.discount_cents)}</span></div>` : ''}<div><span>Booking fee</span><span>${usd(0)}</span></div><div class="total"><span>Total</span><span>${usd(total.total_cents)}</span></div>`;
    $('#pay').textContent = `Pay ${usd(total.total_cents)}`;
  };
  const drawCode = () => {
    $('#promo').innerHTML = code ? `<p style="flex:1"><b>${esc(code)}</b> is applied. <button class="link" id="no-code" type="button">Remove</button></p>` : '<input type="text" name="code" placeholder="Fan code" aria-label="Fan code" maxlength="20" autocomplete="off"><button>Apply</button><span class="soft" style="align-self:center">Try COMET10</span>';
    if ($('#no-code')) $('#no-code').onclick = () => price(null, gold);
  };
  const price = once(async (newCode, newGold) => {
    const q = await api(`/holds/${id}/quote?gold=${newGold}${newCode ? `&code=${encodeURIComponent(newCode)}` : ''}`);
    if (!stillHere()) return;
    if (q.status === 410) return gone();
    $('#code-error').textContent = q.ok ? '' : q.message;
    if (q.ok) { total = q.body; gold = newGold; if (code !== newCode) { code = newCode; drawCode(); $('button', $('#promo')).focus(); } }
    $('#gold').checked = gold;
    drawSum();
  }, () => { $('#code-error').textContent = 'We lost the connection. Please try again.'; $('#gold').checked = gold; });
  drawSum();
  drawCode();
  $('#promo').onsubmit = (e) => { e.preventDefault(); const typed = $('input', e.target)?.value.trim().toUpperCase(); if (typed) price(typed, gold); };
  $('#gold').onchange = (e) => price(code, e.target.checked);

  let paying = false;
  const payError = (text) => { if ($('#pay-error')) { $('#pay-error').textContent = text; drawSum(); } };
  $('#pay').onclick = once(async () => {
    paying = true;
    $('#pay-error').textContent = '';
    $('#pay').textContent = 'Paying';
    $('#pay').disabled = true;
    // A new key each tap is safe: the server allows one live order per hold and answers with that one.
    const a = await api(`/holds/${id}/pay`, 'POST', { card: $('[name=card]:checked').value, code, gold }, { 'Idempotency-Key': crypto.randomUUID() });
    paying = false;
    if (a.status === 200 || a.status === 202) {
      await loadMe();
      if (me && showOf(s.id).has_line) await checkLine(s.id);
      if (stillHere()) return go(`/orders/${a.body.id}`, { replace: true });
      return toast('Your payment was sent. See My tickets.');
    }
    if (!stillHere()) return;
    $('#pay').disabled = false;
    if (a.status === 410) return gone();
    payError(a.status === 402 ? 'The bank said no and took nothing. Your seats are still held, so try another card.' : a.message);
  }, () => {
    paying = false;
    if (!stillHere()) return;
    $('#pay').disabled = false;
    payError('We lost the connection before the answer came. Tap Pay again. You cannot be charged twice for these seats.');
  });
  $('#drop').onclick = once(async () => {
    if (paying) return;
    await api(`/holds/${id}`, 'DELETE');
    delete picks[s.id];
    await loadMe();
    toast('Your seats are free for someone else now.');
    if (!stillHere()) return;
    // Going back, or the next Back would open the same page again.
    if (history.state?.inApp) history.back(); else go(`/events/${s.id}/seats`, { replace: true });
  }, () => payError('We lost the connection. Please try again.'));
  page.poll = async () => { if (!paying && hold.until < Date.now()) { page.poll = null; await gone(); } };
}
let lastShow = null;

/* Orders and tickets */
// Code 39, a real barcode a door scanner can read. Ticket codes only use 0 to 9 and A to F.
const bars = { 0: 'nnnwwnwnn', 1: 'wnnwnnnnw', 2: 'nnwwnnnnw', 3: 'wnwwnnnnn', 4: 'nnnwwnnnw', 5: 'wnnwwnnnn', 6: 'nnwwwnnnn', 7: 'nnnwnnwnw', 8: 'wnnwnnwnn', 9: 'nnwwnnwnn', A: 'wnnnnwnnw', B: 'nnwnnwnnw', C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn', F: 'nnwnwwnnn', '*': 'nwnnwnwnn' };
function barcode(code) {
  let x = 10, out = '';
  for (const letter of `*${code}*`) {
    [...bars[letter]].forEach((size, i) => { const w = size === 'w' ? 3 : 1; if (i % 2 === 0) out += `<path d="M${x} 0h${w}v40h-${w}z"/>`; x += w; });
    x += 1;
  }
  return `<svg viewBox="0 0 ${x + 9} 40" preserveAspectRatio="none" shape-rendering="crispEdges" role="img" aria-label="Barcode for ticket ${esc(code)}">${out}</svg>`;
}
const ticket = (s, t) => `<li class="ticket">${scene(s)}<div class="body"><h3>${esc(s.title)}</h3><p>${longDate(s)}</p><p class="soft">${esc(s.venue)}, ${esc(s.city)}</p><p class="where">${seatFull(t.seat)}</p></div><div class="stub">${barcode(t.code)}<code>${esc(t.code)}</code></div></li>`;
async function orderPage(id, stillHere) {
  if (!me) return needSignIn('Sign in to see this order');
  const r = await api(`/orders/${id}`);
  if (!stillHere()) return;
  if (!r.ok) return missingPage();
  const o = r.body, s = showOf(o.event_id);
  if (o.status === 'paid') return draw('Booking confirmed', `<div class="wrap done"><h1>Booking confirmed</h1><p>${count(o.tickets.length, 'ticket')} for ${esc(s.title)}. You paid <b>${usd(o.total_cents)}</b>. Order ${esc(o.id.slice(0, 8).toUpperCase())}.</p><ul>${o.tickets.map((t) => ticket(s, t)).join('')}</ul><p class="no-print"><button id="print">Print tickets</button> <a class="button" href="/tickets">All my tickets</a></p></div>`), $('#print').onclick = () => print();
  if (o.status === 'failed') return draw('Payment declined', `<div class="wrap done"><h1>The bank said no</h1><p>Nothing was taken. Choose your seats again to try another card.</p><a class="button main" href="${s ? `/events/${s.id}/seats` : '/'}">Choose seats</a></div>`);
  draw('Confirming your payment', `<div class="wrap done"><h1>Confirming your payment</h1><p>The bank has not answered yet. ${o.seats.map(seatName).join(' and ')} ${o.seats.length > 1 ? 'are' : 'is'} locked for you while we ask again, usually for under 20 seconds. You do not need to pay a second time. You can leave this page: the tickets will appear in <a href="/tickets">My tickets</a>.</p></div>`);
  page.poll = async () => {
    const now = await api(`/orders/${id}`);
    if (now.ok && now.body.status !== 'pending' && stillHere()) { await loadMe(); await render(); }
  };
}
async function ticketsPage(stillHere) {
  if (!me) return needSignIn('Sign in to see your tickets');
  const r = await api('/orders');
  if (!stillHere()) return;
  if (!r.ok) throw new Error(r.message);
  const list = r.body.map((o) => { const s = showOf(o.event_id); return `<li><a href="/orders/${o.id}">${poster(s)}<div><h3>${esc(s.title)}</h3><p>${shortDate(s)}</p><p class="soft">${esc(s.venue)}, ${esc(s.city)}</p><p>${o.seats.map(seatName).join(' and ')}</p></div><span class="tag ${o.status === 'paid' ? '' : 'wait'}">${o.status === 'paid' ? count(o.tickets.length, 'ticket') : 'Confirming payment'}</span></a></li>`; });
  draw('My tickets', `<div class="wrap done"><h1>My tickets</h1>${list.length ? `<ul class="orders">${list.join('')}</ul>` : '<p>You have not bought any tickets yet.</p><a class="button main" href="/">Find a show</a>'}</div>`);
  if (r.body.some((o) => o.status === 'pending')) page.poll = async () => {
    const now = await api('/orders');
    if (now.ok && stillHere() && JSON.stringify(now.body) !== JSON.stringify(r.body)) await render(scrollY);
  };
}

/* Signing in */
function needSignIn(title) {
  draw(title, `<div class="wrap empty"><h1>${title}</h1><p>Your seats and tickets are saved to your phone number.</p><button class="main" id="ask">Sign in</button></div>`);
  $('#ask').onclick = () => askSignIn();
}
async function signInPage(stillHere) {
  const wanted = new URLSearchParams(location.search).get('next') || '/';
  const next = /^\/(?![/\\])/.test(wanted) && !wanted.startsWith('/sign-in') ? wanted : '/';
  if (me) return go(next, { replace: true });
  const phoneStep = (typed = '', error = '') => {
    draw('Sign in', `<div class="wrap"><section class="sign"><h1>Sign in or create an account</h1><p class="soft">Enter your mobile number. We will send you a code.</p><form>
      <label for="phone">Mobile number</label><div class="phone"><span aria-hidden="true">+91</span><input id="phone" type="tel" inputmode="tel" autocomplete="tel-national" maxlength="18" value="${esc(typed)}" required></div>
      <p class="error" role="alert">${esc(error)}</p><button class="main wide">Send code</button></form><p class="soft" style="margin-top:18px">This is a demo, so please use a made-up number, such as 98765 43210.</p></section></div>`);
    $('#phone').focus();
    $('.sign form').onsubmit = (e) => { e.preventDefault(); send($('#phone').value); };
  };
  const send = once(async (phone) => {
    const r = await api('/sign-in/code', 'POST', { phone });
    if (!stillHere()) return;
    if (r.ok) codeStep(phone, r.body);
    else if ($('#code')) $('.sign .error').textContent = r.message;
    else phoneStep(phone, r.message);
  }, () => { $('.sign .error').textContent = 'We lost the connection. Please try again.'; });
  const codeStep = (phone, sent) => {
    draw('Enter your code', `<div class="wrap"><section class="sign"><h1>Enter your code</h1><p class="soft">For ${esc(phone)}. It works for 5 minutes.</p>
      <p class="demo">No text was sent, because this is a demo.<br>Your code is <b>${esc(sent.demo_code)}</b></p><form><label for="code">6-digit code</label><input id="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" title="6 digits" required>
      <p class="error" role="alert"></p><button class="main wide">Sign in</button></form><div class="row2"><button class="link" id="other">Change number</button><button class="link" id="resend" hidden>Send a new code</button><span class="soft" id="wait">New code in ${time(Date.now() + sent.resend_seconds * 1000)}</span></div></section></div>`);
    $('#code').focus();
    const ready = Date.now() + sent.resend_seconds * 1000;
    page.poll = async () => { if (Date.now() > ready && $('#wait')) { $('#wait').hidden = true; $('#resend').hidden = false; } };
    $('#other').onclick = () => { page.poll = null; phoneStep(phone); };
    $('#resend').onclick = () => send(phone);
    $('.sign form').onsubmit = (e) => { e.preventDefault(); enter(phone, $('#code').value); };
  };
  const enter = once(async (phone, code) => {
    const r = await api('/sign-in', 'POST', { phone, code });
    if (!stillHere()) return;
    if (!r.ok) { $('.sign .error').textContent = r.message; $('#code').select(); return; }
    await loadMe();
    await Promise.all(me.lines.map(checkLine));
    // Going back, instead of forward to the same page, keeps the finished form out of the way.
    if (history.state?.inApp) history.back(); else go(next, { replace: true });
  }, () => { $('.sign .error').textContent = 'We lost the connection. Please try again.'; });
  phoneStep();
}

async function howPage() {
  draw('How the waiting line works', `<div class="wrap text"><h1>How the waiting line works</h1><p>When thousands of people want a few hundred seats, the fastest connection usually wins. We think that is unfair, so big shows on StageRush work differently.</p>
    <h2>Before the sale opens</h2><p>Join whenever you like. When the sale opens, everyone who joined is shuffled and given a random place. Joining an hour early and joining ten seconds early give you the same chance.</p>
    <h2>After it opens</h2><p>New people join at the back. We let in a small group at a time, never more than there are seats, so you are not choosing from seats that are already gone.</p>
    <h2>When it is your turn</h2><ul><li>You have 5 minutes to choose and up to 4 tickets.</li><li>Seats you choose are held for 2 minutes while you pay. Nobody else can take them.</li><li>Paying ends your turn and lets the next person in.</li></ul>
    <h2>If something goes wrong</h2><ul><li>Refreshing, closing the page or losing signal does not lose your place. If we have not heard from you for 90 seconds we let others pass, but you keep your place.</li><li>If you tap Pay twice, you pay once.</li><li>If the bank goes quiet, your seats stay locked while we find out. You never need to pay again to be safe.</li></ul>
    <p style="margin-top:32px"><a class="button main" href="/">See what is on</a></p></div>`);
}
function missingPage() {
  draw('Page not found', '<div class="wrap empty"><h1>We could not find that page</h1><p>The link may be old, or the show may be over.</p><a class="button main" href="/">See what is on</a></div>');
}

/* One tap, one job: extra taps are ignored until the first one is done. */
function once(job, failed = () => toast('We lost the connection. Please try again.')) {
  let busy = false;
  return async (...args) => {
    if (busy) return;
    busy = true;
    try { await job(...args); } catch (e) { console.error(e); failed(); } finally { busy = false; }
  };
}

setInterval(() => {
  for (const t of document.querySelectorAll('[data-until]')) t.textContent = clock(+t.dataset.until);
  drawBar();
}, 1000);
let beats = 0;
const beat = async () => {
  try {
    // Checked from every page, even a hidden one, or a fan who looks around would seem to have left.
    if (me) await Promise.all(Object.keys(lines).filter((id) => ['soon', 'waiting', 'in'].includes(lines[id].state)).map(checkLine));
    if (!document.hidden) {
      if (me && ++beats % 5 === 0) await loadMe();
      await page.poll?.();
    }
  } catch { /* the next beat tries again */ }
  setTimeout(beat, 2000);
};
async function start() {
  try {
    await Promise.all([loadShows(), loadMe()]);
    if (me) await Promise.all(me.lines.map(checkLine));
  } catch (e) { me = null; shows = []; page = {}; return unreachable(e); }
  await render(history.state?.y || 0);
}
await start();
beat();
