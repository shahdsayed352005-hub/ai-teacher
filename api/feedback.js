import fs from "fs";

const TMP_FILE = "/tmp/ai_teacher_feedback.json";
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQ = 10;
const rateBuckets = new Map();

function getClientIp(req) {
  const h = req.headers || {};
  const v = h["x-vercel-forwarded-for"] || h["x-real-ip"] || h["x-forwarded-for"];
  if (typeof v === "string" && v.length > 0) return v.split(",")[0].trim().slice(0, 64);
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
  if (!origin) {
    const site = req.headers?.["sec-fetch-site"];
    if (site && site !== "same-origin" && site !== "none") return false;
    return true;
  }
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

const SUPABASE_URL = process.env.SUPABASE_URL || "https://tuzbaqyyrzqdsgndhhzq.supabase.co";
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY || "sb_publishable_2I9S6JSk1QoOlL6O5-RMHw_9NRFG9cv";

export default async function handler(req, res) {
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

  const cleanComment = typeof comment === "string"
    ? comment.replace(/[\u0000-\u001F\u007F<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 500)
    : "";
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

  let savedCloud = false;
  try {
    const sbRes = await fetch(`${SUPABASE_URL}/rest/v1/feedback`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        Prefer: "return=minimal"
      },
      body: JSON.stringify({ rating: stars, comment: cleanComment })
    });
    savedCloud = sbRes.ok;
  } catch {}

  console.log(`[AI Teacher Rating] ${stars}/5${cleanComment ? " | with comment" : ""} | cloud=${savedCloud}`);
  return res.status(200).json({ ok: true, savedCloud });
}
