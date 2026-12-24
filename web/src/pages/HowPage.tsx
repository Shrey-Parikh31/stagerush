import { Fold, Go, Heading, Title } from '../components/bits';

export const HowPage = () => (
  <div className="wrap text"><Title>How the waiting line works</Title>
    <Heading>How the waiting line works</Heading>
    <p>When thousands of people want a few hundred seats, the fastest connection usually wins. We think that is unfair, so big shows on StageRush work differently.</p>
    <h2>Before the sale opens</h2>
    <p>Join whenever you like. When the sale opens, everyone who joined is shuffled and given a random place. Joining an hour early and joining ten seconds early give you the same chance.</p>
    <h2>After it opens</h2>
    <p>New people join at the back. We let in a small group at a time, never more than there are seats, so you are not choosing from seats that are already gone.</p>
    <h2>When it is your turn</h2>
    <ul>
      <li>You have 5 minutes to choose and up to 4 tickets.</li>
      <li>Seats you choose are held for 2 minutes while you pay. Nobody else can take them.</li>
      <li>Paying ends your turn and lets the next person in.</li>
    </ul>
    <h2>If something goes wrong</h2>
    <Fold title="What if I refresh or lose signal?"><p>You do not lose your place. If we have not heard from you for 90 seconds we let others pass, but you keep your place.</p></Fold>
    <Fold title="What if I tap Pay twice?"><p>You pay once.</p></Fold>
    <Fold title="What if the bank goes quiet?"><p>Your seats stay locked while we find out. You never need to pay again to be safe.</p></Fold>
    <p style={{ marginTop: 32 }}><Go className="button main" to="/">See what is on</Go></p>
  </div>
);
