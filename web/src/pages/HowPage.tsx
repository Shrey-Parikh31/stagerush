import { Fold, Go, Heading, Title } from '../components/bits';

export const HowPage = () => (
  <div className="wrap text"><Title>How the waiting line works</Title>
    <Heading>How the waiting line works</Heading>
    <p>Joining the line and buying tickets are two separate steps. You can join early, but nobody can buy until the sale opens.</p>
    <ol className="steps">
      <li><h2>Join the line</h2><p>Every big show has a time when its sale opens. You can join the line any time before that. Joining only gets you into the line. You cannot choose seats yet.</p></li>
      <li><h2>The sale opens</h2><p>Everyone who joined early gets a random place in line. Joining an hour early or a minute early gives you the same chance. Anyone who joins after this goes to the back.</p><p>Be on the site when the sale opens. If you are away when your turn comes, others go first until you are back.</p></li>
      <li><h2>Wait for your turn</h2><p>We let in a small group at a time. The page shows how many people are ahead of you, and lets you in on its own.</p></li>
      <li><h2>Choose your seats</h2><p>Your turn lasts 5 minutes. You can choose up to 4 seats.</p></li>
      <li><h2>Pay</h2><p>When you tap Continue, your seats are locked for you for 2 minutes, so nobody can take them while you pay. Once you have paid, your turn ends and the next person gets in.</p></li>
    </ol>
    <h2>Why not first come, first served?</h2>
    <p>When thousands of people want a few hundred seats, the fastest connection wins, and so do bots. A random place gives everyone who joined early the same chance.</p>
    <h2>If something goes wrong</h2>
    <Fold title="What if I refresh or lose signal?"><p>You do not lose your place. If we have not heard from you for 90 seconds we let others pass, but you keep your place.</p></Fold>
    <Fold title="What if I do not pay within 2 minutes?"><p>Your seats go back on the map for everyone. If your 5 minutes are not over, you can choose again.</p></Fold>
    <Fold title="What if I tap Pay twice?"><p>You pay once.</p></Fold>
    <Fold title="What if the bank goes quiet?"><p>Your seats stay locked while we find out. You never need to pay again to be safe.</p></Fold>
    <p style={{ marginTop: 32 }}><Go className="button main" to="/">See what is on</Go></p>
  </div>
);
