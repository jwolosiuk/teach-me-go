# teach-me-go

Learn the game of Go from zero through 48 short puzzles, then play against a bot.
Runs entirely in the browser: no accounts, no backend.

**Play:** https://teach-me-go.oraculum-aeternum.duckdns.org

## What is inside

- **Puzzles** — 48 hand-checked positions that introduce capturing, liberties, eyes,
  life and death, ko and basic shape, each with immediate feedback.
- **Bot** — a Monte Carlo Tree Search opponent (`src/`), playable on small boards;
  strength is tuned for learners, not for winning. Atari Go can also be played
  human vs human on one device (pass-and-play).
- **Go** — a full 9×9 game: ko and suicide rules, passing, marking dead stones and area
  scoring with 7.5 komi. Two players on one device, or against a Monte Carlo (UCT + RAVE)
  bot with three levels that also proposes which stones are dead when counting.
- **Five in a row** — 15×15 gomoku (freestyle: five or more in a line wins) for two players
  on one device, or against a threat-based bot with three levels (Hard adds a short
  look-ahead and a search for forced wins by fours).
- **Progress** — stored in `localStorage`; nothing leaves your browser.

## Development

```sh
npm ci
npm test          # unit tests
npm run check:puzzles
npm run build     # static site in dist/
```

TypeScript + Vite. The footer shows the commit hash taken from git at build time.
