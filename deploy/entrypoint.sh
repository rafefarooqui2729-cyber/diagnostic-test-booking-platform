#!/bin/sh
set -eu
# Apply versioned SQL migrations before starting the Next.js standalone server.
# Set RUN_MIGRATIONS_ON_START=false when pointing at an already-migrated database.
if [ "${RUN_MIGRATIONS_ON_START:-true}" = "true" ]; then
  node /app/deploy/migrate.mjs
fi
exec node /app/server.js
