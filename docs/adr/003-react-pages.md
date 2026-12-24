# ADR-003: Pages in React and TypeScript, served by the same server

**Status:** Accepted
**Date:** 2026-12-24
**Decided by:** Shrey

## Context

The pages were one plain JavaScript file. It worked, but every new page made it harder to change one thing without touching another, and moving between pages smoothly had to be written by hand.

## Decision

The pages are a React and TypeScript app in `web/`. Vite builds it into the Python server's `static` folder, which is not saved in git. There is still one site on one address.

- React Router moves between pages. TanStack Query asks the server for news and remembers the answers.
- No design kit and no animation library: plain CSS, and the browser's own page transitions.
- The server still decides everything that matters. The app never works out a price that gets charged.

## Options considered

- **Keep plain JavaScript:** nothing to install, but one growing file.
- **Next.js:** can also draw pages on a server, which would be a second server beside the Python one.
- **React with Vite (chosen):** small parts, checked types, and one server.

## Consequences

- Running the project now needs Node.
- The browser downloads more code than before: 127 KB when compressed.
- The list of page addresses lives in two places, `web/src/main.tsx` and `main.py`. A test for a new page should open it directly.
- Browsers without page transitions still work. They just change pages without the fade.
