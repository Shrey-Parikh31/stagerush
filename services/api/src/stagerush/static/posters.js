// The poster art, drawn in code so no picture needs a licence. A show without its own gets the plain one.
const W = 600, H = 800;

// The same numbers every time, so a poster never changes between visits.
function random(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}
const times = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const stops = (...list) => list.map(([at, color, opacity = 1]) => `<stop offset="${at}" stop-color="${color}" stop-opacity="${opacity}"/>`).join('');
const down = (id, ...list) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops(...list)}</linearGradient>`;
const glow = (id, ...list) => `<radialGradient id="${id}">${stops(...list)}</radialGradient>`;
const fill = (paint) => `<rect width="${W}" height="${H}" fill="${paint}"/>`;
const ridge = (r, y, rough, color) => {
  let path = `M-20 ${H + 20} L-20 ${y}`, x = -20, level = y;
  while (x < W + 20) {
    x += 20 + r() * 34;
    level = y + (r() - 0.5) * rough;
    path += ` L${x.toFixed(0)} ${level.toFixed(0)}`;
  }
  return `<path d="${path} L${W + 40} ${H + 20}Z" fill="${color}"/>`;
};

const art = {
  'paper-comets'() {
    const r = random(7);
    return `<defs>${glow('pc-sky', [0, '#27418f'], [0.55, '#101d4d'], [1, '#080d26'])}
      <linearGradient id="pc-tail" x1="1" y1="0" x2="0" y2="1">${stops([0, '#fff1dc'], [0.12, '#ffb07a'], [0.45, '#e4553c', 0.75], [1, '#7a1f4d', 0])}</linearGradient>
      <filter id="pc-soft" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="16"/></filter></defs>
      ${fill('#080d26')}<circle cx="430" cy="190" r="620" fill="url(#pc-sky)"/>
      ${times(130, () => `<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * 560).toFixed(0)}" r="${(0.5 + r() * 1.3).toFixed(1)}" fill="#fff" opacity="${(0.25 + r() * 0.6).toFixed(2)}"/>`)}
      ${times(9, (i) => `<circle cx="430" cy="190" r="${70 + i * 58}" fill="none" stroke="#b9c8ff" stroke-width="1.2" opacity="${(0.42 - i * 0.035).toFixed(2)}"/>`)}
      <path d="M445 172 Q250 300 -60 640 L-60 500 Q210 230 418 158Z" fill="url(#pc-tail)" filter="url(#pc-soft)"/>
      <path d="M440 180 Q270 310 -20 590 Q230 280 422 166Z" fill="url(#pc-tail)"/>
      <circle cx="432" cy="172" r="40" fill="#ffd9b0" opacity=".5" filter="url(#pc-soft)"/><circle cx="432" cy="172" r="17" fill="#fffaf0"/>`;
  },
  'monsoon-letters'() {
    const r = random(21);
    return `<defs>${down('ml-sky', [0, '#0f3a40'], [0.6, '#3c7a72'], [1, '#a9c4a4'])}</defs>${fill('url(#ml-sky)')}
      <circle cx="392" cy="318" r="104" fill="#e9ead2" opacity=".9"/>
      ${ridge(r, 470, 70, '#6fa08d')}${ridge(r, 540, 60, '#3f7568')}${ridge(r, 620, 46, '#1e4f4b')}${ridge(r, 700, 30, '#0c2f33')}
      <g stroke="#f3f7ee" stroke-linecap="round">${times(190, () => {
        const x = r() * 760, y = r() * H - 40, long = 26 + r() * 74;
        return `<path d="M${x.toFixed(0)} ${y.toFixed(0)} l${(-long * 0.27).toFixed(0)} ${long.toFixed(0)}" stroke-width="${(0.6 + r() * 1.3).toFixed(1)}" opacity="${(0.12 + r() * 0.42).toFixed(2)}"/>`;
      })}</g>`;
  },
  'kachcha-road'() {
    const r = random(5);
    return `<defs>${down('kr-sky', [0, '#f6c667'], [0.5, '#ee8b45'], [1, '#c94f2f'])}${down('kr-land', [0, '#9c3b22'], [1, '#4c1a14'])}</defs>
      ${fill('url(#kr-sky)')}<circle cx="300" cy="428" r="140" fill="#fff0c2"/>
      ${ridge(r, 432, 50, '#c65a35')}${ridge(r, 462, 26, '#a84428')}<rect y="470" width="600" height="330" fill="url(#kr-land)"/>
      ${times(15, (i) => {
        const a = (i - 7) * 9, b = (i - 7) * 104;
        return `<path d="M${300 + a} 470 L${300 + b} 800 L${300 + b + 30} 800 L${300 + a + 2.4} 470Z" fill="#f0a35c" opacity="${i === 7 ? 0 : 0.2}"/>`;
      })}
      <path d="M294 470 Q330 540 210 620 Q90 700 150 800 L440 800 Q330 710 390 620 Q440 530 306 470Z" fill="#e9b478"/>
      <path d="M300 474 Q347 540 300 612 Q222 700 294 800" fill="none" stroke="#a84428" stroke-width="5" stroke-dasharray="26 20" opacity=".7"/>`;
  },
  'night-bus'() {
    const r = random(33);
    const streak = (colors, y0, y1, n) => times(n, () => {
      const t = r(), y = y0 + t * (y1 - y0), bend = 60 + r() * 60;
      return `<path d="M-40 ${(y + bend).toFixed(0)} Q260 ${(y + 20).toFixed(0)} 660 ${(y0 + (y - y0) * 0.35 - 40).toFixed(0)}" stroke="${colors[Math.floor(r() * colors.length)]}" stroke-width="${(1 + r() * 5).toFixed(1)}" opacity="${(0.35 + r() * 0.6).toFixed(2)}"/>`;
    });
    return `<defs>${down('nb-sky', [0, '#0b0a18'], [0.62, '#2a1440'], [1, '#07060f'])}${down('nb-road', [0, '#1b1236'], [0.3, '#0a0814'], [1, '#07060f'])}<filter id="nb-soft"><feGaussianBlur stdDeviation="9"/></filter></defs>${fill('url(#nb-sky)')}
      <g>${times(24, (i) => {
        const w = 18 + r() * 30, h = 90 + r() * 190, x = i * 26 - 10;
        return `<rect x="${x}" y="${(380 - h).toFixed(0)}" width="${w.toFixed(0)}" height="${(h + 60).toFixed(0)}" fill="#1b1236"/>${times(7, () => `<rect x="${(x + 3 + r() * (w - 8)).toFixed(0)}" y="${(390 - h + r() * h).toFixed(0)}" width="3" height="4" fill="#ffcf87" opacity="${(0.3 + r() * 0.6).toFixed(2)}"/>`)}`;
      })}</g>
      <rect y="400" width="600" height="400" fill="url(#nb-road)"/>
      <g fill="none" stroke-linecap="round"><g filter="url(#nb-soft)">${streak(['#ff3b4e', '#ff7a3d'], 470, 640, 14)}${streak(['#ffe2a8', '#8fd3ff'], 640, 790, 12)}</g>
      ${streak(['#ff3b4e', '#ff8a5c', '#ffb199'], 470, 640, 26)}${streak(['#fff3d6', '#bfe6ff', '#ffd27a'], 640, 790, 22)}</g>`;
  },
  'moon-heist'() {
    const r = random(14);
    return `<defs><radialGradient id="mh-moon" cx=".36" cy=".34" r=".72">${stops([0, '#f4efe2'], [0.55, '#c9c1ae'], [0.85, '#6f6a62'], [1, '#2c2b2e'])}</radialGradient>
      <clipPath id="mh-clip"><circle cx="330" cy="330" r="262"/></clipPath></defs>${fill('#0d0e12')}
      <circle cx="330" cy="330" r="262" fill="url(#mh-moon)"/><g clip-path="url(#mh-clip)">${times(46, () => {
        const size = 5 + r() ** 3 * 52, x = 80 + r() * 500, y = 80 + r() * 500;
        return `<ellipse cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" rx="${size.toFixed(0)}" ry="${(size * 0.9).toFixed(0)}" fill="#5d574d" opacity=".2"/><path d="M${(x - size).toFixed(0)} ${y.toFixed(0)} a${size.toFixed(0)} ${(size * 0.9).toFixed(0)} 0 0 1 ${(size * 1.7).toFixed(0)} ${(-size * 0.5).toFixed(0)}" fill="none" stroke="#3b372f" stroke-width="2" opacity=".32"/>`;
      })}</g>
      <path d="M330 0 V404" stroke="#0d0e12" stroke-width="2.4"/>
      <g fill="#0d0e12"><circle cx="330" cy="410" r="11"/><path d="M321 420 h18 l5 40 -9 5 -2 44 h-9 l-1 -40 -4 40 h-9 l2 -48 -6 -8Z"/><path d="M322 424 L306 404 l5 -4 18 18Z M338 424 l14 26 6 -3 -13 -28Z"/></g>`;
  },
  'aakhri-local'() {
    return `<defs>${down('al-sky', [0, '#071a22'], [0.55, '#12404a'], [1, '#04090c'])}${glow('al-lamp', [0, '#fff8dc'], [0.16, '#ffe08a', 0.85], [0.5, '#f0a63a', 0.28], [1, '#f0a63a', 0])}</defs>${fill('url(#al-sky)')}
      ${times(9, (i) => `<path d="M300 330 L${-420 + i * 180} -40" stroke="#0a2a32" stroke-width="3"/>`)}
      <path d="M300 420 L-140 800 H740Z" fill="#050d11"/><path d="M286 430 L60 800 M314 430 L540 800" stroke="#7fa3a5" stroke-width="5" opacity=".6"/>
      ${times(9, (i) => `<path d="M${280 - i * i * 3.4} ${446 + i * i * 5.2} H${320 + i * i * 3.4}" stroke="#2d474b" stroke-width="${2 + i}"/>`)}
      <path d="M0 520 L238 418 V380 L0 300Z" fill="#0c242b"/>${times(6, (i) => `<path d="M${14 + i * 37} ${352 + i * 8} l24 5 v${52 - i * 6} l-24 ${8 - i}Z" fill="#ffcf73" opacity="${0.85 - i * 0.09}"/>`)}
      <rect x="222" y="292" width="156" height="170" rx="18" fill="#0a1519"/><rect x="238" y="316" width="124" height="56" rx="6" fill="#28525a"/><rect x="266" y="298" width="68" height="13" rx="3" fill="#ffb347"/>
      <circle cx="252" cy="420" r="120" fill="url(#al-lamp)"/><circle cx="348" cy="420" r="120" fill="url(#al-lamp)"/><circle cx="252" cy="420" r="11" fill="#fffbe8"/><circle cx="348" cy="420" r="11" fill="#fffbe8"/>
