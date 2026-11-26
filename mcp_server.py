"""
SafeRide CT - Remote Model Context Protocol (MCP) Server (MCP 2.x standard)
Integrates SafeRide CT FastAPI & MongoDB backend with ChatGPT via MCP tools.
"""

import os
import httpx
from dotenv import load_dotenv
from mcp.server.mcpserver import MCPServer

load_dotenv()

BACKEND_BASE_URL = os.getenv("API_BASE_URL", "http://127.0.0.1:8000").rstrip("/")

# Initialize MCPServer (MCP 2.x)
mcp = MCPServer("SafeRide CT", instructions="Cape Town E-Hailing Scam Shield & CCID Escalation Assistant")


@mcp.tool()
async def verify_ride(
    origin: str,
    destination: str,
    quoted_fare_zar: float = None,
    home_currency: str = "USD",
    mentions_card_machine: bool = False,
    scam_description: str = None
) -> dict:
    """
    Verify route pricing against Cape Town Uber/Bolt benchmarks and check for physical card-machine fraud.
    
    Args:
        origin: Pickup location (e.g., CTIA Airport, Long Street CBD, V&A Waterfront)
        destination: Dropoff location (e.g., Sea Point, Camps Bay, City Bowl)
        quoted_fare_zar: Fare quoted by driver or shown on POS card machine in ZAR (optional)
        home_currency: Tourist home currency code (USD, EUR, GBP, or ZAR)
        mentions_card_machine: True if driver demands tapping a handheld card machine
        scam_description: Any suspicious behavior noted by visitor
    """
    async with httpx.AsyncClient(timeout=10.0) as client:
        payload = {
            "origin": origin,
            "destination": destination,
            "quoted_fare_zar": quoted_fare_zar,
            "home_currency": home_currency,
            "mentions_card_machine": mentions_card_machine,
            "scam_description": scam_description
        }
        res = await client.post(f"{BACKEND_BASE_URL}/api/verify-ride", json=payload)
        res.raise_for_status()
        return res.json()


@mcp.tool()
async def flag_incident(
    location_label: str,
    scam_type: str,
    summary: str,
    quoted_fare_zar: float = 0.0
) -> dict:
    """
    Submit an e-hailing scam or tout incident to MongoDB and activate real-time Word-of-Mouth shield for nearby visitors.
    
    Args:
        location_label: Exact location (e.g., CTIA Arrivals Door 4, Long St near Strand)
        scam_type: Category (OVERCHARGE, CARD_FRAUD, or IMPERSONATION)
        summary: What happened (e.g., 'Tout claiming Uber is offline and demanding card machine payment')
        quoted_fare_zar: Quoted scam fare in ZAR if applicable
    """
    async with httpx.AsyncClient(timeout=10.0) as client:
        payload = {
            "location_label": location_label,
            "scam_type": scam_type,
            "summary": summary,
            "quoted_fare_zar": quoted_fare_zar
        }
        res = await client.post(f"{BACKEND_BASE_URL}/api/flag-incident", json=payload)
        res.raise_for_status()
        return res.json()


@mcp.tool()
async def get_case_status(case_id: str) -> dict:
    """
    Retrieve live status and corroboration progress for a logged incident (e.g., CT-101).
    
    Args:
        case_id: The case identifier (e.g., CT-100, CT-101)
    """
    async with httpx.AsyncClient(timeout=10.0) as client:
        res = await client.get(f"{BACKEND_BASE_URL}/api/case/{case_id.upper()}")
        res.raise_for_status()
        return res.json()


@mcp.tool()
async def get_safe_exit_card(case_id: str) -> dict:
    """
    Get the direct mobile web card URL containing the GPS safe exit shield, excuse audio call, and CCID PIN pad.
    
    Args:
        case_id: The case identifier
    """
    return {
        "case_id": case_id.upper(),
        "card_url": f"{BACKEND_BASE_URL}/card/{case_id.upper()}",
        "instructions": "Open this link on your phone to lock GPS to the nearest CCID Safe Haven, play the excuse audio call, or have a CCID officer escalate with PIN 1234."
    }


if __name__ == "__main__":
    mcp.run(transport="sse")
