#!/bin/sh
set -e

# Run migrations (safe to run repeatedly — Drizzle skips already-applied ones).
# A failing migration must stop the container rather than start the app on an old schema.
if [ -f dist/db/migrate.js ]; then
  node dist/db/migrate.js
else
  echo "Note: migration runner not found, skipping"
fi

exec node dist/index.js
