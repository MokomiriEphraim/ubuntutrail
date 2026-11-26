# SafeRide CT

Cape Town E-Hailing Scam Shield, Fair-Fare Benchmark Engine, 1-Tap GPS Safe Exit Card & CCID Escalation System.

## Features Built
1. **Fair-Fare & POS Fraud Verifier** (`POST /api/verify-ride`): Cape Town route table benchmarks, real-time FX conversions (USD/EUR/GBP/ZAR), physical POS machine warning.
2. **Word-of-Mouth Shield** (`POST /api/flag-incident`): Incident reporting that alerts subsequent visitors in active hotspot zones.
3. **1-Tap GPS Safe Exit Web Card** (`GET /card/{case_id}`): Mobile-optimized dark mode UI with built-in Web Speech API audio ("Hotel Shuttle" excuse), Haversine GPS safe haven navigation, and "Show Deterrent Notice to Driver".
4. **CCID Escalation** (`POST /api/case/{case_id}/ccid-escalate`): 4-digit PIN gated officer escalation dispatching to City Traffic & SAPS.
5. **Live Ops Dashboard** (`GET /ops`): Auto-refreshing 3-second live operations wall feed tracking prevented losses and active cases.

## Quickstart

### 1. Run Backend Server
```bash
source .venv/bin/activate
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

### 2. Expose Publicly (for ChatGPT Actions)
```bash
ngrok http 8000
```

### 3. Endpoints & UI
- **Live Ops Dashboard**: `http://localhost:8000/ops`
- **Interactive Swagger Docs / OpenAPI JSON**: `http://localhost:8000/docs` or `http://localhost:8000/openapi.json`
- **Mobile Safe Card Demo**: `http://localhost:8000/card/CT-100`
