import { useState } from 'react';
import { useSearchParams } from 'react-router';
import type { Show } from '../api';
import { Countdown, Go, Heading, Message, Title } from '../components/bits';
import { photoOf, Shelf, tapCard } from '../components/Poster';
import { useUpcoming } from '../queries';
import { matches } from '../search';
import { longDate } from '../words';

const kinds = { concert: 'Concerts', movie: 'Movies' };

export function HomePage() {
  const shows = useUpcoming(), [want] = useSearchParams();
  const type = want.get('type') as Show['kind'] | null, city = want.get('city'), q = want.get('q');
  if (!shows.length) return <Message title="No shows are on sale yet"><p>Run make reset to add the pretend ones.</p></Message>;

  if (type || city || q) {
    const found = matches(shows, q ?? '').filter((s) => (!type || s.kind === type) && (!city || s.city === city));
    const title = `${(type && kinds[type]) || 'Shows'}${city ? ` in ${city}` : ''}${q ? ` matching “${q}”` : ''}`;
    return (
      <div className="wrap shelf"><Title>{title}</Title>
        <div className="shelf-head"><Heading>{title}</Heading><Go to="/">See everything</Go></div>
        {found.length ? <Shelf shows={found} name="found" /> : <div className="empty"><h2>Nothing matches yet</h2><p>Try a different word, or another city.</p><Go className="button" to="/">See everything</Go></div>}
      </div>
    );
  }
  const concerts = shows.filter((s) => s.kind === 'concert');
  return (
    <><Title />
      <Banner shows={concerts.length ? concerts : shows} />
      {Object.entries(kinds).map(([kind, name]) => (
        <section className="wrap shelf" key={kind}>
          <div className="shelf-head"><h2>{name}</h2><Go to={`/?type=${kind}`}>See all {name.toLowerCase()}</Go></div>
          <Shelf shows={shows.filter((s) => s.kind === kind)} name={kind} scroll />
        </section>
      ))}
    </>
  );
}

function Banner({ shows }: { shows: Show[] }) {
  const [id, setId] = useState(() => (shows.find((s) => s.has_line) ?? shows[0]).id);
  const s = shows.find((x) => x.id === id) ?? shows[0];
  return (
    <section className="feature" aria-label="Featured concerts">
      {shows.map((x) => photoOf(x) && <img key={x.id} src={photoOf(x)} alt="" className={x === s ? 'on' : ''} />)}
      <div className="wrap">
        <div key={s.id} className="feature-words">
          <Heading>{s.title}</Heading>
          <p>{longDate(s)}<br />{s.venue}, {s.city}</p>
          {s.opensAt > Date.now() && <p className="opens">Sale opens in <Countdown until={s.opensAt} /></p>}
          <Go className="button main" to={`/events/${s.id}`} onClick={() => tapCard('')}>Get tickets</Go>
        </div>
        <div className="feature-picks" role="group" aria-label="Choose a featured concert">
          {shows.map((x) => <button key={x.id} aria-pressed={x === s} aria-label={x.title} onClick={() => setId(x.id)}><img src={photoOf(x)} alt="" /></button>)}
        </div>
      </div>
    </section>
  );
}
