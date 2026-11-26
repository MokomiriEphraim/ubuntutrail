#!/usr/bin/env bash
set -e

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" >/dev/null 2>&1 && pwd )"
cd "$DIR"

echo "=== Starting SafeRide CT Backend on Port 8000 ==="
export PORT=8000
python3 main.py &
BACKEND_PID=$!

echo "=== Starting SafeRide CT MCP Adapter on Port 8001 ==="
cd saferide-ct-mcp-adapter
export PORT=8001
export SAFERIDE_API_BASE_URL="http://127.0.0.1:8000"
python3 server.py &
MCP_PID=$!

trap "kill $BACKEND_PID $MCP_PID" EXIT
wait
