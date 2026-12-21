#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

cmd="${1:-dev}"

case "$cmd" in
  dev)
    echo "Starting preview at http://localhost:5173 ..."
    docker compose up --build dev
    ;;
  prep)
    echo "Downloading & packing open astronomy data (HYG + textures) ..."
    docker compose --profile prep run --rm --build data-prep
    ;;
  build)
    echo "Building static dist/ for your HTTPS server ..."
    docker compose --profile build run --rm --build build
    ;;
  stop|down)
    echo "Stopping all containers ..."
    docker compose --profile prep --profile build down
    ;;
  *)
    cat <<EOF
Usage: ./start.sh [command]

Commands:
  dev     Start preview at http://localhost:5173 (default)
  prep    Download & pack HYG stars and textures into public/assets/
  build   Build static dist/ to upload to your HTTPS server
  stop    Stop all Docker Compose services
EOF
    exit 1
    ;;
esac
