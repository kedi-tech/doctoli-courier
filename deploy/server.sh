#!/bin/sh
# Runs on the server, from the repo folder. $1 = the server's public IP, $2 = the backend's public address.
set -e
echo "API_URL=$2" > .env
docker compose -p doctoli-courier up -d --build --remove-orphans
docker image prune -f >/dev/null
