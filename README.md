# StageRush

A ticket shop for concerts and movies that stays fair when a crowd clicks at once.
Fans sign in with a phone number and get a fair, random place in line that survives a refresh. Every seat goes to one person, and nobody pays twice, even if the bank's reply gets lost.

The accounts, seats, holds and orders are real database records. The shows, the bank, the money and the text messages are pretend.

## Run it

You need Docker Desktop (open), [uv](https://docs.astral.sh/uv/) and make.

```bash
make up
```

```bash
make reset
```

```bash
make run
```

Then open http://127.0.0.1:8000. `make reset` deletes every order and puts up eight shows, and keeps accounts. The Paper Comets sale opens after 60 seconds, or sooner with `make reset OPENS_IN=10`.

Sign in with any made-up Indian mobile number, such as 98765 43210. No text is sent: the code appears on the page. Try the fan code COMET10 at checkout.

## Prove it

With the site running and [k6](https://k6.io) installed, `make rush` sends 500 pretend fans through the line for 180 seats.
Wait 15 seconds for lost payments to settle, then `make verify` checks the database for broken promises.
Measured results, and the runs that failed first, are in [docs/metrics.md](docs/metrics.md).

## How it works

[docs/architecture.md](docs/architecture.md) follows one ticket from click to paid.
[ADR-001](docs/adr/001-seat-holds.md) explains the seat lock, and [ADR-002](docs/adr/002-accounts.md) the accounts.

## Compared with real ticket sites

[docs/real-sites.md](docs/real-sites.md) lists what AMC, Regal, District and BookMyShow have that this does not.

## Not built yet

In rough order of need:

1. Real text messages, with a limit per internet address first. Until then anyone can sign in as any number, so this must not face the public.
2. A public website, with automatic checks on every change.
3. A real payment company, in its test mode first.
4. Scanning tickets at the door.
5. Refunds and cancelled shows.
6. Tools for a venue to add its own shows and photos.
7. Passing a ticket to a friend, or fair resale.
8. Alarms, then the AI detective.

It has only run on one laptop.
