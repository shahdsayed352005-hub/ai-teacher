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

  const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
  if (!GEMINI_API_KEY) {
    return res.status(500).json({
      error: "يرجى ضبط المتغير البيئي GEMINI_API_KEY في إعدادات Vercel."
    });
  }

  let body = req.body;
  if (typeof body === "string") {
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
    sanitizedBody.generationConfig = generationConfig;
  }

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
    const { res: apiRes, data } = await postWithRetry(endpoint, sanitizedBody, 2);
    return res.status(apiRes.status).json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message || "خطأ غير متوقع في الخادم." });
  }
}
