# Measurements

Every number here came from a command that was run. The fans, the site and the database shared one laptop, so
these are not production numbers.

## More people fit: 2026-12-24, 23:19 to 23:36 EST

Pages of people far back now ask for their place every 20 seconds instead of every 2, and every page asks about the account every 30 seconds (was 10) and the show list every 60 (was 15). **On this laptop about 7,000 people now wait comfortably, and 8,000 is slow. Before, 1,000 was comfortable and 1,500 was slow.**

Same laptop and setup as the section below, with a spare database and the site as 2 processes on port 8020 with `--timeout-keep-alive 75`. Before each run PEOPLE pretend fans were put in line and signed in, with the SQL below but for everyone. Each pretend person asks all three questions as often as a real page does, for 45 seconds. Nobody buys, signs in or loads pictures. Each row is one run.

`WORKERS=<people> PEOPLE=<people> PACE=<old or new> k6 run --quiet --no-color load/crowd.js`, one connection per person, started 23:31:21:

```text
          pace        people       asked/s        failed     middle ms        95% ms   95% late ms
           old          1000           663             0             9            28             1
           new          2000           253             0             5             8             1
           new          6000           655             0             7            14             1
           new          7000           753             0             9            22             1
           new          8000           834             0           277          1405             1
           new          9000           902          5400          4022          7103          3653
```

The 9,000 run says nothing about the site: all 5,400 failures were the laptop running out of outgoing connections (`can't assign requested address`).

The first runs, with everyone sharing 400 connections, started 23:19:06 and 23:24:08:

```text
           old           500           342             0             5            10             1
           old          1000           674             0             7            13             1
           old          1500           916             0           200           415           303
           new          2000           261             3             5             8             1
           new          5000           562             0             6            16             1
           new          8000           861             0            10            35             1
           new          2000           261             2             5             8             1
           new          9000           962             0            10            29             1
           new         10000          1020             0            89           441          1154
           new         12000           960             0           384           603          8442
```

The failures at 2,000 were `connection reset by peer`: the server closed connections that were quiet for 5 seconds. With 75 seconds, now in `make run`, a repeat had none.

Worked out, not measured: 7,000 people asked 753 times a second, so 20 million would ask about 2,150,000 times. That is still over 2,000 times more than this laptop answered.

## How large a crowd: 2026-12-24, 04:01 to 04:08 EST

**It cannot handle millions of people.** A spare database, `stagerush_load`, was used, never the shop's own. Apple M5, 10 cores, 16 GB. The site ran as 2 processes on port 8020, and k6, the site and the database shared the laptop. Each measurement was done once.

### One "where am I in line?" question, as the line grows

Command, in `services/api`: `uv run python ../../load/long_line.py`. The last person in line asks, one at a time.

```text
people in line  one check, ms  when all in front left, ms
         1,000            3.0                         3.1
        10,000            4.3                         5.8
       100,000            6.9                        33.7
     1,000,000           34.8                       395.9
```

### Questions answered per second

Command, in `load`: `STEPS=... k6 run --quiet --no-color limit.js`. 2,000 signed-in people ask in a random order, 8 seconds per step. Their sessions were added first with:

```sql
INSERT INTO sessions (token_hash, fan_id, expires_at)
SELECT encode(sha256(convert_to(phone, 'UTF8')), 'hex'), id, now() + interval '1 day'
FROM fans WHERE split_part(phone, '-', 2)::int <= 2000;
```

2,000 in line, started 04:04:39:

```text
  asked per second    answered per s            failed         middle ms      95 of 100 ms
               250               250                 0               6.8              12.9
               500               500                 0               9.8              13.8
              1000               911                 0             304.7             660.1
              1500               895                 0             362.5             689.3
              2000               911                 0             342.7             688.8
```

1,000,000 in line, started 04:03:57, then again with higher steps at 04:06:23:

```text
  asked per second    answered per s            failed         middle ms      95 of 100 ms
                25                25                 0              26.2              42.3
                50                50                 0              23.4              39.5
               100               100                 0              24.1              42.7
               200               200                 0              39.4             102.4

               200               200                 0              39.0              73.4
               300               273                 0            1047.1            2291.8
               400               268                 0            1331.8            2396.0
               600               268                 0            1390.2            2373.6
```

