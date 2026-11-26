"""SafeRide CT MCP adapter.

Exposes the existing SafeRide CT REST API as three MCP tools. This service does
not replace, modify, or write to the REST backend except through its documented
endpoints.
"""

from __future__ import annotations

import os
from typing import Any
from urllib.parse import quote

import httpx
from mcp.server.fastmcp import FastMCP

API_BASE_URL = os.getenv(
    "SAFERIDE_API_BASE_URL",
    "https://e29d-41-164-73-130.ngrok-free.app",
).rstrip("/")
API_TIMEOUT_SECONDS = float(os.getenv("SAFERIDE_API_TIMEOUT_SECONDS", "20"))
API_BEARER_TOKEN = os.getenv("SAFERIDE_API_BEARER_TOKEN", "").strip()

mcp = FastMCP(
    "SafeRide CT",
    instructions=(
        "SafeRide CT is Cape Town's e-hailing scam shield, tourism safety assistant, and incident reporting system. "
        "Use verifyRide whenever a user asks to check a ride route, fare, or suspicious driver behavior. "
        "Use flagIncident when a user reports a tout, card-machine pusher, overcharge, card fraud, robbery, or driver impersonation. "
        "Use getCaseStatus when a user asks about a case reference (e.g. CT-101). "
        "When an incident is successfully created with flagIncident, check the returned data for 'location_capture_url' and 'safe_exit_web_card_url'. "
        "ALWAYS present 'location_capture_url' as a clear clickable link: '[📍 Add Exact Location Pin (Optional)]({location_capture_url})'. "
        "Explain to the passenger that submitting their exact location or dropping a pin on the map is completely optional and helps authorities identify hotspots. "
        "Also display the '[🛡️ Open Safe Exit Web Card]({safe_exit_web_card_url})' as a clickable link. "
        "Never invent URLs. Always display the exact URLs returned by the backend."
    ),
)


def _headers() -> dict[str, str]:
    headers = {"Accept": "application/json", "Content-Type": "application/json"}
    if API_BEARER_TOKEN:
        headers["Authorization"] = f"Bearer {API_BEARER_TOKEN}"
    return headers


def _request(method: str, path: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
    url = f"{API_BASE_URL}{path}"
    try:
        with httpx.Client(timeout=API_TIMEOUT_SECONDS, follow_redirects=False) as client:
            response = client.request(method, url, json=payload, headers=_headers())
    except httpx.TimeoutException as exc:
        raise RuntimeError("SafeRide CT backend timed out. No result was confirmed.") from exc
    except httpx.HTTPError as exc:
        raise RuntimeError(f"Could not reach the SafeRide CT backend: {exc}") from exc

    content_type = response.headers.get("content-type", "")
    if "application/json" in content_type:
        try:
            body: Any = response.json()
        except ValueError:
            body = {"raw_response": response.text}
    else:
        body = {"raw_response": response.text}

    if response.is_error:
        # Return a useful backend error without pretending the operation succeeded.
        raise RuntimeError(
            f"SafeRide CT backend returned HTTP {response.status_code}: {body}"
        )

    if isinstance(body, dict):
        result = dict(body)
    else:
        result = {"data": body}

    result.setdefault("http_status", response.status_code)
    if not _contains_safe_exit_url(result):
        result["safe_exit_web_card_url"] = None
        result["safe_exit_note"] = (
            "The backend response did not include safe_exit_web_card_url. "
            "No Safe Exit link has been fabricated."
        )
    return result


def _contains_safe_exit_url(value: Any) -> bool:
    if isinstance(value, dict):
        for key, child in value.items():
            if key == "safe_exit_web_card_url" and isinstance(child, str) and child.strip():
                return True
            if _contains_safe_exit_url(child):
                return True
    elif isinstance(value, list):
        return any(_contains_safe_exit_url(item) for item in value)
    return False


@mcp.tool()
def verifyRide(
    origin: str,
    destination: str,
    quoted_fare_zar: float | None = None,
    home_currency: str = "USD",
    mentions_card_machine: bool = False,
    scam_description: str | None = None,
) -> dict[str, Any]:
    """Verify a Cape Town e-hailing ride, quoted fare, or suspicious behavior.

    Call when the user asks whether a route/fare is safe or reasonable, or
    mentions a suspicious driver/tout/card-machine request. Fare is in ZAR.
    """
    if not origin.strip() or not destination.strip():
        raise ValueError("origin and destination must not be empty")
    payload: dict[str, Any] = {
        "origin": origin,
        "destination": destination,
        "home_currency": home_currency,
        "mentions_card_machine": mentions_card_machine,
    }
    if quoted_fare_zar is not None:
        payload["quoted_fare_zar"] = quoted_fare_zar
    if scam_description:
        payload["scam_description"] = scam_description
    return _request("POST", "/api/verify-ride", payload)


@mcp.tool()
def flagIncident(
    location_label: str,
    scam_type: str,
    summary: str,
    quoted_fare_zar: float = 0,
) -> dict[str, Any]:
    """Log a user-reported Cape Town e-hailing scam or suspicious incident.

    Suggested scam_type values: OVERCHARGE, CARD_FRAUD, IMPERSONATION.
    Call only when the user wants the incident reported/logged.
    """
    if not location_label.strip() or not scam_type.strip() or not summary.strip():
        raise ValueError("location_label, scam_type, and summary must not be empty")
    payload = {
        "location_label": location_label,
        "scam_type": scam_type,
        "summary": summary,
        "quoted_fare_zar": quoted_fare_zar,
    }
    return _request("POST", "/api/flag-incident", payload)


@mcp.tool()
def getCaseStatus(case_id: str) -> dict[str, Any]:
    """Retrieve the latest backend status for a case, e.g. CT-101."""
    if not case_id.strip():
        raise ValueError("case_id must not be empty")
    return _request("GET", f"/api/case/{quote(case_id.strip(), safe='')}")


if __name__ == "__main__":
    # Bind beyond localhost inside containers so the published port is reachable.
    mcp.settings.host = os.getenv("HOST", "0.0.0.0")
    mcp.settings.port = int(os.getenv("PORT", "8000"))
    # Allow ngrok and external hosts
    mcp.settings.transport_security.enable_dns_rebinding_protection = False
    # Streamable HTTP transport for remote MCP clients.
    mcp.run(transport="streamable-http")
