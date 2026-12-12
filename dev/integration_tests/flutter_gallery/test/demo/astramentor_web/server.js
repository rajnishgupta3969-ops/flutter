/* ==========================================================================
   AstraMentor AI — Full-Stack Node.js Backend & Persistent JSON Store
   Zero external dependencies — serves static UI + full REST API on port 8080
   ========================================================================== */

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { URL } = require("node:url");

const ASTRA_DATA = require("./data.js");
const ASTRA_AI = require("./ai_engine.js");

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || "127.0.0.1";
const OWNER_UPI_ID = "rajnishgupta3969-1@okaxis";
const OWNER_PAYEE_NAME = "Rajnish Gupta";
const OWNER_PIN = String(process.env.OWNER_PIN || "9900");
const ROOT_DIR = __dirname;
const DB_DIR = path.join(ROOT_DIR, "db");
const USERS_DB_DIR = path.join(DB_DIR, "users");
const DB_PATH = path.join(DB_DIR, "astramentor.json");
const AUTH_DB_PATH = path.join(DB_DIR, "auth.json");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".md": "text/markdown; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8"
};

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function buildDefaultState() {
  const dateStr = todayISO();
  const subjects = clone(ASTRA_DATA.subjects);
  const scheduleSettings = clone(ASTRA_DATA.defaultScheduleSettings);
  const protocols = clone(ASTRA_DATA.routineProtocols);
  const habits = clone(protocols.scholar.habits);
  const selectedSubjectIds = ["cs-ai", "math"];

  const initPlan = ASTRA_AI.generateDayPlan({
    ...scheduleSettings,
    goal: "Master Graph Algorithms & build portfolio notes",
    subjects: subjects.filter((s) => selectedSubjectIds.includes(s.id)),
    habits,
    dateStr
  });

  const chats = {};
  ASTRA_DATA.mentors.forEach((m) => {
    chats[m.id] = [{ sender: "ai", text: m.greeting, ts: Date.now() }];
  });

  const nowIso = new Date().toISOString();
  const trialEndsIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const billing = clone(ASTRA_DATA.defaultBilling);
  billing.trialStartedAt = nowIso;
  billing.trialEndsAt = trialEndsIso;
  billing.nextBillingAt = trialEndsIso;

  const earning = clone(ASTRA_DATA.defaultEarning);
  if (earning.contracts?.[0]) earning.contracts[0].createdAt = nowIso;
  if (earning.transactions?.[0]) earning.transactions[0].ts = nowIso;

  return {
    version: 3,
    updatedAt: nowIso,
    profile: clone(ASTRA_DATA.defaultProfile),
    scheduleSettings,
    subjects,
    selectedSubjectId: subjects[0].id,
    billing,
    earning,
    planner: {
      activeDate: dateStr,
      selectedSubjectIds,
      goalByDate: { [dateStr]: "Master Graph Algorithms & build portfolio notes" },
      plansByDate: { [dateStr]: initPlan }
    },
    routine: {
      activeProtocolId: "scholar",
      protocols,
      habits,
      heatmap: [2, 3, 2, 3, 1, 3, 2],
      timerCustomFocus: 25,
      timerCustomBreak: 10,
      timerSubjectId: subjects[0].id
    },
    mentors: {
      selectedMentorId: "arya",
      list: clone(ASTRA_DATA.mentors),
      chats,
      bookedSessions: []
    },
    fields: {
      list: clone(ASTRA_DATA.fields),
      profilerTraits: { analytical: 75, creative: 60, building: 85, people: 65, theory: 70 },
      profilerTags: ["ai", "design"]
    },
    notes: {
      activePageId: "note_1",
      pages: [
        {
          id: "note_1",
          title: "Weekly Focus & Study Insights",
          subjectId: "",
          content: "Key focus this week:\n- Practice active recall before checking notes\n- Ship 1 small project milestone every 48 hours\n",
          updatedAt: new Date().toISOString()
        }
      ]
    }
  };
}

function ensureDbDir() {
  if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true });
  }
  if (!fs.existsSync(USERS_DB_DIR)) {
    fs.mkdirSync(USERS_DB_DIR, { recursive: true });
  }
}

function getDbPathForUser(userId) {
  if (!userId) return DB_PATH;
  const safeId = String(userId).replace(/[^a-zA-Z0-9_-]/g, "");
  return safeId ? path.join(USERS_DB_DIR, `${safeId}.json`) : DB_PATH;
}

function readAuthDb() {
  ensureDbDir();
  if (!fs.existsSync(AUTH_DB_PATH)) {
    const init = {
      secret: crypto.randomBytes(32).toString("hex"),
      users: {},
      otps: {},
      serverpod: {
        enabled: Boolean(process.env.SERVERPOD_URL),
        url: String(process.env.SERVERPOD_URL || "http://127.0.0.1:8082").replace(/\/+$/, ""),
        apiKey: process.env.SERVERPOD_API_KEY || "",
        lastTestAt: null,
        lastTestOk: false,
        lastTestMsg: "Not tested yet"
      },
      razorpay: {
        keyId: process.env.RAZORPAY_KEY_ID || "",
        keySecret: process.env.RAZORPAY_KEY_SECRET || "",
        webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || "",
        settlementUpi: "rajnishgupta3969-1@okaxis",
        updatedAt: null
      },
      usedUtrs: {},
      trialUsedByUser: {},
      pendingPayments: [],
      dailyRewards: {},
      activationPins: {}
    };
    fs.writeFileSync(AUTH_DB_PATH, JSON.stringify(init, null, 2), "utf8");
    return init;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(AUTH_DB_PATH, "utf8"));
    return {
      secret: parsed.secret || crypto.randomBytes(32).toString("hex"),
      users: parsed.users || {},
      otps: parsed.otps || {},
      serverpod: {
        enabled: false,
        url: "http://127.0.0.1:8082",
        apiKey: "",
        lastTestAt: null,
        lastTestOk: false,
        lastTestMsg: "Not tested yet",
        ...(parsed.serverpod || {})
      },
      razorpay: {
        keyId: process.env.RAZORPAY_KEY_ID || "",
        keySecret: process.env.RAZORPAY_KEY_SECRET || "",
        webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || "",
        settlementUpi: "rajnishgupta3969-1@okaxis",
        updatedAt: null,
        ...(parsed.razorpay || {})
      },
      usedUtrs: parsed.usedUtrs || {},
      trialUsedByUser: parsed.trialUsedByUser || {},
      pendingPayments: Array.isArray(parsed.pendingPayments) ? parsed.pendingPayments : [],
      dailyRewards: parsed.dailyRewards || {},
      activationPins: parsed.activationPins || {}
    };
  } catch {
    return {
      secret: crypto.randomBytes(32).toString("hex"),
      users: {},
      otps: {},
      serverpod: { enabled: false, url: "http://127.0.0.1:8082", apiKey: "", lastTestAt: null, lastTestOk: false, lastTestMsg: "" }
    };
  }
}

function writeAuthDb(authDb) {
  ensureDbDir();
  const tmp = AUTH_DB_PATH + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(authDb, null, 2), "utf8");
  fs.renameSync(tmp, AUTH_DB_PATH);
}

function signToken(userId, secret) {
  const payload = Buffer.from(JSON.stringify({ uid: userId, iat: Date.now() })).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyToken(token, secret) {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return data.uid || null;
  } catch {
    return null;
  }
}

function getRequestUser(req) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return null;
  const authDb = readAuthDb();
  const uid = verifyToken(token, authDb.secret);
  if (!uid || !authDb.users[uid]) return null;
  return authDb.users[uid];
}

function normalizeIdentifier(channel, raw) {
  const s = String(raw || "").trim();
  if (channel === "email") return s.toLowerCase();
  const digits = s.replace(/[^\d+]/g, "");
  if (/^\d{10}$/.test(digits)) return "+91" + digits;
  if (/^91\d{10}$/.test(digits)) return "+" + digits;
  if (/^\+\d{10,15}$/.test(digits)) return digits;
  return "";
}

function writeDbForUser(state, userId = null) {
  ensureDbDir();
  state.updatedAt = new Date().toISOString();
  const targetPath = getDbPathForUser(userId);
  const tmpPath = targetPath + ".tmp";
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), "utf8");
  fs.renameSync(tmpPath, targetPath);
}

