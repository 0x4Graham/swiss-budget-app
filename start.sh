#!/bin/bash
set -e

echo "Swiss Budget App — Starting..."

# Check prerequisites
command -v node >/dev/null 2>&1 || { echo "Node.js required. Install from https://nodejs.org"; exit 1; }
command -v pnpm >/dev/null 2>&1 || { echo "Installing pnpm..."; npm install -g pnpm; }

# Install dependencies
if [ ! -d "node_modules" ]; then
  echo "Installing dependencies..."
  pnpm install
fi

# Run migrations
echo "Running database migrations..."
pnpm --filter server db:migrate

# Start dev servers
echo "Starting dev servers..."
pnpm dev