`;
  },
  'salt-road'() {
    const r = random(9);
    return `<defs>${down('sr-sky', [0, '#86a9b8'], [0.45, '#e6c9bb'], [0.6, '#f6e4d6'])}${down('sr-salt', [0, '#fffaf2'], [1, '#d9d6d0'])}</defs>${fill('url(#sr-sky)')}
      <circle cx="420" cy="396" r="54" fill="#fff6e6"/><rect y="470" width="600" height="330" fill="url(#sr-salt)"/>
      <g fill="none" stroke="#b9b3aa" stroke-width="1.4" opacity=".75">${times(9, (row) => times(12, (i) => {
        const y = 484 + row * row * 4.4, size = 20 + row * 13, x = 300 + (i - 6 + (row % 2) / 2) * size * 1.7;
        return `<path d="M${x.toFixed(0)} ${y.toFixed(0)} l${(size * (0.7 + r() * 0.3)).toFixed(0)} ${(size * 0.1).toFixed(0)} l${(size * 0.45).toFixed(0)} ${(size * 0.3).toFixed(0)} l${(-size * 0.5).toFixed(0)} ${(size * (0.2 + r() * 0.2)).toFixed(0)}"/>`;
      }))}</g>
      <path d="M150 800 L282 470 H292 L262 800Z M338 800 L300 470 H306 L430 800Z" fill="#c9bfb2" opacity=".5"/>
      <g transform="translate(228 412)"><rect y="6" width="86" height="46" fill="#b5412c"/><path d="M90 20 h24 l12 16 v16 h-36Z" fill="#23343c"/><path d="M96 24 h15 l8 11 h-23Z" fill="#a8c3cb"/><circle cx="20" cy="54" r="9" fill="#1c1a19"/><circle cx="66" cy="54" r="9" fill="#1c1a19"/><circle cx="108" cy="54" r="9" fill="#1c1a19"/></g>`;
  },
  'map-maker'() {
    const line = (cx, cy, size, seed) => {
      const points = Array.from({ length: 49 }, (_, i) => {
        const a = (i / 48) * Math.PI * 2;
        const d = size * (1 + 0.2 * Math.sin(a * 2 + seed) + 0.12 * Math.sin(a * 3 - seed * 2) + 0.05 * Math.sin(a * 5 + size / 40));
        return `${(cx + Math.cos(a) * d).toFixed(1)} ${(cy + Math.sin(a) * d * 1.12).toFixed(1)}`;
      });
      return `M${points.join('L')}Z`;
    };
    return `${fill('#1d4e63')}<g fill="none" stroke="#7fb0b8" stroke-width="1.3" opacity=".5">${times(13, (i) => `<path d="${line(330, 350, 205 + i * 34, 1.1)}"/>`)}</g>
      <path d="${line(330, 350, 184, 1.1)}" fill="#e8dcc0"/><path d="${line(326, 344, 150, 1.1)}" fill="#d3c493"/><path d="${line(320, 336, 112, 1.1)}" fill="#a9ac6c"/><path d="${line(314, 328, 74, 1.1)}" fill="#75874f"/><path d="${line(310, 322, 38, 1.1)}" fill="#4d6440"/>
      <g fill="none" stroke="#5a4a2c" stroke-width="1" opacity=".55">${times(8, (i) => `<path d="${line(328 - i * 2.4, 347 - i * 3.4, 172 - i * 19, 1.1)}"/>`)}</g>
      <g stroke="#e8dcc0" stroke-width="1" opacity=".28">${times(6, (i) => `<path d="M${i * 120} 0 V800 M0 ${i * 160} H600"/>`)}</g>
      <path d="M640 700 Q470 700 446 566" fill="none" stroke="#c23b2a" stroke-width="5" stroke-dasharray="4 13" stroke-linecap="round"/><path d="M432 540 l24 24 M456 540 l-24 24" stroke="#c23b2a" stroke-width="7" stroke-linecap="round"/>`;
  },
};
const plain = () => fill('#24453a');

// How each title is set: lines, size, width of the letters (75 to 125), weight, color, and where it starts.
const type = {
  'paper-comets': { lines: ['Paper', 'Comets'], size: 128, wide: 78, weight: 800, y: 612, color: '#fff' },
  'monsoon-letters': { lines: ['The Monsoon', 'Letters'], size: 74, wide: 100, weight: 300, y: 92, color: '#f3f7ee' },
  'kachcha-road': { lines: ['Kachcha', 'Road'], size: 126, wide: 100, weight: 800, y: 132, color: '#4c1a14' },
  'night-bus': { lines: ['Night Bus', 'Orchestra'], size: 86, wide: 125, weight: 600, y: 104, color: '#fff' },
  'moon-heist': { lines: ['The Moon', 'Heist'], size: 104, wide: 75, weight: 700, y: 668, color: '#f4efe2' },
  'aakhri-local': { lines: ['Aakhri', 'Local'], size: 122, wide: 75, weight: 600, y: 118, color: '#ffe3a3' },
  'salt-road': { lines: ['Salt Road'], size: 96, wide: 125, weight: 300, y: 130, color: '#23343c' },
  'map-maker': { lines: ['The Map', 'Maker'], size: 98, wide: 100, weight: 500, y: 668, color: '#f3ead2' },
};

const escape = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const svg = (inside, keep = 'xMidYMid') => `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="${keep} slice" aria-hidden="true">${inside}</svg>`;

/** The picture alone, for wide banners that carry their own words. */
export const scene = (show, keep) => svg((art[show.id] || plain)(), keep);

/** The full poster, with its title and place. */
export function poster(show) {
  const t = type[show.id] || { lines: [show.title], size: 64, wide: 100, weight: 600, y: 120, color: '#fff' };
  const title = t.lines.map((l, i) => `<text x="38" y="${t.y + i * t.size * 0.88}">${escape(l)}</text>`).join('');
  return svg(`${(art[show.id] || plain)()}<g fill="${t.color}" font-family="Anek Latin, sans-serif" style="font-stretch:${t.wide}%" font-weight="${t.weight}" font-size="${t.size}" letter-spacing="-1">${title}</g>`);
}
