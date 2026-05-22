#!/bin/bash
# Run this instead of `npm run dev`
# Logs everything to dev.log so Claude can read it
# Restarts automatically if the server crashes

cd "$(dirname "$0")"

while true; do
  npm run dev 2>&1 | tee dev.log
  echo "Server stopped, restarting in 2 seconds..."
  sleep 2
done