k6 used at most 400 connections, so above the limit it asks less often instead of piling up. Real crowds would pile up and see errors.

### What that means (worked out, not measured)

These were the numbers before pages asked less often (see above).

A waiting page asked every 2 seconds. 911 a second is therefore about 1,800 people waiting at once, before counting anything else their pages ask for. 20 million people would ask 10,000,000 times a second, about 11,000 times more than this laptop answered. 15 million: about 8,200 times more.

### The buying rush again, after the ticket limit fix: 04:07 EST

`k6 run load/rush.js` with `BASE=http://127.0.0.1:8020`, wait 16 seconds, `python -m stagerush.verify`.

```text
  █ THRESHOLDS

    checks
    ✓ 'rate==1' rate=100.00%

    http_req_failed
    ✓ 'rate==0' rate=0.00%


  █ TOTAL RESULTS

    checks_total.......: 194     11.826959/s
    checks_succeeded...: 100.00% 194 out of 194
    checks_failed......: 0.00%   0 out of 194

    ✓ both taps got the same order
    ✓ declined

    CUSTOM
    fans_told_sold_out.............: 320    19.508386/s
    fans_with_ticket...............: 180    10.973467/s
    seconds_from_opening_to_turn...: med=1.008  p(95)=2.34115  max=2.922
    times_beaten_to_a_seat.........: 10     0.609637/s

    HTTP
    http_req_duration..............: med=8.52ms p(95)=237.32ms max=454.03ms
      { expected_response:true }...: med=8.52ms p(95)=237.32ms max=454.03ms
    http_req_failed................: 0.00%  0 out of 9531
    http_reqs......................: 9531   581.045091/s

    EXECUTION
    iteration_duration.............: med=15.36s p(95)=16.16s   max=16.4s
    iterations.....................: 500    30.481853/s
    vus............................: 60     min=60        max=500
    vus_max........................: 500    min=500       max=500

    NETWORK
    data_received..................: 5.1 MB 313 kB/s
    data_sent......................: 1.8 MB 110 kB/s
```

```text
tickets sold: 180
paid orders: 180
money taken by the bank, cents: 1507200
ok   seats sold twice: 0
ok   purchases charged twice: 0
ok   charged but no ticket: 0
ok   ticket but not charged the right amount: 0
ok   sold seats without a ticket: 0
ok   people with more tickets for a show than allowed: 0
ok   seats sold to someone who was never in line: 0
ok   payments still waiting: 0
```

### Worst cases

`uv run pytest --no-cov`: `107 passed`. 39 of them are new, in `tests/test_worst_cases.py`. Run before the fixes, 14 of those failed: 10 of them showed six real problems, and 4 were a badly made test, since rewritten. The rewritten random test then passed 15 runs out of 15, each with 4 rounds.

`make e2e` and `BROWSER=safari make e2e`, finished 04:10 EST: `43 passed (28.3s)` and `43 passed (32.6s)`.

## After the move to React and US shows: 2026-12-24, 03:10 EST

Commands, once: `make reset OPENS_IN=15`, `make rush`, wait 15 seconds, `make verify`. The server code that sells seats did not change, so this checks that nothing broke. It does not compare speed.

```text
  █ THRESHOLDS

    checks
    ✓ 'rate==1' rate=100.00%

    http_req_failed
    ✓ 'rate==0' rate=0.00%


  █ TOTAL RESULTS

    checks_total.......: 192     9.904861/s
    checks_succeeded...: 100.00% 192 out of 192
    checks_failed......: 0.00%   0 out of 192

    ✓ both taps got the same order
    ✓ declined

    CUSTOM
    fans_told_sold_out.............: 320    16.508101/s
    fans_with_ticket...............: 180    9.285807/s
    seconds_from_opening_to_turn...: med=0.9535 p(95)=2.2582   max=2.785
    times_beaten_to_a_seat.........: 6      0.309527/s

    HTTP
    http_req_duration..............: med=7.69ms p(95)=220.17ms max=426.9ms
      { expected_response:true }...: med=7.69ms p(95)=220.17ms max=426.9ms
    http_req_failed................: 0.00%  0 out of 10973
    http_reqs......................: 10973  566.073108/s

    EXECUTION
    iteration_duration.............: med=18.31s p(95)=19.06s   max=19.38s
    iterations.....................: 500    25.793908/s
    vus............................: 50     min=50         max=500
    vus_max........................: 500    min=500        max=500

    NETWORK
    data_received..................: 5.3 MB 273 kB/s
    data_sent......................: 2.1 MB 107 kB/s




running (0m19.4s), 000/500 VUs, 500 complete and 0 interrupted iterations
```

