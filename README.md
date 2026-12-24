# The Good Corp

A sports betting app and prediction market with paper money. You start with $1,000, bet on real odds, buy shares in who wins it all, see your friends' picks, and get a score for how well you know ball. Real money comes later, with the profits going to good causes.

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
3. Restart `npm run dev`. Bets and shares bought at made-up prices are refunded.

The app spaces out its updates so your monthly credits last until they reset. More credits or fewer sports means fresher odds:

| Plan | Sports | New odds about every | Results checked about every | Market prices about every |
|---|---|---|---|---|
| Free | 1 | 11 hours | 3.5 hours | Day |
| Free | 2 (the default) | 22 hours | 6 hours | Day |
| $30 a month | 2 | 35 minutes | 15 minutes | 35 minutes |
| $30 a month | 6 | 1.5 hours | 30 minutes | 35 minutes |

Choose sports with `SPORTS` in the same file. Updates run while someone has the app open, plus once a day.

Buying or selling shares gets a new price first if a game might have changed the old one, which costs a credit. The free plan has room for about three of those a day. Past that, the app turns the trade down until the next update. With three or more sports on the free plan, games need all the credits and market prices rarely update.

## Where it runs

https://the-good-corp.vercel.app, on [Vercel](https://vercel.com) with a [Neon](https://neon.com) Postgres database. Every push to the default branch updates the database, then the site.

Settings are in the Vercel project, under Environment Variables. They're set for Production only, so test deployments can't touch real accounts, and changes apply from the next deploy.

| Name | What it does |
|---|---|
| `ODDS_API_KEY` | Turns on real odds. Without it the games are made up |
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | The database, through Neon's connection pool and directly |
| `BETTER_AUTH_SECRET` | Signs logins. Changing it logs everyone out |
| `CRON_SECRET` | Lets Vercel run the daily update |
| `ADMINS` | Who can say who won a market, by username, such as `alex,sam` |
| `KALSHI_DEMO_KEY_ID`, `KALSHI_DEMO_PRIVATE_KEY`, `DEMO_CODE` | Turn on the private demo below |

Logins work on the Vercel address or your own domain. If you use a second domain, put its full address in `BETTER_AUTH_URL`.

Vercel's free plan is for [non-commercial use](https://vercel.com/legal/terms), which fits trying it with friends. A business needs a paid plan.

## The private demo

`/demo/YOUR-CODE` is what a real-money version could look like: sports trading through [Kalshi](https://kalshi.com), with a 1¢ fee on each share and the profits going to a good cause. Orders go to Kalshi's [test exchange](https://docs.kalshi.com/getting_started/demo_env), where the money isn't real. The code can't reach the real exchange.

1. Make an account at [demo.kalshi.co](https://demo.kalshi.co). That's `.co`, not `.com`.
2. Add test money with the made-up card in [Kalshi's guide](https://help.kalshi.com/en/articles/13823775-creating-and-using-a-demo-account).
3. In your account settings there, choose "Create New API Key". You get a key ID, and a private key that's shown once.
4. In the Vercel project, under Environment Variables, add the three settings above for Production. Paste the whole private key, including its first and last lines. For `DEMO_CODE`, use something long and random, such as the output of `openssl rand -hex 12`.
5. Deploy again.

Without `DEMO_CODE`, the page doesn't exist. Anyone with the link can trade with your test account, so only send it to people you're showing it to. Kalshi has to approve an app before the public can use it.

The test exchange doesn't collect our fee. The demo works it out from the account's trades.

## How it plays

- **Odds:** for each game, the number most sportsbooks are using, at their median price.
- **Bets:** spread, total or moneyline, in whole dollars. One bet per market per game, and bets are final. There are no parlays.
- **Grading:** automatic, from final scores. Ties refund the stake, and so does a game with no result after four days.
- **Markets:** who wins the Super Bowl, the NBA title, the college football title and the 2028 election. A share costs 2¢ to 99¢ and pays $1 if you're right. Buy "yes" or "no", as many as you like, and sell any time before the market closes.
- **Market prices:** the chance that sportsbooks and betting exchanges give, with their cut taken out. You buy one cent above where you can sell. The app takes the other side of every trade.
- **Paying out a market:** an admin opens "Say who won" at the bottom of it and picks the winner. Everyone is paid at once, and it can't be undone.
- **Ball knowledge:** compares your wins with what the odds expected. 50 means you did exactly as the odds predicted. Bet size doesn't matter, and it takes 10 graded picks to get ranked. Shares count toward profit instead.
- **Friends:** you see each other's picks and shares as soon as they're made.
- **Going broke:** under $100 you can start over with $1,000. Your record stays.

## Not built yet

- Password reset and email confirmation. Someone who forgets their password needs a new account.
- Private groups and notifications.
- Real money. The private demo shows how it could work.

## For developers

Next.js, Postgres (through Drizzle), Better Auth and Tailwind.

| Where | What |
|---|---|
| `src/lib/betting` | Odds math, grading and the score |
| `src/lib/odds` | The odds service, made-up games, and when to spend credits |
| `src/lib/bets.ts` | Placing and settling bets |
| `src/lib/questions.ts` | The list of markets. Each season needs its own entry |
| `src/lib/trades.ts` | Buying, selling and paying out shares |
| `src/lib/kalshi` | Kalshi's test exchange: signing, prices, orders and fees |
| `src/app` | Pages, server actions and API routes. The demo is in `src/app/demo` |
| `drizzle` | Database migrations |

```bash
npm test             # add TEST_DATABASE_URL to use a real Postgres; its name must contain "test"
npm run typecheck
npm run lint
npm run db:generate  # after changing src/lib/db/schema.ts
```

In a Claude Code cloud session, the saved odds key is added to requests on their way out, so the app never sees it. For real odds there, start it with `ODDS_API_KEY=proxy-injected NODE_USE_ENV_PROXY=1 npm run dev`.

The app's name lives in `src/lib/brand.ts`.
