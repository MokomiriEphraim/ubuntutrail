import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface ChatHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

interface ActiveCaseSummary {
  id: string;
  category: string;
  location: string;
  stage: string;
  summary: string;
  createdAt: string;
  sapsCasNumber?: string;
}

interface ChatRequestBody {
  message: string;
  language: string;
  image?: {
    data: string;
    mimeType: string;
  };
  user: {
    firstName: string;
    role: string;
    country: string;
    consulateName: string;
    consulatePhone: string;
    consulateLocation: string;
  };
  cases: ActiveCaseSummary[];
  history: ChatHistoryItem[];
}

interface StoredAccount {
  id: string;
  fullName: string;
  firstName: string;
  email: string;
  passwordSalt: string;
  passwordHash: string;
  role: 'Visitor' | 'Hotel partner' | 'CCID officer';
  country: string;
  language: string;
}

interface PublicUser {
  id: string;
  fullName: string;
  firstName: string;
  email: string;
  role: 'Visitor' | 'Hotel partner' | 'CCID officer';
  country: string;
  language: string;
}

interface AuthenticatedRequest extends Request {
  authUser?: PublicUser;
}

const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const ALLOWED_ROLES = new Set(['Visitor', 'Hotel partner', 'CCID officer']);
const ALLOWED_LANGUAGES = new Set([
  'en',
  'de',
  'fr',
  'es',
  'zh',
  'pt',
  'nl',
  'af',
]);

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, salt: string, expectedHex: string): boolean {
  const actual = Buffer.from(hashPassword(password, salt), 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function signSessionToken(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: userId,
      exp: Date.now() + 1000 * 60 * 60 * 12,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): { sub: string } | null {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!decoded?.sub || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) {
      return null;
    }
    return { sub: String(decoded.sub) };
  } catch {
    return null;
  }
}

function toPublicUser(account: StoredAccount): PublicUser {
  return {
    id: account.id,
    fullName: account.fullName,
    firstName: account.firstName,
    email: account.email,
    role: account.role,
    country: account.country,
    language: account.language,
  };
}

// In-memory account store (passwords hashed with scrypt + per-user salt)
const seedSalt = crypto.randomBytes(16).toString('hex');
const accounts = new Map<string, StoredAccount>([
  [
    'demo@saferide.ct',
    {
      id: 'usr-seed-1',
      fullName: 'Alex Morgan',
      firstName: 'Alex',
      email: 'demo@saferide.ct',
      passwordSalt: seedSalt,
      passwordHash: hashPassword('demo123', seedSalt),
      role: 'Visitor',
      country: 'UK',
      language: 'en',
    },
  ],
]);

