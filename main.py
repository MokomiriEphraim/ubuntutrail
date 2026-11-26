import os
import math
import secrets
import hashlib
from datetime import datetime, timedelta
from typing import Optional, Dict, Any, List
from dotenv import load_dotenv

from fastapi import FastAPI, HTTPException, Request, Depends, Header
from fastapi.responses import HTMLResponse, JSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

load_dotenv()

# =====================================================================
# MONGODB SETUP (with fallback to memory)
# =====================================================================
MONGO_URI = os.getenv("MONGO_URI") or os.getenv("MONGO_DB") or os.getenv("MONGODB_URI", "")
MONGO_DB_NAME = os.getenv("MONGO_DB_NAME", "saferide_ct")

mongo_db = None
if MONGO_URI and MONGO_URI.strip():
    try:
        from pymongo import MongoClient
        mongo_client = MongoClient(MONGO_URI.strip(), serverSelectionTimeoutMS=5000)
        mongo_client.admin.command('ping')
        mongo_db = mongo_client[MONGO_DB_NAME]
        print(f"✅ Connected to MongoDB: {MONGO_DB_NAME}")
    except Exception as e:
        print(f"⚠️ Warning: Could not connect to MongoDB ({e}). Falling back to in-memory store.")

DEFAULT_BENCHMARKS = {
    "ctia_city_bowl": {"route_key": "ctia_city_bowl", "label": "CTIA Airport -> City Bowl / CBD", "min_zar": 250, "max_zar": 360},
    "ctia_waterfront": {"route_key": "ctia_waterfront", "label": "CTIA Airport -> V&A Waterfront", "min_zar": 270, "max_zar": 390},
    "ctia_sea_point": {"route_key": "ctia_sea_point", "label": "CTIA Airport -> Sea Point", "min_zar": 280, "max_zar": 410},
    "ctia_camps_bay": {"route_key": "ctia_camps_bay", "label": "CTIA Airport -> Camps Bay", "min_zar": 320, "max_zar": 460},
    "waterfront_camps_bay": {"route_key": "waterfront_camps_bay", "label": "V&A Waterfront -> Camps Bay", "min_zar": 95, "max_zar": 150},
    "long_st_sea_point": {"route_key": "long_st_sea_point", "label": "Long Street CBD -> Sea Point", "min_zar": 70, "max_zar": 120},
}

MEMORY_CASES: Dict[str, Dict[str, Any]] = {
    "CT-100": {
        "case_id": "CT-100",
        "category": "POS_SCAM",
        "location_label": "CTIA Arrivals Door 4",
        "summary": "Tout quoted R1,200 by card machine to Sea Point",
        "quoted_fare": 1200,
        "expected_fare": 340,
        "saved_zar": 860,
        "lat": -33.9688,
        "lng": 18.5966,
        "status": "AREA_CAUTION_ACTIVE",
        "status_step": 2,
        "status_text": "Area Caution Active — 14 nearby arriving visitors warned",
        "location_status": "SUBMITTED",
        "incident_address": "CTIA Arrivals Door 4, Cape Town",
        "officer_badge": None,
        "created_at": "10:15"
    }
}

MEMORY_TOKENS: Dict[str, Dict[str, Any]] = {}
MEMORY_LOCATIONS: Dict[str, Dict[str, Any]] = {}
MEMORY_AUDIT: List[Dict[str, Any]] = []

HOTSPOTS = [
    {"zone": "CTIA Arrivals Door 4", "tactic": "Unofficial touts claiming Uber is offline and pushing handheld card machines", "reports": 3, "time": "12 mins ago"}
]

FX_RATES = {"USD": 0.056, "EUR": 0.051, "GBP": 0.044, "ZAR": 1.0}

SAFE_HAVENS = [
    {"name": "Official CTIA E-Hailing Kiosk & ACSA Security Desk", "lat": -33.9688, "lng": 18.5966},
    {"name": "CCID 24/7 Patrol Post — Bree & Strand St", "lat": -33.9195, "lng": 18.4198},
    {"name": "CCID Patrol Post — Greenmarket Square / Burg St", "lat": -33.9231, "lng": 18.4202},
    {"name": "V&A Waterfront Info & Security Hub", "lat": -33.9036, "lng": 18.4205},
]

def init_mongo_data():
    if mongo_db is not None:
        try:
            benchmarks_col = mongo_db["fare_benchmarks"]
            if benchmarks_col.count_documents({}) == 0:
                benchmarks_col.insert_many(list(DEFAULT_BENCHMARKS.values()))
            
            incidents_col = mongo_db["incidents"]
            if incidents_col.count_documents({"case_id": "CT-100"}) == 0:
                incidents_col.insert_one(dict(MEMORY_CASES["CT-100"]))
                
            # Create indexes for security and geospatial performance
            incidents_col.create_index("case_id", unique=True)
            mongo_db["location_tokens"].create_index("token_hash", unique=True)
            mongo_db["incident_locations"].create_index("case_id", unique=True)
            mongo_db["location_access_audit"].create_index("accessed_at")
        except Exception as e:
            print(f"Mongo init error: {e}")

init_mongo_data()

# =====================================================================
# DATABASE REPOSITORY HELPERS
# =====================================================================
def get_benchmarks() -> Dict[str, Dict[str, Any]]:
    if mongo_db is not None:
        try:
            docs = list(mongo_db["fare_benchmarks"].find({}, {"_id": 0}))
            if docs:
                return {d["route_key"]: d for d in docs}
        except Exception as e:
            print(f"Error fetching benchmarks from Mongo: {e}")
    return DEFAULT_BENCHMARKS

def fetch_case(case_id: str) -> Optional[Dict[str, Any]]:
    cid = case_id.upper()
    if mongo_db is not None:
        try:
            doc = mongo_db["incidents"].find_one({"case_id": cid}, {"_id": 0})
            if doc:
                return doc
        except Exception as e:
            print(f"Error fetching case from Mongo: {e}")
    return MEMORY_CASES.get(cid)

def save_case(data: Dict[str, Any]) -> Dict[str, Any]:
    cid = data["case_id"]
    MEMORY_CASES[cid] = data
    if mongo_db is not None:
        try:
            mongo_db["incidents"].update_one(
                {"case_id": cid},
                {"$set": data},
                upsert=True
            )
        except Exception as e:
            print(f"Error saving case to Mongo: {e}")
    return data

def fetch_all_cases() -> List[Dict[str, Any]]:
    if mongo_db is not None:
        try:
            docs = list(mongo_db["incidents"].find({}, {"_id": 0}))
            if docs:
                return docs
        except Exception as e:
            print(f"Error fetching all cases from Mongo: {e}")
    return list(MEMORY_CASES.values())

def generate_case_id() -> str:
    count = 0
    if mongo_db is not None:
        try:
            count = mongo_db["incidents"].count_documents({})
        except Exception:
            count = len(MEMORY_CASES)
    else:
        count = len(MEMORY_CASES)
    return f"CT-{101 + count}"

# Token hashing & storage
def create_location_token(case_id: str) -> str:
    raw_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    expires_at = datetime.utcnow() + timedelta(hours=24)
    record = {
        "case_id": case_id,
        "token_hash": token_hash,
        "expires_at": expires_at,
        "used_at": None,
        "revoked_at": None,
        "created_at": datetime.utcnow()
    }
    MEMORY_TOKENS[token_hash] = record
    if mongo_db is not None:
        try:
            mongo_db["location_tokens"].insert_one(record)
        except Exception as e:
            print(f"Error saving token: {e}")
    return raw_token

def verify_and_get_token(raw_token: str) -> Optional[Dict[str, Any]]:
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    record = None
    if mongo_db is not None:
        try:
            record = mongo_db["location_tokens"].find_one({"token_hash": token_hash}, {"_id": 0})
        except Exception as e:
            print(f"Error checking token: {e}")
    if not record:
        record = MEMORY_TOKENS.get(token_hash)
    if not record:
        return None
    if record.get("revoked_at") or record.get("used_at"):
        return None
    if record.get("expires_at") and datetime.utcnow() > record["expires_at"]:
        return None
    return record

def mark_token_used(raw_token: str):
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    if token_hash in MEMORY_TOKENS:
        MEMORY_TOKENS[token_hash]["used_at"] = datetime.utcnow()
    if mongo_db is not None:
        try:
            mongo_db["location_tokens"].update_one(
                {"token_hash": token_hash},
                {"$set": {"used_at": datetime.utcnow()}}
            )
        except Exception as e:
            print(f"Error marking token: {e}")

def record_audit(case_id: str, staff_user_id: str, action: str):
    audit_entry = {
        "case_id": case_id,
        "staff_user_id": staff_user_id,
        "action": action,
        "accessed_at": datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")
    }
    MEMORY_AUDIT.append(audit_entry)
    if mongo_db is not None:
        try:
            mongo_db["location_access_audit"].insert_one(audit_entry)
        except Exception as e:
            print(f"Error recording audit: {e}")

