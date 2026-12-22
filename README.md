# The Good Corp

A sports betting app with paper money. You start with $1,000, bet on real odds, see your friends' picks, and get a score for how well you know ball. Real money comes later, with the profits going to good causes.

## Run it on your computer

You need [Node](https://nodejs.org) 22.13 or newer, or 24.

```bash
npm install
npm run dev
```

Open http://localhost:3000. Without an odds key the games are made up, and the app says so. Everything you do is saved in a `.data` folder. Delete it to start fresh.

## Turn on real odds

1. Get a key from [the-odds-api.com](https://the-odds-api.com). Check for the hyphens: they [warn about an impersonator](https://the-odds-api.com/impersonation-warning.html) without them.
2. Copy `.env.example` to `.env.local` and fill in `ODDS_API_KEY`.
3. Restart `npm run dev`. Bets on made-up games are refunded.

The app spaces out its updates so your monthly credits last until they reset. More credits or fewer sports means fresher odds:

| Plan | Sports | New odds about every | Results checked about every |
|---|---|---|---|
| Free | 1 | 7 hours | 2 hours |
| Free | 2 (the default) | 15 hours | 4.5 hours |
| $30 a month | 2 | 20 minutes | 15 minutes |
| $30 a month | 6 | 1 hour | 20 minutes |

Choose sports with `SPORTS` in the same file. Updates run while someone has the app open, plus once a day.

## Where it runs

https://the-good-corp.vercel.app, on [Vercel](https://vercel.com) with a [Neon](https://neon.com) Postgres database. Every push to the default branch updates the database, then the site.

Settings are in the Vercel project, under Environment Variables. They're set for Production only, so test deployments can't touch real accounts, and changes apply from the next deploy.

| Name | What it does |
|---|---|
| `ODDS_API_KEY` | Turns on real odds. Without it the games are made up |
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | The database, through Neon's connection pool and directly |
| `BETTER_AUTH_SECRET` | Signs logins. Changing it logs everyone out |
| `CRON_SECRET` | Lets Vercel run the daily update |

Logins work on the Vercel address or your own domain. If you use a second domain, put its full address in `BETTER_AUTH_URL`.

Vercel's free plan is for [non-commercial use](https://vercel.com/legal/terms), which fits trying it with friends. A business needs a paid plan.

## How it plays

- **Odds:** for each game, the number most sportsbooks are using, at their median price.
- **Bets:** spread, total or moneyline, in whole dollars. One bet per market per game, and bets are final. There are no parlays.
- **Grading:** automatic, from final scores. Ties refund the stake, and so does a game with no result after four days.
- **Ball knowledge:** compares your wins with what the odds expected. 50 means you did exactly as the odds predicted. Bet size doesn't matter, and it takes 10 graded picks to get ranked.
- **Friends:** you see each other's picks as soon as they're made.
- **Going broke:** under $100 you can start over with $1,000. Your record stays.

## Not built yet

- Password reset and email confirmation. Someone who forgets their password needs a new account.
- Private groups and notifications.
- Real money.

## For developers

Next.js, Postgres (through Drizzle), Better Auth and Tailwind.

| Where | What |
|---|---|
| `src/lib/betting` | Odds math, grading and the score |
| `src/lib/odds` | The odds service, made-up games, and when to spend credits |
| `src/lib/bets.ts` | Placing and settling bets |
| `src/app` | Pages, server actions and API routes |
| `drizzle` | Database migrations |

```bash
npm test             # add TEST_DATABASE_URL to use a real Postgres; its name must contain "test"
npm run typecheck
npm run lint
npm run db:generate  # after changing src/lib/db/schema.ts
```

In a Claude Code cloud session, the saved odds key is added to requests on their way out, so the app never sees it. For real odds there, start it with `ODDS_API_KEY=proxy-injected NODE_USE_ENV_PROXY=1 npm run dev`.

The app's name lives in `src/lib/brand.ts`.
