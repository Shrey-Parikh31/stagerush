# StageRush

A ticket shop for concerts and movies that stays fair when a crowd clicks at once.
Every seat goes to one person, and nobody pays twice, even if the bank's reply gets lost.

The seats, holds and orders are real database records. The shows, the bank and the money are pretend.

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

Then open http://127.0.0.1:8000. `make reset` deletes every order and puts two shows on sale.

## Prove it

With the site running and [k6](https://k6.io) installed, `make rush` sends 500 pretend fans at 180 seats.
Wait 15 seconds for lost payments to settle, then `make verify` checks the database for broken promises.
Measured results, and the runs that failed first, are in [docs/metrics.md](docs/metrics.md).

## How it works

[docs/architecture.md](docs/architecture.md) follows one ticket from click to paid.
[ADR-001](docs/adr/001-seat-holds.md) explains the seat lock.

## Not built yet

Accounts, scanning tickets at the door, a real payment company, a public website, alarms, and the AI detective.
There are no tools for a venue to add its own shows. It has only run on one laptop.