```text
tickets sold: 180
paid orders: 180
money taken by the bank, cents: 1507200
ok   seats sold twice: 0
ok   purchases charged twice: 0
ok   charged but no ticket: 0
ok   ticket but not charged the right amount: 0
ok   sold seats without a ticket: 0
ok   people with more tickets for a show than allowed: 0
ok   seats sold to someone who was never in line: 0
ok   payments still waiting: 0
```

`make e2e`, 03:15 EST: a robot customer in a real browser (Chrome's engine), on a computer and phone size.

```text
42 passed (26.3s)
```

`BROWSER=safari make e2e`, 03:16 EST: the same tests in Safari's engine. The first run there found that search suggestions could not be clicked, now fixed.

```text
42 passed (30.7s)
```

`npx vite build` in `web/`: how much code a browser downloads.

```text
assets/index-CPoH04Tx.css               21.52 kB │ gzip:   5.82 kB
assets/index-BEfpCN2-.js               401.93 kB │ gzip: 127.12 kB
```

## With accounts: 500 signed-in fans, 180 seats: 2026-12-24, 00:28 EST

Commands, three times: `make reset OPENS_IN=20`, `k6 run --no-color --quiet load/rush.js`, wait 16 seconds, `make verify`.
Each fan is a separate account that asks for a code and signs in first, which adds two requests each. All join before the sale opens and 40 may shop at once.

| | Run 1 | Run 2 | Run 3 |
|---|---|---|---|
| Tickets sold | 180 | 180 | 180 |
| Fans told "sold out" | 320 | 320 | 320 |
| Times a fan was beaten to a seat | 10 | 7 | 18 |
| Failed requests | 0 of 13438 | 0 of 13529 | 0 of 13400 |
| Middle reply time, ms | 7.3 | 8.14 | 8.55 |
| 95 of 100 replies within, ms | 211.93 | 203.66 | 249.52 |

**Slower than before accounts.** 95 of 100 replies used to arrive within 11.98 to 68.77 ms (the four runs below). The 500 sign-ins landing within a second are the likely cause, but that was not measured separately.

The audit printed the same lines after every run:

```text
tickets sold: 180
paid orders: 180
money taken by the bank, cents: 1507200
ok   seats sold twice: 0
ok   purchases charged twice: 0
ok   charged but no ticket: 0
ok   ticket but not charged the right amount: 0
ok   sold seats without a ticket: 0
ok   people with more tickets for a show than allowed: 0
ok   seats sold to someone who was never in line: 0
ok   payments still waiting: 0
```

### With accounts, run 1

```text
  █ THRESHOLDS

    checks
    ✓ 'rate==1' rate=100.00%

    http_req_failed
    ✓ 'rate==0' rate=0.00%

  █ TOTAL RESULTS

    checks_total.......: 197     8.133975/s
    checks_succeeded...: 100.00% 197 out of 197
    checks_failed......: 0.00%   0 out of 197

    ✓ both taps got the same order
    ✓ declined

    CUSTOM
    fans_told_sold_out.............: 320    13.212549/s
    fans_with_ticket...............: 180    7.432059/s
    seconds_from_opening_to_turn...: med=0.996  p(95)=2.2983   max=2.788
    times_beaten_to_a_seat.........: 10     0.412892/s

    HTTP
    http_req_duration..............: med=7.3ms  p(95)=211.93ms max=405.41ms
      { expected_response:true }...: med=7.3ms  p(95)=211.93ms max=405.41ms
    http_req_failed................: 0.00%  0 out of 13438
    http_reqs......................: 13438  554.844464/s

    EXECUTION
    iteration_duration.............: med=23.18s p(95)=23.93s   max=24.21s
    iterations.....................: 500    20.644607/s
    vus............................: 22     min=22         max=500
    vus_max........................: 500    min=500        max=500

    NETWORK
    data_received..................: 5.8 MB 239 kB/s
    data_sent......................: 2.5 MB 105 kB/s
```

### With accounts, run 2

```text
  █ THRESHOLDS

    checks
    ✓ 'rate==1' rate=100.00%

    http_req_failed
    ✓ 'rate==0' rate=0.00%

  █ TOTAL RESULTS

    checks_total.......: 200     8.173154/s
    checks_succeeded...: 100.00% 200 out of 200
    checks_failed......: 0.00%   0 out of 200

    ✓ both taps got the same order
    ✓ declined

    CUSTOM
    fans_told_sold_out.............: 320    13.077047/s
    fans_with_ticket...............: 180    7.355839/s
    seconds_from_opening_to_turn...: med=0.9945 p(95)=2.33505  max=3.283
    times_beaten_to_a_seat.........: 7      0.28606/s

    HTTP
    http_req_duration..............: med=8.14ms p(95)=203.66ms max=489.52ms
      { expected_response:true }...: med=8.14ms p(95)=203.66ms max=489.52ms
    http_req_failed................: 0.00%  0 out of 13529
    http_reqs......................: 13529  552.873013/s

    EXECUTION
    iteration_duration.............: med=23.49s p(95)=24.24s   max=24.46s
    iterations.....................: 500    20.432885/s
    vus............................: 83     min=83         max=500
    vus_max........................: 500    min=500        max=500

    NETWORK
    data_received..................: 5.7 MB 235 kB/s
    data_sent......................: 2.6 MB 104 kB/s
```

### With accounts, run 3

```text
  █ THRESHOLDS

    checks
    ✓ 'rate==1' rate=100.00%

    http_req_failed
    ✓ 'rate==0' rate=0.00%

  █ TOTAL RESULTS

    checks_total.......: 198     8.135919/s
    checks_succeeded...: 100.00% 198 out of 198
    checks_failed......: 0.00%   0 out of 198

    ✓ both taps got the same order
    ✓ declined

    CUSTOM
    fans_told_sold_out.............: 320    13.148961/s
    fans_with_ticket...............: 180    7.39629/s
    seconds_from_opening_to_turn...: med=1.079  p(95)=2.26935  max=3.127
    times_beaten_to_a_seat.........: 18     0.739629/s

    HTTP
    http_req_duration..............: med=8.55ms p(95)=249.52ms max=503.03ms
      { expected_response:true }...: med=8.55ms p(95)=249.52ms max=503.03ms
    http_req_failed................: 0.00%  0 out of 13400
    http_reqs......................: 13400  550.612733/s

    EXECUTION
    iteration_duration.............: med=23.3s  p(95)=24.1s    max=24.33s
    iterations.....................: 500    20.545251/s
    vus............................: 48     min=48         max=500
    vus_max........................: 500    min=500        max=500

    NETWORK
    data_received..................: 5.9 MB 243 kB/s
    data_sent......................: 2.5 MB 104 kB/s
```

## With the waiting line, before accounts: 500 fans, 180 seats: 2026-12-23

Commands: `make reset OPENS_IN=20` (8 for runs 2 to 4), `k6 run --quiet load/rush.js`, `make verify`.
All 500 fans join before the sale opens. 40 may shop at once. The audit passed after all four runs; run 4 is shown. Run 4 is the current code: before it, the time after which a silent fan is skipped went from 15 to 90 seconds.

| | No line (last run of the older test) | With the line, runs 1, 2, 3, 4 |
|---|---|---|
| Times a fan was beaten to a seat | 575 | 7, 18, 9, 14 |
| Middle reply time, ms | 209 | 4, 15, 7, 7 |
| Tickets sold | 180 | 180, 180, 180, 180 |

The older test had no waiting before the sale, so its reply times are not a strict like for like comparison.

```text
tickets sold: 180
paid orders: 180
money taken by the bank, cents: 56340000
ok   seats sold twice: 0
ok   purchases charged twice: 0
ok   charged but no ticket: 0
ok   ticket but not charged the right amount: 0
ok   sold seats without a ticket: 0
ok   fans with more than 4 tickets for a show with a line: 0
ok   seats sold without a turn in line: 0
ok   payments still waiting: 0
```

### With the line, run 1, started 21:13:24 EST

```text
█ THRESHOLDS

    checks
    ✓ 'rate==1' rate=100.00%

    http_req_failed
    ✓ 'rate==0' rate=0.00%

  █ TOTAL RESULTS

    checks_total.......: 196     8.112864/s
    checks_succeeded...: 100.00% 196 out of 196
    checks_failed......: 0.00%   0 out of 196

    ✓ both taps got the same order
    ✓ declined

    CUSTOM
    fans_told_sold_out.............: 320    13.245492/s
    fans_with_ticket...............: 180    7.450589/s
    seconds_from_opening_to_turn...: med=0.9935 p(95)=2.3021  max=2.721
    times_beaten_to_a_seat.........: 7      0.289745/s

    HTTP
    http_req_duration..............: med=3.99ms p(95)=11.98ms max=95.89ms
      { expected_response:true }...: med=3.99ms p(95)=11.98ms max=95.89ms
    http_req_failed................: 0.00%  0 out of 12818
    http_reqs......................: 12818  530.564739/s

    EXECUTION
    iteration_duration.............: med=23.19s p(95)=23.96s  max=24.15s
    iterations.....................: 500    20.696081/s
    vus............................: 25     min=25         max=500
    vus_max........................: 500    min=500        max=500

    NETWORK
    data_received..................: 5.5 MB 227 kB/s
    data_sent......................: 2.0 MB 85 kB/s

k6 exit 0
```

### With the line, run 2, started 21:15:06 EST

```text
█ THRESHOLDS

    checks
    ✓ 'rate==1' rate=100.00%

    http_req_failed
    ✓ 'rate==0' rate=0.00%

  █ TOTAL RESULTS

    checks_total.......: 200     14.978563/s
    checks_succeeded...: 100.00% 200 out of 200
    checks_failed......: 0.00%   0 out of 200

    ✓ both taps got the same order
    ✓ declined

    CUSTOM
    fans_told_sold_out.............: 320    23.9657/s
    fans_with_ticket...............: 180    13.480706/s
    seconds_from_opening_to_turn...: med=1.1795  p(95)=2.9854  max=3.688
    times_beaten_to_a_seat.........: 18     1.348071/s

    HTTP
    http_req_duration..............: med=14.93ms p(95)=68.77ms max=206.77ms
      { expected_response:true }...: med=14.93ms p(95)=68.77ms max=206.77ms
    http_req_failed................: 0.00%  0 out of 7147
    http_reqs......................: 7147   535.258937/s

    EXECUTION
    iteration_duration.............: med=12.31s  p(95)=13.07s  max=13.35s
    iterations.....................: 500    37.446407/s
    vus............................: 47     min=47        max=500
    vus_max........................: 500    min=500       max=500

    NETWORK
    data_received..................: 4.8 MB 361 kB/s
    data_sent......................: 1.2 MB 87 kB/s
```

### With the line, run 3, started 21:15:22 EST

```text
█ THRESHOLDS

    checks
    ✓ 'rate==1' rate=100.00%

    http_req_failed
    ✓ 'rate==0' rate=0.00%

  █ TOTAL RESULTS

    checks_total.......: 199     16.616981/s
    checks_succeeded...: 100.00% 199 out of 199
    checks_failed......: 0.00%   0 out of 199

    ✓ both taps got the same order
    ✓ declined

    CUSTOM
    fans_told_sold_out.............: 320    26.720774/s
    fans_with_ticket...............: 180    15.030435/s
    seconds_from_opening_to_turn...: med=0.9745 p(95)=2.19345 max=2.863
    times_beaten_to_a_seat.........: 9      0.751522/s

    HTTP
    http_req_duration..............: med=7.31ms p(95)=33.33ms max=99.55ms
      { expected_response:true }...: med=7.31ms p(95)=33.33ms max=99.55ms
    http_req_failed................: 0.00%  0 out of 6691
    http_reqs......................: 6691   558.714684/s

    EXECUTION
    iteration_duration.............: med=10.89s p(95)=11.72s  max=11.97s
    iterations.....................: 500    41.751209/s
    vus............................: 1      min=1         max=500
    vus_max........................: 500    min=500       max=500

    NETWORK
    data_received..................: 4.6 MB 382 kB/s
    data_sent......................: 1.1 MB 91 kB/s
```

### With the line, run 4, started 21:19:54 EST

```text
█ THRESHOLDS

    checks
    ✓ 'rate==1' rate=100.00%

    http_req_failed
    ✓ 'rate==0' rate=0.00%

  █ TOTAL RESULTS

    checks_total.......: 197     15.681231/s
    checks_succeeded...: 100.00% 197 out of 197
    checks_failed......: 0.00%   0 out of 197

    ✓ both taps got the same order
    ✓ declined

    CUSTOM
    fans_told_sold_out.............: 320    25.472051/s
    fans_with_ticket...............: 180    14.328029/s
    seconds_from_opening_to_turn...: med=0.9425 p(95)=2.2988  max=3.263
    times_beaten_to_a_seat.........: 14     1.114402/s

    HTTP
    http_req_duration..............: med=7.31ms p(95)=28.65ms max=72.5ms
      { expected_response:true }...: med=7.31ms p(95)=28.65ms max=72.5ms
    http_req_failed................: 0.00%  0 out of 6921
    http_reqs......................: 6921   550.912699/s

    EXECUTION
    iteration_duration.............: med=11.5s  p(95)=12.26s  max=12.56s
    iterations.....................: 500    39.800079/s
    vus............................: 106    min=106       max=500
    vus_max........................: 500    min=500       max=500

    NETWORK
    data_received..................: 4.7 MB 375 kB/s
    data_sent......................: 1.1 MB 89 kB/s
```

## Before the waiting line: 500 fans, 180 seats: 2026-12-23, 21:00:56 EST

Same commands and crowd as the three runs below, repeated after two bugs were fixed. The audit ran 16 seconds after the rush.

```text
tickets sold: 180
paid orders: 180
money taken by the bank, cents: 1506000
ok   seats sold twice: 0
ok   purchases charged twice: 0
ok   charged but no ticket: 0
ok   ticket but not charged the right amount: 0
ok   sold seats without a ticket: 0
ok   payments still waiting: 0
```

```text
█ THRESHOLDS

    checks
    ✓ 'rate==1' rate=100.00%

    http_req_failed
    ✓ 'rate==0' rate=0.00%

  █ TOTAL RESULTS

    checks_total.......: 195     115.295245/s
    checks_succeeded...: 100.00% 195 out of 195
    checks_failed......: 0.00%   0 out of 195

    ✓ both taps got the same order
    ✓ declined

    CUSTOM
    fans_beaten_to_a_seat..........: 575    339.973157/s
    fans_told_sold_out.............: 320    189.202453/s
    fans_with_ticket...............: 180    106.42638/s

    HTTP
    http_req_duration..............: med=209.31ms p(95)=379.93ms max=466.42ms
      { expected_response:true }...: med=209.31ms p(95)=379.93ms max=466.42ms
    http_req_failed................: 0.00%  0 out of 2205
    http_reqs......................: 2205   1303.72315/s

    EXECUTION
    iteration_duration.............: med=1.51s    p(95)=1.68s    max=1.68s
    iterations.....................: 500    295.628832/s
    vus............................: 385    min=385       max=385
    vus_max........................: 500    min=500       max=500

    NETWORK
    data_received..................: 15 MB  8.7 MB/s
    data_sent......................: 339 kB 200 kB/s
```

The three runs below came before those fixes. One bug could take money without giving a ticket if a hold ran out
at the exact moment of paying. The other hid a paid ticket if the page was refreshed while paying.
The rush did not catch either one. A review did, and both were reproduced before being fixed.

## Before the fixes: 500 fans, 180 seats: 2026-12-23, 20:55:59 to 20:56:05 EST

Commands, three times in a row: `make reset`, `k6 run --quiet load/rush.js`, `make verify`.
Fans arrive within one second. Each taps Pay twice at once. One in ten is declined first, one in ten loses the bank's reply.

All three runs: 180 tickets, 180 paid orders, 1506000 cents taken, no unexpected answers.
The full audit below was shown for run 3 only, 16 seconds after it ended.

```text
tickets sold: 180
paid orders: 180
money taken by the bank, cents: 1506000
ok   seats sold twice: 0
ok   purchases charged twice: 0
ok   charged but no ticket: 0
ok   ticket but not charged the right amount: 0
ok   sold seats without a ticket: 0
ok   payments still waiting: 0
```

### Run 1

```text
█ THRESHOLDS

    checks
    ✓ 'rate==1' rate=100.00%

    http_req_failed
    ✓ 'rate==0' rate=0.00%

  █ TOTAL RESULTS

    checks_total.......: 203     103.709214/s
    checks_succeeded...: 100.00% 203 out of 203
    checks_failed......: 0.00%   0 out of 203

    ✓ both taps got the same order
    ✓ declined

    CUSTOM
    fans_beaten_to_a_seat..........: 559    285.5835/s
    fans_told_sold_out.............: 320    163.482504/s
    fans_with_ticket...............: 180    91.958909/s

    HTTP
    http_req_duration..............: med=259.22ms p(95)=483.06ms max=565.05ms
      { expected_response:true }...: med=259.22ms p(95)=483.06ms max=565.05ms
    http_req_failed................: 0.00%  0 out of 2181
    http_reqs......................: 2181   1114.235443/s

    EXECUTION
    iteration_duration.............: med=1.83s    p(95)=1.93s    max=1.95s
    iterations.....................: 500    255.441413/s
    vus............................: 416    min=416       max=416
    vus_max........................: 500    min=500       max=500

    NETWORK
    data_received..................: 15 MB  7.4 MB/s
    data_sent......................: 337 kB 172 kB/s
```

### Run 2

```text
█ THRESHOLDS

    checks
    ✓ 'rate==1' rate=100.00%

    http_req_failed
    ✓ 'rate==0' rate=0.00%

  █ TOTAL RESULTS

    checks_total.......: 198     97.955452/s
    checks_succeeded...: 100.00% 198 out of 198
    checks_failed......: 0.00%   0 out of 198

    ✓ both taps got the same order
    ✓ declined

    CUSTOM
    fans_beaten_to_a_seat..........: 597    295.35053/s
    fans_told_sold_out.............: 320    158.311842/s
    fans_with_ticket...............: 180    89.050411/s

    HTTP
    http_req_duration..............: med=244.66ms p(95)=477.62ms max=573.84ms
      { expected_response:true }...: med=244.66ms p(95)=477.62ms max=573.84ms
    http_req_failed................: 0.00%  0 out of 2252
    http_reqs......................: 2252   1114.119586/s

    EXECUTION
    iteration_duration.............: med=1.82s    p(95)=2.01s    max=2.02s
    iterations.....................: 500    247.362253/s
    vus............................: 95     min=95        max=412
    vus_max........................: 500    min=500       max=500

    NETWORK
    data_received..................: 15 MB  7.4 MB/s
    data_sent......................: 346 kB 171 kB/s
```

### Run 3

```text
█ THRESHOLDS

    checks
    ✓ 'rate==1' rate=100.00%

    http_req_failed
    ✓ 'rate==0' rate=0.00%

  █ TOTAL RESULTS

    checks_total.......: 197     99.095564/s
    checks_succeeded...: 100.00% 197 out of 197
    checks_failed......: 0.00%   0 out of 197

    ✓ declined
    ✓ both taps got the same order

    CUSTOM
    fans_beaten_to_a_seat..........: 589    296.280647/s
    fans_told_sold_out.............: 320    160.967414/s
    fans_with_ticket...............: 180    90.54417/s

    HTTP
    http_req_duration..............: med=260.64ms p(95)=468.17ms max=558.51ms
      { expected_response:true }...: med=260.64ms p(95)=468.17ms max=558.51ms
    http_req_failed................: 0.00%  0 out of 2235
    http_reqs......................: 2235   1124.256783/s

    EXECUTION
    iteration_duration.............: med=1.85s    p(95)=1.97s    max=1.98s
    iterations.....................: 500    251.511585/s
    vus............................: 24     min=24        max=417
    vus_max........................: 500    min=500       max=500

    NETWORK
    data_received..................: 15 MB  7.5 MB/s
    data_sent......................: 343 kB 173 kB/s
```

## Two earlier runs that failed: 2026-12-23, 20:55 EST

All 500 fans arrived in the same instant, instead of within one second.

- First: 28 of 2466 requests failed, and 175 of 180 seats sold. The other 5 were held but never paid.
- Second: 169 of 2258 requests failed. 155 were dropped connections; 14 were pay requests refused with a 422.

The 422s were a mistake in the test script: some of its purchase keys were shorter than the 8 characters the site requires.
The likely cause of the dropped connections is that this Mac queues only 128 new connections (`sysctl kern.ipc.somaxconn`).
The audit after the first run found no double sale and no double charge. The second run was not audited.
So a true same-instant crowd of 500 is **not** proven on this laptop.
