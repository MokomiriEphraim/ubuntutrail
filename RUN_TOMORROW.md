# 🚀 SafeRide CT — Tomorrow Morning Cheat Sheet

Follow these exact steps when you wake up.

---

### Step 1: Open 3 Terminals & Run These Commands

#### 💻 Terminal 1: Backend API & MongoDB Bridge (Port 8000)
```bash
cd /home/mpho-shiang/Documents/SafeTrail
source .venv/bin/activate
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

#### 💻 Terminal 2: MCP ChatGPT Adapter (Port 8001)
```bash
cd /home/mpho-shiang/Documents/SafeTrail/saferide-ct-mcp-adapter
source ../.venv/bin/activate
PORT=8001 SAFERIDE_API_BASE_URL="http://127.0.0.1:8000" python3 server.py
```

#### 💻 Terminal 3: Public Ngrok Tunnel
```bash
ngrok http 8001
```
👉 Look at the terminal and copy the new HTTPS URL, for example:
`https://abcd-1234.ngrok-free.app`

---

### Step 2: Update the MCP URL in ChatGPT (Takes 10 seconds)
Because free ngrok generates a new random URL each time it restarts:

1. Open ChatGPT and go to your chat with the **Plugin Creator** (or edit the plugin settings).
2. Type:
   > *"Please update the SafeRide CT MCP server endpoint to: `https://<YOUR-NEW-NGROK-URL>/mcp`"*
3. ChatGPT will sync the new URL.

---

### Step 3: Test Everything!

1. **Test in ChatGPT**:
   Open your SafeRide CT plugin and type:
   > *"A driver at CTIA Airport Arrivals is quoting R1,200 to Sea Point on a card machine."*
   - Watch ChatGPT trigger `verifyRide` and return your `/card/CT-...` link!

2. **Open the 1-Tap Mobile Web App (Zero Install for Tourists)**:
   - On your laptop or phone browser: `http://localhost:8000/`
   - You can test the fare checker, report scams, and track cases directly!

3. **Check the Live Ops Wall Dashboard**:
   - Open: `http://localhost:8000/ops`
   - Watch the active cases, hotspot counts, and prevented overcharge losses live!

---

💡 **Tip for the future**: When you deploy this permanently to a free cloud host like Render, Railway, or Fly.io, you get a fixed URL (like `https://saferide-ct.onrender.com/mcp`) so you will never have to update ngrok again!
