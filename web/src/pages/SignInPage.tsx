import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { api, wordsFor } from '../api';
import { Countdown, Heading, Title } from '../components/bits';
import { useNow, useOnce } from '../hooks';
import { refreshMe, useMe } from '../queries';
import { phoneShape } from '../words';
import { cameFromInside } from '../visit';

/** Only addresses on this site. Anything else could send a fan to a copy of it. */
const safe = (wanted: string | null) => (wanted && /^\/(?![/\\])/.test(wanted) && !wanted.startsWith('/sign-in') ? wanted : '/');

export function SignInPage() {
  const me = useMe(), next = safe(useSearchParams()[0].get('next')), navigate = useNavigate(), now = useNow();
  const [phone, setPhone] = useState(''), [code, setCode] = useState(''), [error, setError] = useState('');
  const [sent, setSent] = useState<{ demo_code: string; resendAt: number } | null>(null);
  const finished = useRef(false), box = useRef<HTMLInputElement>(null);
  useEffect(() => { box.current?.focus(); }, [sent === null]);

  const [send, sending] = useOnce(async () => {
    try {
      const r = await api<{ demo_code: string; resend_seconds: number }>('/sign-in/code', { method: 'POST', body: { phone } });
      setSent({ demo_code: r.demo_code, resendAt: Date.now() + r.resend_seconds * 1000 });
      setCode(''); setError('');
    } catch (e) { setError(wordsFor(e)); }
  });
  const [enter, entering] = useOnce(async (typed: string) => {
    try {
      await api('/sign-in', { method: 'POST', body: { phone, code: typed } });
      finished.current = true;
      await refreshMe();
      // Going back, instead of forward to the same page, keeps the finished form out of the way.
      if (cameFromInside()) navigate(-1); else navigate(next, { replace: true });
    } catch (e) { finished.current = false; setError(wordsFor(e)); box.current?.select(); }
  });
  if (me && !finished.current) return <Navigate to={next} replace />;

  if (!sent) return (
    <div className="wrap"><Title>Sign in</Title><section className="sign">
      <Heading>Sign in or create an account</Heading><p className="soft">Enter your mobile number. We will send you a code.</p>
      <form onSubmit={(e) => { e.preventDefault(); send(); }}>
        <label htmlFor="phone">Mobile number</label>
        <input ref={box} id="phone" type="tel" autoComplete="tel" maxLength={20} placeholder="(212) 555-0123" required value={phone}
          onChange={(e) => {
            const typed = e.target.value, atEnd = e.target.selectionStart === typed.length;
            setPhone(typed.length > phone.length && atEnd ? phoneShape(typed) : typed); // never fights someone who is deleting
          }} />
        <p className="error" role="alert">{error}</p><button className="main wide" disabled={sending}>Send code</button>
      </form>
      <p className="soft under">This is a demo, so please use a made-up number, such as (212) 555-0123.</p>
    </section></div>
  );
  return (
    <div className="wrap"><Title>Enter your code</Title><section className="sign" key="code">
      <Heading>Enter your code</Heading><p className="soft">For {phone}. It works for 5 minutes.</p>
      <div className="demo"><p>No text was sent, because this is a demo. Your code is <b>{sent.demo_code}</b></p><button onClick={() => { setCode(sent.demo_code); enter(sent.demo_code); }}>Use this code</button></div>
      <form onSubmit={(e) => { e.preventDefault(); enter(code); }}>
        <label htmlFor="code">6-digit code</label>
        <input ref={box} id="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} title="6 digits" required value={code}
          onChange={(e) => { const typed = e.target.value.replace(/\D/g, ''); setCode(typed); setError(''); if (typed.length === 6) enter(typed); }} />
        <p className="error" role="alert">{error}</p><button className="main wide" disabled={entering}>Sign in</button>
      </form>
      <div className="row2">
        <button className="link" onClick={() => { setSent(null); setError(''); }}>Change number</button>
        {now >= sent.resendAt ? <button className="link" onClick={send}>Send a new code</button> : <span className="soft">New code in <Countdown until={sent.resendAt} /></span>}
      </div>
    </section></div>
  );
}
