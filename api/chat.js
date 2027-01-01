// ===== وسيط المحادثة: يحمي المفتاح ويتحقق من كل ما يصل من المتصفح =====
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQ = 20;
const rateBuckets = new Map();

const MAX_TEXT_CHARS = 30000;
const MAX_SYSTEM_CHARS = 40000;
const MAX_PARTS_PER_TURN = 12;
const MAX_TURNS = 40;
const MAX_INLINE_BASE64 = 3000000; // ~2.2MB صورة
const MAX_BODY_CHARS = 3800000; // أقل من حد Vercel (4.5MB)
const ALLOWED_IMAGE_MIME = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/heic", "image/heif"]);

function getClientIp(req) {
  const h = req.headers || {};
  const v = h["x-vercel-forwarded-for"] || h["x-real-ip"] || h["x-forwarded-for"];
  if (typeof v === "string" && v.length > 0) return v.split(",")[0].trim().slice(0, 64);
  return req.socket?.remoteAddress || "unknown";
}

function isRateLimited(req) {
  const ip = getClientIp(req);
  const now = Date.now();
  if (rateBuckets.size > 2000) {
    for (const [k, v] of rateBuckets) if (now - v.start > RATE_WINDOW_MS) rateBuckets.delete(k);
    if (rateBuckets.size > 2000) rateBuckets.clear();
  }
  const entry = rateBuckets.get(ip);
  if (!entry || now - entry.start > RATE_WINDOW_MS) {
    rateBuckets.set(ip, { count: 1, start: now });
    return false;
  }
  if (entry.count >= RATE_MAX_REQ) return true;
  entry.count += 1;
  return false;
}

function isAllowedOrigin(req) {
  const h = req.headers || {};
  const origin = h.origin || "";
  if (!origin) {
    const site = h["sec-fetch-site"];
    if (site && site !== "same-origin" && site !== "none") return false;
    return true;
  }
  const host = h.host || "";
  try {
    const parsed = new URL(origin);
    return parsed.host === host || parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

function sanitizeParts(parts) {
  if (!Array.isArray(parts) || parts.length === 0 || parts.length > MAX_PARTS_PER_TURN) return null;
  const out = [];
  for (const p of parts) {
    if (!p || typeof p !== "object") return null;
    if (typeof p.text === "string") {
      out.push({ text: p.text.slice(0, MAX_TEXT_CHARS) });
      continue;
    }
    const inline = p.inline_data || p.inlineData;
    if (inline && typeof inline === "object") {
      const mime = String(inline.mime_type || inline.mimeType || "").toLowerCase();
      const data = String(inline.data || "");
      if (!ALLOWED_IMAGE_MIME.has(mime)) return null;
      if (!data || data.length > MAX_INLINE_BASE64 || !/^[A-Za-z0-9+/_=-]+$/.test(data)) return null;
      out.push({ inline_data: { mime_type: mime, data } });
      continue;
    }
    return null;
  }
  return out;
}

function sanitizeContents(contents) {
  if (!Array.isArray(contents) || contents.length === 0 || contents.length > MAX_TURNS) return null;
  const out = [];
  for (const turn of contents) {
    if (!turn || typeof turn !== "object") return null;
    const role = turn.role === "model" ? "model" : "user";
    const parts = sanitizeParts(turn.parts);
    if (!parts) return null;
    out.push({ role, parts });
  }
  return out;
}

function sanitizeGenerationConfig(cfg) {
  // سقف الطول دائمًا الأعلى: هو حدّ أقصى فقط ولا يجعل الردود أطول، لكنه يمنع القطع بسبب الطول
  const out = { maxOutputTokens: 8192 };
  if (!cfg || typeof cfg !== "object") return out;
  const t = Number(cfg.temperature);
  if (Number.isFinite(t)) out.temperature = Math.min(Math.max(t, 0), 2);
  const tp = Number(cfg.topP);
  if (Number.isFinite(tp)) out.topP = Math.min(Math.max(tp, 0), 1);
  const tk = Number(cfg.topK);
  if (Number.isFinite(tk)) out.topK = Math.min(Math.max(Math.floor(tk), 1), 100);
  return out;
}

async function postWithRetry(endpoint, apiKey, bodyObj, maxRetries = 2) {
  let lastRes = null;
  let lastData = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    lastRes = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(bodyObj)
    });
    lastData = await lastRes.json().catch(() => ({}));

    const isTransient =
      lastRes.status === 503 ||
      /high demand|temporar|overloaded/i.test(lastData?.error?.message || "");

    if (lastRes.ok || !isTransient || attempt === maxRetries) {
      return { res: lastRes, data: lastData };
    }
    await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
  }
  return { res: lastRes, data: lastData };
}

function safeUpstreamError(status, data) {
  const raw = String(data?.error?.message || "").replace(/gemini|google|generativelanguage/gi, "AI").slice(0, 240);
  return { error: { code: status, message: raw || "تعذّر الحصول على رد الآن، حاول مرة أخرى بعد لحظات." } };
}

