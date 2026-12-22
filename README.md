# Swiss budget app

A self-hosted personal finance app for people who bank in Switzerland. Import statements from your bank and
broker, and see spending, budgets, investments, mortgage, Pillar 3a and net worth in CHF. Everything is stored
in one SQLite file on your own machine.

This is a personal project shared as is. The numbers can be wrong (see [Known limitations](#known-limitations));
check them against your statements. Nothing here is financial or tax advice.

## Features

- Monthly overview, budgets per category, subscriptions, upcoming bills and spending analytics
- Automatic categorisation from built-in rules and from how you labelled the same merchant before
- Joint accounts counted at 50%, shared bills, and bills spread over several months
- Net worth across cash, investments, crypto, property, mortgage and Pillar 3a
- Work expenses, monthly reports, reconciliation and data quality checks

## Supported imports

| Source | File |
|---|---|
| ZKB (own and joint account) | CSV |
| Yuh (own and joint account) | CSV; portfolio PDF |
| Revolut | CSV, including the consolidated statement |
| Swisscard | CSV |
| Plasma One | CSV |
| ether.fi | CSV or XLSX |
| VIAC | portfolio PDF |
| Saxo | portfolio PDF, or the read-only OpenAPI |

Banks change their export formats without notice. If a file no longer imports, please open an issue with a
**made-up** sample, never a real statement.

## Run it

You need Node 22 or newer and [pnpm](https://pnpm.io) 10.

```sh
pnpm install
cp .env.example .env
pnpm db:migrate
pnpm dev
```

Open <http://localhost:5173>. The API listens on port 3001.

### Docker

```sh
cp .env.example .env.docker   # then set AUTH_USERNAME and AUTH_PASSWORD
docker compose up -d --build
```

Open <http://localhost:3001>. The database is in `server/data/`, and migrations run at every start.

## Configuration

`.env.example` lists the settings you are most likely to need. `server/src/config.ts` has all of them.

- **`SELF_NAME_PATTERNS`**: your name as your banks write it, so transfers between your own accounts are not
  counted as spending.
- **`SALARY_PATTERNS`**: your employer's name, so its payments are recognised as salary.
- **Property and Pillar 3a** (optional): copy `server/config/property.example.json` to `property.local.json`, fill it
  in, then run `pnpm --filter server script src/db/seed-mortgage.ts` and `src/db/seed-pillar3a.ts`. You can also enter
  the figures in the app.
- **Saxo** (optional): create an app in the Saxo developer portal, set the `SAXO_*` values, then open
  `/api/saxo/connect` once to give consent. The app only reads from Saxo.

## Security and privacy

- Without a password the app only answers on this machine. To use it from anywhere else, set `AUTH_USERNAME` and
  `AUTH_PASSWORD` and put an HTTPS reverse proxy in front: the password is sent with every request and there is no
  limit on login attempts.
- The database is **not encrypted**. It holds your transactions and, if you connect Saxo, its refresh token. Protect and
  back up `server/data/` accordingly.
- Some features contact other services: exchange rates and share prices (Yahoo, or Finnhub with a key), Zerion
  (receives your wallet addresses) and Saxo. Ollama is used only on this machine unless you set
  `OLLAMA_ALLOW_REMOTE=true`.
- Statements, databases and `.env` files are ignored by git. Check `git status` before you commit anyway.

## Known limitations

- Unrealised profit uses today's exchange rate for the purchase price too, so it leaves out currency gains and losses.
- A broker PDF that lists nothing at all, not even cash, does not clear the old positions. One that lists only cash does.
- Only Swisscard bills are recognised as credit card payments. Bills of other cards count as spending.

## Development

```sh
pnpm check                              # typecheck, lint and tests
pnpm build
pnpm --filter server db:generate        # new migration after editing server/src/db/schema.ts
```

```
client/src/        React, Vite, TanStack Query, shadcn/ui
server/src/
  app.ts           middleware and routes
  config.ts        every environment variable, typed
  parsers/         one statement importer per bank or broker
  services/        the calculations
  external/        clients for Saxo, Zerion, Yahoo, Finnhub and exchange rates
  db/              Drizzle schema (migrations are in server/drizzle/)
```

To try a change without touching your own data, point `DATABASE_PATH` at a copy of the database and run on other ports:

```sh
PORT=3101 DATABASE_PATH=/path/to/copy.db pnpm --filter server dev
VITE_PORT=5273 VITE_API_TARGET=http://127.0.0.1:3101 pnpm --filter client dev
```

Tests and fixtures must use invented data only.

## License

[MIT](LICENSE)
