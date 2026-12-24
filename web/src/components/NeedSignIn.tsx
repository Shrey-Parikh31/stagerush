import { useVisit } from '../visit';
import { Message } from './bits';

export function NeedSignIn({ title }: { title: string }) {
  const { askSignIn } = useVisit();
  return <Message title={title}><p>Your seats and tickets are saved to your phone number.</p><button className="main" onClick={() => askSignIn()}>Sign in</button></Message>;
}