export default async function handler(req, res) {
  const startedAt = Date.now();
  res.setHeader("Cache-Control", "no-store");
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

  const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || "").trim();
  if (!GEMINI_API_KEY) {
    return res.status(503).json({ error: "الخدمة غير مُهيّأة حاليًا. حاول لاحقًا." });
  }

  let body = req.body;
  if (typeof body === "string") {
    if (body.length > MAX_BODY_CHARS) {
      return res.status(413).json({ error: "حجم الطلب أكبر من الحد المسموح." });
    }
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: "تنسيق JSON غير صالح." });
    }
  }
  if (!body || typeof body !== "object") {
    return res.status(400).json({ error: "تنسيق الطلب غير صالح." });
  }

  const contents = sanitizeContents(body.contents);
  if (!contents) {
    return res.status(400).json({ error: "تنسيق المحادثة غير صالح." });
  }

  const sanitizedBody = { contents, generationConfig: sanitizeGenerationConfig(body.generationConfig) };
  const sysInstr = body.systemInstruction || body.system_instruction;
  if (sysInstr && typeof sysInstr === "object" && Array.isArray(sysInstr.parts)) {
    const text = sysInstr.parts
      .map((p) => (p && typeof p.text === "string" ? p.text : ""))
      .join("\n")
      .slice(0, MAX_SYSTEM_CHARS);
    if (text) sanitizedBody.systemInstruction = { parts: [{ text }] };
  }

  try {
    const endpoint = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent";
    let { res: apiRes, data } = await postWithRetry(endpoint, GEMINI_API_KEY, sanitizedBody, 1);

    // إعادة محاولة واحدة فقط عندما يعود الرد فارغًا أو مقطوعًا بسبب حد الطول (لتوفير الرصيد المجاني)
    if (apiRes.ok) {
      const extractText = (candObj) =>
        Array.isArray(candObj?.content?.parts)
          ? candObj.content.parts.map((p) => (p && typeof p.text === "string" ? p.text : "")).join("").trim()
          : "";
      const cand = data?.candidates?.[0];
      const outTxt = extractText(cand);
      const finishReason = String(cand?.finishReason || "");
      const isBroken = (t, fr) => {
        if (!t) return true;
        if (fr === "MAX_TOKENS") return true;
        if (((t.match(/```/g) || []).length % 2) === 1) return true;
        if (/<html/i.test(t) && !/<\/html>/i.test(t)) return true;
        if (/<style/i.test(t) && !/<\/style>/i.test(t)) return true;
        if (t.length < 90 && /^#/.test(t)) return true;
        if (t.length < 450 && /(\*\*|[:：\-–—،,;]|\s+(?:و|في|على|من|عن|أن|ان|إلى|الى))$/.test(t)) return true;
        if (t.length >= 18 && t.length < 220 && !/^IMAGE_PROMPT:/i.test(t) && !/[.!?؟»"')\]}`\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]$/u.test(t)) return true;
        return false;
      };
      if (!outTxt) {
        // رد فارغ: نعيد التوليد مرة واحدة بحد طول أكبر
        const retryBody = {
          ...sanitizedBody,
          generationConfig: { ...sanitizedBody.generationConfig, maxOutputTokens: 8192 }
        };
        const retry = await postWithRetry(endpoint, GEMINI_API_KEY, retryBody, 1);
        if (retry.res.ok && extractText(retry.data?.candidates?.[0])) {
          apiRes = retry.res;
          data = retry.data;
        }
      } else if (isBroken(outTxt, finishReason) && Date.now() - startedAt < 38000) {
        // رد مقطوع: نطلب "إكمال" ما كُتب فقط ثم ندمجه في رد واحد كامل (بدل إعادة توليد الرد كله)
        const openFence = ((outTxt.match(/```/g) || []).length % 2) === 1;
        const contBody = {
          ...sanitizedBody,
          contents: [
            ...sanitizedBody.contents,
            { role: "model", parts: [{ text: outTxt }] },
            { role: "user", parts: [{ text: "أكمل ردّك السابق من النقطة التي توقّف عندها تمامًا، دون تكرار أي جزء منه ودون مقدّمة، واختم الرد بشكل كامل. وإذا كان الرد السابق مكتملًا فعلًا فأجب بالعلامة ✓ فقط." }] }
          ],
          generationConfig: { ...sanitizedBody.generationConfig, maxOutputTokens: 4096 }
        };
        const cont = await postWithRetry(endpoint, GEMINI_API_KEY, contBody, 0);
        const cCand = cont.data?.candidates?.[0];
        const cTxt = extractText(cCand);
        if (cont.res.ok && cTxt.length > 2 && !/^[✓✔☑\s]+$/u.test(cTxt)) {
          const sep = openFence || /\n$/.test(outTxt) ? "\n" : " ";
          data = {
            ...data,
            candidates: [{
              ...cand,
              content: { ...(cand?.content || {}), role: "model", parts: [{ text: outTxt + sep + cTxt }] },
              finishReason: String(cCand?.finishReason || "STOP")
            }]
          };
        }
      }
    }

    if (!apiRes.ok) {
      return res.status(apiRes.status).json(safeUpstreamError(apiRes.status, data));
    }
    return res.status(200).json(data);
  } catch {
    return res.status(502).json({ error: "تعذّر الاتصال بالخدمة، حاول مرة أخرى بعد لحظات." });
  }
}
