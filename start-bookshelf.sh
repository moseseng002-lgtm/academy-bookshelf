#!/bin/sh
# Starts the Academy Bookshelf on a Synology NAS without Container Manager.
# Used by a boot-up task in DSM Task Scheduler (see README, "Option B").
# It first checks GitHub for a newer academy-bookshelf.zip and updates itself (settings.json is kept).
cd "$(dirname "$0")" || exit 1
NODE=$(command -v node || echo /usr/local/bin/node)
if [ ! -d node_modules ]; then
  npm install --omit=dev --omit=optional || exit 1
fi
if [ -f desktop/launcher.js ]; then
  exec "$NODE" desktop/launcher.js --no-browser >> bookshelf.log 2>&1
fi
exec "$NODE" server.js >> bookshelf.log 2>&1
