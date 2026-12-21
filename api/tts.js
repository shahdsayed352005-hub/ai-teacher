const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQ = 25;
const ipHits = new Map();

function isRateLimited(req) {
  const ip =
    String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
    req.socket?.remoteAddress ||
    "unknown";
  const now = Date.now();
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
  if (!origin) return true;
  const host = req.headers.host;
  if (!host) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

const ALLOWED_VOICES = new Set(["Kore", "Aoede", "Puck", "Zephyr", "Charon", "Fenrir"]);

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

  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
  const text = String(body.text || "").trim().slice(0, 600);
  if (!text) {
    return res.status(400).json({ error: "Missing text" });
  }
  const voiceName = ALLOWED_VOICES.has(body.voiceName) ? body.voiceName : "Aoede";
  const languageCode = typeof body.lang === "string" && body.lang.length <= 12 ? body.lang : undefined;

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

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-lite-tts:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    let upstream = null;
    let data = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      upstream = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      data = await upstream.json();
      if (upstream.ok) break;
      if (![429, 502, 503, 504].includes(upstream.status) || attempt === 1) break;
      await new Promise((r) => setTimeout(r, 450));
    }
    if (!upstream?.ok) {
      return res.status(upstream?.status || 502).json({ error: data?.error?.message || "Upstream TTS error" });
    }
    const part = data?.candidates?.[0]?.content?.parts?.find((p) => p?.inlineData?.data);
    if (!part) {
      return res.status(502).json({ error: "No audio returned" });
    }
    return res.status(200).json({
      audioBase64: part.inlineData.data,
      mimeType: part.inlineData.mimeType || "audio/wav"
    });
  } catch (err) {
    return res.status(502).json({ error: String(err?.message || "TTS failed") });
  }
}
