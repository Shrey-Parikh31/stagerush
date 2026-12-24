# What real ticket sites have, and what we lack

Looked at on 2026-12-23, without buying, signing in or holding seats.
Seen directly: AMC (showtimes and seat map), Regal (showtimes only: a "verify you are human" check came before its seat map), District (event page and ticket picker).
BookMyShow was not opened that day. Its rows come from its help pages and news reports.

Looked at again on 2026-12-24 for their design only: District (home and event page), SeatGeek, TickPick and BookMyShow Mumbai (home pages). Ticketmaster and Vivid Seats were not opened.
What they share, and StageRush now follows: a plain frame with one brand color, big photos doing the talking, search, city and sign-in along the top, and a separate page for each step.

District's motion was measured on 2026-12-24: 0.15 seconds for color, 0.2 to move, 0.3 to open. `web/src/styles/motion.css` uses the same times.

| What they have | Where | StageRush |
|---|---|---|
| A line for big sales | BookMyShow | **Added:** a random draw, an honest place, and it survives a refresh |
| A limit per person | BookMyShow (4 for Coldplay), District (up to 10 at once) | **Added:** 4 per account for a show with a line, 6 without |
| Rows, seat names, wheelchair and companion seats | AMC | **Added** |
| Local prices, clocks and cities | All | US dollars and US cities since 2026-12-24, because it is being shown in the US first. India needs rupees again |
| Accounts with sign-in | AMC, Regal, District, BookMyShow | **Added:** a phone number and a code. The text message itself is pretend |
| Search, and picking a city | District, BookMyShow | **Added** |
| Tickets checked at the door, not screenshots | BookMyShow | Missing |
| Refunds and cancelled shows | Not checked | Missing |
| Passing a ticket to a friend, or official resale | BookMyShow | Missing |
| Many dates and times for one show | AMC, Regal, District | Missing |
| Early sale for some card holders | District | Missing |
| Real payments | Every site sells for real; I did not go as far as any checkout, so which kinds is not checked | Missing: the bank is pretend |
| Food, rewards points, gift cards | AMC, Regal | Missing, and not needed yet |
| Venues adding their own shows | District | Missing |

The full list of what is left to build, in order, is in [missing.md](missing.md).

## Sources

- [AMC Empire 25 showtimes](https://www.amctheatres.com/movie-theatres/new-york-city/amc-empire-25/showtimes)
- [Regal Edwards Brea East](https://www.regmovies.com/theatres/regal-edwards-brea-east-1028)
- [District event page](https://www.district.in/events/unifyd-music-festival-buy-tickets)
- [Pollstar on the Coldplay sale](https://news.pollstar.com/2024/10/15/its-become-a-joke-coldplay-onsale-exposes-issues-with-indias-ticketing-systems/)
- [BookMyShow on mobile tickets](https://bookmyshow.freshdesk.com/support/solutions/articles/4000188966-information-on-m-ticket)
