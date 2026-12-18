import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, "..");

// تحميل ملف .env محليًا إن وُجد (بدون مكتبات إضافية، ولا يوقف السيرفر على Render إذا لم يوجد)
const envPath = path.join(__dirname, ".env");
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, "utf-8");
  for (const rawLine of envContent.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    const val = line.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, "");
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

const app = express();
const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

app.set("trust proxy", 1);
app.use(express.json({ limit: "15mb" }));

// تقديم الملفات العامة للواجهة فقط
const allowedPublicFiles = new Set([
  "index.html",
  "style.css",
  "app.js",
  "manifest.json",
  "robots.txt",
  "sitemap.xml"
]);

app.get("/", (_req, res) => {
  res.sendFile(path.join(publicDir, "index.html"));
});

app.use("/assets", express.static(path.join(publicDir, "assets")));

app.get("/:file", (req, res, next) => {
  if (allowedPublicFiles.has(req.params.file)) {
    return res.sendFile(path.join(publicDir, req.params.file));
  }
  return next();
});

// محدد معدل طلبات لكل IP (20 طلبًا في الدقيقة)
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const rateBuckets = new Map();

function checkRateLimit(req, res, next) {
  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  const now = Date.now();
  const entry = rateBuckets.get(ip);

  if (!entry || now - entry.start > RATE_LIMIT_WINDOW_MS) {
    rateBuckets.set(ip, { count: 1, start: now });
    return next();
  }

  if (entry.count >= RATE_LIMIT_MAX_REQUESTS) {
    return res.status(429).json({
      error: "تجاوزت الحد المسموح للطلبات مؤقتًا (20 طلبًا/دقيقة). يرجى الانتظار قليلًا والمحاولة مجددًا."
    });
  }

  entry.count += 1;
  return next();
}

// إعادة المحاولة التلقائية عند ضغط الخادم المؤقت (429 / 503)
async function postWithRetry(endpoint, bodyObj, maxRetries = 2) {
  let lastRes = null;
  let lastData = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    lastRes = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(bodyObj)
    });
    lastData = await lastRes.json().catch(() => ({}));

    const isTransient = lastRes.status === 503 || lastRes.status === 429 ||
      /high demand|temporar|overloaded/i.test(lastData?.error?.message || "");

    if (lastRes.ok || !isTransient || attempt === maxRetries) {
      return { res: lastRes, data: lastData };
    }

    await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
  }

  return { res: lastRes, data: lastData };
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, keyConfigured: Boolean(GEMINI_API_KEY) });
});

app.post("/api/chat", checkRateLimit, async (req, res) => {
  if (!GEMINI_API_KEY) {
    return res.status(500).json({ error: "يرجى ضبط المتغير البيئي GEMINI_API_KEY في إعدادات الاستضافة." });
  }

  const { contents, systemInstruction, system_instruction, generationConfig } = req.body || {};
  if (!Array.isArray(contents) || contents.length === 0 || contents.length > 40) {
    return res.status(400).json({ error: "تنسيق المحادثة غير صالح." });
  }

  const sanitizedBody = { contents };
  const sysInstr = systemInstruction || system_instruction;
  if (sysInstr && typeof sysInstr === "object") {
    sanitizedBody.systemInstruction = sysInstr;
  }
  if (generationConfig && typeof generationConfig === "object") {
    sanitizedBody.generationConfig = generationConfig;
  }

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
    const { res: apiRes, data } = await postWithRetry(endpoint, sanitizedBody, 2);
    res.status(apiRes.status).json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// تخزين تقييمات المستخدمين وعرض الملخص
const feedbackFile = path.join(__dirname, "feedback.json");

function readFeedbackList() {
  try {
    if (!fs.existsSync(feedbackFile)) return [];
    const parsed = JSON.parse(fs.readFileSync(feedbackFile, "utf-8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

app.post("/api/feedback", checkRateLimit, (req, res) => {
  const { rating, comment } = req.body || {};
  const stars = Number(rating);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
    return res.status(400).json({ error: "التقييم يجب أن يكون بين 1 و5." });
  }
  const cleanComment = typeof comment === "string" ? comment.trim().slice(0, 500) : "";
  const entry = {
    rating: stars,
    comment: cleanComment,
    createdAt: new Date().toISOString()
  };

  const list = readFeedbackList();
  list.push(entry);
  try {
    fs.writeFileSync(feedbackFile, JSON.stringify(list.slice(-1000), null, 2), "utf-8");
  } catch {}

  console.log(`[AI Teacher Rating] ${stars}/5${cleanComment ? ` | "${cleanComment}"` : ""}`);
  res.json({ ok: true });
});

app.get("/api/feedback/summary", (_req, res) => {
  const list = readFeedbackList();
  const count = list.length;
  const average = count ? Number((list.reduce((s, x) => s + Number(x.rating || 0), 0) / count).toFixed(2)) : 0;
  const highlights = list
    .filter(x => Number(x.rating) >= 4 && typeof x.comment === "string" && x.comment.trim().length > 0)
    .slice(-10)
    .reverse();
  res.json({ ok: true, count, average, highlights });
});

app.use((_req, res) => {
  res.status(404).json({ error: "Not Found" });
});

app.listen(PORT, () => {
  console.log(`AI Teacher server running on port ${PORT}`);
});
