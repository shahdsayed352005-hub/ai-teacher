import fs from "fs";

const TMP_FILE = "/tmp/ai_teacher_feedback.json";
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQ = 10;
const rateBuckets = new Map();

function getClientIp(req) {
  const xff = req.headers?.["x-forwarded-for"];
  if (typeof xff === "string" && xff.length > 0) {
    return xff.split(",")[0].trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

function isRateLimited(req) {
  const ip = getClientIp(req);
  const now = Date.now();
  const entry = rateBuckets.get(ip);
  if (!entry || now - entry.start > RATE_WINDOW_MS) {
    if (rateBuckets.size > 500) rateBuckets.clear();
    rateBuckets.set(ip, { count: 1, start: now });
    return false;
  }
  if (entry.count >= RATE_MAX_REQ) return true;
  entry.count += 1;
  return false;
}

function isAllowedOrigin(req) {
  const origin = req.headers?.origin || "";
  if (!origin) return true;
  const host = req.headers?.host || "";
  try {
    const parsed = new URL(origin);
    return parsed.host === host || parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

function readList() {
  try {
    if (!fs.existsSync(TMP_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(TMP_FILE, "utf-8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  if (!isAllowedOrigin(req)) {
    return res.status(403).json({ error: "Forbidden Origin" });
  }
  if (isRateLimited(req)) {
    return res.status(429).json({ error: "يرجى الانتظار قليلًا قبل إرسال تقييم آخر." });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: "تنسيق JSON غير صالح." });
    }
  }

  const { rating, comment } = body || {};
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

  try {
    const list = readList();
    list.push(entry);
    fs.writeFileSync(TMP_FILE, JSON.stringify(list.slice(-1000), null, 2), "utf-8");
  } catch {}

  console.log(`[AI Teacher Rating] ${stars}/5${cleanComment ? ` | "${cleanComment}"` : ""}`);
  return res.status(200).json({ ok: true });
}