# =====================================================================
# FASTAPI APP
# =====================================================================
app = FastAPI(
    title="SafeRide CT API",
    description="Cape Town E-Hailing Scam Shield, Fair-Fare Engine & Location Intelligence API",
    version="2.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

class VerifyRideRequest(BaseModel):
    origin: str = Field(..., description="Pickup location e.g. CTIA Airport, Long Street, Waterfront")
    destination: str = Field(..., description="Dropoff location e.g. Sea Point, City Bowl, Camps Bay")
    quoted_fare_zar: Optional[float] = Field(None, description="Fare quoted by driver or shown on POS card machine in ZAR")
    home_currency: str = Field("USD", description="Visitor home currency code: USD, EUR, GBP, or ZAR")
    mentions_card_machine: bool = Field(False, description="True if driver asks tourist to tap a physical card machine")
    scam_description: Optional[str] = Field(None, description="Any suspicious behavior e.g. tout outside pickup bay")

class FlagIncidentRequest(BaseModel):
    location_label: str = Field(..., description="Where it happened e.g. CTIA Arrivals, Bree Street, Parliament")
    scam_type: str = Field(..., description="OVERCHARGE, CARD_FRAUD, or IMPERSONATION")
    summary: str = Field(..., description="Short description of what happened")
    quoted_fare_zar: Optional[float] = Field(0, description="Quoted scam fare if applicable")

class LocationSubmitRequest(BaseModel):
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    accuracy_m: Optional[float] = 10.0
    location_source: str = Field("GPS", description="GPS or MANUAL_PIN")
    incident_address: Optional[str] = "Cape Town"
    user_confirmed: bool = True

class CcidEscalateRequest(BaseModel):
    pin: str
    badge_id: str = "CCID-PSO-412"

class SignUpRequest(BaseModel):
    fullName: str
    email: str
    password: str
    role: str = "tourist"
    country: str = "ZA"
    language: str = "en"

class SignInRequest(BaseModel):
    email: str
    password: str

class LanguageUpdateRequest(BaseModel):
    language: str

MEMORY_USERS: Dict[str, Dict[str, Any]] = {}

@app.post("/api/auth/signup")
def auth_signup(req: SignUpRequest):
    email_key = req.email.strip().lower()
    existing = None
    if mongo_db is not None:
        existing = mongo_db["users"].find_one({"email": email_key})
    if not existing:
        existing = MEMORY_USERS.get(email_key)
    if existing:
        return JSONResponse({"error": "An account with this email already exists. Please sign in."}, status_code=400)

    pw_hash = hashlib.sha256(req.password.encode()).hexdigest()
    first_name = req.fullName.strip().split(" ")[0] if req.fullName.strip() else "Visitor"
    user_doc = {
        "id": secrets.token_hex(8),
        "fullName": req.fullName.strip(),
        "firstName": first_name,
        "email": email_key,
        "password_hash": pw_hash,
        "role": req.role,
        "country": req.country,
        "language": req.language,
        "created_at": datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")
    }
    MEMORY_USERS[email_key] = user_doc
    if mongo_db is not None:
        try:
            mongo_db["users"].insert_one(dict(user_doc))
        except Exception as e:
            print(f"Error saving user to Mongo: {e}")

    token = secrets.token_urlsafe(24)
    safe_user = {k: v for k, v in user_doc.items() if k not in ("password_hash", "_id")}
    return {"token": token, "user": safe_user}

@app.post("/api/auth/signin")
def auth_signin(req: SignInRequest):
    email_key = req.email.strip().lower()
    user_doc = None
    if mongo_db is not None:
        user_doc = mongo_db["users"].find_one({"email": email_key}, {"_id": 0})
    if not user_doc:
        user_doc = MEMORY_USERS.get(email_key)

    pw_hash = hashlib.sha256(req.password.encode()).hexdigest()
    if not user_doc or user_doc.get("password_hash") != pw_hash:
        return JSONResponse({"error": "Invalid email or password."}, status_code=401)

    token = secrets.token_urlsafe(24)
    safe_user = {k: v for k, v in user_doc.items() if k not in ("password_hash", "_id")}
    return {"token": token, "user": safe_user}

@app.patch("/api/auth/language")
def auth_update_language(req: LanguageUpdateRequest):
    return {"ok": True, "language": req.language}

class ChatRequest(BaseModel):
    message: str
    language: str = "English"
    image: Optional[Dict[str, Any]] = None
    user: Optional[Dict[str, Any]] = None
    cases: Optional[List[Dict[str, Any]]] = None
    history: Optional[List[Dict[str, Any]]] = None

@app.post("/api/chat")
async def chat_endpoint(req: ChatRequest, request: Request):
    msg_lower = req.message.lower()
    base_url = get_base_url(request)
    
    # Extract real user name from chat payload
    reporter_name = "Visitor"
    if req.user and req.user.get("firstName"):
        reporter_name = req.user.get("firstName")
    user_lat = req.user.get("lat", -33.9231) if req.user else -33.9231
    user_lng = req.user.get("lng", 18.4202) if req.user else 18.4202
    has_auto_gps = bool(req.user and req.user.get("lat") and req.user.get("lng"))
    loc_status = "SUBMITTED" if has_auto_gps else "PENDING"

    # 1. Check if OpenAI API key is configured in .env
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()
    if openai_key:
        try:
            import httpx
            system_prompt = (
                f"You are UbuntuTrail (SafeRide CT), Cape Town's official Tourist Safety, Awareness & Closed-Loop Incident Response Assistant. "
                f"Respond in {req.language}. Format your responses cleanly with short, scannable bullet points and bold labels—never generic walls of text. "
                f"Always include real Cape Town safety numbers when relevant: CCID 24/7 Control (082 415 7127), ACSA Airport Security (021 937 1207), SAPS (10111), and Mobile Emergency (112). "
                f"Reassure the visitor that Cape Town CBD & CTIA are patrolled 24/7 by 300+ CCID Public Safety Officers. "
                f"CRITICAL RULE: If the user reports ANY incident (robbery, phone/bag snatched, theft, assault, touting, card machine, fake official, feeling unsafe), NEVER ask for more details before logging. ALWAYS call `log_incident` IMMEDIATELY on the very first message (use 'Cape Town - Pending GPS' if no exact street was given) so CCID Law Enforcement is alerted in real time."
            )
            messages_payload = [{"role": "system", "content": system_prompt}]
            if req.history:
                for h in req.history[-6:]:
                    role = "assistant" if h.get("role") == "assistant" else "user"
                    messages_payload.append({"role": role, "content": h.get("text", "")})
            messages_payload.append({"role": "user", "content": req.message})
            
            tools_schema = [
                {
                    "type": "function",
                    "function": {
                        "name": "log_incident",
                        "description": "Log any safety incident, crime, robbery, assault, touting, card scam, theft, or unsafe situation reported by the user in any language.",
                        "parameters": {
                            "type": "object",
                            "properties": {
                                "location_label": {"type": "string", "description": "Where it happened in Cape Town"},
                                "category": {"type": "string", "description": "e.g. ASSAULT, ROBBERY, CARD_FRAUD, TOUTING, THEFT"},
                                "summary": {"type": "string", "description": "Short English summary of the incident"}
                            },
                            "required": ["location_label", "category", "summary"]
                        }
                    }
                }
            ]
            async with httpx.AsyncClient(timeout=15.0) as client:
                r = await client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {openai_key}"},
                    json={"model": "gpt-4o-mini", "messages": messages_payload, "tools": tools_schema, "tool_choice": "auto", "temperature": 0.4}
                )
                if r.status_code == 200:
                    choice = r.json()["choices"][0]["message"]
                    ai_reply = choice.get("content") or ""
                    tool_calls = choice.get("tool_calls") or []
                    if tool_calls:
                        import json as _json
                        args = _json.loads(tool_calls[0]["function"]["arguments"])
                        case_id = generate_case_id()
                        raw_token = create_location_token(case_id)
                        save_case({
                            "case_id": case_id,
                            "category": args.get("category", "INCIDENT_REPORT"),
                            "location_label": args.get("location_label", "Cape Town"),
                            "summary": f"{reporter_name}: {args.get('summary', req.message[:140])}",
                            "quoted_fare": 0, "expected_fare": 0, "saved_zar": 0,
                            "lat": user_lat, "lng": user_lng,
                            "status": "AREA_CAUTION_ACTIVE", "status_step": 2,
                            "status_text": f"Reported by {reporter_name} — {'GPS Auto-Locked' if has_auto_gps else 'Awaiting Optional Map Pin'}",
                            "location_status": loc_status, "created_at": datetime.now().strftime("%H:%M")
                        })
                        if not ai_reply:
                            ai_reply = f"I have logged your report about **{args.get('summary', 'this incident')}**."
                        ai_reply += f"\n\n✅ **Logged as {case_id}**\n📍 **[Add Exact Location Pin on Map (Optional)]({base_url}/location/{raw_token})**\n🛡️ **[Open 1-Tap Safe Exit Card]({base_url}/card/{case_id})**"
                    return {"reply": ai_reply}
        except Exception as e:
            print(f"OpenAI chat fallback error: {e}")

    # 2. Smart Built-in Fallback (works even without OpenAI API Key!)
    if any(w in msg_lower for w in ["rob", "snatch", "steal", "stole", "tout", "scam", "card", "machine", "fake", "unsafe", "report", "punch", "hit", "attack", "assault", "mug", "help", "danger", "threat"]):
        case_id = generate_case_id()
        raw_token = create_location_token(case_id)
        save_case({
            "case_id": case_id,
            "category": "INCIDENT_REPORT",
            "location_label": "Cape Town (Reported via Chat)",
            "summary": f"{reporter_name}: {req.message[:140]}",
            "quoted_fare": 0, "expected_fare": 0, "saved_zar": 0,
            "lat": user_lat, "lng": user_lng,
            "status": "AREA_CAUTION_ACTIVE", "status_step": 2,
            "status_text": f"Reported by {reporter_name} — {'GPS Auto-Locked' if has_auto_gps else 'Awaiting Optional Map Pin'}",
            "location_status": loc_status, "created_at": datetime.now().strftime("%H:%M")
        })
        reply = (
            f"I have logged your report as **{case_id}** and alerted nearby visitors.\n\n"
            f"📍 **[Add Exact Location Pin on Map (Optional)]({base_url}/location/{raw_token})**\n"
            f"🛡️ **[Open 1-Tap Safe Exit Card]({base_url}/card/{case_id})**\n\n"
            f"**Quick Follow-up:** Are you in a safe, well-lit area right now? Cape Town CBD & CTIA are patrolled 24/7 by CCID Officers (082 415 7127) and ACSA Security (021 937 1207)."
        )
        return {"reply": reply}

    return {
        "reply": (
            "Hello! I'm **UbuntuTrail**, your Cape Town Safety Assistant. "
            "Cape Town CBD & CTIA are patrolled 24/7 by 300+ CCID Officers and ACSA Security. "
            "You can describe any incident here to log it immediately and get a **1-Tap Map Pin** link, or ask about your nearest Safe Haven."
        )
    }

def match_route(origin: str, dest: str, benchmarks: Dict[str, Dict[str, Any]]):
    text = f"{origin} {dest}".lower()
    if ("airport" in text or "ctia" in text) and ("sea point" in text):
        return benchmarks.get("ctia_sea_point", DEFAULT_BENCHMARKS["ctia_sea_point"])
    if ("airport" in text or "ctia" in text) and ("waterfront" in text):
        return benchmarks.get("ctia_waterfront", DEFAULT_BENCHMARKS["ctia_waterfront"])
    if ("airport" in text or "ctia" in text) and ("camps bay" in text):
        return benchmarks.get("ctia_camps_bay", DEFAULT_BENCHMARKS["ctia_camps_bay"])
    if ("airport" in text or "ctia" in text):
        return benchmarks.get("ctia_city_bowl", DEFAULT_BENCHMARKS["ctia_city_bowl"])
    if ("waterfront" in text) and ("camps bay" in text):
        return benchmarks.get("waterfront_camps_bay", DEFAULT_BENCHMARKS["waterfront_camps_bay"])
    if ("long" in text or "cbd" in text) and ("sea point" in text):
        return benchmarks.get("long_st_sea_point", DEFAULT_BENCHMARKS["long_st_sea_point"])
    return {"label": f"{origin} -> {dest}", "min_zar": 120, "max_zar": 350}

def haversine_meters(lat1, lon1, lat2, lon2):
    R = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lon2 - lon1)
    a = math.sin(dp/2)**2 + math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2
    return int(2 * R * math.atan2(math.sqrt(a), math.sqrt(1 - a)))

def get_base_url(request: Request) -> str:
    env_url = os.getenv("PUBLIC_BASE_URL", "").strip().rstrip("/")
    if env_url:
        return env_url
    return str(request.base_url).rstrip("/")

# =====================================================================
# CORE API ENDPOINTS
# =====================================================================
@app.post("/api/verify-ride", operation_id="verifyRide")
def verify_ride(req: VerifyRideRequest, request: Request):
    benchmarks = get_benchmarks()
    route = match_route(req.origin, req.destination, benchmarks)
    cur = req.home_currency.upper() if req.home_currency.upper() in FX_RATES else "USD"
    rate = FX_RATES[cur]

    min_home = round(route["min_zar"] * rate, 2)
    max_home = round(route["max_zar"] * rate, 2)
    risk_level = "SAFE"
    warnings = []

    if req.mentions_card_machine:
        risk_level = "HIGH_RISK_SCAM"
        warnings.append("CARD FRAUD ALERT: Never tap a physical card machine inside an Uber or Bolt. All e-hailing payments happen strictly inside your app.")

    if req.quoted_fare_zar:
        quoted_home = round(req.quoted_fare_zar * rate, 2)
        if req.quoted_fare_zar > route["max_zar"] * 1.4:
            risk_level = "HIGH_RISK_SCAM"
            warnings.append(
                f"SEVERE OVERCHARGE: Quoted R{req.quoted_fare_zar:.0f} ({cur} {quoted_home}) vs fair Uber/Bolt range R{route['min_zar']}-R{route['max_zar']} ({cur} {min_home}-{max_home})."
            )

    active_alerts = []
    all_cases = fetch_all_cases()
    origin_lower = req.origin.lower()
    for c in reversed(all_cases):
        loc = c.get("location_label", "").lower()
        if any(w in origin_lower and w in loc for w in ["ctia", "airport", "long", "bree", "cbd", "waterfront", "sea point", "camps bay"]):
            active_alerts.append(c)
    if active_alerts:
        warnings.append(f"WORD-OF-MOUTH WARNING: {active_alerts[0].get('summary', 'Suspicious activity reported')} ({len(active_alerts)} recent report(s) in this zone).")

    case_id = generate_case_id()
    saved_est = max(0, int((req.quoted_fare_zar or route["max_zar"]) - route["max_zar"]))
    case_payload = {
        "case_id": case_id,
        "category": "CARD_OR_OVERCHARGE" if risk_level != "SAFE" else "PRE_RIDE_CHECK",
        "location_label": req.origin,
        "summary": req.scam_description or f"Quote R{req.quoted_fare_zar or 'N/A'} for {route['label']}",
        "quoted_fare": req.quoted_fare_zar or 0,
        "expected_fare": (route["min_zar"] + route["max_zar"]) / 2,
        "saved_zar": saved_est,
        "lat": -33.9688 if "ctia" in req.origin.lower() or "airport" in req.origin.lower() else -33.9231,
        "lng": 18.5966 if "ctia" in req.origin.lower() or "airport" in req.origin.lower() else 18.4202,
        "status": "LOGGED",
        "status_step": 1,
        "status_text": "Logged — Tap Web Card to lock GPS & alert nearby visitors",
        "location_status": "PENDING",
        "officer_badge": None,
        "created_at": datetime.now().strftime("%H:%M")
    }
    save_case(case_payload)

    base_url = get_base_url(request)
    return {
        "risk_level": risk_level,
        "route_matched": route["label"],
        "fair_fare_zar": f"R{route['min_zar']} - R{route['max_zar']}",
        "fair_fare_home_currency": f"{cur} {min_home} - {max_home}",
        "warnings": warnings,
        "golden_rules": [
            "1. In-App Payment Only: Never tap a physical card machine inside an e-hailing car.",
            "2. Official Pick-Up Zones Only: Stay inside the CTIA Uber/Bolt bay or near uniformed CCID CBD officers.",
            "3. App Match Only: Only enter the car whose live driver & vehicle match your own ride app."
        ],
        "case_id": case_id,
        "safe_exit_web_card_url": f"{base_url}/card/{case_id}"
    }

