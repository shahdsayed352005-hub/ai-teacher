const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQ = 20;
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
  if (!origin) return true; // same-origin navigation or server health checks
  const host = req.headers?.host || "";
  try {
    const parsed = new URL(origin);
    return parsed.host === host || parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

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

    const isTransient =
      lastRes.status === 503 ||
      lastRes.status === 429 ||
      /high demand|temporar|overloaded/i.test(lastData?.error?.message || "");

    if (lastRes.ok || !isTransient || attempt === maxRetries) {
      return { res: lastRes, data: lastData };
    }

    await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
  }

  return { res: lastRes, data: lastData };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  if (!isAllowedOrigin(req)) {
    return res.status(403).json({ error: "Forbidden Origin" });
  }

  if (isRateLimited(req)) {
    return res.status(429).json({
      error: "تجاوزت الحد المسموح للطلبات مؤقتًا (20 طلبًا/دقيقة). يرجى الانتظار قليلًا والمحاولة مجددًا."
    });
  }

  const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
  if (!GEMINI_API_KEY) {
    return res.status(500).json({
      error: "يرجى ضبط المتغير البيئي GEMINI_API_KEY في إعدادات Vercel."
    });
  }

  let body = req.body;
  if (typeof body === "string") {
    if (body.length > 12 * 1024 * 1024) {
      return res.status(413).json({ error: "حجم الطلب أكبر من الحد المسموح." });
    }
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: "تنسيق JSON غير صالح." });
    }
  }

  const { contents, systemInstruction, system_instruction, generationConfig } = body || {};
  if (!Array.isArray(contents) || contents.length === 0 || contents.length > 40) {
    return res.status(400).json({ error: "تنسيق المحادثة غير صالح." });
  }

  const sanitizedBody = { contents };
  const sysInstr = systemInstruction || system_instruction;
  if (sysInstr && typeof sysInstr === "object") {
    sanitizedBody.systemInstruction = sysInstr;
  }
  if (generationConfig && typeof generationConfig === "object") {
    sanitizedBody.generationConfig = {
      ...generationConfig,
      maxOutputTokens: Math.min(Math.max(Number(generationConfig.maxOutputTokens) || 4096, 2048), 8192)
    };
  } else {
    sanitizedBody.generationConfig = { maxOutputTokens: 4096 };
  }

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
    let { res: apiRes, data } = await postWithRetry(endpoint, sanitizedBody, 2);
    // إعادة محاولة واحدة تلقائياً إذا عاد الرد مقطوعاً مبكراً (عنوان فقط، نهاية ناقصة، أو MAX_TOKENS)
    if (apiRes.ok) {
      const cand = data?.candidates?.[0];
      const outTxt = String(cand?.content?.parts?.[0]?.text || "").trim();
      const lastLine = (outTxt.split(/\n/).pop() || "").trim();
      const finishReason = String(cand?.finishReason || "");
      const looksCutOff =
        outTxt.length > 0 && (
          (outTxt.length < 300 && (
            /^#{1,6}\s+/.test(lastLine) ||
            /\*\*\s*$/.test(outTxt) ||
            /[:\-،]\s*$/.test(outTxt) ||
            /\sو$/.test(outTxt)
          )) ||
          (outTxt.length < 90 && /^#/.test(outTxt)) ||
          (finishReason === "MAX_TOKENS" && outTxt.length < 600)
        );
      if (looksCutOff) {
        const retry = await postWithRetry(endpoint, sanitizedBody, 1);
        const retryTxt = String(retry.data?.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
        if (retry.res.ok && retryTxt.length > outTxt.length) {
          apiRes = retry.res;
          data = retry.data;
        }
      }
    }
    return res.status(apiRes.status).json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message || "خطأ غير متوقع في الخادم." });
  }
}