// Sliding-window rate limiter per IP
const rateBuckets = new Map<string, number[]>();
function checkRateLimit(ip: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const timestamps = (rateBuckets.get(ip) || []).filter((ts) => now - ts < windowMs);
  if (timestamps.length >= limit) {
    rateBuckets.set(ip, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBuckets.set(ip, timestamps);
  return true;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  const verified = verifySessionToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  let matched: StoredAccount | undefined;
  for (const acc of accounts.values()) {
    if (acc.id === verified.sub) {
      matched = acc;
      break;
    }
  }
  if (!matched) {
    res.status(401).json({ error: 'Account session not found. Please sign in again.' });
    return;
  }

  req.authUser = toPublicUser(matched);
  next();
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8mb' }));

  // Baseline security headers compatible with iframe preview
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(self)');
    next();
  });

  // Authentication endpoints
  app.post('/api/auth/signup', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(`auth:${ip}`, 20, 60_000)) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }

    const { fullName, email, password, role, country, language } = req.body ?? {};
    if (typeof fullName !== 'string' || !fullName.trim() || fullName.trim().length > 100) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      return;
    }
    if (!ALLOWED_ROLES.has(role)) {
      res.status(400).json({ error: 'Please select a valid role.' });
      return;
    }
    if (typeof country !== 'string' || !country.trim()) {
      res.status(400).json({ error: 'Please select where you are from.' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (accounts.has(normalizedEmail)) {
      res.status(409).json({
        error: 'An account with this email already exists. Please sign in instead.',
      });
      return;
    }

    const cleanName = fullName.trim();
    const firstName = cleanName.split(/\s+/)[0] || 'Visitor';
    const salt = crypto.randomBytes(16).toString('hex');
    const newAccount: StoredAccount = {
      id: `usr-${crypto.randomUUID()}`,
      fullName: cleanName,
      firstName,
      email: normalizedEmail,
      passwordSalt: salt,
      passwordHash: hashPassword(password, salt),
      role,
      country: country.trim(),
      language: ALLOWED_LANGUAGES.has(language) ? language : 'en',
    };

    accounts.set(normalizedEmail, newAccount);
    const token = signSessionToken(newAccount.id);
    res.status(201).json({
      token,
      user: toPublicUser(newAccount),
    });
  });

  app.post('/api/auth/signin', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(`auth:${ip}`, 25, 60_000)) {
      res.status(429).json({ error: 'Too many sign-in attempts. Please wait a minute.' });
      return;
    }

    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
      res.status(400).json({ error: 'Please enter both your email address and password.' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const account = accounts.get(normalizedEmail);
    if (!account) {
      res.status(401).json({
        error: 'No account found with that email. Switch to Sign up to create one.',
      });
      return;
    }

    if (!verifyPassword(password, account.passwordSalt, account.passwordHash)) {
      res.status(401).json({ error: 'Incorrect password. Please try again.' });
      return;
    }

    const token = signSessionToken(account.id);
    res.json({
      token,
      user: toPublicUser(account),
    });
  });

  app.patch('/api/auth/language', requireAuth, (req: AuthenticatedRequest, res) => {
    const { language } = req.body ?? {};
    if (typeof language !== 'string' || !ALLOWED_LANGUAGES.has(language)) {
      res.status(400).json({ error: 'Unsupported language selection.' });
      return;
    }
    const user = req.authUser!;
    const stored = accounts.get(user.email);
    if (stored) {
      stored.language = language;
      res.json({ user: toPublicUser(stored) });
      return;
    }
    res.json({ user: { ...user, language } });
  });

  // Server-verified officer corroboration endpoint
  app.post('/api/officer/corroborate', requireAuth, (req: AuthenticatedRequest, res) => {
    const { caseId, badgeId, pin } = req.body ?? {};
    const expectedPin = process.env.CCID_DEMO_PIN || '1234';
    if (typeof caseId !== 'string' || !caseId.trim()) {
      res.status(400).json({ error: 'Please select a case reference.' });
      return;
    }
    if (typeof badgeId !== 'string' || !badgeId.trim() || badgeId.trim().length > 24) {
      res.status(400).json({ error: 'Please enter a valid CCID Badge ID.' });
      return;
    }
    if (typeof pin !== 'string' || pin.trim() !== expectedPin) {
      res.status(403).json({ error: 'Incorrect officer PIN. Enter 1234 for demonstration corroboration.' });
      return;
    }

    res.json({
      verified: true,
      badgeId: badgeId.trim().toUpperCase(),
      docketRef: `DCK-${caseId.replace(/[^0-9A-Za-z]/g, '')}-CCID`,
      simulationNotice:
        'Docket prepared (simulated) — no automatic police or CCID dispatch claimed.',
    });
  });

  // Protected Chatbot Endpoint
  app.post('/api/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const ip = req.ip || 'unknown';
      if (!checkRateLimit(`chat:${ip}`, 30, 60_000)) {
        res.status(429).json({ error: 'Too many messages sent. Please wait a moment.' });
        return;
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.',
        });
        return;
      }

      const body = req.body as ChatRequestBody;
      const rawMessage = typeof body?.message === 'string' ? body.message.trim() : '';
      const hasImage = Boolean(body?.image?.data);

      if (!rawMessage && !hasImage) {
        res.status(400).json({ error: 'A message or photo is required.' });
        return;
      }

      if (rawMessage.length > 4000) {
        res.status(400).json({ error: 'Message is too long (maximum 4,000 characters).' });
        return;
      }

      if (hasImage) {
        const mime = body.image?.mimeType || '';
        const base64 = body.image?.data || '';
        if (!ALLOWED_IMAGE_MIMES.has(mime)) {
          res.status(400).json({ error: 'Unsupported image format. Use JPG, PNG, WEBP, or GIF.' });
          return;
        }
        if (base64.length > 7_000_000 || !/^[A-Za-z0-9+/=]+$/.test(base64)) {
          res.status(400).json({ error: 'Invalid or oversized image upload (maximum 5 MB).' });
          return;
        }
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const targetLanguage =
        typeof body.language === 'string' && body.language.length <= 40
          ? body.language
          : 'English';
      const userFirstName = req.authUser?.firstName || 'Visitor';
      const userCountry =
        typeof body.user?.country === 'string' ? body.user.country.slice(0, 60) : 'International';
      const consulateInfo = body.user?.consulateName
        ? `${body.user.consulateName} (${body.user.consulateLocation}, ${body.user.consulatePhone})`
        : 'Nearest home country embassy or consulate in Cape Town';

      const casesContext =
        Array.isArray(body.cases) && body.cases.length > 0
          ? body.cases
              .slice(0, 15)
              .map(
                (c) =>
                  `- ${String(c.id).slice(0, 20)}: [${String(c.stage).slice(0, 30)}] ${String(c.category).slice(0, 40)} at ${String(c.location).slice(0, 80)} — "${String(c.summary).slice(0, 200)}" (Logged: ${String(c.createdAt).slice(0, 30)}${
                    c.sapsCasNumber ? `, SAPS CAS: ${String(c.sapsCasNumber).slice(0, 40)}` : ''
                  })`
              )
              .join('\n')
          : 'No active cases recorded yet.';

      const recentHistory = Array.isArray(body.history)
        ? body.history
            .slice(-8)
            .map(
              (h) =>
                `${h.role === 'user' ? userFirstName : 'UbuntuTrail'}: ${String(h.text || '').slice(0, 1000)}`
            )
            .join('\n')
        : '';

      const systemInstruction = `You are UbuntuTrail, a calm, authoritative Cape Town tourist safety assistant focused specifically on:
1. Robbery, theft, bag/phone snatching, passport theft, accommodation burglary, card-machine fraud, and fake-official impersonation.
2. What happens AFTER an incident is reported (closed-loop case tracking across 4 stages: Logged -> Caution Active -> Officer-Corroborated -> Resolved, SAPS CAS numbers for travel insurance, banking/SIM locks, and consulate/embassy passport replacement).
3. Immediate personal safety guidance ("I feel unsafe"), directing visitors to verified Cape Town patrolled safe points (Cape Town International Airport CTIA Terminal Help Desk, Bree & Strand CCID Patrol Point, Long & Hout St CCID Kiosk, Greenmarket Square CCID Post, V&A Waterfront Security Hub, Sea Point Main Rd Patrol Hub, Table Mountain Lower Cableway Security Desk), polite excuse calls, and South African emergency numbers (112 mobile, 10111 SAPS, 021 480 7700 City Emergency, 0800 222 777 CCID CBD 24h).

CRITICAL HONESTY & SCOPE RULES:
- Respond ENTIRELY in ${targetLanguage}. Every word of "reply" and any drafted "summary" must be in ${targetLanguage}.
- NEVER discuss, estimate, or calculate ride fares or overcharges. We have intentionally removed fare checking to focus on robbery, theft, safety, and post-incident support.
- NEVER claim that police, SAPS, or CCID officers have been dispatched or verified a plate against eNaTIS/government databases. Always say an incident is "logged in UbuntuTrail" or "docket prepared (simulated)" when referring to officer corroboration.
- Address ${userFirstName} warmly and calmly.
- Visitor origin country: ${userCountry}. Home consulate reference: ${consulateInfo}. When passport or ID theft is mentioned, include this specific consulate guidance.
- If the visitor uploads a photo (e.g., a handheld card machine, a Cape Town street/landmark, a lock/burglary photo, or a document), inspect it carefully in ${targetLanguage} for safety risks, POS amount mismatches, nearby safe points, or post-incident evidence—never claim to verify vehicle plates against government/eNaTIS databases.
- Keep replies concise, practical, and clearly structured with short numbered steps or brief paragraphs (no emojis, no fluff).

ACTIVE CASES IN SESSION:
${casesContext}

When the user describes a NEW robbery, theft, snatching, burglary, passport loss, card-machine fraud, or impersonation encounter (not merely asking a general question or asking for an update on an existing CT-xxx ID), set "shouldCreateCase" to true and populate "incidentDraft" accurately.
When the user asks for an update on an existing case ID (e.g. CT-201), set "referencedCaseId" to that ID and give its exact current stage and next steps from ACTIVE CASES IN SESSION.`;

      const userMessageText = rawMessage || 'Please inspect this uploaded photo for Cape Town safety guidance.';
      const prompt = recentHistory
        ? `Recent conversation:\n${recentHistory}\n\nLatest message from ${userFirstName}: ${userMessageText}`
        : `Message from ${userFirstName}: ${userMessageText}`;

      const contentsPayload = hasImage
        ? {
            parts: [
              {
                inlineData: {
                  mimeType: body.image!.mimeType,
                  data: body.image!.data,
                },
              },
              { text: prompt },
            ],
          }
        : prompt;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: contentsPayload,
        config: {
          systemInstruction,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: {
                type: Type.STRING,
                description: `Helpful, calm safety response written entirely in ${targetLanguage}.`,
              },
              detectedIntent: {
                type: Type.STRING,
                description:
                  'One of: report_incident, after_incident_steps, feel_unsafe, case_update, card_or_impersonation, general_safety',
              },
              shouldCreateCase: {
                type: Type.BOOLEAN,
                description:
                  'True only if the user is reporting a concrete new incident (robbery, theft, burglary, passport theft, card fraud, or impersonation).',
              },
              referencedCaseId: {
                type: Type.STRING,
                description: 'Existing case ID such as CT-201 if referenced by the user, otherwise empty string.',
              },
              incidentDraft: {
                type: Type.OBJECT,
                properties: {
                  category: {
                    type: Type.STRING,
                    description:
                      'One of: Robbery, Theft / Snatching, Passport / ID Theft, Burglary, Card / POS Fraud, Fake Official / Impersonation',
                  },
                  location: {
                    type: Type.STRING,
                    description: 'Specific Cape Town area or landmark mentioned, or "Cape Town (location pending)".',
                  },
                  summary: {
                    type: Type.STRING,
                    description: `One concise sentence summarizing the reported incident in ${targetLanguage}.`,
                  },
                  stolenItems: {
                    type: Type.STRING,
                    description: 'Comma-separated items affected (e.g. "Phone, passport") or "None reported".',
                  },
                  urgency: {
                    type: Type.STRING,
                    description: 'One of: Immediate safety risk, Post-incident recovery, Caution advisory',
                  },
                },
              },
            },
            required: ['reply', 'detectedIntent', 'shouldCreateCase'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Received an empty response from the safety assistant.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (err: unknown) {
      const errorMessage =
        err instanceof Error ? err.message : 'Unable to reach the safety assistant right now.';
      console.error('Chat API error:', errorMessage);
      res.status(500).json({ error: errorMessage });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`UbuntuTrail server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start UbuntuTrail server:', err);
  process.exit(1);
});