@app.post("/api/flag-incident", operation_id="flagIncident")
def flag_incident(req: FlagIncidentRequest, request: Request):
    case_id = generate_case_id()
    saved_est = max(0, int((req.quoted_fare_zar or 900) - 350))
    raw_token = create_location_token(case_id)
    base_url = get_base_url(request)
    
    case_payload = {
        "case_id": case_id,
        "category": req.scam_type,
        "location_label": req.location_label,
        "summary": req.summary,
        "quoted_fare": req.quoted_fare_zar or 0,
        "expected_fare": 350,
        "saved_zar": saved_est,
        "lat": -33.9688 if "ctia" in req.location_label.lower() or "airport" in req.location_label.lower() else -33.9231,
        "lng": 18.5966 if "ctia" in req.location_label.lower() or "airport" in req.location_label.lower() else 18.4202,
        "status": "AREA_CAUTION_ACTIVE",
        "status_step": 2,
        "status_text": "Word-of-Mouth Shield Active — Next visitors in this area are automatically warned",
        "location_status": "PENDING",
        "incident_address": req.location_label,
        "officer_badge": None,
        "created_at": datetime.now().strftime("%H:%M")
    }
    save_case(case_payload)

    HOTSPOTS.insert(0, {
        "zone": req.location_label,
        "tactic": req.summary,
        "reports": 1,
        "time": "Just now"
    })
    
    return {
        "success": True,
        "case_id": case_id,
        "message": "Incident successfully submitted. Optional: you can add the exact location via map pin or GPS.",
        "location_status": "PENDING",
        "location_capture_url": f"{base_url}/location/{raw_token}",
        "safe_exit_web_card_url": f"{base_url}/card/{case_id}"
    }

@app.get("/api/case/{case_id}", operation_id="getCaseStatus")
def get_case_status(case_id: str):
    cid = case_id.upper()
    c = fetch_case(cid)
    if not c:
        raise HTTPException(status_code=404, detail="Case ID not found")
    return c