function readDbForUser(userId = null, userMeta = null) {
  ensureDbDir();
  const targetPath = getDbPathForUser(userId);
  if (!fs.existsSync(targetPath)) {
    const fresh = buildDefaultState();
    if (userMeta) {
      if (userMeta.name) fresh.profile.name = userMeta.name;
      if (userMeta.phone) fresh.profile.phone = userMeta.phone;
      if (userMeta.email) fresh.profile.email = userMeta.email;
    }
    writeDbForUser(fresh, userId);
    return fresh;
  }
  try {
    const raw = fs.readFileSync(targetPath, "utf8");
    const parsed = JSON.parse(raw);
    const defaults = buildDefaultState();
    const merged = {
      ...defaults,
      ...parsed,
      profile: { ...defaults.profile, ...(parsed.profile || {}) },
      scheduleSettings: { ...defaults.scheduleSettings, ...(parsed.scheduleSettings || {}) },
      planner: { ...defaults.planner, ...(parsed.planner || {}) },
      routine: { ...defaults.routine, ...(parsed.routine || {}) },
      mentors: { ...defaults.mentors, ...(parsed.mentors || {}) },
      fields: { ...defaults.fields, ...(parsed.fields || {}) },
      notes: { ...defaults.notes, ...(parsed.notes || {}) },
      billing: { ...defaults.billing, ...(parsed.billing || {}) },
      earning: { ...defaults.earning, ...(parsed.earning || {}) }
    };
    merged.billing.merchantUpi = {
      upiId: OWNER_UPI_ID,
      payeeName: OWNER_PAYEE_NAME,
      connected: true,
      locked: true,
      updatedAt: merged.billing.merchantUpi?.updatedAt || new Date().toISOString()
    };
    return merged;
  } catch {
    const fresh = buildDefaultState();
    writeDbForUser(fresh, userId);
    return fresh;
  }
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, x-gemini-key, Authorization, x-owner-pin"
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 5 * 1024 * 1024) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      data += chunk;
    });
    req.on("end", () => {
      req.rawBody = data;
      if (!data.trim()) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function serveStatic(req, res, pathname) {
  const rel = pathname === "/" ? "index.html" : decodeURIComponent(pathname).replace(/^\/+/, "");
  const fullPath = path.resolve(ROOT_DIR, rel);
  if (!fullPath.startsWith(ROOT_DIR) || fullPath.startsWith(DB_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  fs.stat(fullPath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404);
      res.end("Not Found");
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    const mime = MIME_TYPES[ext] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": mime, "Cache-Control": "no-cache" });
    fs.createReadStream(fullPath).pipe(res);
  });
}

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;
  const method = req.method.toUpperCase();

  if (method === "OPTIONS") {
    return sendJson(res, 200, { ok: true });
  }

  let body = {};
  if (["POST", "PUT", "PATCH"].includes(method)) {
    try {
      body = await readBody(req);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  const reqUser = getRequestUser(req);
  const activeUid = reqUser?.id || null;
  const readDb = () => readDbForUser(activeUid, reqUser);
  const writeDb = (st) => writeDbForUser(st, activeUid);

  // Health
  if (method === "GET" && pathname === "/api/health") {
    const authDb = readAuthDb();
    return sendJson(res, 200, {
      ok: true,
      serverTime: new Date().toISOString(),
      version: "3.0.0",
      dbPath: getDbPathForUser(activeUid),
      hasServerGeminiKey: Boolean(process.env.GEMINI_API_KEY),
      authenticated: Boolean(reqUser),
      serverpod: {
        enabled: Boolean(authDb.serverpod?.enabled),
        url: authDb.serverpod?.url || "",
        lastTestOk: Boolean(authDb.serverpod?.lastTestOk)
      }
    });
  }

  // Auth: Phone Number OTP, Email OTP, Session & Serverpod Bridge
  if (method === "GET" && pathname === "/api/auth/me") {
    const authDb = readAuthDb();
    return sendJson(res, 200, {
      ok: true,
      authenticated: Boolean(reqUser),
      user: reqUser || null,
      serverpod: authDb.serverpod
    });
  }

  if (method === "GET" && pathname === "/api/auth/serverpod-config") {
    const authDb = readAuthDb();
    return sendJson(res, 200, { ok: true, serverpod: authDb.serverpod });
  }

  if (method === "PUT" && pathname === "/api/auth/serverpod-config") {
    const authDb = readAuthDb();
    authDb.serverpod = {
      ...authDb.serverpod,
      enabled: Boolean(body.enabled),
      url: String(body.url || authDb.serverpod.url || "http://127.0.0.1:8082").trim().replace(/\/+$/, ""),
      apiKey: typeof body.apiKey === "string" ? body.apiKey.trim() : authDb.serverpod.apiKey
    };
    writeAuthDb(authDb);
    return sendJson(res, 200, { ok: true, serverpod: authDb.serverpod });
  }

  async function callServerpodRpc(authDb, endpoint, methodName, params = {}) {
    const sp = authDb?.serverpod;
    if (!sp?.enabled || !sp?.url) return { bridged: false };
    const headers = { "Content-Type": "application/json" };
    if (sp.apiKey) headers["Authorization"] = `Bearer ${sp.apiKey}`;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 3000);
      // Serverpod HTTP RPC dispatches POST /<endpoint> with {"method": "<methodName>", ...params}
      const res = await fetch(`${sp.url}/${endpoint}`, {
        method: "POST",
        headers,
        body: JSON.stringify({ method: methodName, ...params }),
        signal: ctrl.signal
      });
      clearTimeout(t);
      let data = null;
      try { data = await res.json(); } catch {}
      return { bridged: res.ok, status: res.status, data };
    } catch (err) {
      return { bridged: false, error: err.message };
    }
  }

  if (method === "POST" && pathname === "/api/auth/serverpod-test") {
    const authDb = readAuthDb();
    const targetUrl = String(body.url || authDb.serverpod.url || "http://127.0.0.1:8082").trim().replace(/\/+$/, "");
    let testOk = false;
    let msg = "";
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 3000);
      const r = await fetch(targetUrl, { method: "GET", signal: ctrl.signal });
      clearTimeout(t);
      testOk = r.ok || r.status < 500;
      msg = `Serverpod reachable (HTTP ${r.status})`;
    } catch (err) {
      testOk = false;
      msg = `Serverpod not reachable at ${targetUrl} (${err.message || "offline"}). Run serverpod_module/setup_serverpod.ps1 first; Local Node Auth stays active.`;
    }
    authDb.serverpod.url = targetUrl;
    if (typeof body.enabled === "boolean") authDb.serverpod.enabled = body.enabled;
    authDb.serverpod.lastTestAt = new Date().toISOString();
    authDb.serverpod.lastTestOk = testOk;
    authDb.serverpod.lastTestMsg = msg;
    writeAuthDb(authDb);
    return sendJson(res, 200, { ok: true, reachable: testOk, message: msg, serverpod: authDb.serverpod });
  }

  if (method === "POST" && pathname === "/api/auth/request-otp") {
    const channel = body.channel === "email" ? "email" : "phone";
    const norm = normalizeIdentifier(channel, body.identifier);
    if (!norm) {
      return sendJson(res, 400, {
        ok: false,
        error: channel === "email" ? "Enter a valid email address" : "Enter a valid 10-digit phone number (e.g. 9876543210 or +919876543210)"
      });
    }
    if (channel === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(norm)) {
      return sendJson(res, 400, { ok: false, error: "Enter a valid email address" });
    }

    const otp = String(crypto.randomInt(100000, 999999));
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = crypto.createHash("sha256").update(`${salt}:${otp}`).digest("hex");
    const key = `${channel}:${norm}`;

    const authDb = readAuthDb();
    authDb.otps[key] = {
      channel,
      identifier: norm,
      salt,
      hash,
      expiresAt: Date.now() + 5 * 60 * 1000,
      attempts: 0
    };
    writeAuthDb(authDb);

    let deliveryMode = "local-dev-otp";
    const spOtp = await callServerpodRpc(authDb, "astraAuth", "requestOtp", { channel, identifier: norm });
    if (spOtp.bridged) deliveryMode = "serverpod-bridge";

    console.log(`[OTP:${channel.toUpperCase()}] ${norm} => ${otp} (${deliveryMode})`);
    return sendJson(res, 200, {
      ok: true,
      channel,
      identifier: norm,
      expiresInSec: 300,
      deliveryMode,
      devOtp: deliveryMode === "local-dev-otp" ? otp : undefined
    });
  }

  if (method === "POST" && pathname === "/api/auth/verify-otp") {
    const channel = body.channel === "email" ? "email" : "phone";
    const norm = normalizeIdentifier(channel, body.identifier);
    const otpInput = String(body.otp || "").trim();
    if (!norm || !/^\d{6}$/.test(otpInput)) {
      return sendJson(res, 400, { ok: false, error: "Valid identifier and 6-digit OTP required" });
    }

    const authDb = readAuthDb();
    const key = `${channel}:${norm}`;
    const record = authDb.otps[key];
    if (!record) {
      return sendJson(res, 400, { ok: false, error: "No active OTP found. Request a new OTP." });
    }
    if (Date.now() > record.expiresAt) {
      delete authDb.otps[key];
      writeAuthDb(authDb);
      return sendJson(res, 400, { ok: false, error: "OTP expired. Please request a new OTP." });
    }
    record.attempts += 1;
    if (record.attempts > 5) {
      delete authDb.otps[key];
      writeAuthDb(authDb);
      return sendJson(res, 429, { ok: false, error: "Too many failed attempts. Request a new OTP." });
    }
    const candidateHash = crypto.createHash("sha256").update(`${record.salt}:${otpInput}`).digest("hex");
    if (candidateHash !== record.hash) {
      writeAuthDb(authDb);
      return sendJson(res, 401, { ok: false, error: "Incorrect OTP. Please try again." });
    }

    delete authDb.otps[key];

    // If linking to currently signed-in user
    if (body.linkToCurrentUser && reqUser) {
      const cur = authDb.users[reqUser.id];
      if (channel === "phone") cur.phone = norm;
      else cur.email = norm;
      cur.lastLoginAt = new Date().toISOString();
      writeAuthDb(authDb);

      const uState = readDbForUser(cur.id, cur);
      if (channel === "phone") uState.profile.phone = norm;
      else uState.profile.email = norm;
      writeDbForUser(uState, cur.id);

      const token = signToken(cur.id, authDb.secret);
      return sendJson(res, 200, { ok: true, token, user: cur, state: uState, linked: true });
    }

    // Find existing user by phone or email
    let user = Object.values(authDb.users).find((u) => (channel === "phone" ? u.phone === norm : u.email === norm));
    let isNewUser = false;
    if (!user) {
      isNewUser = true;
      const uid = "usr_" + crypto.randomBytes(6).toString("hex");
      user = {
        id: uid,
        phone: channel === "phone" ? norm : "",
        email: channel === "email" ? norm : "",
        name: String(body.name || "").trim() || (channel === "email" ? norm.split("@")[0] : "Scholar"),
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString()
      };
      authDb.users[uid] = user;
    } else {
      if (body.name && String(body.name).trim()) user.name = String(body.name).trim();
      user.lastLoginAt = new Date().toISOString();
    }
    writeAuthDb(authDb);

    const userState = readDbForUser(user.id, user);
    const spVerify = await callServerpodRpc(authDb, "astraAuth", "verifyOtp", {
      channel,
      identifier: norm,
      otp: otpInput,
      userId: 1
    });
    const token = signToken(user.id, authDb.secret);
    return sendJson(res, 200, {
      ok: true,
      token,
      user,
      isNewUser,
      serverpodSynced: Boolean(spVerify.bridged),
      state: userState
    });
  }

  if (method === "POST" && pathname === "/api/auth/logout") {
    return sendJson(res, 200, { ok: true });
  }

  // Full State
  if (method === "GET" && pathname === "/api/state") {
    const state = readDb();
    const today = todayISO();
    if (!state.planner.plansByDate[today]) {
      const subs = state.subjects.filter((s) => state.planner.selectedSubjectIds.includes(s.id));
      state.planner.plansByDate[today] = ASTRA_AI.generateDayPlan({
        ...state.scheduleSettings,
        goal: state.planner.goalByDate[today] || "Deep mastery sprint",
        subjects: subs,
        habits: state.routine.habits,
        dateStr: today
      });
      writeDb(state);
    }
    return sendJson(res, 200, { ok: true, state });
  }

  if (method === "PUT" && pathname === "/api/state") {
    const current = readDb();
    const next = {
      ...current,
      ...body,
      version: 2
    };
    writeDb(next);
    return sendJson(res, 200, { ok: true, state: next });
  }

  if (method === "POST" && pathname === "/api/state/reset") {
    const fresh = buildDefaultState();
    writeDb(fresh);
    return sendJson(res, 200, { ok: true, state: fresh });
  }

  if (method === "GET" && pathname === "/api/backup") {
    const state = readDb();
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="astramentor-backup-${todayISO()}.json"`
    });
    return res.end(JSON.stringify(state, null, 2));
  }

  if (method === "POST" && pathname === "/api/backup/restore") {
    if (!body || !Array.isArray(body.subjects) || !body.scheduleSettings) {
      return sendJson(res, 400, { ok: false, error: "Invalid backup structure" });
    }
    writeDb(body);
    return sendJson(res, 200, { ok: true, state: readDb() });
  }

  const state = readDb();

  // Profile & Theme & XP
  if (method === "PATCH" && pathname === "/api/profile") {
    state.profile = { ...state.profile, ...body };
    if (body.selectedSubjectId) state.selectedSubjectId = body.selectedSubjectId;
    writeDb(state);
    return sendJson(res, 200, { ok: true, profile: state.profile });
  }

  // Schedule Settings
  if (method === "PUT" && pathname === "/api/schedule-settings") {
    state.scheduleSettings = { ...state.scheduleSettings, ...body };
    writeDb(state);
    return sendJson(res, 200, { ok: true, scheduleSettings: state.scheduleSettings });
  }

  // Fixed Commitments CRUD
  if (method === "POST" && pathname === "/api/commitments") {
    const item = {
      id: body.id || "fix_" + Date.now(),
      title: String(body.title || "Busy Block").trim(),
      start: body.start || "09:00",
      end: body.end || "10:00",
      days: Array.isArray(body.days) && body.days.length ? body.days : ["Mon", "Tue", "Wed", "Thu", "Fri"],
      category: body.category || "Class/Work",
      enabled: body.enabled !== false
    };
    state.scheduleSettings.fixedCommitments.push(item);
    writeDb(state);
    return sendJson(res, 201, { ok: true, item, fixedCommitments: state.scheduleSettings.fixedCommitments });
  }

  let match = pathname.match(/^\/api\/commitments\/([^/]+)$/);
  if (match) {
    const id = decodeURIComponent(match[1]);
    const list = state.scheduleSettings.fixedCommitments;
    const idx = list.findIndex((x) => x.id === id);
    if (idx < 0) return sendJson(res, 404, { ok: false, error: "Commitment not found" });
    if (method === "PATCH") {
      list[idx] = { ...list[idx], ...body, id };
      writeDb(state);
      return sendJson(res, 200, { ok: true, item: list[idx], fixedCommitments: list });
    }
    if (method === "DELETE") {
      state.scheduleSettings.fixedCommitments = list.filter((x) => x.id !== id);
      writeDb(state);
      return sendJson(res, 200, { ok: true, fixedCommitments: state.scheduleSettings.fixedCommitments });
    }
  }

  // Subjects CRUD
  if (method === "POST" && pathname === "/api/subjects") {
    const id = body.id || "subj_" + Date.now();
    const subj = {
      id,
      name: String(body.name || "Untitled Subject").trim(),
      icon: body.icon || "📘",
      category: body.category || "STEM",
      difficulty: body.difficulty || "Custom Roadmap",
      overview: body.overview || "",
      weeklyTargetHours: Number(body.weeklyTargetHours) || 6,
      loggedMinutes: Number(body.loggedMinutes) || 0,
      preferredTime: body.preferredTime || "any",
      sessionMins: Number(body.sessionMins) || 60,
      priority: body.priority || "medium",
      color: body.color || "#8b5cf6",
      concepts: Array.isArray(body.concepts) ? body.concepts : ["Core Foundations", "Applied Practice"],
      pitfall: body.pitfall || "Skipping hands-on exercises after reading.",
      resources: Array.isArray(body.resources) ? body.resources : [{ title: "Personal Study Notes", url: "" }],
      roadmap: Array.isArray(body.roadmap) && body.roadmap.length
        ? body.roadmap
        : [
            { id: id + "_1", text: `Map core syllabus for ${body.name || "Subject"}`, done: false, estMins: 60 },
            { id: id + "_2", text: "Complete first foundational module", done: false, estMins: 90 }
          ],
      flashcards: Array.isArray(body.flashcards) ? body.flashcards : []
    };
    state.subjects.unshift(subj);
    state.selectedSubjectId = id;
    writeDb(state);
    return sendJson(res, 201, { ok: true, subject: subj, subjects: state.subjects });
  }

  match = pathname.match(/^\/api\/subjects\/([^/]+)\/log-focus$/);
  if (match && method === "POST") {
    const id = decodeURIComponent(match[1]);
    const subj = state.subjects.find((s) => s.id === id);
    if (!subj) return sendJson(res, 404, { ok: false, error: "Subject not found" });
    const mins = Math.max(1, Number(body.minutes) || 25);
    subj.loggedMinutes = (subj.loggedMinutes || 0) + mins;
    state.profile.focusMinutes = (state.profile.focusMinutes || 0) + mins;
    state.profile.xp = (state.profile.xp || 0) + (Number(body.xp) || 20);
    writeDb(state);
    return sendJson(res, 200, { ok: true, subject: subj, profile: state.profile });
  }

  match = pathname.match(/^\/api\/subjects\/([^/]+)$/);
  if (match) {
    const id = decodeURIComponent(match[1]);
    const idx = state.subjects.findIndex((s) => s.id === id);
    if (idx < 0) return sendJson(res, 404, { ok: false, error: "Subject not found" });
    if (method === "PATCH") {
      state.subjects[idx] = { ...state.subjects[idx], ...body, id };
      writeDb(state);
      return sendJson(res, 200, { ok: true, subject: state.subjects[idx], subjects: state.subjects });
    }
    if (method === "DELETE") {
      state.subjects = state.subjects.filter((s) => s.id !== id);
      state.planner.selectedSubjectIds = state.planner.selectedSubjectIds.filter((x) => x !== id);
      if (state.selectedSubjectId === id) {
        state.selectedSubjectId = state.subjects[0]?.id || "";
      }
      writeDb(state);
      return sendJson(res, 200, { ok: true, subjects: state.subjects, selectedSubjectId: state.selectedSubjectId });
    }
  }

  const hasProAccess = (st) => {
    const b = st?.billing || {};
    if (b.status === "active") {
      if (!b.nextBillingAt) return true;
      return Date.now() < new Date(b.nextBillingAt).getTime();
    }
    if (b.status === "trial") {
      if (!b.trialEndsAt) return true;
      return Date.now() < new Date(b.trialEndsAt).getTime();
    }
    return false;
  };

  const requireProAccess = (st) => {
    if (hasProAccess(st)) return true;
    sendJson(res, 403, {
      ok: false,
      locked: true,
      error: "7-Day Free Trial expired! Pay ₹99/mo & enter your 12-digit Activation PIN to unlock all features."
    });
    return false;
  };

  // Planner Endpoints
  match = pathname.match(/^\/api\/planner\/([^/]+)\/generate$/);
  if (match && method === "POST") {
    if (!requireProAccess(state)) return;
    const dateStr = decodeURIComponent(match[1]);
    if (body.scheduleSettings) {
      state.scheduleSettings = { ...state.scheduleSettings, ...body.scheduleSettings };
    }
    if (Array.isArray(body.selectedSubjectIds)) {
      state.planner.selectedSubjectIds = body.selectedSubjectIds;
    }
    if (typeof body.goal === "string") {
      state.planner.goalByDate[dateStr] = body.goal;
    }
    state.planner.activeDate = dateStr;

    const chosenSubjects = state.subjects.filter((s) => state.planner.selectedSubjectIds.includes(s.id));
    const gen = ASTRA_AI.generateDayPlan({
      ...state.scheduleSettings,
      goal: state.planner.goalByDate[dateStr] || "Deep mastery sprint",
      subjects: chosenSubjects,
      habits: state.routine.habits,
      dateStr,
      fromNow: Boolean(body.fromNow),
      currentTime: body.currentTime || ""
    });

    // Optional live Gemini enhancement for rationale if key provided
    const geminiKey = req.headers["x-gemini-key"] || process.env.GEMINI_API_KEY || "";
    if (geminiKey && body.useGeminiRationale) {
      const liveRationale = await ASTRA_AI.callGemini(
        `Give a concise 2-sentence scheduling rationale for a student studying ${chosenSubjects.map((s) => s.name).join(", ")} between ${state.scheduleSettings.wake} and ${state.scheduleSettings.sleep} with goal "${state.planner.goalByDate[dateStr]}".`,
        "You are an expert study productivity architect.",
        geminiKey
      );
      if (liveRationale) gen.rationale = liveRationale;
    }

    state.planner.plansByDate[dateStr] = gen;
    writeDb(state);
    return sendJson(res, 200, { ok: true, date: dateStr, plan: gen, planner: state.planner });
  }

  match = pathname.match(/^\/api\/planner\/([^/]+)\/shift$/);
  if (match && method === "POST") {
    const dateStr = decodeURIComponent(match[1]);
    const delta = Number(body.minutes) || 15;
    const plan = state.planner.plansByDate[dateStr];
    if (!plan) return sendJson(res, 404, { ok: false, error: "Plan not found for date" });
    plan.blocks = plan.blocks.map((b) => {
      if (b.done || b.type === "fixed") return b;
      const newMin = ASTRA_AI.timeToMinutes(b.time) + delta;
      return { ...b, time: ASTRA_AI.minutesToTime(newMin) };
    });
    plan.blocks.sort((a, b) => a.time.localeCompare(b.time));
    writeDb(state);
    return sendJson(res, 200, { ok: true, plan });
  }

  match = pathname.match(/^\/api\/planner\/([^/]+)\/blocks\/([^/]+)$/);
  if (match) {
    const dateStr = decodeURIComponent(match[1]);
    const blockId = decodeURIComponent(match[2]);
    const plan = state.planner.plansByDate[dateStr];
    if (!plan) return sendJson(res, 404, { ok: false, error: "Plan not found" });
    if (method === "PATCH") {
      const idx = plan.blocks.findIndex((b) => b.id === blockId);
      if (idx < 0) return sendJson(res, 404, { ok: false, error: "Block not found" });
      plan.blocks[idx] = { ...plan.blocks[idx], ...body, id: blockId };
      plan.blocks.sort((a, b) => a.time.localeCompare(b.time));
      writeDb(state);
      return sendJson(res, 200, { ok: true, block: plan.blocks[idx], plan });
    }
    if (method === "DELETE") {
      plan.blocks = plan.blocks.filter((b) => b.id !== blockId);
      writeDb(state);
      return sendJson(res, 200, { ok: true, plan });
    }
  }

  match = pathname.match(/^\/api\/planner\/([^/]+)\/blocks$/);
  if (match && method === "POST") {
    const dateStr = decodeURIComponent(match[1]);
    if (!state.planner.plansByDate[dateStr]) {
      state.planner.plansByDate[dateStr] = { blocks: [], rationale: "Custom schedule" };
    }
    const blk = {
      id: body.id || "blk_" + Date.now(),
      time: body.time || "16:00",
      duration: Math.max(5, Number(body.duration) || 45),
      title: String(body.title || "Custom Focus Block").trim(),
      type: body.type || "deep",
      tag: body.tag || "Custom",
      subjectId: body.subjectId || "",
      source: body.source || "custom",
      done: Boolean(body.done)
    };
    state.planner.plansByDate[dateStr].blocks.push(blk);
    state.planner.plansByDate[dateStr].blocks.sort((a, b) => a.time.localeCompare(b.time));
    writeDb(state);
    return sendJson(res, 201, { ok: true, block: blk, plan: state.planner.plansByDate[dateStr] });
  }

  match = pathname.match(/^\/api\/planner\/([^/]+)$/);
  if (match && method === "PUT") {
    const dateStr = decodeURIComponent(match[1]);
    state.planner.activeDate = dateStr;
    if (body.plan) state.planner.plansByDate[dateStr] = body.plan;
    if (typeof body.goal === "string") state.planner.goalByDate[dateStr] = body.goal;
    if (Array.isArray(body.selectedSubjectIds)) state.planner.selectedSubjectIds = body.selectedSubjectIds;
    writeDb(state);
    return sendJson(res, 200, { ok: true, planner: state.planner });
  }

  // Routine & Protocols
  if (method === "PUT" && pathname === "/api/routine") {
    state.routine = { ...state.routine, ...body };
    writeDb(state);
    return sendJson(res, 200, { ok: true, routine: state.routine });
  }

  if (method === "POST" && pathname === "/api/routine/habits") {
    const habit = {
      id: body.id || "h_" + Date.now(),
      text: String(body.text || "New Daily Habit").trim(),
      time: body.time || "08:00",
      duration: Math.max(5, Number(body.duration) || 20),
      days: Array.isArray(body.days) && body.days.length ? body.days : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
      phase: body.phase || "morning",
      subjectId: body.subjectId || "",
      streak: Number(body.streak) || 1,
      done: Boolean(body.done)
    };
    state.routine.habits.push(habit);
    state.routine.habits.sort((a, b) => (a.time || "00:00").localeCompare(b.time || "00:00"));
    if (state.routine.protocols[state.routine.activeProtocolId]) {
      state.routine.protocols[state.routine.activeProtocolId].habits = clone(state.routine.habits);
    }
    writeDb(state);
    return sendJson(res, 201, { ok: true, habit, routine: state.routine });
  }

  match = pathname.match(/^\/api\/routine\/habits\/([^/]+)$/);
  if (match) {
    const id = decodeURIComponent(match[1]);
    const idx = state.routine.habits.findIndex((h) => h.id === id);
    if (idx < 0) return sendJson(res, 404, { ok: false, error: "Habit not found" });
    if (method === "PATCH") {
      state.routine.habits[idx] = { ...state.routine.habits[idx], ...body, id };
      state.routine.habits.sort((a, b) => (a.time || "00:00").localeCompare(b.time || "00:00"));
      if (state.routine.protocols[state.routine.activeProtocolId]) {
        state.routine.protocols[state.routine.activeProtocolId].habits = clone(state.routine.habits);
      }
      writeDb(state);
      return sendJson(res, 200, { ok: true, habit: state.routine.habits[idx], routine: state.routine });
    }
    if (method === "DELETE") {
      state.routine.habits = state.routine.habits.filter((h) => h.id !== id);
      if (state.routine.protocols[state.routine.activeProtocolId]) {
        state.routine.protocols[state.routine.activeProtocolId].habits = clone(state.routine.habits);
      }
      writeDb(state);
      return sendJson(res, 200, { ok: true, routine: state.routine });
    }
  }

  if (method === "POST" && pathname === "/api/routine/protocols") {
    const id = body.id || "proto_" + Date.now();
    const proto = {
      id,
      name: String(body.name || "Custom Protocol").trim(),
      description: body.description || "User customized routine protocol",
      habits: clone(Array.isArray(body.habits) ? body.habits : state.routine.habits)
    };
    state.routine.protocols[id] = proto;
    state.routine.activeProtocolId = id;
    state.routine.habits = clone(proto.habits);
    writeDb(state);
    return sendJson(res, 201, { ok: true, protocol: proto, routine: state.routine });
  }

  match = pathname.match(/^\/api\/routine\/protocols\/([^/]+)$/);
  if (match && method === "DELETE") {
    const id = decodeURIComponent(match[1]);
    if (["scholar", "athlete", "calm"].includes(id)) {
      return sendJson(res, 400, { ok: false, error: "Cannot delete built-in protocol" });
    }
    delete state.routine.protocols[id];
    if (state.routine.activeProtocolId === id) {
      state.routine.activeProtocolId = "scholar";
      state.routine.habits = clone(state.routine.protocols.scholar.habits);
    }
    writeDb(state);
    return sendJson(res, 200, { ok: true, routine: state.routine });
  }

  // Mentors CRUD & Chat
  if (method === "POST" && pathname === "/api/mentors/sessions") {
    const sess = {
      id: "sess_" + Date.now(),
      mentorId: body.mentorId || state.mentors.selectedMentorId,
      mentor: body.mentor || "Mentor",
      slot: body.slot || "Tomorrow · 17:00",
      note: body.note || ""
    };
    state.mentors.bookedSessions.unshift(sess);
    state.mentors.bookedSessions = state.mentors.bookedSessions.slice(0, 8);
    writeDb(state);
    return sendJson(res, 201, { ok: true, session: sess, bookedSessions: state.mentors.bookedSessions });
  }

  match = pathname.match(/^\/api\/mentors\/sessions\/([^/]+)$/);
  if (match && method === "DELETE") {
    const id = decodeURIComponent(match[1]);
    state.mentors.bookedSessions = state.mentors.bookedSessions.filter((s) => s.id !== id);
    writeDb(state);
    return sendJson(res, 200, { ok: true, bookedSessions: state.mentors.bookedSessions });
  }

  if (method === "POST" && pathname === "/api/mentors") {
    const id = body.id || "mentor_" + Date.now();
    const mentor = {
      id,
      name: String(body.name || "Custom Mentor").trim(),
      role: body.role || "Personal Study Strategist",
      avatar: body.avatar || "🌟",
      style: body.style || "Practical, structured, encouraging",
      specialty: body.specialty || "Custom Domain",
      prompts: Array.isArray(body.prompts) && body.prompts.length ? body.prompts : ["Review my weekly schedule", "Give me a 7-day study sprint"],
      playbook: Array.isArray(body.playbook) && body.playbook.length ? body.playbook : ["Stay consistent daily.", "Focus on active output."],
      greeting: body.greeting || `Hi! I'm ${body.name || "your custom mentor"}. How can we optimize your plan today?`,
      isCustom: true
    };
    state.mentors.list.push(mentor);
    state.mentors.chats[id] = [{ sender: "ai", text: mentor.greeting, ts: Date.now() }];
    state.mentors.selectedMentorId = id;
    writeDb(state);
    return sendJson(res, 201, { ok: true, mentor, mentors: state.mentors });
  }

  match = pathname.match(/^\/api\/mentors\/([^/]+)\/chat$/);
  if (match) {
    const id = decodeURIComponent(match[1]);
    const mentor = state.mentors.list.find((m) => m.id === id);
    if (!mentor) return sendJson(res, 404, { ok: false, error: "Mentor not found" });

    if (method === "DELETE") {
      state.mentors.chats[id] = [{ sender: "ai", text: mentor.greeting, ts: Date.now() }];
      writeDb(state);
      return sendJson(res, 200, { ok: true, chat: state.mentors.chats[id] });
    }

    if (method === "POST") {
      if (!requireProAccess(state)) return;
      const message = String(body.message || "").trim();
      if (!message) return sendJson(res, 400, { ok: false, error: "Message required" });
      if (!state.mentors.chats[id]) state.mentors.chats[id] = [];
      state.mentors.chats[id].push({ sender: "user", text: message, ts: Date.now() });

      const geminiKey = req.headers["x-gemini-key"] || process.env.GEMINI_API_KEY || "";
      const reply = await ASTRA_AI.getMentorReply(mentor, message, state, geminiKey);
      state.mentors.chats[id].push({ sender: "ai", text: reply, ts: Date.now() });
      state.profile.xp = (state.profile.xp || 0) + 15;
      if (!state.profile.unlockedBadges.includes("mentor")) {
        state.profile.unlockedBadges.push("mentor");
      }
      writeDb(state);
      return sendJson(res, 200, { ok: true, reply, chat: state.mentors.chats[id], profile: state.profile });
    }
  }

  match = pathname.match(/^\/api\/mentors\/([^/]+)$/);
  if (match) {
    const id = decodeURIComponent(match[1]);
    const idx = state.mentors.list.findIndex((m) => m.id === id);
    if (idx < 0) return sendJson(res, 404, { ok: false, error: "Mentor not found" });
    if (method === "PATCH") {
      state.mentors.list[idx] = { ...state.mentors.list[idx], ...body, id };
      writeDb(state);
      return sendJson(res, 200, { ok: true, mentor: state.mentors.list[idx], mentors: state.mentors });
    }
    if (method === "DELETE") {
      state.mentors.list = state.mentors.list.filter((m) => m.id !== id);
      delete state.mentors.chats[id];
      if (state.mentors.selectedMentorId === id) {
        state.mentors.selectedMentorId = state.mentors.list[0]?.id || "";
      }
      writeDb(state);
      return sendJson(res, 200, { ok: true, mentors: state.mentors });
    }
  }

  // Career Fields CRUD
  if (method === "PUT" && pathname === "/api/fields/profiler") {
    if (body.profilerTraits) state.fields.profilerTraits = body.profilerTraits;
    if (Array.isArray(body.profilerTags)) state.fields.profilerTags = body.profilerTags;
    writeDb(state);
    return sendJson(res, 200, { ok: true, fields: state.fields });
  }

  if (method === "POST" && pathname === "/api/fields") {
    const id = body.id || "field_" + Date.now();
    const field = {
      id,
      name: String(body.name || "Custom Career Path").trim(),
      icon: body.icon || "🎯",
      tags: Array.isArray(body.tags) ? body.tags : ["ai"],
      traits: body.traits || { analytical: 75, creative: 70, building: 75, people: 70, theory: 65 },
      demand: body.demand || "High Growth",
      salaryBand: body.salaryBand || "Competitive",
      learningCurve: body.learningCurve || "Structured",
      dayInLife: body.dayInLife || "Applying domain expertise to real-world problems.",
      starterSubjects: Array.isArray(body.starterSubjects) ? body.starterSubjects : [state.subjects[0]?.id].filter(Boolean),
      first90Days: body.first90Days || "Complete core roadmap and build one portfolio milestone.",
      isCustom: true
    };
    state.fields.list.push(field);
    writeDb(state);
    return sendJson(res, 201, { ok: true, field, fields: state.fields });
  }

  match = pathname.match(/^\/api\/fields\/([^/]+)$/);
  if (match) {
    const id = decodeURIComponent(match[1]);
    const idx = state.fields.list.findIndex((f) => f.id === id);
    if (idx < 0) return sendJson(res, 404, { ok: false, error: "Field not found" });
    if (method === "PATCH") {
      state.fields.list[idx] = { ...state.fields.list[idx], ...body, id };
      writeDb(state);
      return sendJson(res, 200, { ok: true, field: state.fields.list[idx], fields: state.fields });
    }
    if (method === "DELETE") {
      state.fields.list = state.fields.list.filter((f) => f.id !== id);
      writeDb(state);
      return sendJson(res, 200, { ok: true, fields: state.fields });
    }
  }

  // Notes Pages CRUD
  if (method === "POST" && pathname === "/api/notes") {
    const page = {
      id: body.id || "note_" + Date.now(),
      title: String(body.title || "Untitled Note").trim(),
      subjectId: body.subjectId || "",
      content: body.content || "",
      updatedAt: new Date().toISOString()
    };
    state.notes.pages.unshift(page);
    state.notes.activePageId = page.id;
    writeDb(state);
    return sendJson(res, 201, { ok: true, page, notes: state.notes });
  }

  match = pathname.match(/^\/api\/notes\/([^/]+)$/);
  if (match) {
    const id = decodeURIComponent(match[1]);
    const idx = state.notes.pages.findIndex((p) => p.id === id);
    if (idx < 0) return sendJson(res, 404, { ok: false, error: "Note page not found" });
    if (method === "PATCH") {
      state.notes.pages[idx] = { ...state.notes.pages[idx], ...body, id, updatedAt: new Date().toISOString() };
      if (body.setActive) state.notes.activePageId = id;
      writeDb(state);
      return sendJson(res, 200, { ok: true, page: state.notes.pages[idx], notes: state.notes });
    }
    if (method === "DELETE") {
      state.notes.pages = state.notes.pages.filter((p) => p.id !== id);
      if (state.notes.activePageId === id) {
        state.notes.activePageId = state.notes.pages[0]?.id || "";
      }
      writeDb(state);
      return sendJson(res, 200, { ok: true, notes: state.notes });
    }
  }

  // Billing, Locked Owner Receiving UPI, Razorpay, 7-Day Free Trial & ₹99/mo Subscription
  const isValidUpiId = (id) => /^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9]{2,}$/.test(String(id || "").trim());
  const buildUpiUri = ({ amountINR, note }) => {
    const parts = [
      `pa=${OWNER_UPI_ID}`,
      `pn=${encodeURIComponent(OWNER_PAYEE_NAME)}`,
      `cu=INR`
    ];
    if (Number(amountINR) > 0) parts.push(`am=${Number(amountINR).toFixed(2)}`);
    if (note) parts.push(`tn=${encodeURIComponent(String(note).trim().slice(0, 50))}`);
    return `upi://pay?${parts.join("&")}`;
  };

  // Razorpay Gateway Configuration, Orders, Signature Verify & Webhook
  const getSafeRazorpayConfig = (authDb) => {
    const r = authDb.razorpay || {};
    const keyId = String(r.keyId || process.env.RAZORPAY_KEY_ID || "").trim();
    const keySecret = String(r.keySecret || process.env.RAZORPAY_KEY_SECRET || "").trim();
    const webhookSecret = String(r.webhookSecret || process.env.RAZORPAY_WEBHOOK_SECRET || "").trim();
    return {
      keyId,
      configured: Boolean(keyId && keySecret),
      mode: keyId.startsWith("rzp_live_") ? "live" : keyId ? "test" : "unconfigured",
      settlementUpi: OWNER_UPI_ID,
      payeeName: OWNER_PAYEE_NAME,
      webhookSecretConfigured: Boolean(webhookSecret),
      updatedAt: r.updatedAt || null
    };
  };

  const verifyOwnerPin = (req, b) => {
    const provided = String(req.headers["x-owner-pin"] || b?.pin || "").trim();
    if (!provided || provided.length !== OWNER_PIN.length) return false;
    return crypto.timingSafeEqual(Buffer.from(provided, "utf8"), Buffer.from(OWNER_PIN, "utf8"));
  };

  if (method === "GET" && pathname === "/api/razorpay/config") {
    const authDb = readAuthDb();
    return sendJson(res, 200, { ok: true, razorpay: getSafeRazorpayConfig(authDb) });
  }

  if (method === "PUT" && pathname === "/api/razorpay/config") {
    if (!verifyOwnerPin(req, body)) {
      return sendJson(res, 401, { ok: false, error: "Owner PIN required to configure Razorpay keys" });
    }
    const authDb = readAuthDb();
    const keyId = String(body.keyId || "").trim();
    const keySecret = String(body.keySecret || "").trim();
    const webhookSecret = String(body.webhookSecret || "").trim();

    if (!keyId || !/^rzp_(test|live)_[a-zA-Z0-9]+$/.test(keyId)) {
      return sendJson(res, 400, { ok: false, error: "Invalid Razorpay Key ID (expected rzp_test_... or rzp_live_...)" });
    }
    if (!keySecret && !authDb.razorpay?.keySecret) {
      return sendJson(res, 400, { ok: false, error: "Razorpay Key Secret is required" });
    }

    authDb.razorpay = {
      keyId,
      keySecret: keySecret || authDb.razorpay?.keySecret || "",
      webhookSecret: webhookSecret || authDb.razorpay?.webhookSecret || "",
      settlementUpi: OWNER_UPI_ID,
      updatedAt: new Date().toISOString()
    };
    writeAuthDb(authDb);
    return sendJson(res, 200, { ok: true, razorpay: getSafeRazorpayConfig(authDb) });
  }

  if (method === "DELETE" && pathname === "/api/razorpay/config") {
    if (!verifyOwnerPin(req, body)) {
      return sendJson(res, 401, { ok: false, error: "Owner PIN required" });
    }
    const authDb = readAuthDb();
    authDb.razorpay = {
      keyId: "",
      keySecret: "",
      webhookSecret: "",
      settlementUpi: "rajnishgupta3969-1@okaxis",
      updatedAt: null
    };
    writeAuthDb(authDb);
    return sendJson(res, 200, { ok: true, razorpay: getSafeRazorpayConfig(authDb) });
  }

  if (method === "POST" && pathname === "/api/razorpay/create-order") {
    const authDb = readAuthDb();
    const keyId = String(authDb.razorpay?.keyId || process.env.RAZORPAY_KEY_ID || "").trim();
    const keySecret = String(authDb.razorpay?.keySecret || process.env.RAZORPAY_KEY_SECRET || "").trim();
    const settlementUpi = authDb.razorpay?.settlementUpi || "rajnishgupta3969-1@okaxis";
    const planId = body.planId === "creator249" ? "creator249" : "pro99";
    const planMeta = ASTRA_DATA.subscriptionPlans.find((p) => p.id === planId) || { name: "Astra Pro", priceINR: 99 };

    const state = readDb();
    const useCashback = Boolean(body.applyWalletCashback);
    const walletAvail = useCashback ? Math.min(planMeta.priceINR, Number(state.earning.walletBalanceINR) || 0) : 0;
    const netINR = Math.max(1, planMeta.priceINR - walletAvail);

    if (!keyId || !keySecret) {
      return sendJson(res, 400, {
        ok: false,
        razorpayConfigured: false,
        error: "Razorpay Key ID & Key Secret not configured yet. Add them in Razorpay Setup or pay via Direct UPI QR."
      });
    }

    try {
      const authHeader = "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64");
      const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": authHeader
        },
        body: JSON.stringify({
          amount: Math.round(netINR * 100),
          currency: "INR",
          receipt: `astra_${planId}_${Date.now()}`,
          notes: {
            planId,
            planName: planMeta.name,
            userId: activeUid || "guest",
            settlementUpi
          }
        })
      });
      const order = await rzpRes.json();
      if (!rzpRes.ok) {
        return sendJson(res, rzpRes.status, { ok: false, error: order?.error?.description || "Razorpay order creation failed" });
      }
      return sendJson(res, 200, {
        ok: true,
        keyId,
        order,
        amountINR: netINR,
        cashbackAppliedINR: walletAvail,
        planId,
        planName: planMeta.name,
        settlementUpi,
        prefill: {
          name: reqUser?.name || state.profile.name || "Scholar",
          contact: reqUser?.phone || state.profile.phone || "",
          email: reqUser?.email || state.profile.email || ""
        }
      });
    } catch (err) {
      return sendJson(res, 502, { ok: false, error: `Could not reach Razorpay API: ${err.message}` });
    }
  }

  if (method === "POST" && pathname === "/api/razorpay/verify-payment") {
    const authDb = readAuthDb();
    const keySecret = String(authDb.razorpay?.keySecret || process.env.RAZORPAY_KEY_SECRET || "").trim();
    const orderId = String(body.razorpay_order_id || "").trim();
    const paymentId = String(body.razorpay_payment_id || "").trim();
    const signature = String(body.razorpay_signature || "").trim();

    if (!keySecret || !orderId || !paymentId || !signature) {
      return sendJson(res, 400, { ok: false, error: "Missing Razorpay signature verification fields" });
    }

    const expectedSig = crypto.createHmac("sha256", keySecret).update(`${orderId}|${paymentId}`).digest("hex");
    const sigBuf = Buffer.from(signature, "utf8");
    const expBuf = Buffer.from(expectedSig, "utf8");
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return sendJson(res, 400, { ok: false, error: "Invalid Razorpay payment signature" });
    }

    const state = readDb();
    const planId = body.planId === "creator249" ? "creator249" : "pro99";
    const planMeta = ASTRA_DATA.subscriptionPlans.find((p) => p.id === planId) || { name: "Astra Pro", priceINR: 99 };
    const useCashback = Boolean(body.applyWalletCashback);
    const walletAvail = useCashback ? Math.min(planMeta.priceINR, Number(state.earning.walletBalanceINR) || 0) : 0;
    const netPaid = Math.max(0, planMeta.priceINR - walletAvail);
    const settlementUpi = authDb.razorpay?.settlementUpi || state.billing.merchantUpi?.upiId || "rajnishgupta3969-1@okaxis";

    if (walletAvail > 0) {
      state.earning.walletBalanceINR = Math.max(0, (state.earning.walletBalanceINR || 0) - walletAvail);
      state.earning.transactions.unshift({
        id: "tx_" + Date.now(),
        label: `Applied ₹${walletAvail} Study Cashback to ${planMeta.name}`,
        amountINR: -walletAvail,
        type: "debit",
        ts: new Date().toISOString()
      });
    }

    const invoice = {
      id: "RZP-" + paymentId.slice(-8).toUpperCase(),
      planId,
      planName: planMeta.name,
      grossINR: planMeta.priceINR,
      cashbackUsedINR: walletAvail,
      paidINR: netPaid,
      receiverUpi: settlementUpi,
      utr: paymentId,
      orderId,
      method: "Razorpay Verified UPI",
      date: new Date().toISOString()
    };

    state.billing.receivedPayments = [
      {
        id: "pay_" + Date.now(),
        amountINR: netPaid,
        payerName: reqUser?.name || state.profile.name || "Subscriber",
        payerUpi: "Razorpay UPI",
        receiverUpi: settlementUpi,
        utr: paymentId,
        purpose: `${planMeta.name} (Razorpay Verified)`,
        status: "verified",
        ts: new Date().toISOString()
      },
      ...(state.billing.receivedPayments || [])
    ].slice(0, 30);

    state.billing = {
      ...state.billing,
      planId,
      status: "active",
      nextBillingAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      invoices: [invoice, ...(state.billing.invoices || [])].slice(0, 20)
    };
    writeDb(state);
    return sendJson(res, 200, { ok: true, verified: true, billing: state.billing, earning: state.earning, invoice });
  }

  if (method === "POST" && pathname === "/api/razorpay/create-payment-link") {
    if (!verifyOwnerPin(req, body)) {
      return sendJson(res, 401, { ok: false, error: "Owner PIN required to generate Razorpay link" });
    }
    const authDb = readAuthDb();
    const keyId = String(authDb.razorpay?.keyId || process.env.RAZORPAY_KEY_ID || "").trim();
    const keySecret = String(authDb.razorpay?.keySecret || process.env.RAZORPAY_KEY_SECRET || "").trim();
    if (!keyId || !keySecret) {
      return sendJson(res, 400, { ok: false, error: "Razorpay Key ID & Secret required to create Razorpay Payment Link" });
    }
    const amountINR = Math.max(1, Number(body.amountINR) || 99);
    const description = String(body.description || "AstraMentor Pro ₹99/month").trim();
    try {
      const authHeader = "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64");
      const rzpRes = await fetch("https://api.razorpay.com/v1/payment_links", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": authHeader },
        body: JSON.stringify({
          amount: Math.round(amountINR * 100),
          currency: "INR",
          description,
          upi_link: true,
          notes: { settlement_upi: authDb.razorpay?.settlementUpi || "rajnishgupta3969-1@okaxis" }
        })
      });
      const linkObj = await rzpRes.json();
      if (!rzpRes.ok) {
        return sendJson(res, rzpRes.status, { ok: false, error: linkObj?.error?.description || "Payment link creation failed" });
      }
      return sendJson(res, 200, { ok: true, shortUrl: linkObj.short_url, link: linkObj });
    } catch (err) {
      return sendJson(res, 502, { ok: false, error: err.message });
    }
  }

  if (method === "POST" && pathname === "/api/razorpay/webhook") {
    const authDb = readAuthDb();
    const whSecret = String(authDb.razorpay?.webhookSecret || process.env.RAZORPAY_WEBHOOK_SECRET || "").trim();
    const sig = String(req.headers["x-razorpay-signature"] || "").trim();
    if (!whSecret || !sig) {
      return sendJson(res, 400, { ok: false, error: "Webhook secret or signature missing" });
    }
    const expected = crypto.createHmac("sha256", whSecret).update(req.rawBody || "").digest("hex");
    const sigBuf = Buffer.from(sig, "utf8");
    const expBuf = Buffer.from(expected, "utf8");
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return sendJson(res, 401, { ok: false, error: "Invalid webhook signature" });
    }
    return sendJson(res, 200, { ok: true, event: body.event || "received" });
  }

  if ((method === "PUT" || method === "DELETE") && pathname === "/api/billing/merchant-upi") {
    return sendJson(res, 403, { ok: false, error: `Receiving UPI is permanently locked to ${OWNER_UPI_ID}` });
  }

  if (method === "POST" && pathname === "/api/billing/upi-intent") {
    const amountINR = Math.max(1, Number(body.amountINR) || 99);
    const note = String(body.note || "AstraMentor Pro").trim();
    return sendJson(res, 200, {
      ok: true,
      upiId: OWNER_UPI_ID,
      payeeName: OWNER_PAYEE_NAME,
      amountINR,
      upiUri: buildUpiUri({ amountINR, note })
    });
  }

  if (method === "POST" && pathname === "/api/billing/record-payment") {
    if (!verifyOwnerPin(req, body)) {
      return sendJson(res, 401, { ok: false, error: "Owner PIN required to log manual payments" });
    }
    const amountINR = Math.max(1, Number(body.amountINR) || 99);
    const utr = String(body.utr || "").trim();
    if (!/^[a-zA-Z0-9]{8,24}$/.test(utr)) {
      return sendJson(res, 400, { ok: false, error: "Valid 8-24 character UTR / UPI Reference Number required" });
    }
    const entry = {
      id: "pay_" + Date.now(),
      amountINR,
      payerName: String(body.payerName || reqUser?.name || "Customer").trim(),
      payerUpi: String(body.payerUpi || "").trim(),
      receiverUpi: OWNER_UPI_ID,
      utr,
      purpose: String(body.purpose || "Direct UPI Payment").trim(),
      status: "approved",
      ts: new Date().toISOString()
    };
    state.billing.receivedPayments = [entry, ...(state.billing.receivedPayments || [])].slice(0, 30);
    writeDb(state);
    return sendJson(res, 201, { ok: true, payment: entry, billing: state.billing });
  }

  if (method === "POST" && pathname === "/api/billing/start-trial") {
    const authDb = readAuthDb();
    const trialKey = activeUid || "guest";
    if (authDb.trialUsedByUser[trialKey]) {
      return sendJson(res, 400, {
        ok: false,
        error: "1-Week Free Trial already used on this account. Please upgrade to ₹99/mo Pro."
      });
    }
    authDb.trialUsedByUser[trialKey] = true;
    writeAuthDb(authDb);

    const now = Date.now();
    const ends = now + 7 * 24 * 60 * 60 * 1000;
    state.billing = {
      ...state.billing,
      planId: "trial",
      status: "trial",
      trialStartedAt: new Date(now).toISOString(),
      trialEndsAt: new Date(ends).toISOString(),
      nextBillingAt: new Date(ends).toISOString()
    };
    writeDb(state);
    await callServerpodRpc(authDb, "astraSubscription", "startFreeTrial", { userId: 1 });
    return sendJson(res, 200, { ok: true, billing: state.billing });
  }

  if (method === "POST" && pathname === "/api/billing/subscribe") {
    const planId = body.planId === "creator249" ? "creator249" : "pro99";
    const planMeta = ASTRA_DATA.subscriptionPlans.find((p) => p.id === planId) || { name: "Astra Pro", priceINR: 99 };
    const useCashback = Boolean(body.applyWalletCashback);
    const walletAvail = useCashback ? Math.min(planMeta.priceINR, Number(state.earning.walletBalanceINR) || 0) : 0;
    const netPaid = Math.max(0, planMeta.priceINR - walletAvail);
    const utr = String(body.utr || "").trim();
    const utrUpper = utr.toUpperCase();

    if (netPaid > 0 && !/^[a-zA-Z0-9]{8,24}$/.test(utr)) {
      return sendJson(res, 400, {
        ok: false,
        error: `Please pay ₹${netPaid} to ${OWNER_UPI_ID} and enter your valid UTR / Transaction Reference Number (8-24 chars).`
      });
    }

    const authDb = readAuthDb();
    if (netPaid > 0 && authDb.usedUtrs[utrUpper]) {
      return sendJson(res, 409, {
        ok: false,
        error: "This UTR / Reference Number has already been submitted. Duplicate UTRs are blocked."
      });
    }

    if (walletAvail > 0) {
      state.earning.walletBalanceINR = Math.max(0, (state.earning.walletBalanceINR || 0) - walletAvail);
      state.earning.transactions.unshift({
        id: "tx_" + Date.now(),
        label: `Applied ₹${walletAvail} Study Cashback to ${planMeta.name}`,
        amountINR: -walletAvail,
        type: "debit",
        ts: new Date().toISOString()
      });
    }

    const nextCycle = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const invoice = {
      id: "INV-" + Math.random().toString(36).slice(2, 8).toUpperCase(),
      planId,
      planName: planMeta.name,
      grossINR: planMeta.priceINR,
      cashbackUsedINR: walletAvail,
      paidINR: netPaid,
      receiverUpi: OWNER_UPI_ID,
      utr: netPaid === 0 ? "CASHBACK_100PCT" : utr,
      method: netPaid === 0 ? "100% Study Cashback" : "Direct UPI QR (UTR Verification)",
      status: netPaid === 0 ? "verified" : "pending_verification",
      date: new Date().toISOString()
    };

    if (netPaid > 0) {
      const payId = "pay_" + Date.now();
      authDb.usedUtrs[utrUpper] = {
        userId: activeUid || "guest",
        amountINR: netPaid,
        status: "pending",
        ts: new Date().toISOString()
      };
      authDb.pendingPayments.unshift({
        id: payId,
        invoiceId: invoice.id,
        userId: activeUid || null,
        userName: reqUser?.name || state.profile.name || "Guest User",
        phone: reqUser?.phone || "",
        email: reqUser?.email || "",
        planId,
        planName: planMeta.name,
        amountINR: netPaid,
        utr,
        payerUpi: body.upiId || "",
        receiverUpi: OWNER_UPI_ID,
        status: "pending",
        ts: new Date().toISOString()
      });
      authDb.pendingPayments = authDb.pendingPayments.slice(0, 100);
      writeAuthDb(authDb);

      state.billing.receivedPayments = [
        {
          id: payId,
          amountINR: netPaid,
          payerName: reqUser?.name || state.profile.name || "Subscriber",
          payerUpi: body.upiId || "",
          receiverUpi: OWNER_UPI_ID,
          utr,
          purpose: `${planMeta.name} (Pending Owner Verify)`,
          status: "pending_verification",
          ts: new Date().toISOString()
        },
        ...(state.billing.receivedPayments || [])
      ].slice(0, 30);
    }

    state.billing = {
      ...state.billing,
      planId,
      status: netPaid === 0 ? "active" : "pending_verification",
      upiId: body.upiId || state.billing.upiId || "",
      nextBillingAt: netPaid === 0 ? nextCycle : state.billing.nextBillingAt,
      invoices: [invoice, ...(state.billing.invoices || [])].slice(0, 20)
    };
    writeDb(state);
    return sendJson(res, 200, {
      ok: true,
      pendingVerification: netPaid > 0,
      billing: state.billing,
      earning: state.earning,
      invoice
    });
  }

  // Owner Admin Endpoints (Protected by OWNER_PIN)
  if (method === "POST" && pathname === "/api/owner/login") {
    if (!verifyOwnerPin(req, body)) {
      return sendJson(res, 401, { ok: false, error: "Invalid Owner PIN" });
    }
    const authDb = readAuthDb();
    return sendJson(res, 200, {
      ok: true,
      razorpay: getSafeRazorpayConfig(authDb),
      pendingPayments: authDb.pendingPayments || [],
      totalUsers: Object.keys(authDb.users || {}).length
    });
  }

  if (method === "GET" && pathname === "/api/owner/pending-payments") {
    if (!verifyOwnerPin(req, body)) {
      return sendJson(res, 401, { ok: false, error: "Owner PIN required" });
    }
    const authDb = readAuthDb();
    return sendJson(res, 200, { ok: true, pendingPayments: authDb.pendingPayments || [] });
  }

  match = pathname.match(/^\/api\/owner\/payments\/([^/]+)\/(approve|reject)$/);
  if (match && method === "POST") {
    if (!verifyOwnerPin(req, body)) {
      return sendJson(res, 401, { ok: false, error: "Owner PIN required" });
    }
    const payId = decodeURIComponent(match[1]);
    const action = match[2];
    const authDb = readAuthDb();
    const pIdx = (authDb.pendingPayments || []).findIndex((x) => x.id === payId);
    if (pIdx < 0) return sendJson(res, 404, { ok: false, error: "Payment record not found" });

    const rec = authDb.pendingPayments[pIdx];
    rec.status = action === "approve" ? "approved" : "rejected";
    rec.reviewedAt = new Date().toISOString();
    if (authDb.usedUtrs[rec.utr.toUpperCase()]) {
      authDb.usedUtrs[rec.utr.toUpperCase()].status = rec.status;
    }
    writeAuthDb(authDb);

    // Update target user's DB
    const targetState = readDbForUser(rec.userId, null);
    if (action === "approve") {
      targetState.billing.planId = rec.planId;
      targetState.billing.status = "active";
      targetState.billing.nextBillingAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    } else if (targetState.billing.status === "pending_verification") {
      targetState.billing.status = "trial";
    }
    targetState.billing.receivedPayments = (targetState.billing.receivedPayments || []).map((x) =>
      x.id === payId ? { ...x, status: rec.status, purpose: `${rec.planName} (${rec.status.toUpperCase()})` } : x
    );
    targetState.billing.invoices = (targetState.billing.invoices || []).map((inv) =>
      inv.id === rec.invoiceId ? { ...inv, status: rec.status } : inv
    );
    writeDbForUser(targetState, rec.userId);

    return sendJson(res, 200, { ok: true, payment: rec, pendingPayments: authDb.pendingPayments });
  }

  // 12-Digit One-Time Activation PIN (Owner generates -> Customer enters once in one place)
  const hashPin12 = (pin) => crypto.createHash("sha256").update(`ASTRA_PIN12:${pin}`).digest("hex");

  if (method === "POST" && pathname === "/api/owner/generate-pin") {
    if (!verifyOwnerPin(req, body)) {
      return sendJson(res, 401, { ok: false, error: "Owner PIN required" });
    }
    const planId = body.planId === "creator249" ? "creator249" : "pro99";
    const days = Math.max(1, Math.min(365, Number(body.days) || 30));
    const p1 = String(crypto.randomInt(100000, 999999));
    const p2 = String(crypto.randomInt(100000, 999999));
    const rawPin = p1 + p2; // 12 digits
    const masked = `${rawPin.slice(0, 4)}-****-${rawPin.slice(8)}`;
    const pinHash = hashPin12(rawPin);

    const authDb = readAuthDb();
    authDb.activationPins[pinHash] = {
      id: "pin_" + Date.now(),
      masked,
      planId,
      days,
      note: String(body.note || "").trim().slice(0, 60),
      createdAt: new Date().toISOString(),
      used: false,
      usedByUserId: null,
      usedAt: null
    };
    writeAuthDb(authDb);
    return sendJson(res, 201, {
      ok: true,
      pin: rawPin,
      formattedPin: `${rawPin.slice(0, 4)}-${rawPin.slice(4, 8)}-${rawPin.slice(8)}`,
      record: authDb.activationPins[pinHash]
    });
  }

  if (method === "GET" && pathname === "/api/owner/pins") {
    if (!verifyOwnerPin(req, body)) {
      return sendJson(res, 401, { ok: false, error: "Owner PIN required" });
    }
    const authDb = readAuthDb();
    const pins = Object.values(authDb.activationPins || {}).sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    return sendJson(res, 200, { ok: true, pins });
  }

  if (method === "POST" && pathname === "/api/owner/expire-trial") {
    if (!verifyOwnerPin(req, body)) {
      return sendJson(res, 401, { ok: false, error: "Owner PIN required" });
    }
    state.billing.status = "trial";
    state.billing.planId = "trial";
    state.billing.trialEndsAt = new Date(Date.now() - 60 * 1000).toISOString();
    state.billing.nextBillingAt = state.billing.trialEndsAt;
    writeDb(state);
    await callServerpodRpc(authDb, "astraSubscription", "startFreeTrial", { userId: 1 });
    return sendJson(res, 200, { ok: true, billing: state.billing });
  }

  if (method === "POST" && pathname === "/api/billing/redeem-pin") {
    const cleanPin = String(body.pin || "").replace(/[\s-]/g, "").trim();
    if (!/^\d{12}$/.test(cleanPin)) {
      return sendJson(res, 400, { ok: false, error: "Enter an exact 12-digit Activation PIN (digits only)." });
    }
    const authDb = readAuthDb();
    const pinHash = hashPin12(cleanPin);
    const rec = authDb.activationPins?.[pinHash];
    if (!rec) {
      return sendJson(res, 404, { ok: false, error: "Invalid 12-digit Activation PIN. Check with Rajnish Gupta after payment." });
    }
    if (rec.used) {
      return sendJson(res, 409, { ok: false, error: "This 12-digit PIN has already been used (one-time use only)." });
    }

    // Burn PIN permanently (one-time use)
    rec.used = true;
    rec.usedByUserId = activeUid || "guest";
    rec.usedAt = new Date().toISOString();
    writeAuthDb(authDb);

    const planMeta = ASTRA_DATA.subscriptionPlans.find((p) => p.id === rec.planId) || { name: "Astra Pro", priceINR: 99 };
    const nextCycle = new Date(Date.now() + (rec.days || 30) * 24 * 60 * 60 * 1000).toISOString();
    const invoice = {
      id: "PIN-" + Math.random().toString(36).slice(2, 8).toUpperCase(),
      planId: rec.planId,
      planName: planMeta.name,
      grossINR: planMeta.priceINR,
      cashbackUsedINR: 0,
      paidINR: planMeta.priceINR,
      receiverUpi: OWNER_UPI_ID,
      utr: `12D-PIN-${rec.masked}`,
      method: "One-Time 12-Digit Activation PIN",
      status: "verified",
      date: new Date().toISOString()
    };

    state.billing = {
      ...state.billing,
      planId: rec.planId,
      status: "active",
      activatedWithPin: rec.masked,
      nextBillingAt: nextCycle,
      invoices: [invoice, ...(state.billing.invoices || [])].slice(0, 20)
    };
    state.billing.receivedPayments = [
      {
        id: "pay_" + Date.now(),
        amountINR: planMeta.priceINR,
        payerName: reqUser?.name || state.profile.name || "Subscriber",
        payerUpi: state.billing.upiId || "UPI",
        receiverUpi: OWNER_UPI_ID,
        utr: `PIN ${rec.masked}`,
        purpose: `${planMeta.name} (12-Digit PIN Unlocked)`,
        status: "verified",
        ts: new Date().toISOString()
      },
      ...(state.billing.receivedPayments || [])
    ].slice(0, 30);
    writeDb(state);
    const spPin = await callServerpodRpc(authDb, "astraSubscription", "redeemActivationPin", {
      userId: 1,
      pin: cleanPin
    });

    return sendJson(res, 200, {
      ok: true,
      unlocked: true,
      serverpodSynced: Boolean(spPin.bridged),
      billing: state.billing,
      invoice
    });
  }

  if (method === "POST" && pathname === "/api/billing/cancel") {
    state.billing.status = "cancelled";
    writeDb(state);
    await callServerpodRpc(authDb, "astraSubscription", "startFreeTrial", { userId: 1 });
    return sendJson(res, 200, { ok: true, billing: state.billing });
  }

  // Earning Wallet, Cashback, Bounties, Marketplace Packs & Contracts
  if (method === "POST" && pathname === "/api/earning/reward") {
    const reqAmt = Math.min(10, Math.max(0, Number(body.amountINR) || 0));
    const coins = Math.min(50, Math.max(0, Number(body.coins) || 0));
    const authDb = readAuthDb();
    const dKey = `${activeUid || "guest"}_${todayISO()}`;
    const usedToday = Number(authDb.dailyRewards[dKey]) || 0;
    const allowedAmt = Math.max(0, Math.min(reqAmt, 25 - usedToday));
    if (allowedAmt > 0) {
      authDb.dailyRewards[dKey] = usedToday + allowedAmt;
      writeAuthDb(authDb);
    }
    const label = String(body.label || "Focus Consistency Reward");
    state.earning.walletBalanceINR = (state.earning.walletBalanceINR || 0) + allowedAmt;
    state.earning.totalEarnedINR = (state.earning.totalEarnedINR || 0) + allowedAmt;
    state.earning.cashbackTowardProINR = Math.min(99, (state.earning.cashbackTowardProINR || 0) + allowedAmt);
    state.earning.astraCoins = (state.earning.astraCoins || 0) + coins;
    if (allowedAmt > 0 || coins > 0) {
      state.earning.transactions.unshift({
        id: "tx_" + Date.now(),
        label,
        amountINR: allowedAmt,
        coins,
        type: "credit",
        ts: new Date().toISOString()
      });
      state.earning.transactions = state.earning.transactions.slice(0, 30);
    }
    writeDb(state);
    return sendJson(res, 200, { ok: true, earning: state.earning });
  }

  if (method === "POST" && pathname === "/api/earning/bounties") {
    const b = {
      id: "bnt_" + Date.now(),
      title: String(body.title || "Custom Micro-Bounty").trim(),
      subjectId: body.subjectId || state.subjects[0]?.id || "",
      estPayINR: Math.max(100, Number(body.estPayINR) || 1500),
      rewardBonusINR: Math.max(5, Number(body.rewardBonusINR) || 20),
      difficulty: body.difficulty || "Custom",
      timeNeeded: body.timeNeeded || "3 hrs",
      deliverable: body.deliverable || "Working artifact + case note",
      claimed: false,
      completed: false
    };
    state.earning.bounties.unshift(b);
    writeDb(state);
    return sendJson(res, 201, { ok: true, bounty: b, earning: state.earning });
  }

  match = pathname.match(/^\/api\/earning\/bounties\/([^/]+)\/claim$/);
  if (match && method === "POST") {
    const id = decodeURIComponent(match[1]);
    const b = state.earning.bounties.find((x) => x.id === id);
    if (!b) return sendJson(res, 404, { ok: false, error: "Bounty not found" });
    b.claimed = true;
    if (!state.profile.unlockedBadges.includes("earner")) state.profile.unlockedBadges.push("earner");
    writeDb(state);
    return sendJson(res, 200, { ok: true, bounty: b, earning: state.earning, profile: state.profile });
  }

  match = pathname.match(/^\/api\/earning\/bounties\/([^/]+)\/complete$/);
  if (match && method === "POST") {
    const id = decodeURIComponent(match[1]);
    const b = state.earning.bounties.find((x) => x.id === id);
    if (!b) return sendJson(res, 404, { ok: false, error: "Bounty not found" });
    if (!b.completed) {
      b.claimed = true;
      b.completed = true;
      const bonus = Number(b.rewardBonusINR) || 25;
      state.earning.walletBalanceINR = (state.earning.walletBalanceINR || 0) + bonus;
      state.earning.totalEarnedINR = (state.earning.totalEarnedINR || 0) + bonus;
      state.earning.astraCoins = (state.earning.astraCoins || 0) + 100;
      state.profile.xp = (state.profile.xp || 0) + 60;
      if (!state.profile.unlockedBadges.includes("earner")) state.profile.unlockedBadges.push("earner");
      state.earning.transactions.unshift({
        id: "tx_" + Date.now(),
        label: `Bounty Completed: ${b.title.slice(0, 36)}`,
        amountINR: bonus,
        coins: 100,
        type: "credit",
        ts: new Date().toISOString()
      });
    }
    writeDb(state);
    return sendJson(res, 200, { ok: true, bounty: b, earning: state.earning, profile: state.profile });
  }

  if (method === "POST" && pathname === "/api/earning/packs") {
    const pack = {
      id: "pack_" + Date.now(),
      title: String(body.title || "Custom Study & Routine Pack").trim(),
      author: state.profile.name || "Creator",
      priceINR: Math.max(49, Number(body.priceINR) || 99),
      sales: 0,
      earningsINR: 0,
      type: body.type || "Routine + Subject Blueprint",
      isMine: true
    };
    state.earning.marketplacePacks.unshift(pack);
    if (!state.profile.unlockedBadges.includes("earner")) state.profile.unlockedBadges.push("earner");
    writeDb(state);
    return sendJson(res, 201, { ok: true, pack, earning: state.earning, profile: state.profile });
  }

  match = pathname.match(/^\/api\/earning\/packs\/([^/]+)\/simulate-sale$/);
  if (match && method === "POST") {
    if (!verifyOwnerPin(req, body)) {
      return sendJson(res, 401, { ok: false, error: "Owner PIN required" });
    }
    const id = decodeURIComponent(match[1]);
    const pack = state.earning.marketplacePacks.find((p) => p.id === id);
    if (!pack) return sendJson(res, 404, { ok: false, error: "Pack not found" });
    const creatorShare = Math.round(pack.priceINR * 0.8);
    pack.sales += 1;
    pack.earningsINR += creatorShare;
    state.earning.walletBalanceINR = (state.earning.walletBalanceINR || 0) + creatorShare;
    state.earning.totalEarnedINR = (state.earning.totalEarnedINR || 0) + creatorShare;
    state.earning.transactions.unshift({
      id: "tx_" + Date.now(),
      label: `Creator Royalty (80%): ${pack.title.slice(0, 30)}`,
      amountINR: creatorShare,
      type: "credit",
      ts: new Date().toISOString()
    });
    writeDb(state);
    return sendJson(res, 200, { ok: true, pack, earning: state.earning });
  }

  if (method === "POST" && pathname === "/api/earning/contracts") {
    const c = {
      id: "cnt_" + Date.now(),
      title: String(body.title || "Finish 2 Deep Blocks Today").trim(),
      rewardINR: Math.max(5, Number(body.rewardINR) || 20),
      penaltyCoins: Math.max(10, Number(body.penaltyCoins) || 30),
      status: "active",
      createdAt: new Date().toISOString()
    };
    state.earning.contracts.unshift(c);
    writeDb(state);
    return sendJson(res, 201, { ok: true, contract: c, earning: state.earning });
  }

  match = pathname.match(/^\/api\/earning\/contracts\/([^/]+)\/resolve$/);
  if (match && method === "POST") {
    const id = decodeURIComponent(match[1]);
    const c = state.earning.contracts.find((x) => x.id === id);
    if (!c) return sendJson(res, 404, { ok: false, error: "Contract not found" });
    const won = Boolean(body.won);
    if (c.status === "active") {
      c.status = won ? "won" : "missed";
      if (won) {
        state.earning.walletBalanceINR = (state.earning.walletBalanceINR || 0) + c.rewardINR;
        state.earning.totalEarnedINR = (state.earning.totalEarnedINR || 0) + c.rewardINR;
        state.earning.astraCoins = (state.earning.astraCoins || 0) + 50;
        state.earning.transactions.unshift({
          id: "tx_" + Date.now(),
          label: `Contract Honored: ${c.title.slice(0, 30)}`,
          amountINR: c.rewardINR,
          coins: 50,
          type: "credit",
          ts: new Date().toISOString()
        });
      } else {
        state.earning.astraCoins = Math.max(0, (state.earning.astraCoins || 0) - c.penaltyCoins);
      }
    }
    writeDb(state);
    return sendJson(res, 200, { ok: true, contract: c, earning: state.earning });
  }

  if (method === "POST" && pathname === "/api/earning/withdraw") {
    const amount = Math.min(Number(state.earning.walletBalanceINR) || 0, Math.max(1, Number(body.amountINR) || 0));
    if (amount <= 0) return sendJson(res, 400, { ok: false, error: "Insufficient wallet balance" });
    state.earning.walletBalanceINR -= amount;
    state.earning.transactions.unshift({
      id: "tx_" + Date.now(),
      label: `UPI Payout Request (${body.upiId || "registered UPI"})`,
      amountINR: -amount,
      type: "debit",
      ts: new Date().toISOString()
    });
    writeDb(state);
    return sendJson(res, 200, { ok: true, earning: state.earning });
  }

  // Advanced AI Endpoints: Bio-Sync Autopilot & Live Oral Viva
  if (method === "POST" && pathname === "/api/advanced/biosync") {
    if (!requireProAccess(state)) return;
    const dateStr = body.dateStr || state.planner.activeDate || todayISO();
    const battery = Number(body.battery) || 75;
    const mood = body.mood || "sharp";
    const currentTime = body.currentTime || "09:00";
    state.earning.energyBattery = battery;
    state.earning.energyMood = mood;
    const result = ASTRA_AI.bioSyncRewire({ battery, mood, state, dateStr, currentTime });
    state.planner.plansByDate[dateStr] = { blocks: result.blocks, rationale: result.rationale };
    writeDb(state);
    return sendJson(res, 200, { ok: true, plan: state.planner.plansByDate[dateStr], earning: state.earning });
  }

  if (method === "POST" && pathname === "/api/advanced/viva-submit") {
    if (!requireProAccess(state)) return;
    const evalRes = ASTRA_AI.evaluateVivaAnswer(body);
    const coins = evalRes.score >= 70 ? 40 : 15;
    const inrBonus = evalRes.score >= 80 ? 5 : 0;
    state.earning.astraCoins = (state.earning.astraCoins || 0) + coins;
    if (inrBonus > 0) {
      state.earning.walletBalanceINR = (state.earning.walletBalanceINR || 0) + inrBonus;
      state.earning.totalEarnedINR = (state.earning.totalEarnedINR || 0) + inrBonus;
      state.earning.transactions.unshift({
        id: "tx_" + Date.now(),
        label: `Oral Viva Distinction (${evalRes.score}%)`,
        amountINR: inrBonus,
        coins,
        type: "credit",
        ts: new Date().toISOString()
      });
    }
    state.earning.vivaHistory = [
      { question: body.question, score: evalRes.score, ts: new Date().toISOString() },
      ...(state.earning.vivaHistory || [])
    ].slice(0, 15);
    state.profile.xp = (state.profile.xp || 0) + (evalRes.score >= 70 ? 25 : 10);
    writeDb(state);
    return sendJson(res, 200, { ok: true, evalRes, coins, inrBonus, earning: state.earning, profile: state.profile });
  }

  return sendJson(res, 404, { ok: false, error: `Unknown API route: ${method} ${pathname}` });
}

async function handleHttpRequest(req, res) {
  try {
    const urlObj = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    if (urlObj.pathname.startsWith("/api/")) {
      await handleApi(req, res, urlObj);
    } else {
      serveStatic(req, res, urlObj.pathname);
    }
  } catch (err) {
    console.error("Server error:", err);
    sendJson(res, 500, { ok: false, error: "Internal server error" });
  }
}

const server = http.createServer(handleHttpRequest);

server.listen(PORT, HOST, () => {
  console.log(`AstraMentor AI Full-Stack Server running at http://localhost:${PORT} (${HOST})`);
  console.log(`Persistent DB: ${DB_PATH}`);
});

if (!process.env.HOST) {
  const ipv6Server = http.createServer(handleHttpRequest);
  ipv6Server.on("error", () => {});
  ipv6Server.listen(PORT, "::1");
}
