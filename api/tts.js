const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQ = 25;
const ipHits = new Map();

function isRateLimited(req) {
  const h = req.headers || {};
  const ip =
    String(h["x-vercel-forwarded-for"] || h["x-real-ip"] || h["x-forwarded-for"] || "").split(",")[0].trim().slice(0, 64) ||
    req.socket?.remoteAddress ||
    "unknown";
  const now = Date.now();
  if (ipHits.size > 2000) {
    for (const [k, v] of ipHits) if (now - v.start > RATE_WINDOW_MS) ipHits.delete(k);
    if (ipHits.size > 2000) ipHits.clear();
  }
  const entry = ipHits.get(ip);
  if (!entry || now - entry.start > RATE_WINDOW_MS) {
    ipHits.set(ip, { count: 1, start: now });
    return false;
  }
  if (entry.count >= RATE_MAX_REQ) return true;
  entry.count += 1;
  return false;
}

function isAllowedOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) {
    const site = req.headers["sec-fetch-site"];
    if (site && site !== "same-origin" && site !== "none") return false;
    return true;
  }
  const host = req.headers.host;
  if (!host) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

const ALLOWED_VOICES = new Set(["Kore", "Aoede", "Puck", "Zephyr", "Charon", "Fenrir"]);
const SHARED_TTS_CACHE = new Map();
const MAX_SHARED_CACHE = 60;

function ensureWavBase64(base64Data, mimeType) {
  const m = String(mimeType || "").toLowerCase();
  if (m.includes("wav") || m.includes("mpeg") || m.includes("mp3") || m.includes("ogg")) {
    return { audioBase64: base64Data, mimeType: mimeType || "audio/wav" };
  }
  // إذا رجع الصوت خام (PCM / L16) نضيف له ترويسة WAV قياسية (44 بايت) ليعمل على كل المتصفحات والموبايلات
  const pcmBuf = Buffer.from(base64Data, "base64");
  if (pcmBuf.length >= 4 && pcmBuf.slice(0, 4).toString("ascii") === "RIFF") {
    return { audioBase64: base64Data, mimeType: "audio/wav" };
  }
  const rateMatch = m.match(/rate=(\d+)/);
  const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmBuf.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcmBuf.length, 40);
  return {
    audioBase64: Buffer.concat([header, pcmBuf]).toString("base64"),
    mimeType: "audio/wav"
  };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  if (!isAllowedOrigin(req)) {
    return res.status(403).json({ error: "Forbidden Origin" });
  }
  if (isRateLimited(req)) {
    return res.status(429).json({ error: "يرجى الانتظار قليلًا قبل طلب صوت جديد." });
  }

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return res.status(503).json({ error: "TTS service is not configured." });
  }

  let body = {};
  try {
    body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
  } catch {
    return res.status(400).json({ error: "Invalid JSON" });
  }
  if (!body || typeof body !== "object") body = {};
  const text = String(body.text || "").trim().slice(0, 600);
  if (!text) {
    return res.status(400).json({ error: "Missing text" });
  }
  const voiceName = ALLOWED_VOICES.has(body.voiceName) ? body.voiceName : "Aoede";
  const languageCode = typeof body.lang === "string" && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(body.lang) ? body.lang : undefined;
  const cacheKey = `${voiceName}|${languageCode && !languageCode.startsWith("ar-") ? languageCode : "auto"}|${text}`;
  if (SHARED_TTS_CACHE.has(cacheKey)) {
    return res.status(200).json({ ...SHARED_TTS_CACHE.get(cacheKey), cached: true });
  }

  const speechConfig = {
    voiceConfig: {
      prebuiltVoiceConfig: { voiceName }
    }
  };
  // تمرير languageCode فقط للغات القياسية الواضحة، وترك اللهجات العربية للكشف التلقائي الأسرع والأدق
  if (languageCode && !languageCode.startsWith("ar-")) {
    speechConfig.languageCode = languageCode;
  }

  const payload = {
    contents: [
      {
        parts: [{ text }]
      }
    ],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig
    }
  };

  const url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-lite-tts:generateContent";

  try {
    let upstream = null;
    let data = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      upstream = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify(payload)
      });
      data = await upstream.json().catch(() => ({}));
      if (upstream.ok) break;
      if (![502, 503, 504].includes(upstream.status) || attempt === 1) break;
      await new Promise((r) => setTimeout(r, 450));
    }
    if (!upstream?.ok) {
      const st = upstream?.status || 502;
      const msg = String(data?.error?.message || "").replace(/gemini|google|generativelanguage/gi, "AI").slice(0, 200);
      return res.status(st).json({ error: msg || "Upstream TTS error" });
    }
    const part = data?.candidates?.[0]?.content?.parts?.find((p) => p?.inlineData?.data);
    if (!part) {
      return res.status(502).json({ error: "No audio returned" });
    }
    const ready = ensureWavBase64(part.inlineData.data, part.inlineData.mimeType);
    if (SHARED_TTS_CACHE.size >= MAX_SHARED_CACHE) {
      const oldestKey = SHARED_TTS_CACHE.keys().next().value;
      SHARED_TTS_CACHE.delete(oldestKey);
    }
    SHARED_TTS_CACHE.set(cacheKey, ready);
    return res.status(200).json(ready);
  } catch (err) {
    return res.status(502).json({ error: "TTS failed" });
  }
}