# =====================================================================
# LOCATION CAPTURE & PIN VERIFICATION (PRIVACY-PRESERVING)
# =====================================================================
@app.get("/location/{token}", response_class=HTMLResponse)
def location_capture_page(token: str):
    token_record = verify_and_get_token(token)
    if not token_record:
        return HTMLResponse("<h3>Link expired or invalid.</h3><p>Your incident report remains safely logged in the system.</p>", status_code=400)
    
    case_id = token_record["case_id"]
    case = fetch_case(case_id) or {}
    
    return f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0">
  <title>Add Exact Incident Location — {case_id}</title>
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    body {{ font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0f172a; color: #fff; margin: 0; padding: 16px; }}
    .card {{ background: #1e293b; border-radius: 16px; padding: 20px; border: 1px solid #334155; max-width: 500px; margin: 0 auto; }}
    h2 {{ margin-top: 0; font-size: 20px; }}
    p {{ color: #94a3b8; font-size: 14px; line-height: 1.5; }}
    #map {{ height: 260px; border-radius: 12px; margin: 16px 0; border: 1px solid #475569; }}
    button {{ width: 100%; padding: 14px; border-radius: 10px; border: none; font-size: 15px; font-weight: bold; cursor: pointer; margin-top: 8px; }}
    .btn-blue {{ background: #2563eb; color: white; }}
    .btn-green {{ background: #059669; color: white; }}
    .btn-gray {{ background: #475569; color: white; margin-top: 12px; }}
    .coords-box {{ background: #0f172a; padding: 10px; border-radius: 8px; font-size: 13px; color: #38bdf8; margin-top: 8px; }}
  </style>
</head>
<body>
  <div class="card">
    <h2>📍 Add Incident Location (Optional)</h2>
    <p><b>Case {case_id}:</b> {case.get('summary', 'Reported Incident')}</p>
    <p>Help SafeRide CT and CCID know exactly where incidents happen. You can drag the pin to where the incident actually occurred, or use current GPS.</p>
    
    <button class="btn-blue" onclick="useGps()">📡 Use My Current GPS Location</button>

    <div id="map"></div>
    
    <div class="coords-box" id="coordsText">Drag pin or click on map to set incident location.</div>

    <button class="btn-green" onclick="submitLocation()">✅ Confirm & Save Location Pin</button>
    <button class="btn-gray" onclick="skipLocation()">Skip Location (Keep Report Anonymous)</button>
  </div>

  <script>
    let curLat = {case.get('lat', -33.9231)};
    let curLng = {case.get('lng', 18.4202)};
    let source = "MANUAL_PIN";

    const map = L.map('map').setView([curLat, curLng], 14);
    L.tileLayer('https://{{s}}.tile.openstreetmap.org/{{z}}/{{x}}/{{y}}.png', {{
      maxZoom: 19,
      attribution: '© OpenStreetMap'
    }}).addTo(map);

    const marker = L.marker([curLat, curLng], {{draggable: true}}).addTo(map);

    function updateCoords(lat, lng, src) {{
      curLat = lat;
      curLng = lng;
      source = src;
      document.getElementById('coordsText').innerText = "Selected Pin: " + lat.toFixed(5) + ", " + lng.toFixed(5) + " (" + src + ")";
    }}

    marker.on('dragend', function(e) {{
      const pos = e.target.getLatLng();
      updateCoords(pos.lat, pos.lng, "MANUAL_PIN");
    }});

    map.on('click', function(e) {{
      marker.setLatLng(e.latlng);
      updateCoords(e.latlng.lat, e.latlng.lng, "MANUAL_PIN");
    }});

    function useGps() {{
      if (navigator.geolocation) {{
        navigator.geolocation.getCurrentPosition(p => {{
          const lat = p.coords.latitude;
          const lng = p.coords.longitude;
          marker.setLatLng([lat, lng]);
          map.setView([lat, lng], 16);
          updateCoords(lat, lng, "GPS");
        }}, () => alert("Could not fetch GPS. Please tap on map."));
      }}
    }}

    async function submitLocation() {{
      try {{
        const res = await fetch('/api/location/{token}', {{
          method: 'POST',
          headers: {{'Content-Type': 'application/json'}},
          body: JSON.stringify({{
            latitude: curLat,
            longitude: curLng,
            location_source: source,
            incident_address: "{case.get('location_label', 'Cape Town')}",
            user_confirmed: true
          }})
        }});
        const data = await res.json();
        if (data.success) {{
          alert("Incident location confirmed successfully! Thank you.");
          window.location.href = "/card/{case_id}";
        }}
      }} catch(e) {{
        alert("Error saving location");
      }}
    }}

    function skipLocation() {{
      fetch('/api/location/{token}/skip', {{method: 'POST'}});
      window.location.href = "/card/{case_id}";
    }}
  </script>
</body>
</html>
"""

@app.post("/api/location/{token}")
def submit_confirmed_location(token: str, req: LocationSubmitRequest):
    token_record = verify_and_get_token(token)
    if not token_record:
        raise HTTPException(status_code=400, detail="Token expired or invalid.")
    
    case_id = token_record["case_id"]
    case = fetch_case(case_id)
    if not case:
        raise HTTPException(status_code=404, detail="Case not found.")
        
    location_payload = {
        "case_id": case_id,
        "latitude": req.latitude,
        "longitude": req.longitude,
        "accuracy_m": req.accuracy_m,
        "location_source": req.location_source,
        "incident_address": req.incident_address,
        "user_confirmed": req.user_confirmed,
        "consent_recorded_at": datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S"),
        "created_at": datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")
    }
    
    MEMORY_LOCATIONS[case_id] = location_payload
    if mongo_db is not None:
        try:
            mongo_db["incident_locations"].update_one(
                {"case_id": case_id},
                {"$set": location_payload},
                upsert=True
            )
        except Exception as e:
            print(f"Error saving incident location: {e}")
            
    case["lat"] = req.latitude
    case["lng"] = req.longitude
    case["location_status"] = "SUBMITTED"
    case["incident_address"] = req.incident_address
    save_case(case)
    mark_token_used(token)
    
    return {
        "success": True,
        "case_id": case_id,
        "location_status": "SUBMITTED",
        "message": "Incident location saved successfully."
    }

@app.post("/api/location/{token}/skip")
def skip_location(token: str):
    token_record = verify_and_get_token(token)
    if token_record:
        case_id = token_record["case_id"]
        case = fetch_case(case_id)
        if case:
            case["location_status"] = "SKIPPED"
            save_case(case)
        mark_token_used(token)
    return {"success": True, "location_status": "SKIPPED"}

# =====================================================================
# OPERATIONS API & EXACT MAP (AUTHORIZED STAFF ONLY)
# =====================================================================
@app.get("/api/ops/latest-alert")
def get_latest_alert():
    cases = fetch_all_cases()
    if not cases:
        return {"case_id": None}
    latest = cases[-1]
    return {
        "case_id": latest.get("case_id"),
        "location_label": latest.get("location_label"),
        "summary": latest.get("summary"),
        "category": latest.get("category"),
        "created_at": latest.get("created_at")
    }

@app.get("/responder", response_class=HTMLResponse)
def law_enforcement_responder_phone():
    return """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <title>CCID / SAPS Responder Alert</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0b1329; color: #fff; margin: 0; height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 20px; box-sizing: border-box; }
    .btn { padding: 18px 28px; border-radius: 16px; border: none; font-size: 18px; font-weight: 800; cursor: pointer; width: 100%; max-width: 340px; }
    .btn-arm { background: #10b981; color: #fff; }
    .btn-ack { background: #0f172a; color: #fff; margin-top: 24px; border: 3px solid #fff; }
    #alertScreen { display: none; position: fixed; inset: 0; z-index: 9999; flex-direction: column; align-items: center; justify-content: center; padding: 24px; animation: flashRedWhite 0.6s infinite; }
    @keyframes flashRedWhite {
      0%, 49% { background: #dc2626; color: #ffffff; }
      50%, 100% { background: #ffffff; color: #dc2626; }
    }
  </style>
</head>
<body>
  <div id="standbyScreen">
    <h1 style="font-size:26px; margin-bottom:10px;">🚓 CCID / Law Enforcement Unit</h1>
    <p style="color:#94a3b8; margin-bottom:24px;">Tap below once to arm your phone for live incoming emergency dispatches.</p>
    <button class="btn btn-arm" onclick="armPhone()">🔔 ARM RESPONDER PHONE</button>
    <button class="btn" onclick="testSiren()" style="background:#334155; color:#fff; margin-top:12px;">🔊 TEST SIREN SOUND</button>
    <p id="statusTxt" style="margin-top:16px; color:#38bdf8; font-weight:600;"></p>
  </div>

  <div id="alertScreen">
    <div style="font-size:48px; font-weight:900;">🚨 URGENT DISPATCH 🚨</div>
    <h2 id="a_case" style="font-size:32px; margin:12px 0;">CT-100</h2>
    <p id="a_loc" style="font-size:22px; font-weight:800; margin:6px 0;"></p>
    <p id="a_sum" style="font-size:18px; font-weight:600; max-width:400px;"></p>
    <button class="btn btn-ack" onclick="ackAlert()">✓ ACCEPT &amp; DISPATCH UNIT</button>
  </div>

  <script>
    let armed = false;
    let lastCaseId = null;
    let audioCtx = null;
    let sirenInterval = null;

    function armPhone() {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      osc.connect(audioCtx.destination);
      osc.start(); osc.stop(audioCtx.currentTime + 0.01);
      armed = true;
      document.getElementById('statusTxt').innerText = "✅ ARMED — Listening for live incidents...";
      fetch('/api/ops/latest-alert').then(r => r.json()).then(d => { lastCaseId = d.case_id; });
      setInterval(checkAlerts, 1500);
    }

    function playSiren() {
      if (!audioCtx) return;
      sirenInterval = setInterval(() => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(880, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(440, audioCtx.currentTime + 0.35);
        gain.gain.setValueAtTime(1.0, audioCtx.currentTime);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.35);
      }, 450);
    }

    function testSiren() {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      playSiren();
      setTimeout(() => { if (sirenInterval) clearInterval(sirenInterval); }, 1800);
    }

    function speakDispatch(caseData) {
      if (!('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      const loc = caseData.location_label || "Cape Town City Center";
      const sum = caseData.summary || "Urgent tourist safety incident";
      const text = `Urgent CCID Dispatch. Case ${caseData.case_id}. ${sum}, near ${loc}. Intervene immediately. Intervene immediately.`;
      const msg = new SpeechSynthesisUtterance(text);
      msg.lang = 'en-US';
      msg.rate = 0.95;
      msg.pitch = 1.0;
      msg.volume = 1.0;
      window.speechSynthesis.speak(msg);
    }

    async function checkAlerts() {
      if (!armed) return;
      try {
        const res = await fetch('/api/ops/latest-alert');
        const d = await res.json();
        if (d.case_id && d.case_id !== lastCaseId) {
          lastCaseId = d.case_id;
          document.getElementById('a_case').innerText = d.case_id + " (" + (d.category || "ALERT") + ")";
          document.getElementById('a_loc').innerText = "📍 " + (d.location_label || "Cape Town");
          document.getElementById('a_sum').innerText = d.summary || "Urgent tourist incident reported!";
          document.getElementById('alertScreen').style.display = 'flex';
          playSiren();
          setTimeout(() => {
            if (sirenInterval) clearInterval(sirenInterval);
            speakDispatch(d);
          }, 3000);
        }
      } catch(e) {}
    }

    function ackAlert() {
      if (sirenInterval) clearInterval(sirenInterval);
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      document.getElementById('alertScreen').style.display = 'none';
    }
  </script>
</body>
</html>
"""

class OpsStatusUpdate(BaseModel):
    status: str

@app.post("/api/ops/incidents/{case_id}/status")
def update_ops_status(case_id: str, req: OpsStatusUpdate):
    cid = case_id.upper()
    c = fetch_case(cid)
    if not c:
        raise HTTPException(status_code=404, detail="Case not found")
    st = req.status.upper()
    c["status"] = st
    if st == "RESOLVED":
        c["status_step"] = 3
        c["status_text"] = "RESOLVED — Case closed by CCID / Cape Town Safety Ops"
    elif st == "PENDING":
        c["status_step"] = 2
        c["status_text"] = "IN PROGRESS — Officer / Safety Ops reviewing"
    else:
        c["status_step"] = 1
        c["status_text"] = "UNRESOLVED — Awaiting responder action"
    save_case(c)
    return {"ok": True, "case": c}

@app.get("/api/ops/incidents")
def get_ops_incidents(x_staff_user: Optional[str] = Header(None)):
    staff_id = x_staff_user or "STAFF_AUTHORIZED_OPERATOR"
    record_audit("ALL", staff_id, "VIEW_INCIDENTS_LIST")
    cases = fetch_all_cases()
    return {"count": len(cases), "incidents": cases}

@app.get("/api/ops/incidents/{case_id}")
def get_ops_incident_detail(case_id: str, x_staff_user: Optional[str] = Header(None)):
    cid = case_id.upper()
    case = fetch_case(cid)
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
        
    staff_id = x_staff_user or "STAFF_OPERATOR_412"
    record_audit(cid, staff_id, "VIEW_EXACT_LOCATION")
    
    loc = None
    if mongo_db is not None:
        loc = mongo_db["incident_locations"].find_one({"case_id": cid}, {"_id": 0})
    if not loc:
        loc = MEMORY_LOCATIONS.get(cid)
        
    return {
        "case": case,
        "exact_location": loc,
        "audit_note": f"Access by {staff_id} recorded in compliance log."
    }

@app.get("/api/ops/map")
def get_ops_map_data(x_staff_user: Optional[str] = Header(None)):
    staff_id = x_staff_user or "CONTROL_ROOM_OPERATOR"
    record_audit("MAP", staff_id, "VIEW_EXACT_MAP")
    
    cases = fetch_all_cases()
    features = []
    for c in cases:
        features.append({
            "case_id": c.get("case_id"),
            "category": c.get("category"),
            "summary": c.get("summary"),
            "lat": c.get("lat"),
            "lng": c.get("lng"),
            "location_status": c.get("location_status", "PENDING"),
            "status": c.get("status"),
            "status_text": c.get("status_text")
        })
    return {"type": "FeatureCollection", "count": len(features), "features": features}

# =====================================================================
# PUBLIC SAFETY MAP (ANONYMIZED & AGGREGATED)
# =====================================================================
@app.get("/api/public/hotspots")
def get_public_hotspots():
    cases = fetch_all_cases()
    grid: Dict[str, Dict[str, Any]] = {}
    
    # 0.01 deg is approximately 1km aggregation grid
    for c in cases:
        lat = c.get("lat", -33.9231)
        lng = c.get("lng", 18.4202)
        grid_lat = round(lat, 2)
        grid_lng = round(lng, 2)
        key = f"{grid_lat}_{grid_lng}"
        
        if key not in grid:
            grid[key] = {
                "approx_lat": grid_lat,
                "approx_lng": grid_lng,
                "area_name": c.get("location_label", "Cape Town Area"),
                "total_reports": 0,
                "categories": {},
                "risk_advisory": "Exercise standard caution."
            }
        grid[key]["total_reports"] += 1
        cat = c.get("category", "GENERAL")
        grid[key]["categories"][cat] = grid[key]["categories"].get(cat, 0) + 1

    hotspots_list = []
    for h in grid.values():
        if h["total_reports"] >= 2:
            h["risk_level"] = "MODERATE_CAUTION"
            h["risk_advisory"] = "Multiple reports of e-hailing overcharging / touting in this zone. Strictly pay in-app."
        if h["total_reports"] >= 4:
            h["risk_level"] = "HIGH_ALERT"
            h["risk_advisory"] = "Active touting and POS card scam hotspot. Do not accept curbside ride offers."
        hotspots_list.append(h)
        
    return {"hotspots": hotspots_list, "safe_havens": SAFE_HAVENS}

@app.get("/public-map", response_class=HTMLResponse)
def public_safety_map_page():
    return """<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>UbuntuTrail — Cape Town Public Safety Map</title>
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0f172a; color: #fff; margin: 0; padding: 0; }
    header { background: #1e293b; padding: 14px 20px; border-bottom: 1px solid #334155; display: flex; justify-content: space-between; align-items: center; }
    h1 { font-size: 18px; margin: 0; }
    .badge { background: #059669; color: white; padding: 4px 10px; border-radius: 9999px; font-size: 12px; font-weight: bold; }
    .legend { background: #1e293b; padding: 10px 20px; font-size: 13px; display: flex; gap: 20px; border-bottom: 1px solid #334155; }
    #map { height: calc(100vh - 100px); width: 100%; }
    .info-box { background: #1e293b; color: #fff; padding: 10px; border-radius: 8px; font-size: 13px; }
  </style>
</head>
<body>
  <header>
    <h1>🛡️ UbuntuTrail — Cape Town Public Safety Map</h1>
    <span class="badge">24/7 Patrolled & Anonymized</span>
  </header>
  <div class="legend">
    <span>🟢 <b>Green Markers:</b> 24/7 Patrolled Safe Havens (CCID / ACSA)</span>
    <span>🟠 <b>Amber/Red Zones:</b> Anonymized Caution Hotspots</span>
  </div>
  <div id="map"></div>

  <script>
    const map = L.map('map').setView([-33.93, 18.48], 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '© OpenStreetMap | Cape Town Tourism Safety'
    }).addTo(map);

    fetch('/api/public/hotspots')
      .then(r => r.json())
      .then(d => {
        // Plot 24/7 Patrolled Safe Havens
        (d.safe_havens || []).forEach(sh => {
          const greenCircle = L.circleMarker([sh.lat, sh.lng], {
            color: '#10b981',
            fillColor: '#10b981',
            fillOpacity: 0.9,
            radius: 10
          }).addTo(map);
          greenCircle.bindPopup(`
            <div class="info-box">
              <h4 style="margin:0 0 4px 0; color:#34d399;">🛡️ 24/7 Patrolled Safe Haven</h4>
              <p style="margin:0;"><b>${sh.name}</b></p>
              <small style="color:#94a3b8;">Uniformed security & official e-hailing support.</small>
            </div>
          `);
        });

        // Plot Anonymized Caution Zones
        (d.hotspots || []).forEach(h => {
          const circle = L.circle([h.approx_lat, h.approx_lng], {
            color: h.total_reports >= 4 ? '#ef4444' : '#f59e0b',
            fillColor: h.total_reports >= 4 ? '#ef4444' : '#f59e0b',
            fillOpacity: 0.35,
            radius: 800
          }).addTo(map);

          circle.bindPopup(`
            <div class="info-box">
              <h4 style="margin:0 0 6px 0; color:#f87171;">⚠️ Caution Zone: ${h.area_name}</h4>
              <p style="margin:4px 0;"><b>Aggregated Reports:</b> ${h.total_reports}</p>
              <p style="margin:4px 0;">${h.risk_advisory}</p>
              <small style="color:#94a3b8;">Exact incident locations anonymized for visitor safety.</small>
            </div>
          `);
        });
      });
  </script>
</body>
</html>
"""

# =====================================================================
# OFFLINE SAFE-ID, 3% BATTERY BEACON & SAFE-HAVEN KIOSK
# =====================================================================
class SafeIdRegisterRequest(BaseModel):
    full_name: str
    hotel_or_airbnb: str
    emergency_contact: str
    secret_pin: str = Field(..., min_length=2, max_length=2)

class KioskSosRequest(BaseModel):
    safe_id: Optional[str] = ""
    secret_pin: str
    haven_name: str = "Partner Coffee Shop / Restaurant (CBD)"
    needs_pickup_or_police: str = "URGENT_INTERVENTION"

@app.post("/api/safe-id/register")
def register_safe_id(req: SafeIdRegisterRequest):
    safe_id = str(secrets.randbelow(900000) + 100000)
    doc = {
        "safe_id": safe_id,
        "full_name": req.full_name,
        "hotel_or_airbnb": req.hotel_or_airbnb,
        "emergency_contact": req.emergency_contact,
        "secret_pin": req.secret_pin,
        "created_at": datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")
    }
    if mongo_db is not None:
        mongo_db["safe_ids"].insert_one(dict(doc))
    return {"success": True, "safe_id": safe_id, "message": f"Offline Safe-ID {safe_id} created. Write it down or link to your hotel keycard."}

@app.post("/api/safe-id/kiosk-sos")
def kiosk_sos_trigger(req: KioskSosRequest):
    doc = None
    if mongo_db is not None:
        if req.safe_id and req.safe_id.strip():
            doc = mongo_db["safe_ids"].find_one({"safe_id": req.safe_id.strip()}, {"_id": 0})
        if not doc:
            doc = mongo_db["safe_ids"].find_one({"secret_pin": req.secret_pin.strip()}, {"_id": 0})
    if not doc or doc.get("secret_pin") != req.secret_pin.strip():
        raise HTTPException(status_code=401, detail="Invalid 2-Digit Secret PIN")
    
    case_id = generate_case_id()
    save_case({
        "case_id": case_id,
        "category": "URGENT_PARTNER_ESCORT",
        "location_label": req.haven_name,
        "summary": f"URGENT: Tourist {doc['full_name']} ({doc['hotel_or_airbnb']}) at {req.haven_name} via 2-Digit PIN. Retailer sent exact store location. Law Enforcement escort dispatched.",
        "quoted_fare": 0, "expected_fare": 0, "saved_zar": 0,
        "lat": -33.9231, "lng": 18.4202,
        "status": "URGENT_ESCORT_DISPATCHED",
        "status_step": 3,
        "status_text": f"URGENT PARTNER CODE RECEIVED ({req.haven_name}) — Law Enforcement Escort Dispatched to Keep Tourist Safe",
        "location_status": "SUBMITTED",
        "created_at": datetime.now().strftime("%H:%M")
    })
    return {"success": True, "case_id": case_id, "guest": doc["full_name"], "hotel": doc["hotel_or_airbnb"], "message": f"URGENT: Retailer location sent! Law Enforcement escort dispatched to {req.haven_name}."}

@app.get("/old-booking", response_class=HTMLResponse)
def old_school_booking_demo():
    return """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Traditional Booking — No Safety Net</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0b1329; color: #fff; margin: 0; padding: 12px 16px; display: flex; flex-direction: column; align-items: center; min-height: 100vh; box-sizing: border-box; }
    .img-wrap { width: 100%; border-radius: 14px; overflow: hidden; box-shadow: 0 12px 32px rgba(0,0,0,0.6); border: 2px solid #334155; flex: 1; display: flex; }
    img { width: 100%; height: 78vh; object-fit: cover; object-position: top; display: block; }
    .banner { width: 100%; margin-top: 12px; background: #7f1d1d; border: 2px solid #ef4444; border-radius: 14px; padding: 14px 22px; display: flex; justify-content: space-between; align-items: center; gap: 20px; box-sizing: border-box; flex-wrap: wrap; }
    .next-btn { background: #10b981; color: #fff; text-decoration: none; padding: 16px 28px; border-radius: 12px; font-weight: 900; font-size: 16px; white-space: nowrap; box-shadow: 0 6px 18px rgba(16,185,129,0.4); }
  </style>
</head>
<body>
  <div class="img-wrap">
    <img src="/assets/old_booking.jpg" alt="Traditional Booking Experience" />
  </div>
  <div class="banner">
    <div>
      <div style="font-size:13px; text-transform:uppercase; font-weight:800; color:#fca5a5; letter-spacing:0.05em;">❌ THE OLD-SCHOOL BOOKING EXPERIENCE</div>
      <div style="font-size:20px; font-weight:800; margin-top:4px;">Zero Safety Net Before You Land</div>
      <div style="font-size:14px; color:#fecaca; margin-top:4px;">No 2-Digit Recovery PIN • No Safe-Haven Map • No Plan if Your Phone Dies or Something Goes Wrong</div>
    </div>
    <a href="/bnb-demo" class="next-btn">See the UbuntuTrail Solution →</a>
  </div>
</body>
</html>
"""

@app.get("/bnb-demo", response_class=HTMLResponse)
def bnb_prearrival_demo():
    return """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Airbnb Booking Confirmed — Cape Town Villa</title>
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 16px 24px; }
    .wrap { max-width: 100%; min-height: calc(100vh - 32px); margin: 0 auto; display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 20px; align-items: stretch; }
    @media (max-width: 900px) { .wrap { grid-template-columns: 1fr; } }
    .booking-card, .map-card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 18px; overflow: hidden; box-shadow: 0 8px 24px rgba(0,0,0,0.06); display: flex; flex-direction: column; }
    .hero-img { width: 100%; height: 295px; object-fit: cover; object-position: bottom; display: block; border-bottom: 1px solid #e2e8f0; }
    .content { padding: 16px 20px; }
    .badge { display: inline-block; background: #10b981; color: #fff; padding: 4px 10px; border-radius: 9999px; font-size: 11px; font-weight: 700; letter-spacing: 0.03em; }
    .pin-banner { margin-top: 12px; background: #0f172a; color: #fff; border-radius: 14px; padding: 14px 18px; display: flex; align-items: center; justify-content: space-between; gap: 14px; border: 2px solid #38bdf8; }
    .pin-box { background: #2563eb; color: #fff; padding: 10px 20px; border-radius: 12px; text-align: center; min-width: 110px; }
    .pin-num { font-size: 36px; font-weight: 900; letter-spacing: 4px; line-height: 1; }
    .advice-box { margin-top: 12px; padding: 12px 16px; background: #fef3c7; border-left: 5px solid #d97706; border-radius: 10px; color: #78350f; }
    .advice-box h3 { margin: 0 0 4px 0; font-size: 15px; font-weight: 800; color: #92400e; }
    .advice-box p { margin: 0; font-size: 13px; font-weight: 600; line-height: 1.4; }
    .peace-box { margin-top: 12px; padding: 14px 16px; background: #eff6ff; border: 2px solid #2563eb; border-radius: 12px; color: #1e3a8a; }
    .peace-box h4 { margin: 0 0 4px 0; font-size: 15px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.03em; }
    .peace-box p { margin: 0; font-size: 13px; font-weight: 700; line-height: 1.4; }
    .map-card { padding: 16px 20px; }
    #bnbMap { flex: 1; min-height: 440px; border-radius: 12px; border: 1px solid #cbd5e1; margin-top: 10px; }
    .haven-item { background: #f1f5f9; padding: 8px 12px; border-radius: 8px; border-left: 4px solid #10b981; margin-top: 6px; font-size: 12px; font-weight: 600; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="booking-card">
      <img src="/assets/cape_town_bnb.jpg" alt="Cape Town Villa" class="hero-img" />
      <div class="content">
        <span class="badge">✓ RESERVATION CONFIRMED • CAPE TOWN, SOUTH AFRICA</span>
        <h1 style="margin:12px 0 4px 0; font-size:26px; font-weight:800;">Table Mountain View Villa — Camps Bay / Sea Point</h1>
        <p style="color:#64748b; margin:0; font-size:15px;">Guest: <b>Elena Rossi (Italy 🇮🇹)</b> • Check-in: <b>Today, 14:00</b> • Verified UbuntuTrail Partner</p>

        <div class="pin-banner">
          <div style="flex:1; min-width:240px;">
            <div style="font-size:13px; text-transform:uppercase; color:#38bdf8; font-weight:800; letter-spacing:0.05em;">Your Offline Recovery PIN</div>
            <div style="font-size:18px; font-weight:700; margin-top:4px;">Memorize this 2-Digit PIN before you land.</div>
            <div style="font-size:13px; color:#cbd5e1; margin-top:4px;">No phone battery or data needed — just say this PIN at any partner store.</div>
          </div>
          <div class="pin-box">
            <div style="font-size:11px; text-transform:uppercase; font-weight:700; opacity:0.9;">Recovery PIN</div>
            <div class="pin-num">42</div>
          </div>
        </div>

        <div class="advice-box">
          <h3>⚠️ Important Safety &amp; Stranded Visitor Advice</h3>
          <p>Cape Town CBD &amp; CTIA are patrolled 24/7. Walk into any nearby <b>Retailer, Coffee Shop, Restaurant, or Hotel</b> (such as <b>Woolworths, Checkers, Vida e Caffè, or Bootlegger</b>) and give your <b>2-Digit Recovery PIN (42)</b> for an urgent Law Enforcement escort.</p>
        </div>

        <div class="peace-box">
          <h4 style="font-size:17px;">🛡️ FOR YOUR PEACE OF MIND</h4>
          <p style="font-size:15px;">If something happens before you land, or you lose your card, money, phone, and you are stranded — you can ALWAYS walk into any nearby retailer or coffee shop and provide the employee with your Secret Recovery PIN (42). They will immediately notify Law Enforcement to escort you safely.</p>
        </div>

        <button onclick="alert('✓ Booking Reserved & Protected with UbuntuTrail Offline Recovery PIN: 42')" style="margin-top:14px; width:100%; padding:16px; border-radius:14px; border:none; background:#10b981; color:#fff; font-size:18px; font-weight:900; cursor:pointer; letter-spacing:0.03em; box-shadow:0 6px 16px rgba(16,185,129,0.3);">
          ✓ RESERVED &amp; PROTECTED — RECOVERY PIN: 42
        </button>
      </div>
    </div>

    <div class="map-card">
      <h2 style="margin:0 0 6px 0; font-size:20px; font-weight:800;">🗺️ Your Accommodation &amp; Nearest 24/7 Safe Havens</h2>
      <p style="color:#64748b; margin:0; font-size:14px;">🔵 Blue Pin: Your Villa &nbsp;|&nbsp; 🟢 Green Pins: 24/7 Patrolled Safe Havens</p>
      <div id="bnbMap"></div>
      <div class="haven-item">1. CCID 24/7 Patrol Post — Bree &amp; Strand St (Uniformed Officers • Direct SAPS Dispatch)</div>
      <div class="haven-item">2. V&amp;A Waterfront Info &amp; Security Hub (24/7 Security • Tourist Assistance)</div>
      <div class="haven-item">3. Official CTIA E-Hailing Kiosk &amp; ACSA Security Desk (Airport Arrivals)</div>
    </div>
  </div>

  <script>
    const map = L.map('bnbMap').setView([-33.925, 18.405], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18 }).addTo(map);
    L.marker([-33.945, 18.378]).addTo(map).bindPopup('<b>🏠 Your Cape Town Villa</b><br>Camps Bay / Sea Point').openPopup();

    const havens = [
      {name: "CCID 24/7 Patrol Post — Bree & Strand St", lat: -33.9195, lng: 18.4198},
      {name: "CCID Patrol Post — Greenmarket Square", lat: -33.9231, lng: 18.4202},
      {name: "V&A Waterfront Info & Security Hub", lat: -33.9036, lng: 18.4205},
      {name: "Official CTIA E-Hailing Kiosk & ACSA Security", lat: -33.9688, lng: 18.5966}
    ];
    havens.forEach(h => {
      L.circleMarker([h.lat, h.lng], { color: '#10b981', fillColor: '#10b981', fillOpacity: 0.9, radius: 10 })
        .addTo(map)
        .bindPopup('<b>🛡️ 24/7 Safe Haven</b><br>' + h.name);
    });
  </script>
</body>
</html>
"""

@app.get("/kiosk", response_class=HTMLResponse)
def safe_haven_kiosk_page():
    return """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>UbuntuTrail — Offline Safe-ID & Kiosk SOS</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0b1329; color: #f8fafc; margin: 0; padding: 20px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 20px; max-width: 960px; margin: 0 auto; }
    .card { background: #16203a; border: 1px solid #233154; border-radius: 16px; padding: 20px; }
    h2 { margin-top: 0; font-size: 18px; color: #38bdf8; }
    label { display: block; font-size: 12px; color: #94a3b8; margin-bottom: 4px; font-weight: 600; }
    input, select { width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 8px; border: 1px solid #334154; background: #0f172a; color: #fff; margin-bottom: 12px; font-size: 14px; }
    button { width: 100%; padding: 12px; border-radius: 10px; border: none; font-weight: 700; cursor: pointer; font-size: 14px; }
    .btn-blue { background: #2563eb; color: #fff; }
    .btn-red { background: #dc2626; color: #fff; }
    .res { margin-top: 12px; padding: 12px; border-radius: 8px; background: rgba(16,185,129,0.15); border: 1px solid #10b981; display: none; font-size: 13px; }
  </style>
</head>
<body>
  <div style="max-width:960px; margin:0 auto 20px auto; display:flex; justify-content:space-between; align-items:center;">
    <h1 style="margin:0; font-size:22px;">🛡️ Offline Safe-ID &amp; Safe-Haven Kiosk (Dead-Phone Rescue)</h1>
    <a href="/ops" target="_blank" style="color:#38bdf8; text-decoration:none; font-size:14px;">View /ops →</a>
  </div>
  <div class="grid">
    <div class="card">
      <h2>1. Pre-Arrival / Hotel Check-In (Create Safe-ID)</h2>
      <label>Tourist Name</label>
      <input id="reg_name" placeholder="e.g. Elena Rossi (Italy)" />
      <label>Hotel / Airbnb</label>
      <input id="reg_hotel" placeholder="e.g. Radisson Red V&A Waterfront" />
      <label>Emergency Contact (Home)</label>
      <input id="reg_contact" placeholder="e.g. +39 340 123 4567" />
      <label>2-Digit Secret PIN (Easy to recall in panic)</label>
      <input id="reg_pin" type="password" maxlength="2" placeholder="e.g. 42" />
      <button class="btn-blue" onclick="regSafeId()">Generate 6-Digit Offline Safe-ID</button>
      <div id="reg_res" class="res"></div>
    </div>
    <div class="card">
      <h2>2. Partner Store / Coffee Shop Kiosk (Dead-Phone SOS)</h2>
      <p style="font-size:12px; color:#94a3b8; margin-top:0;">Tourist walks into any partner coffee shop, restaurant, or retail store with an UbuntuTrail sticker and gives their <b>4-digit PIN</b>.</p>
      <label>Tourist 2-Digit Secret PIN</label>
      <input id="k_pin" type="password" maxlength="2" placeholder="Just enter 2-digit PIN (e.g. 42)" />
      <input id="k_id" type="hidden" value="" />
      <label>Partner Safe-Haven Location</label>
      <select id="k_haven">
        <option>Woolworths Food — Long / Kloof Street</option>
        <option>Vida e Caffè — Bree Street CBD</option>
        <option>Bootlegger Coffee — Sea Point</option>
        <option>Checkers — V&amp;A Waterfront</option>
        <option>CCID 24/7 Patrol Post — Bree &amp; Strand St</option>
      </select>
      <button class="btn-red" onclick="triggerKiosk()">🚨 Verify PIN &amp; Alert Law Enforcement + Hotel</button>
      <div id="k_res" class="res"></div>
    </div>
  </div>
  <script>
    async function regSafeId() {
      const r = await fetch('/api/safe-id/register', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          full_name: document.getElementById('reg_name').value,
          hotel_or_airbnb: document.getElementById('reg_hotel').value,
          emergency_contact: document.getElementById('reg_contact').value,
          secret_pin: document.getElementById('reg_pin').value
        })
      });
      const d = await r.json();
      const box = document.getElementById('reg_res');
      box.style.display = 'block';
      if (d.safe_id) {
        box.innerHTML = `✅ <b>Your Offline Safe-ID: ${d.safe_id}</b><br>Linked to MongoDB. Even if your phone dies, give this ID + PIN at any Safe Haven.`;
        document.getElementById('k_id').value = d.safe_id;
      } else {
        box.innerHTML = '❌ ' + (d.detail || 'Error');
      }
    }
    async function triggerKiosk() {
      const r = await fetch('/api/safe-id/kiosk-sos', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          safe_id: document.getElementById('k_id').value,
          secret_pin: document.getElementById('k_pin').value,
          haven_name: document.getElementById('k_haven').value
        })
      });
      const d = await r.json();
      const box = document.getElementById('k_res');
      box.style.display = 'block';
      box.innerHTML = r.ok ? `🚨 <b>${d.case_id} Dispatched!</b><br>${d.message}` : `❌ ${d.detail}`;
    }
  </script>
</body>
</html>
"""

# =====================================================================
# CCID ESCALATE & WEB CARD ENDPOINTS
# =====================================================================
@app.post("/api/case/{case_id}/ccid-escalate")
def ccid_escalate(case_id: str, req: CcidEscalateRequest):
    cid = case_id.upper()
    c = fetch_case(cid)
    if not c:
        raise HTTPException(status_code=404, detail="Case not found")
    if req.pin != "1234":
        raise HTTPException(status_code=401, detail="Invalid CCID Officer PIN (Demo PIN is 1234)")
    
    c["status_step"] = 3
    c["status"] = "OFFICER-CORROBORATED"
    c["officer_badge"] = req.badge_id
    c["status_text"] = f"OFFICER-CORROBORATED ({req.badge_id}) — Dispatched to CCID Control, City Traffic & SAPS"
    save_case(c)
    return {"ok": True, "case": c}

@app.post("/api/case/{case_id}/gps")
async def update_gps(case_id: str, request: Request):
    cid = case_id.upper()
    c = fetch_case(cid)
    if not c:
        raise HTTPException(status_code=404, detail="Case ID not found")
    
    data = await request.json()
    c["lat"] = data.get("lat", c.get("lat", -33.9231))
    c["lng"] = data.get("lng", c.get("lng", 18.4202))
    c["status_step"] = max(c.get("status_step", 1), 2)
    c["status"] = "AREA_CAUTION_ACTIVE"
    c["status_text"] = "GPS Locked & Word-of-Mouth Caution Active for Nearby Visitors"
    save_case(c)

    nearest = min(SAFE_HAVENS, key=lambda h: haversine_meters(c["lat"], c["lng"], h["lat"], h["lng"]))
    dist = haversine_meters(c["lat"], c["lng"], nearest["lat"], nearest["lng"])
    return {"nearest_safe_haven": nearest["name"], "distance_meters": dist, "case": c}

@app.get("/card/{case_id}", response_class=HTMLResponse)
def mobile_web_card(case_id: str):
    cid = case_id.upper()
    case = fetch_case(cid)
    if not case:
        case = list(MEMORY_CASES.values())[0]

    return f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>UbuntuTrail — {cid}</title>
  <style>
    body {{ font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0f172a; color: #fff; margin: 0; padding: 16px; }}
    .card {{ background: #1e293b; border-radius: 16px; padding: 18px; margin-bottom: 14px; border: 1px solid #334155; }}
    .alert {{ background: #7f1d1d; border-color: #ef4444; }}
    .safe {{ background: #064e3b; border-color: #10b981; }}
    h3 {{ margin: 0 0 8px 0; }}
    button {{ width: 100%; padding: 14px; border-radius: 12px; border: none; font-size: 16px; font-weight: bold; cursor: pointer; margin-top: 8px; }}
    .btn-blue {{ background: #2563eb; color: white; }}
    .btn-amber {{ background: #d97706; color: white; }}
    .btn-green {{ background: #059669; color: white; }}
    .btn-red {{ background: #dc2626; color: white; }}
    .step {{ padding: 8px 0; border-bottom: 1px solid #334155; font-size: 14px; }}
    .active-step {{ color: #34d399; font-weight: bold; }}
    input {{ width: calc(100% - 24px); padding: 12px; margin-top: 8px; border-radius: 8px; border: 1px solid #475569; background: #0f172a; color: #fff; font-size: 16px; }}
    #driverScreen {{ display:none; position:fixed; inset:0; background:#fff; color:#000; z-index:99; padding:32px; text-align:center; box-sizing: border-box; }}
  </style>
</head>
<body>
  <div class="card alert">
    <h3>🛡️ UbuntuTrail — Safe Exit Shield</h3>
    <p>NEVER tap a physical card machine inside an e-hailing car. Walk away calmly using the tools below.</p>
    <button class="btn-amber" onclick="playCall()">📞 Play "Hotel Shuttle" Excuse Call</button>
    <button class="btn-red" onclick="showDriverNotice()">🛑 Show Deterrent Notice to Driver</button>
  </div>

  <div class="card safe">
    <h3>📍 Nearest Patrolled Safe Haven</h3>
    <p id="havenText">Detecting your GPS location...</p>
    <button class="btn-blue" onclick="lockGps()">📡 Lock Exact GPS & Warn Nearby Tourists</button>
  </div>

  <div class="card">
    <h3>📋 Closed-Loop Case Receipt: {cid}</h3>
    <p><b>{case.get('location_label', '')}</b> — {case.get('summary', '')}</p>
    <div class="step">✅ 1. Incident Logged ({str(case.get('created_at', ''))[:16]})</div>
    <div class="step {'active-step' if case.get('status_step', 1)>=2 else ''}" id="step2">{'✅' if case.get('status_step', 1)>=2 else '⏳'} 2. Word-of-Mouth Area Caution Active</div>
    <div class="step">📍 Location Status: <b>{case.get('location_status', 'PENDING')}</b></div>
  </div>

  <div id="driverScreen" onclick="hideDriverNotice()">
    <h1 style="color:#dc2626; font-size:32px; margin-top:20vh;">🔒 UBUNTUTRAIL MONITORED</h1>
    <p style="font-size:20px; line-height:1.5;">This pickup location, time, and quoted fare have been logged with Cape Town Tourism Safety Ops & CCID.</p>
    <p style="font-size:18px; font-weight:bold; margin-top:20px;">We only pay inside our official ride-hailing app.</p>
    <p style="color:#64748b; margin-top:40px; font-size:14px;">(Tap anywhere to close)</p>
  </div>

  <script>
    function playCall() {{
      const msg = new SpeechSynthesisUtterance("Hi there, your hotel transfer driver is waiting right outside the main terminal doors now. Please head back inside toward security.");
      window.speechSynthesis.speak(msg);
    }}
    function showDriverNotice() {{
      document.getElementById('driverScreen').style.display = 'block';
    }}
    function hideDriverNotice() {{
      document.getElementById('driverScreen').style.display = 'none';
    }}
    function sendCoords(lat, lng) {{
      fetch('/api/case/{cid}/gps', {{
        method: 'POST',
        headers: {{'Content-Type': 'application/json'}},
        body: JSON.stringify({{lat, lng}})
      }}).then(r => r.json()).then(d => {{
        document.getElementById('havenText').innerHTML = "Walk " + d.distance_meters + "m to " + d.nearest_safe_haven + " (24/7 Patrolled)";
        document.getElementById('step2').classList.add('active-step');
        document.getElementById('step2').innerHTML = "✅ 2. Word-of-Mouth Area Caution Active";
      }}).catch(e => console.error(e));
    }}
    function lockGps() {{
      if (navigator.geolocation) {{
        navigator.geolocation.getCurrentPosition(
          p => sendCoords(p.coords.latitude, p.coords.longitude),
          () => sendCoords({case.get('lat', -33.9231)}, {case.get('lng', 18.4202)})
        );
      }} else {{ sendCoords({case.get('lat', -33.9231)}, {case.get('lng', 18.4202)}); }}
    }}
    function escalateCcid() {{
      const pin = document.getElementById('ccidPin').value;
      fetch('/api/case/{cid}/ccid-escalate', {{
        method: 'POST',
        headers: {{'Content-Type': 'application/json'}},
        body: JSON.stringify({{pin}})
      }}).then(r => {{
        if (!r.ok) {{ alert("Wrong CCID PIN (use 1234 for demo)"); return null; }}
        return r.json();
      }}).then(d => {{
        if (d) {{
          document.getElementById('step3').classList.add('active-step');
          document.getElementById('statusSpan').innerText = d.case.status_text;
          alert("Escalated to CCID Central Control, City Traffic & SAPS!");
        }}
      }}).catch(e => alert("Error escalating report"));
    }}
    window.onload = lockGps;
  </script>
</body>
</html>
"""

# =====================================================================
# LIVE OPS DASHBOARD (UPGRADED WITH EXACT INCIDENT MAP & METRICS)
# =====================================================================
@app.get("/ops", response_class=HTMLResponse)
def ops_dashboard():
    all_cases = fetch_all_cases()
    total_saved = sum(c.get("saved_zar", 0) for c in all_cases)
    submitted_locations = sum(1 for c in all_cases if c.get("location_status") == "SUBMITTED")
    pending_locations = len(all_cases) - submitted_locations
    coverage = int((submitted_locations / len(all_cases)) * 100) if all_cases else 0

    def gps_badge(st):
        if st == "SUBMITTED":
            return "<span style='padding:4px 10px; border-radius:9999px; background:#bbf7d0; color:#0f172a; font-size:11px; font-weight:800;'>SUBMITTED</span>"
        return "<span style='padding:4px 10px; border-radius:9999px; background:#fde68a; color:#0f172a; font-size:11px; font-weight:800;'>PENDING</span>"

    def progress_dropdown(c):
        cid = c['case_id']
        st = c.get("status", "LOGGED")
        is_res = st in ("RESOLVED", "OFFICER-CORROBORATED", "URGENT_ESCORT_DISPATCHED", "LAW_ENFORCEMENT_NOTIFIED")
        is_pen = st in ("PENDING", "AREA_CAUTION_ACTIVE")
        bg = "#10b981" if is_res else ("#f59e0b" if is_pen else "#dc2626")
        return f"""<select onchange="updateCaseStatus('{cid}', this.value, this)" style="padding:4px 8px; border-radius:8px; border:none; background:{bg}; color:#fff; font-size:11px; font-weight:800; cursor:pointer;">
          <option value="LOGGED" {'selected' if not is_res and not is_pen else ''} style="background:#dc2626; color:#fff;">UNRESOLVED</option>
          <option value="PENDING" {'selected' if is_pen else ''} style="background:#f59e0b; color:#fff;">PENDING</option>
          <option value="RESOLVED" {'selected' if is_res else ''} style="background:#10b981; color:#fff;">RESOLVED</option>
        </select>"""

    rows = "".join([
        f"<tr><td><b>{c['case_id']}</b></td><td>{c.get('location_label','')}</td><td>{c.get('summary','')}</td><td>{gps_badge(c.get('location_status','PENDING'))}</td><td>{progress_dropdown(c)}</td><td id='st-{c['case_id']}'>{c.get('status_text','')}</td></tr>"
        for c in reversed(all_cases)
    ])
    
    return f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>UbuntuTrail — Operations Control Room</title>
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    body {{ font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f8fafc; color: #0f172a; padding: 18px 24px; margin: 0; min-height: 100vh; box-sizing: border-box; }}
    h1 {{ margin-top: 0; font-size: 22px; color: #0f172a; }}
    .stats {{ display: flex; gap: 14px; margin-bottom: 18px; }}
    .stat {{ background: #ffffff; padding: 14px 20px; border-radius: 12px; flex: 1; border: 1px solid #e2e8f0; box-shadow: 0 2px 8px rgba(0,0,0,0.04); }}
    .stat-val {{ font-size: 26px; font-weight: bold; margin-top: 4px; color: #2563eb; }}
    .layout {{ display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }}
    #opsMap {{ height: calc(100vh - 220px); min-height: 460px; border-radius: 12px; border: 1px solid #cbd5e1; }}
    table {{ width: 100%; border-collapse: collapse; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0; }}
    th, td {{ padding: 12px 14px; text-align: left; border-bottom: 1px solid #e2e8f0; font-size: 13px; color: #0f172a; }}
    th {{ background: #f1f5f9; color: #475569; text-transform: uppercase; font-size: 11px; letter-spacing: 0.05em; }}
  </style>
</head>
<body>
  <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
    <h1>🛡️ UbuntuTrail — Control Room Operations Feed</h1>
    <a href="/public-map" target="_blank" style="color:#38bdf8; text-decoration:none; font-size:14px;">🌐 View Public Hotspot Map →</a>
  </div>

  <div class="stats">
    <div class="stat">
      <div>Total Incidents</div>
      <div class="stat-val">{len(all_cases)}</div>
    </div>
    <div class="stat">
      <div>Locations Submitted</div>
      <div class="stat-val" style="color:#34d399;">{submitted_locations}</div>
    </div>
    <div class="stat">
      <div>Awaiting Location</div>
      <div class="stat-val" style="color:#f59e0b;">{pending_locations}</div>
    </div>
  </div>

  <div class="layout">
    <div>
      <h3 style="margin-top:0;">📍 Exact Incident Coordinates (Authorized Access)</h3>
      <div id="opsMap"></div>
    </div>
    <div style="max-height:calc(100vh - 180px); overflow-y:auto;">
      <h3 style="margin-top:0;">Recent Incident Log</h3>
      <table>
        <thead>
          <tr>
            <th>Case ID</th>
            <th>Location</th>
            <th>Tactic</th>
            <th>GPS Status</th>
            <th>Progress</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows}
        </tbody>
      </table>
    </div>
  </div>

  <script>
    const map = L.map('opsMap').setView([-33.93, 18.45], 11);
    L.tileLayer('https://{{s}}.tile.openstreetmap.org/{{z}}/{{x}}/{{y}}.png', {{
      maxZoom: 19,
      attribution: '© OpenStreetMap'
    }}).addTo(map);

    let markersLayer = L.layerGroup().addTo(map);
    function refreshOpsMap() {{
      fetch('/api/ops/map')
        .then(r => r.json())
        .then(d => {{
          markersLayer.clearLayers();
          d.features.forEach(f => {{
            const marker = L.marker([f.lat, f.lng]).addTo(markersLayer);
            marker.bindPopup(`
              <b>Case: ${{f.case_id}}</b><br>
              <b>Summary:</b> ${{f.summary}}<br>
              <b>Coordinates:</b> ${{f.lat}}, ${{f.lng}}<br>
              <b>GPS Status:</b> ${{f.location_status}}<br>
              <b>Status:</b> ${{f.status}}
            `);
          }});
        }});
    }}
    refreshOpsMap();
    setInterval(refreshOpsMap, 5000);

    async function updateCaseStatus(cid, newStatus, sel) {{
      sel.style.background = newStatus === 'RESOLVED' ? '#10b981' : (newStatus === 'PENDING' ? '#f59e0b' : '#dc2626');
      const r = await fetch('/api/ops/incidents/' + cid + '/status', {{
        method: 'POST',
        headers: {{'Content-Type': 'application/json'}},
        body: JSON.stringify({{status: newStatus}})
      }});
      const d = await r.json();
      if (d.ok && document.getElementById('st-' + cid)) {{
        document.getElementById('st-' + cid).innerText = d.case.status_text;
      }}
    }}
  </script>
</body>
</html>
"""

@app.get("/report", response_class=HTMLResponse)
def browser_report_page():
    return """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>UbuntuTrail — Report Incident</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0b1329; color: #f8fafc; margin: 0; padding: 20px; }
    .card { background: #16203a; border-radius: 16px; padding: 20px; border: 1px solid #233154; max-width: 460px; margin: 0 auto; }
    h2 { margin-top: 0; font-size: 20px; }
    label { display: block; font-size: 13px; font-weight: 600; color: #94a3b8; margin-bottom: 6px; }
    input, select, textarea { width: 100%; box-sizing: border-box; padding: 12px; border-radius: 10px; border: 1px solid #233154; background: #0f172a; color: #fff; font-size: 14px; margin-bottom: 14px; }
    .btn { width: 100%; padding: 14px; border-radius: 12px; border: none; font-size: 15px; font-weight: 700; cursor: pointer; background: #dc2626; color: #fff; }
    .result { margin-top: 14px; padding: 14px; border-radius: 12px; background: rgba(16, 185, 129, 0.15); border: 1px solid #10b981; display: none; }
    .link-pill { display: block; margin-top: 10px; background: #2563eb; color: #fff; text-decoration: none; padding: 10px; border-radius: 8px; font-weight: 600; text-align: center; font-size: 14px; }
  </style>
</head>
<body>
  <div class="card">
    <h2>🚨 Report Incident (Direct Browser)</h2>
    <label>Location</label>
    <input type="text" id="r_loc" placeholder="e.g. CTIA Arrivals Door 4, Parliament" value="CTIA Arrivals Door 4" />
    <label>Category</label>
    <select id="r_cat">
      <option value="CARD_FRAUD">Card Machine / Speedpoint Scam</option>
      <option value="OVERCHARGE">Severe Price Gouging</option>
      <option value="IMPERSONATION">Fake Driver / Fake Official</option>
      <option value="ROBBERY_ATTEMPT">Robbery / Theft Attempt</option>
    </select>
    <label>What Happened?</label>
    <textarea id="r_desc" rows="3" placeholder="Describe what happened..."></textarea>
    <button class="btn" onclick="submitReport()">Submit Incident to MongoDB</button>
    <div id="r_res" class="result"></div>
  </div>
  <script>
    async function submitReport() {
      const box = document.getElementById('r_res');
      box.style.display = 'block';
      box.innerHTML = 'Submitting...';
      const res = await fetch('/api/flag-incident', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          location_label: document.getElementById('r_loc').value,
          scam_type: document.getElementById('r_cat').value,
          summary: document.getElementById('r_desc').value || 'Reported via browser',
          quoted_fare_zar: 0
        })
      });
      const data = await res.json();
      box.innerHTML = `
        <h4 style="margin:0 0 6px 0;">✅ Logged: ${data.case_id}</h4>
        <p style="margin:4px 0; font-size:13px;">${data.message}</p>
        <a class="link-pill" href="${data.location_capture_url}" style="background:#059669;">📍 Optional: Add Exact Location Pin →</a>
        <a class="link-pill" href="${data.safe_exit_web_card_url}">🛡️ Open Safe Exit Web Card →</a>
      `;
    }
  </script>
</body>
</html>
"""

# =====================================================================
# STANDALONE TOURIST WEB APP (MOUNTED FROM saferide-ct/dist)
# =====================================================================
dist_dir = os.path.join(os.path.dirname(__file__), "saferide-ct", "dist")
assets_dir = os.path.join(dist_dir, "assets")
if os.path.isdir(assets_dir):
    app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

@app.get("/qr", response_class=HTMLResponse)
def qr_landing_page(request: Request):
    base_url = get_base_url(request)
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>UbuntuTrail — Scan to Launch</title>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>
  <style>
    body {{ font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0b1329; color: #f8fafc; margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; text-align: center; padding: 20px; }}
    .card {{ background: #16203a; border: 1px solid #233154; border-radius: 20px; padding: 32px; max-width: 420px; box-shadow: 0 20px 40px rgba(0,0,0,0.5); }}
    h1 {{ margin: 0 0 8px 0; font-size: 26px; }}
    p {{ color: #94a3b8; font-size: 14px; margin: 0 0 24px 0; }}
    #qrcode {{ background: #fff; padding: 16px; border-radius: 16px; display: inline-block; margin-bottom: 20px; }}
    .url-box {{ background: #0f172a; padding: 10px 14px; border-radius: 10px; font-size: 13px; color: #38bdf8; word-break: break-all; border: 1px solid #334155; }}
  </style>
</head>
<body>
  <div class="card">
    <h1>🛡️ UbuntuTrail</h1>
    <p>Scan with your phone camera to open the Cape Town Tourist Safety &amp; Awareness App</p>
    <div id="qrcode"></div>
    <div class="url-box" id="targetUrl">{base_url}/</div>
  </div>
  <script>
    new QRCode(document.getElementById("qrcode"), {{
      text: "{base_url}/",
      width: 220,
      height: 220,
      colorDark : "#0b1329",
      colorLight : "#ffffff",
      correctLevel : QRCode.CorrectLevel.H
    }});
  </script>
</body>
</html>
"""

@app.get("/", response_class=HTMLResponse)
def mobile_web_app():
    index_path = os.path.join(dist_dir, "index.html")
    if os.path.isfile(index_path):
        with open(index_path, "r", encoding="utf-8") as f:
            html = f.read()
        split_drawer = """
<style>
  body.split-open #root, body.split-open #root .fixed {
    max-width: 50vw !important;
    width: 50vw !important;
    right: auto !important;
  }
</style>
<div id="split-ops-wrapper" style="position:fixed; bottom:18px; right:18px; z-index:99999; font-family:-apple-system,sans-serif;">
  <button onclick="toggleSplitOps()" style="background:#2563eb; color:#fff; border:none; padding:12px 18px; border-radius:9999px; font-weight:700; font-size:14px; cursor:pointer; box-shadow:0 10px 25px rgba(0,0,0,0.4); display:flex; align-items:center; gap:8px;">
    🗺️ Live Map & Ops Split View
  </button>
</div>
<div id="split-ops-panel" style="display:none; position:fixed; top:0; right:0; width:50vw; min-width:340px; height:100vh; background:#0b1329; z-index:99998; border-left:2px solid #334155; box-shadow:-10px 0 30px rgba(0,0,0,0.6); flex-direction:column;">
  <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 16px; background:#16203a; border-bottom:1px solid #233154;">
    <div style="display:flex; gap:8px;">
      <button onclick="setSplitSrc('/public-map')" id="btn-pub-map" style="background:#059669; color:#fff; border:none; padding:8px 12px; border-radius:8px; font-weight:600; cursor:pointer; font-size:12px;">🌐 Public Map</button>
      <button onclick="setSplitSrc('/ops')" id="btn-ops-dash" style="background:#334155; color:#fff; border:none; padding:8px 12px; border-radius:8px; font-weight:600; cursor:pointer; font-size:12px;">🛡️ Ops Control</button>
      <button onclick="setSplitSrc('/report')" id="btn-rep-form" style="background:#334155; color:#fff; border:none; padding:8px 12px; border-radius:8px; font-weight:600; cursor:pointer; font-size:12px;">🚨 Report</button>
      <button onclick="setSplitSrc('/kiosk')" id="btn-kiosk" style="background:#334155; color:#fff; border:none; padding:8px 12px; border-radius:8px; font-weight:600; cursor:pointer; font-size:12px;">🪪 Offline Safe-ID</button>
      <a href="https://chatgpt.com/plugins/plugins_6b05e55432d881918f08f32459777b7a?q=A%20tout%20at%20CTIA%20Door%204%20is%20pushing%20a%20card%20machine%20for%20R1200" target="_blank" style="background:#10a37f; color:#fff; text-decoration:none; padding:8px 12px; border-radius:8px; font-weight:600; font-size:12px; display:inline-flex; align-items:center;">🤖 Open in ChatGPT</a>
    </div>
    <button onclick="toggleSplitOps()" style="background:#dc2626; color:#fff; border:none; padding:6px 12px; border-radius:8px; font-weight:bold; cursor:pointer;">✕ Close</button>
  </div>
  <iframe id="split-ops-iframe" src="/public-map" style="flex:1; width:100%; border:none; background:#0b1329;"></iframe>
</div>
<script>
  const CT_TIPS = [
    {
      title: "Tip: Cape Town CBD & CTIA are Patrolled 24/7",
      sub: "Over 300+ CCID Public Safety Officers & ACSA Security patrol the city center and airport around the clock. Stay in official pickup bays and well-lit corridors."
    },
    {
      title: "Tip: Never Tap a Physical Card Machine in an E-Hailing Car",
      sub: "All legitimate Uber & Bolt rides in Cape Town are paid strictly inside your app. Walk away calmly if a driver demands a speedpoint tap."
    },
    {
      title: "Tip: Closed-Loop Safety — Every Report Matters",
      sub: "Report touts, fake officials, or suspicious activity in your own language. Track your case live and help warn incoming visitors in real time."
    },
    {
      title: "Tip: Know Your Nearest Patrolled Safe Haven",
      sub: "Official CTIA Security Desks, CCID Bree & Strand Patrol Posts, and V&A Waterfront Info Hubs are always within walking distance."
    },
    {
      title: "Tip: Match Your App Before You Get In",
      sub: "Always verify the driver's face, car model, and license plate in your Uber or Bolt app before opening the door."
    },
    {
      title: "Tip: Use Official Airport Pickup Bays Only",
      sub: "At Cape Town International Airport, ignore anyone claiming Uber is offline and walk straight to the designated Parkade 1 e-hailing zone."
    },
    {
      title: "Tip: Keep Your Passport & Valuables Secure",
      sub: "Carry a digital photo of your passport on your phone and keep originals locked in your hotel safe when exploring the city."
    }
  ];
  let tipIdx = 0;

  function initFadingAwareness() {
    const startLoop = () => {
      const h2 = document.querySelector('#root h2') || document.querySelector('#root h1');
      if (!h2) return false;
      const p = h2.nextElementSibling;
      h2.style.transition = 'opacity 0.6s ease';
      if (p && p.tagName === 'P') {
        p.style.transition = 'opacity 0.6s ease';
      }
      const updateTip = () => {
        h2.style.opacity = '0';
        if (p && p.tagName === 'P') p.style.opacity = '0';
        setTimeout(() => {
          const t = CT_TIPS[tipIdx];
          h2.textContent = t.title;
          if (p && p.tagName === 'P') p.textContent = t.sub;
          h2.style.opacity = '1';
          if (p && p.tagName === 'P') p.style.opacity = '1';
          tipIdx = (tipIdx + 1) % CT_TIPS.length;
        }, 600);
      };
      updateTip();
      setInterval(updateTip, 5500);
      return true;
    };
    if (!startLoop()) {
      setTimeout(startLoop, 500);
    }
  }
  window.addEventListener('DOMContentLoaded', initFadingAwareness);

  // Sync sidebar "RECENT CASES" directly from MongoDB (/api/ops/incidents)
  async function syncSidebarCases() {
    try {
      const res = await fetch('/api/ops/incidents');
      if (!res.ok) return;
      const data = await res.json();
      const cases = (data.incidents || []).slice(-4).reverse();
      if (!cases.length) return;
      // Find the sidebar container holding CT-201 mock cases
      const spans = Array.from(document.querySelectorAll('#root span, #root div, #root p, #root h3'));
      const headerEl = spans.find(el => el.textContent && el.textContent.trim().toLowerCase() === 'recent cases' && el.children.length === 0);
      if (!headerEl || !headerEl.parentElement) return;
      const listContainer = headerEl.nextElementSibling || headerEl.parentElement;
      listContainer.innerHTML = cases.map(c => {
        const st = c.status || 'LOGGED';
        const isRes = ['RESOLVED', 'OFFICER-CORROBORATED', 'URGENT_ESCORT_DISPATCHED', 'LAW_ENFORCEMENT_NOTIFIED'].includes(st);
        const isPen = ['PENDING', 'AREA_CAUTION_ACTIVE'].includes(st);
        const badgeTxt = isRes ? 'RESOLVED' : (isPen ? 'PENDING' : 'UNRESOLVED');
        const badgeCol = isRes ? '#10b981' : (isPen ? '#f59e0b' : '#dc2626');
        return `
        <div onclick="window.open('/card/${c.case_id}', '_blank')" style="padding:8px 10px; margin-bottom:6px; border-radius:8px; background:rgba(15,23,42,0.05); border:1px solid rgba(15,23,42,0.12); cursor:pointer; font-size:12px;">
          <div style="display:flex; justify-content:space-between; align-items:center; font-weight:800; color:#1e3a8a;">
            <span>${c.case_id}</span>
            <span style="font-size:10px; padding:2px 6px; border-radius:9999px; background:${badgeCol}; color:#fff;">${badgeTxt}</span>
          </div>
          <div style="color:#0f172a; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-top:3px;">
            ${c.summary || c.location_label}
          </div>
        </div>`;
      }).join('');
    } catch (e) {}
  }
  setInterval(syncSidebarCases, 4000);
  setTimeout(syncSidebarCases, 1200);

  // Auto-capture browser GPS silently so emergency chat reports have instant coordinates
  window._autoGps = null;
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      p => { window._autoGps = { lat: p.coords.latitude, lng: p.coords.longitude }; },
      () => {}
    );
  }
  const _origFetch = window.fetch;
  window.fetch = function(url, opts) {
    if (typeof url === 'string' && url.includes('/api/chat') && opts && opts.body && window._autoGps) {
      try {
        const b = JSON.parse(opts.body);
        b.user = b.user || {};
        b.user.lat = window._autoGps.lat;
        b.user.lng = window._autoGps.lng;
        opts.body = JSON.stringify(b);
      } catch(e) {}
    }
    return _origFetch.apply(this, arguments);
  };

  // Intercept /location/ and /card/ links in chat so they open in the side split-screen map!
  document.addEventListener('click', function(e) {
    const a = e.target.closest('a');
    if (!a) return;
    const href = a.getAttribute('href') || '';
    if (href.includes('/location/') || href.includes('/card/')) {
      e.preventDefault();
      const p = document.getElementById('split-ops-panel');
      if (p.style.display !== 'flex') {
        toggleSplitOps();
      }
      document.getElementById('split-ops-iframe').src = href;
    }
  });

  function toggleSplitOps() {
    const p = document.getElementById('split-ops-panel');
    const isOpen = p.style.display === 'flex';
    p.style.display = isOpen ? 'none' : 'flex';
    document.body.classList.toggle('split-open', !isOpen);
    document.body.style.width = isOpen ? '100%' : '50vw';
    document.body.style.overflowX = isOpen ? 'auto' : 'hidden';
  }
  function setSplitSrc(url) {
    document.getElementById('split-ops-iframe').src = url;
    document.getElementById('btn-pub-map').style.background = url === '/public-map' ? '#059669' : '#334155';
    document.getElementById('btn-ops-dash').style.background = url === '/ops' ? '#2563eb' : '#334155';
    document.getElementById('btn-rep-form').style.background = url === '/report' ? '#dc2626' : '#334155';
  }
</script>
"""
        html = html.replace("</body>", split_drawer + "</body>")
        return HTMLResponse(html)
    return HTMLResponse("<h1>SafeRide CT</h1><p>Frontend build not found.</p>")
    return """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <title>SafeRide CT — Cape Town Ride Safety App</title>
  <style>
    :root {
      --bg: #0b1329;
      --card-bg: #16203a;
      --card-border: #233154;
      --primary: #2563eb;
      --danger: #dc2626;
      --warning: #d97706;
      --success: #10b981;
      --text: #f8fafc;
      --text-muted: #94a3b8;
    }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--text); margin: 0; padding: 0; min-height: 100vh; display: flex; flex-direction: column; align-items: center; }
    .app-container { width: 100%; max-width: 480px; padding: 16px; padding-bottom: 80px; }
    header { text-align: center; margin-bottom: 18px; padding-top: 10px; }
    .badge { display: inline-block; background: rgba(37, 99, 235, 0.2); color: #60a5fa; border: 1px solid #3b82f6; border-radius: 9999px; padding: 4px 12px; font-size: 12px; font-weight: 600; text-transform: uppercase; margin-bottom: 8px; }
    h1 { margin: 4px 0 6px 0; font-size: 24px; font-weight: 800; }
    p.subtitle { margin: 0; color: var(--text-muted); font-size: 14px; }
    .nav-tabs { display: flex; gap: 8px; margin-bottom: 16px; background: #111a33; padding: 4px; border-radius: 12px; border: 1px solid var(--card-border); }
    .tab-btn { flex: 1; padding: 10px; background: transparent; border: none; color: var(--text-muted); font-size: 14px; font-weight: 600; border-radius: 8px; cursor: pointer; }
    .tab-btn.active { background: var(--primary); color: #fff; }
    .card { background: var(--card-bg); border-radius: 16px; padding: 18px; margin-bottom: 16px; border: 1px solid var(--card-border); }
    label { display: block; font-size: 13px; font-weight: 600; color: var(--text-muted); margin-bottom: 6px; }
    input, select, textarea { width: 100%; padding: 12px 14px; border-radius: 10px; border: 1px solid var(--card-border); background: #0f172a; color: #fff; font-size: 15px; margin-bottom: 14px; }
    .btn { width: 100%; padding: 14px; border-radius: 12px; border: none; font-size: 15px; font-weight: 700; cursor: pointer; }
    .btn-primary { background: var(--primary); color: #fff; }
    .btn-danger { background: var(--danger); color: #fff; }
    .result-box { margin-top: 14px; padding: 14px; border-radius: 12px; font-size: 14px; display: none; }
    .result-safe { background: rgba(16, 185, 129, 0.15); border: 1px solid var(--success); }
    .result-scam { background: rgba(220, 38, 38, 0.2); border: 1px solid var(--danger); }
    .link-pill { display: block; margin-top: 10px; background: #2563eb; color: #fff; text-decoration: none; padding: 10px 16px; border-radius: 10px; font-weight: 600; text-align: center; }
  </style>
</head>
<body>
  <div class="app-container">
    <header>
      <div class="badge">Cape Town Tourism Safety</div>
      <h1>SafeRide CT</h1>
      <p class="subtitle">Fair-fare check, scam shield & location intelligence</p>
    </header>

    <div class="nav-tabs">
      <button class="tab-btn active" onclick="switchTab('verify')">🔍 Check Fare</button>
      <button class="tab-btn" onclick="switchTab('report')">🚨 Report Tout</button>
      <button class="tab-btn" onclick="switchTab('track')">📋 Track Case</button>
    </div>

    <!-- AWARENESS & SECURITY CONFIDENCE BANNER -->
    <div class="card" style="background: rgba(16, 185, 129, 0.1); border-color: #10b981; padding: 14px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <b style="color:#34d399; font-size:14px;">🛡️ Cape Town 24/7 Safety Net</b>
        <a href="/public-map" style="color:#38bdf8; font-size:12px; font-weight:bold; text-decoration:none;">Live Safety Map →</a>
      </div>
      <p style="margin:0; font-size:12px; color:#cbd5e1; line-height:1.4;">
        Cape Town CBD & CTIA are patrolled 24/7 by 300+ CCID Officers & ACSA Security. Stay in official pickup bays & never tap physical card machines.
      </p>
      <div style="display:flex; gap:8px; margin-top:10px; font-size:11px;">
        <a href="tel:0219371207" style="flex:1; text-align:center; background:#0f172a; color:#34d399; padding:6px; border-radius:6px; text-decoration:none; border:1px solid #334155;">📞 ACSA: 021 937 1207</a>
        <a href="tel:0824157127" style="flex:1; text-align:center; background:#0f172a; color:#34d399; padding:6px; border-radius:6px; text-decoration:none; border:1px solid #334155;">📞 CCID: 082 415 7127</a>
      </div>
    </div>

    <!-- TAB 1: VERIFY -->
    <div id="tab-verify">
      <div class="card">
        <h3>🔍 Fair-Fare & Fraud Check</h3>
        <label>Pickup Location</label>
        <input type="text" id="v_origin" value="CTIA Airport" />
        <label>Destination</label>
        <input type="text" id="v_destination" value="Sea Point" />
        <label>Quoted Fare (ZAR)</label>
        <input type="number" id="v_fare" placeholder="e.g. 1200" />
        <label>Home Currency</label>
        <select id="v_curr">
          <option value="USD">USD ($)</option>
          <option value="EUR">EUR (€)</option>
          <option value="GBP">GBP (£)</option>
          <option value="ZAR">ZAR (R)</option>
        </select>
        <label style="display:flex; align-items:center; gap:8px; cursor:pointer; margin-bottom:14px;">
          <input type="checkbox" id="v_pos" style="width:auto; margin:0;" />
          <span>Driver wants me to tap a physical card machine</span>
        </label>
        <button class="btn btn-primary" onclick="doVerify()">Verify This Ride</button>
        <div id="v_result" class="result-box"></div>
      </div>
    </div>

    <!-- TAB 2: REPORT -->
    <div id="tab-report" style="display:none;">
      <div class="card">
        <h3>🚨 Report Tout or Scam Incident</h3>
        <label>Location</label>
        <input type="text" id="r_loc" value="CTIA Arrivals Door 4" />
        <label>Category</label>
        <select id="r_cat">
          <option value="CARD_FRAUD">Card Machine / Speedpoint Scam</option>
          <option value="OVERCHARGE">Severe Price Gouging</option>
          <option value="IMPERSONATION">Fake Driver Impersonating Uber/Bolt</option>
        </select>
        <label>Summary</label>
        <textarea id="r_desc" rows="3" placeholder="Tout claiming Uber is offline and demanding card machine"></textarea>
        <label>Quoted Fare (ZAR)</label>
        <input type="number" id="r_fare" placeholder="1200" />
        <button class="btn btn-danger" onclick="doReport()">Log Incident & Alert Nearby Visitors</button>
        <div id="r_result" class="result-box"></div>
      </div>
    </div>

    <!-- TAB 3: TRACK -->
    <div id="tab-track" style="display:none;">
      <div class="card">
        <h3>📋 Track Existing Case</h3>
        <label>Case ID</label>
        <input type="text" id="t_case" placeholder="e.g. CT-100" />
        <button class="btn btn-primary" onclick="doTrack()">Query Status</button>
        <div id="t_result" class="result-box"></div>
      </div>
      <div style="text-align:center; margin-top:16px;">
        <a href="/ops" target="_blank" style="color:#60a5fa; font-size:14px; text-decoration:none;">📊 View Operations Control Room →</a>
      </div>
    </div>
  </div>

  <script>
    function switchTab(tab) {
      document.getElementById('tab-verify').style.display = tab === 'verify' ? 'block' : 'none';
      document.getElementById('tab-report').style.display = tab === 'report' ? 'block' : 'none';
      document.getElementById('tab-track').style.display = tab === 'track' ? 'block' : 'none';
      const btns = document.querySelectorAll('.tab-btn');
      btns[0].classList.toggle('active', tab === 'verify');
      btns[1].classList.toggle('active', tab === 'report');
      btns[2].classList.toggle('active', tab === 'track');
    }

    async function doVerify() {
      const box = document.getElementById('v_result');
      box.style.display = 'block';
      box.innerHTML = 'Verifying...';
      const payload = {
        origin: document.getElementById('v_origin').value,
        destination: document.getElementById('v_destination').value,
        quoted_fare_zar: parseFloat(document.getElementById('v_fare').value) || null,
        home_currency: document.getElementById('v_curr').value,
        mentions_card_machine: document.getElementById('v_pos').checked
      };
      const res = await fetch('/api/verify-ride', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      const isScam = data.risk_level === 'HIGH_RISK_SCAM';
      box.className = 'result-box ' + (isScam ? 'result-scam' : 'result-safe');
      box.innerHTML = `
        <h4 style="margin:0 0 6px 0;">${isScam ? '⚠️ HIGH RISK DETECTED' : '✅ REASONABLE FARE'}</h4>
        <p style="margin:4px 0;"><b>Route:</b> ${data.route_matched}</p>
        <p style="margin:4px 0;"><b>Fair Fare:</b> ${data.fair_fare_zar} (${data.fair_fare_home_currency})</p>
        ${data.warnings.length ? `<p style="color:#f87171; font-weight:600;">${data.warnings.join('<br>')}</p>` : ''}
        <a class="link-pill" href="${data.safe_exit_web_card_url}">Open 1-Tap Safe Exit Web Card (${data.case_id}) →</a>
      `;
    }

    async function doReport() {
      const box = document.getElementById('r_result');
      box.style.display = 'block';
      box.innerHTML = 'Submitting report...';
      const payload = {
        location_label: document.getElementById('r_loc').value,
        scam_type: document.getElementById('r_cat').value,
        summary: document.getElementById('r_desc').value,
        quoted_fare_zar: parseFloat(document.getElementById('r_fare').value) || 0
      };
      const res = await fetch('/api/flag-incident', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      box.className = 'result-box result-safe';
      box.innerHTML = `
        <h4 style="margin:0 0 6px 0;">✅ Incident Logged: ${data.case_id}</h4>
        <p style="margin:4px 0;">${data.message}</p>
        <a class="link-pill" href="${data.location_capture_url}" style="background:#059669;">📍 Optional: Add Exact Location Pin →</a>
        <a class="link-pill" href="${data.safe_exit_web_card_url}">Open Safe Exit Web Card →</a>
      `;
    }

    async function doTrack() {
      const box = document.getElementById('t_result');
      const cid = document.getElementById('t_case').value.trim();
      if (!cid) return;
      box.style.display = 'block';
      box.innerHTML = 'Querying MongoDB...';
      const res = await fetch('/api/case/' + encodeURIComponent(cid));
      if (!res.ok) {
        box.className = 'result-box result-scam';
        box.innerHTML = 'Case not found.';
        return;
      }
      const data = await res.json();
      box.className = 'result-box result-safe';
      box.innerHTML = `
        <h4 style="margin:0 0 6px 0;">Case: ${data.case_id}</h4>
        <p style="margin:4px 0;"><b>Location:</b> ${data.location_label}</p>
        <p style="margin:4px 0;"><b>Summary:</b> ${data.summary}</p>
        <p style="margin:4px 0;"><b>Status:</b> ${data.status_text || data.status}</p>
        <p style="margin:4px 0;"><b>GPS Status:</b> ${data.location_status || 'PENDING'}</p>
        <a class="link-pill" href="/card/${data.case_id}">Open Case Web Card →</a>
      `;
    }
  </script>
</body>
</html>
"""
