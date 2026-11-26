# SafeRide CT — MCP adapter

This adapter exposes the existing SafeRide CT REST API as an MCP server. It is
an additional service: it does not replace or modify the FastAPI backend.

## Tools exposed

| MCP tool | REST operation |
|---|---|
| `verifyRide` | `POST /api/verify-ride` |
| `flagIncident` | `POST /api/flag-incident` |
| `getCaseStatus` | `GET /api/case/{case_id}` |

The adapter forwards JSON responses. It preserves a returned
`safe_exit_web_card_url`, including when nested in the response. If the backend
does not return that field, the adapter explicitly reports that no link was
provided; it never manufactures a URL.

## Run locally

Requires Python 3.10+ (Python 3.12 recommended).

```bash
python -m venv .venv
source .venv/bin/activate       # Windows: .venv\\Scripts\\activate
pip install -r requirements.txt
cp .env.example .env            # then edit values if needed
set -a; source .env; set +a     # Linux/macOS shell
python server.py
```

The MCP Streamable HTTP server listens on the FastMCP default host/port. To
explicitly expose port 8000, use the Docker instructions below. Keep the
adapter private until HTTPS and authentication/access controls are configured.

## Run with Docker

```bash
docker build -t saferide-ct-mcp .
docker run --rm -p 8000:8000 \
  -e SAFERIDE_API_BASE_URL='https://e29d-41-164-73-130.ngrok-free.app' \
  saferide-ct-mcp
```

If your REST backend requires bearer authentication, set
`SAFERIDE_API_BEARER_TOKEN` as a deployment secret. Do not commit tokens to Git
or place them in a plugin manifest.

## Deployment and ChatGPT connection

1. Deploy this adapter as a separate HTTPS service. Keep the REST API running
   unchanged. The adapter must be reachable through an MCP-compatible
   Streamable HTTP endpoint (FastMCP's default path is `/mcp`).
2. Confirm the public MCP URL and that the three tools are discoverable.
3. Connect that exact MCP URL to the ChatGPT plugin. Do not use the REST
   `/openapi.json` URL as the MCP URL.
4. Keep the adapter and backend protected with appropriate authentication,
   rate limits, TLS, and monitoring before public use.

A temporary ngrok tunnel can be used for development, but its hostname can
change. Use a stable HTTPS deployment for production.

## Important API contract gap: Safe Exit URL

The supplied OpenAPI document defines empty response schemas (`{}`) for all
three operations. The adapter can forward `safe_exit_web_card_url` if the live
backend returns it, but the supplied contract does not guarantee that it does.
Update the FastAPI response models/OpenAPI responses to document the actual
field (and where it appears) before relying on the Safe Exit card in production.

## Behavior and safety

- `verifyRide` is used for route/fare checks and suspicious ride details.
- `flagIncident` logs a report only when the user asks to report it.
- `getCaseStatus` retrieves the requested case ID.
- Backend errors and timeouts are surfaced as tool errors; no success is
  claimed when the backend has not confirmed the operation.
- The adapter does not create or activate a separate "live area shield" unless
  the REST backend implements that behavior and confirms it in its response.
