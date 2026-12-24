import { useEffect, useState } from 'react';

let show: (text: string) => void = () => {};
/** A short message at the bottom of the screen, from anywhere in the code. */
export const toast = (text: string) => show(text);

export function Toast() {
  const [said, setSaid] = useState({ text: '', at: 0 });
  useEffect(() => { show = (text) => setSaid({ text, at: Date.now() }); }, []);
  useEffect(() => {
    if (!said.text) return;
    const t = setTimeout(() => setSaid({ text: '', at: 0 }), 6000);
    return () => clearTimeout(t);
  }, [said]);
  return <div id="toast" role="status" aria-live="polite">{said.text && <p key={said.at}>{said.text}</p>}</div>;
}
