# Measurements

Every number here came from a command that was run. The fans, the site and the database shared one laptop, so
these are not production numbers.

## Current code: 500 fans, 180 seats: 2026-12-23, 21:00:56 EST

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
