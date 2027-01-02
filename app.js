// =========================================================================
// 1. قاعدة القواعد الثابتة (Rule-Based Mode)
// =========================================================================
const RULES_DATABASE = [
  {
    keywords: ["مرحبا", "أهلا", "اهلا", "السلام", "هلا"],
    reply: "أهلًا بك! أنا روبوت يعمل بالقواعد الثابتة. اسألني عن: الذكاء الاصطناعي، البرمجة، أو السعر."
  },
  {
    keywords: ["ذكاء", "الذكاء الاصطناعي", "تعلم"],
    reply: "الذكاء الاصطناعي هو قدرة الأنظمة الحاسوبية على أداء مهام تتطلب ذكاءً بشريًا مثل الفهم والتعلم."
  },
  {
    keywords: ["برمجة", "البرمجة", "كود", "شيفرة"],
    reply: "البرمجة هي كتابة تعليمات واضحة للحاسوب بلغات مثل JavaScript أو Python."
  },
  {
    keywords: ["سعر", "تكلفة", "مجاني"],
    reply: "هذا التطبيق مجاني تمامًا ومفتوح للتجربة!"
  },
  {
    keywords: ["شكرا", "شكرًا", "ممتاز"],
    reply: "على الرحب والسعة! يسعدني مساعدتك."
  }
];

function getRuleBasedReply(userMessage) {
  const normalized = userMessage.trim().toLowerCase();
  for (const rule of RULES_DATABASE) {
    const matchedKeyword = rule.keywords.find(kw => normalized.includes(kw.toLowerCase()));
    if (matchedKeyword) {
      return { reply: rule.reply, matchedKeyword };
    }
  }
  return {
    reply: "عذرًا، لم أفهم رسالتك لأنها لا تطابق كلمة مفتاحية في وضع القواعد. أوقف وضع القواعد من القائمة للرد الذكي.",
    matchedKeyword: null
  };
}

// =========================================================================
// 2. حالة التطبيق + حد السياق + الصور المرفقة
// =========================================================================
const MAX_CONTEXT_TURNS = 16;
const STORAGE_KEY = "ai_chatbot_saved_sessions_v1";

const appState = {
  mode: "llm", // "llm" أو "rules"
  conversationHistory: [],
  activeChatId: null,
  pendingImage: null // { name, mimeType, base64, dataUrl }
};

const PERSONA_PRESETS = {
  default: "أنت مساعد ذكي ودود وعملي باسم AI Teacher. قدّم إجابات مباشرة ومنظمة بنقاط واضحة وأمثلة برمجية عند الحاجة، واذكر بصراحة إذا لم تكن متأكدًا من معلومة.",
  teacher: "أنت معلم ذكاء اصطناعي ودود. اشرح المفاهيم ببساطة وباللغة العربية، واستخدم أمثلة قصيرة.",
  academy: "أنت مساعد ذكي لأكاديمية البرمجة. أجب عن أسئلة الطلاب بدقة ووضوح، ولا تخمّن أي تفاصيل غير متأكد منها.",
  support: "أنت موظف دعم فني رسمي ومختصر. أجب بدقة واحترافية، ولا تخمّن أي معلومة غير متأكد منها.",
  pirate: "أنت قبطان سفينة رقمية مرح! أجب على أسئلة المستخدم بأسلوب مغامر مع الحفاظ على صحة المعلومات."
};

function getTrimmedHistory(history) {
  return history.slice(-MAX_CONTEXT_TURNS);
}

// =========================================================================
// 3. إدارة المحادثات المحفوظة في localStorage
// =========================================================================
function loadSavedChats() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function persistSavedChats(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {}
}

function getTurnText(turn) {
  const textPart = turn.parts?.find(p => typeof p.text === "string");
  return textPart ? textPart.text : "";
}

const ACTIVE_CHAT_STORAGE_KEY = "ai_teacher_active_chat_v1";

function setActiveChatId(id) {
  appState.activeChatId = id || null;
  try {
    if (id) localStorage.setItem(ACTIVE_CHAT_STORAGE_KEY, String(id));
    else localStorage.removeItem(ACTIVE_CHAT_STORAGE_KEY);
  } catch {}
}

function getActiveChatIdFromStorage() {
  try { return localStorage.getItem(ACTIVE_CHAT_STORAGE_KEY) || null; } catch { return null; }
}

function saveCurrentConversation(isAutoSave = false) {
  if (appState.conversationHistory.length === 0) return;
  const firstUserTurn = appState.conversationHistory.find(t => t.role === "user");
  const firstUserMsg = firstUserTurn ? getTurnText(firstUserTurn) : "محادثة بدون عنوان";
  const fallbackTitle = (firstUserMsg || "محادثة بصورة").slice(0, 38) + (firstUserMsg.length > 38 ? "..." : "");
  const lightweightHistory = appState.conversationHistory.map(t => ({
    role: t.role,
    parts: [{ text: getTurnText(t) || "[صورة مرفقة]" }]
  }));
  const saved = loadSavedChats();
  const existingIdx = appState.activeChatId ? saved.findIndex(c => c.id === appState.activeChatId) : -1;
  const nowMs = Date.now();
  const nowStr = new Date(nowMs).toLocaleString("ar-EG");

  if (existingIdx !== -1) {
    const existing = saved.splice(existingIdx, 1)[0];
    saved.unshift({
      ...existing,
      title: existing.title || fallbackTitle,
      updatedAt: nowStr,
      updatedAtMs: nowMs,
      history: lightweightHistory
    });
    setActiveChatId(existing.id);
  } else if (!isAutoSave) {
    const id = nowMs.toString();
    setActiveChatId(id);
    saved.unshift({
      id,
      title: fallbackTitle,
      createdAt: nowStr,
      updatedAt: nowStr,
      updatedAtMs: nowMs,
      history: lightweightHistory
    });
  } else {
    return;
  }

  persistSavedChats(saved.slice(0, 30));
  renderSavedChats(el.chatSearchInput?.value || "");
  const activeSaved = saved.find(c => c.id === appState.activeChatId);
  if (activeSaved && typeof window.__aiTeacherSyncOneChat === "function") {
    window.__aiTeacherSyncOneChat(activeSaved);
  }
}

function autoSaveActiveChatIfNeeded() {
  if (appState.conversationHistory.length > 0) {
    if (!appState.activeChatId) {
      setActiveChatId(Date.now().toString());
    }
    saveCurrentConversation(false);
  }
}

// =========================================================================
// 4. الاسترجاع من مصدر المعرفة الخاص (RAG)
// =========================================================================
function retrieveRelevantKnowledge(query, knowledgeBaseText) {
  if (!knowledgeBaseText || !knowledgeBaseText.trim()) return [];
  const stopWords = new Set(["ما", "هو", "هي", "من", "في", "على", "عن", "هل", "كم", "و", "أو", "لي", "ال"]);
  const queryWords = (query || "")
    .replace(/[؟?!.,،]/g, " ")
    .toLowerCase()
    .split(/\s+/)
    .filter(w => w.length >= 2 && !stopWords.has(w));

  const chunks = knowledgeBaseText.split("\n").map(line => line.trim()).filter(Boolean);
  const scored = chunks.map(chunk => {
    const lowerChunk = chunk.toLowerCase();
    let score = 0;
    for (const word of queryWords) {
      const stem = word.length > 3 ? word.slice(0, 3) : word;
      if (lowerChunk.includes(word)) score += 2;
      else if (lowerChunk.includes(stem)) score += 1;
    }
    return { chunk, score };
  });

  return scored
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map(item => item.chunk);
}

// =========================================================================
// 5. بناء طلب النموذج اللغوي (مع دعم الصور inline_data)
// =========================================================================
function buildLlmPayload(systemPrompt, history, retrievedDocs) {
  let effectiveSystemPrompt = systemPrompt;
  if (retrievedDocs.length > 0) {
    effectiveSystemPrompt += `\n\n[معلومات مسترجعة]:\n- ${retrievedDocs.join("\n- ")}`;
  }
  const trimmedHistory = getTrimmedHistory(history);
  return {
    systemInstruction: { parts: [{ text: effectiveSystemPrompt }] },
    contents: trimmedHistory.map(turn => ({ role: turn.role, parts: turn.parts })),
    generationConfig: {
      maxOutputTokens: 8192
    }
  };
}

// إعادة المحاولة التلقائية عند الضغط المؤقت (503 / 429)
async function fetchWithRetry(url, options, maxRetries = 1) {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const response = await fetch(url, options);
    if (response.ok) {
      return { response, data: await response.json() };
    }
    const errData = await response.json().catch(() => ({}));
    const errMsg = errData?.error?.message || errData?.error || `HTTP ${response.status}`;
    // لا نعيد المحاولة عند 429 (حدّ الرصيد) كي لا نستهلك الحد المجاني أكثر
    const isRetryable = response.status === 503 || /high demand|overloaded/i.test(String(errMsg));
    const isBusy = isRetryable || response.status === 429;

    if (!isRetryable || attempt === maxRetries) {
      const err = new Error(String(errMsg));
      err.status = response.status;
      err.isTransient = isBusy;
      throw err;
    }

    await new Promise(r => setTimeout(r, 1200 * (attempt + 1)));
  }
}

// =========================================================================
// 6. الاتصال بالنموذج اللغوي (الخادم الآمن / API / المحاكاة)
// =========================================================================
async function callLanguageModel(userMessage, systemPrompt, apiKey, useProxy, imageAttachment = null) {
  const userParts = [];
  if (userMessage && userMessage.trim()) {
    userParts.push({ text: userMessage.trim() });
  } else if (imageAttachment) {
    userParts.push({ text: "حلّل هذه الصورة بالتفصيل واشرح ما تراه فيها." });
  }
  if (imageAttachment) {
    userParts.push({
      inline_data: {
        mime_type: imageAttachment.mimeType,
        data: imageAttachment.base64
      }
    });
  }

  appState.conversationHistory.push({ role: "user", parts: userParts });

  const retrievedDocs = [];
  const payload = buildLlmPayload(systemPrompt, appState.conversationHistory, retrievedDocs);

  let replyText = "";
  let sourceNote = "";
  let hadError = false;

  if (useProxy) {
    try {
      const { data } = await fetchWithRetry("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      replyText = data?.candidates?.[0]?.content?.parts?.[0]?.text || data?.reply || "لم يُرجع الخادم نصًا.";
      sourceNote = imageAttachment ? "تحليل صورة" : "AI Teacher";
    } catch (error) {
      hadError = true;
      replyText = error.isTransient
        ? "عذرًا، الخادم عليه ضغط مؤقت الآن. حاول إرسال رسالتك مرة أخرى بعد ثوانٍ قليلة."
        : `تعذّر الوصول إلى الخادم الآمن (${error.message}).`;
      sourceNote = "خطأ في الاتصال";
    }
  } else if (apiKey && apiKey.trim().length > 10) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey.trim())}`;
      const { data } = await fetchWithRetry(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      replyText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "لم يُرجع النموذج نصًا.";
      sourceNote = imageAttachment ? "تحليل صورة" : "AI Teacher";
    } catch (error) {
      hadError = true;
      replyText = error.isTransient
        ? "عذرًا، هناك ضغط مؤقت على الخادم الآن. حاول إرسال الرسالة مرة أخرى بعد ثوانٍ قليلة."
        : `تعذّر الاتصال (${error.message}). تحقق من صحة المفتاح أو اتركه فارغًا للمحاكاة.`;
      sourceNote = "خطأ في الاتصال";
    }
  } else {
    await new Promise(r => setTimeout(r, 300));
    replyText = simulateLlmResponse(userMessage, systemPrompt, appState.conversationHistory, retrievedDocs, imageAttachment);
    sourceNote = imageAttachment ? "محاكاة" : "وضع تجريبي (بدون اتصال)";
  }

  if (hadError) {
    appState.conversationHistory.pop();
  } else {
    appState.conversationHistory.push({ role: "model", parts: [{ text: replyText }] });
  }
  return { reply: replyText, sourceNote };
}

function simulateLlmResponse(userMessage, systemPrompt, history, retrievedDocs, imageAttachment) {
  const msg = (userMessage || "").toLowerCase();
  const isPirate = systemPrompt.includes("قبطان");
  const isFormal = systemPrompt.includes("رسمي");
  const prefix = isPirate ? "**أهوي أيها البحّار!** " : isFormal ? "تحية طيبة. " : "";

  if (imageAttachment) {
    return `${prefix}تم إرفاق الصورة **«${imageAttachment.name}»** بنجاح!\n- اضغط **«تعديل»** بجانب الصورة لفتح المحرر السريع (السطوع، التباين، الفلاتر، التدوير، والتحميل).\n- وللتحليل الذكي الحقيقي لمحتوى الصورة، أضف مفتاح API من **القائمة ← الإعدادات**.`;
  }
  if (retrievedDocs.length > 0) {
    return `${prefix}من **مصدر المعرفة الخاص**:\n- ${retrievedDocs.join("\n- ")}`;
  }
  if (msg.includes("بايثون") || msg.includes("كود")) {
    return `${prefix}مثال بسيط بلغة **Python**:\n\`\`\`python\ndef greet(name):\n    return f"مرحبًا بك يا {name}!"\n\nprint(greet("صديقي"))\n\`\`\``;
  }
  if (msg.includes("سابق") || msg.includes("قلت") || msg.includes("تذكر") || msg.includes("باختصار")) {
    const prevUserTurns = history.filter(t => t.role === "user");
    if (prevUserTurns.length > 1) {
      return `${prefix}رسالتك السابقة كانت: **«${getTurnText(prevUserTurns[prevUserTurns.length - 2])}»**.`;
    }
    return `${prefix}هذه أول رسالة في هذه المحادثة.`;
  }
  if (msg.includes("ذكاء")) {
    return `${prefix}**الذكاء الاصطناعي** باختصار هو تدريب نماذج حاسوبية على فهم اللغة والصور واتخاذ قرارات مفيدة.`;
  }
  return `${prefix}وصلتني رسالتك: **«${userMessage}»**.\nجرّب أيقونة المشبك لإرفاق صورة، أو أيقونة المكالمة للتحدث بصوتك مباشرة!`;
}

// =========================================================================
// 7. تصدير المحادثة + تنسيق Markdown + الكتابة التدريجية
// =========================================================================
function exportConversationAsMarkdown() {
  if (appState.conversationHistory.length === 0) return;
  const lines = [
    "# سجل محادثة AI Teacher",
    `التاريخ: ${new Date().toLocaleString("ar-EG")}`,
    ""
  ];
  for (const turn of appState.conversationHistory) {
    lines.push(turn.role === "user" ? "### 👤 المستخدم" : "### 🤖 AI Teacher");
    lines.push(getTurnText(turn) || "[صورة مرفقة]");
    lines.push("");
  }
  const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ai-teacher-chat-${Date.now()}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function escapeHtml(str) {
  return String(str == null ? "" : str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}


// ===== الميزات التعليمية المجانية الإضافية: امتحانات تفاعلية + بطاقات حفظ + توليد صور مجانية =====
function isQuizRequest(text) {
  if (!text) return false;
  return /(?:امتحان|اختبار|كويز|quiz|mcq|اختيار\s*من\s*متعدد|اختبرني)/i.test(text) &&
    /(?:اعمل|اعملي|اصنع|انشئ|أنشئ|اختبرني|كويز|تفاعلي|امتحان|اختبار|create|make|give|quiz|test)/i.test(text);
}

function isFlashcardsRequest(text) {
  if (!text) return false;
  return /(?:بطاقات\s*حفظ|بطاقات\s*مراجعة|فلاش\s*كارد|flashcards?|flash\s*cards)/i.test(text);
}

function isImageGenRequest(text) {
  if (!text) return false;
  if (/(?:مخطط|خريطة\s*ذهنية|انسيابي|flowchart|diagram|svg|pdf)/i.test(text)) return false;
  return /(?:ارسم|ارسمل|ولّد|ولد|صمّم|صمم|اعمل|اعملي|draw|generate|create|make)/i.test(text) &&
    /(?:صورة|رسمة|غلاف|بوستر|خلفية|مشهد|image|picture|illustration|poster|cover|artwork)/i.test(text);
}

function hydrateInteractiveWidgets(container) {
  // 1) تفعيل الامتحانات التفاعلية
  container.querySelectorAll(".ai-quiz-placeholder[data-payload]").forEach((node) => {
    try {
      const data = JSON.parse(decodeURIComponent(node.getAttribute("data-payload")));
      if (!data || !Array.isArray(data.questions) || !data.questions.length) return;
      const qs = data.questions;
      let score = 0;
      let answered = 0;

      node.className = "my-3 p-3.5 rounded-2xl bg-slate-900/90 border border-indigo-500/40 text-zinc-100 space-y-3";
      node.removeAttribute("data-payload");

      const header = document.createElement("div");
      header.className = "flex items-center justify-between gap-2 pb-2 border-b border-zinc-800";
      const titleEl = document.createElement("div");
      titleEl.className = "font-extrabold text-sm text-indigo-300";
      titleEl.textContent = `📝 ${data.title || "اختبار تفاعلي"}`;
      const scoreEl = document.createElement("span");
      scoreEl.className = "text-xs font-bold px-2.5 py-0.5 rounded-full bg-indigo-950 text-indigo-200 border border-indigo-700/60";
      scoreEl.textContent = `0 / ${qs.length}`;
      header.appendChild(titleEl);
      header.appendChild(scoreEl);
      node.appendChild(header);

      qs.forEach((item, qi) => {
        const card = document.createElement("div");
        card.className = "p-2.5 rounded-xl bg-zinc-950/70 border border-zinc-800 space-y-2";
        const qText = document.createElement("div");
        qText.className = "text-xs font-bold text-white leading-relaxed";
        qText.textContent = `${qi + 1}. ${item.q || ""}`;
        card.appendChild(qText);

        const optsWrap = document.createElement("div");
        optsWrap.className = "grid grid-cols-1 gap-1.5";
        const expEl = document.createElement("div");
        expEl.className = "hidden text-[11.5px] px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300";
        let locked = false;

        (item.options || []).forEach((optText, oi) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "w-full text-start px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs text-zinc-200 transition-colors cursor-pointer";
          btn.textContent = optText;
          btn.addEventListener("click", () => {
            if (locked) return;
            locked = true;
            answered += 1;
            const correctIdx = Number(item.answer);
            const isCorrect = oi === correctIdx;
            if (isCorrect) {
              score += 1;
              btn.className = "w-full text-start px-3 py-1.5 rounded-lg bg-emerald-900/70 border border-emerald-500 text-xs text-emerald-100 font-bold";
            } else {
              btn.className = "w-full text-start px-3 py-1.5 rounded-lg bg-rose-900/70 border border-rose-500 text-xs text-rose-100 font-bold";
              const correctBtn = optsWrap.children[correctIdx];
              if (correctBtn) {
                correctBtn.className = "w-full text-start px-3 py-1.5 rounded-lg bg-emerald-900/60 border border-emerald-500/80 text-xs text-emerald-100 font-bold";
              }
            }
            scoreEl.textContent = `${score} / ${qs.length}`;
            expEl.textContent = `${isCorrect ? "✅ إجابة صحيحة! " : "❌ إجابة خاطئة. "}${item.explain || ""}`;
            expEl.classList.remove("hidden");
          });
          optsWrap.appendChild(btn);
        });

        card.appendChild(optsWrap);
        card.appendChild(expEl);
        node.appendChild(card);
      });
    } catch {}
  });

  // 2) تفعيل بطاقات الحفظ والمراجعة (Flashcards)
  container.querySelectorAll(".ai-flashcards-placeholder[data-payload]").forEach((node) => {
    try {
      const data = JSON.parse(decodeURIComponent(node.getAttribute("data-payload")));
      if (!data || !Array.isArray(data.cards) || !data.cards.length) return;
      const cards = data.cards;
      let idx = 0;
      let flipped = false;

      node.className = "my-3 p-3.5 rounded-2xl bg-slate-900/90 border border-amber-500/40 text-zinc-100 space-y-2.5";
      node.removeAttribute("data-payload");

      const header = document.createElement("div");
      header.className = "flex items-center justify-between gap-2";
      const titleEl = document.createElement("div");
      titleEl.className = "font-extrabold text-sm text-amber-300";
      titleEl.textContent = `🗂️ ${data.title || "بطاقات الحفظ"}`;
      const counterEl = document.createElement("span");
      counterEl.className = "text-xs font-mono text-zinc-400";
      header.appendChild(titleEl);
      header.appendChild(counterEl);

      const cardBtn = document.createElement("button");
      cardBtn.type = "button";
      cardBtn.className = "w-full min-h-[110px] p-4 rounded-xl bg-zinc-950 border-2 border-amber-500/30 hover:border-amber-400/70 transition-colors text-center flex flex-col items-center justify-center gap-1.5 cursor-pointer";
      const faceTag = document.createElement("span");
      faceTag.className = "text-[10.5px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full";
      const faceText = document.createElement("div");
      faceText.className = "text-sm font-bold leading-relaxed text-white";
      cardBtn.appendChild(faceTag);
      cardBtn.appendChild(faceText);

      const nav = document.createElement("div");
      nav.className = "flex items-center justify-between gap-2";
      const prevBtn = document.createElement("button");
      prevBtn.type = "button";
      prevBtn.className = "px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-200";
      prevBtn.textContent = "← السابقة";
      const flipBtn = document.createElement("button");
      flipBtn.type = "button";
      flipBtn.className = "px-3 py-1.5 rounded-lg bg-amber-600/80 hover:bg-amber-500 text-xs font-bold text-white";
      flipBtn.textContent = "اقلب البطاقة";
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-200";
      nextBtn.textContent = "التالية →";
      nav.appendChild(prevBtn);
      nav.appendChild(flipBtn);
      nav.appendChild(nextBtn);

      const render = () => {
        const c = cards[idx];
        counterEl.textContent = `${idx + 1} / ${cards.length}`;
        if (!flipped) {
          faceTag.textContent = "السؤال / المصطلح";
          faceTag.className = "text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-amber-950 text-amber-300 border border-amber-700/50";
          faceText.textContent = c.front || "";
        } else {
          faceTag.textContent = "الإجابة / التعريف";
          faceTag.className = "text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-700/50";
          faceText.textContent = c.back || "";
        }
      };

      const doFlip = () => { flipped = !flipped; render(); };
      cardBtn.addEventListener("click", doFlip);
      flipBtn.addEventListener("click", doFlip);
      prevBtn.addEventListener("click", () => { idx = (idx - 1 + cards.length) % cards.length; flipped = false; render(); });
      nextBtn.addEventListener("click", () => { idx = (idx + 1) % cards.length; flipped = false; render(); });

      node.appendChild(header);
      node.appendChild(cardBtn);
      node.appendChild(nav);
      render();
    } catch {}
  });
}

function isSearchLinksRequest(msg) {
  return /يوتيوب|فيديو|فيديوهات|لينك|لينكات|رابط|روابط|مصادر|مراجع|مقال|مقالات|كورس|كورسات|جوجل|youtube|video|videos|link|links|source|sources|tutorial|google/i.test(String(msg || ""));
}

function appendSearchLinksCard(bubble, rawMessage) {
  const query = String(rawMessage || "")
    .replace(/(?:ابعت|ابعتلي|هات|هاتلي|اعمل|اديني|عايز|عايزة|عاوز|ممكن|من|عن|على|في|لـ|ال|و|لي)?\s*(?:يوتيوب|فيديو|فيديوهات|لينك|لينكات|رابط|روابط|مصادر|مراجع|مقال|مقالات|كورس|كورسات|جوجل|بحث|youtube|video|videos|link|links|source|sources|tutorial|google)/gi, " ")
    .replace(/[؟?!.,:؛()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const cleanFinal = query.replace(/^(?:عن|على|في|من|حول|بخصوص|إلى|الى|لـ|عن ال)\s+/i, "").trim();
  const finalQuery = (cleanFinal || query || String(rawMessage || "").trim()).slice(0, 120);
  if (!finalQuery) return;
  const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(finalQuery)}`;
  const gUrl = `https://www.google.com/search?q=${encodeURIComponent(finalQuery)}`;

  const card = document.createElement("div");
  card.className = "mt-3 p-2.5 rounded-2xl bg-zinc-950/90 border border-zinc-800 space-y-2";
  const label = document.createElement("div");
  label.className = "text-[11px] font-semibold text-zinc-300";
  label.textContent = `روابط بحث مباشرة عن: «${finalQuery}»`;
  const row = document.createElement("div");
  row.className = "flex flex-wrap items-center gap-2";

  const ytLink = document.createElement("a");
  ytLink.href = ytUrl;
  ytLink.target = "_blank";
  ytLink.rel = "noopener noreferrer";
  ytLink.className = "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition-colors";
  ytLink.textContent = "▶ بحث في YouTube";

  const gLink = document.createElement("a");
  gLink.href = gUrl;
  gLink.target = "_blank";
  gLink.rel = "noopener noreferrer";
  gLink.className = "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors";
  gLink.textContent = "🔎 بحث في Google";

  row.appendChild(ytLink);
  row.appendChild(gLink);
  card.appendChild(label);
  card.appendChild(row);
  bubble.appendChild(card);
}

function appendGeneratedImageCard(bubble, promptEn) {
  const cleanPrompt = String(promptEn || "").trim().slice(0, 500);
  if (!cleanPrompt) return;
  const buildUrl = (seed) =>
    `https://image.pollinations.ai/prompt/${encodeURIComponent(cleanPrompt)}?width=1024&height=683&model=flux&nologo=true&enhance=true&seed=${seed}`;
  let currentUrl = buildUrl(Math.floor(Math.random() * 999999));

  const wrap = document.createElement("div");
  wrap.className = "mt-3 p-2.5 rounded-2xl bg-slate-950 border border-indigo-500/30 space-y-2";
  const status = document.createElement("div");
  status.className = "text-xs text-indigo-300 text-center py-4";
  status.textContent = "جاري توليد صورة واقعية مجاناً... ⏳";

  const img = document.createElement("img");
  img.alt = "صورة واقعية مولّدة";
  img.className = "hidden w-full rounded-xl border border-zinc-800 object-cover";
  img.loading = "eager";

  const actions = document.createElement("div");
  actions.className = "hidden flex flex-wrap items-center justify-between gap-2 pt-1";
  const btnGroup = document.createElement("div");
  btnGroup.className = "flex flex-wrap items-center gap-1.5";
  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors";
  saveBtn.textContent = "تحميل على الجهاز";
  saveBtn.addEventListener("click", async () => {
    const prev = saveBtn.textContent;
    saveBtn.disabled = true;
    saveBtn.textContent = "جاري التحميل...";
    try {
      const resp = await fetch(currentUrl, { mode: "cors" });
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      const blob = await resp.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download = `ai-teacher-image-${Date.now()}.jpg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
      saveBtn.textContent = "تم التحميل ✅";
    } catch {
      window.open(currentUrl, "_blank", "noopener,noreferrer");
      saveBtn.textContent = "فتح للحفظ";
    } finally {
      setTimeout(() => { saveBtn.textContent = prev; saveBtn.disabled = false; }, 1800);
    }
  });
  const dlLink = document.createElement("a");
  dlLink.href = currentUrl;
  dlLink.target = "_blank";
  dlLink.rel = "noopener noreferrer";
  dlLink.className = "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold";
  dlLink.textContent = "فتح الصورة";
  const retryBtn = document.createElement("button");
  retryBtn.type = "button";
  retryBtn.className = "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold border border-zinc-700";
  retryBtn.textContent = "إعادة المحاولة";
  btnGroup.appendChild(saveBtn);
  btnGroup.appendChild(dlLink);
  btnGroup.appendChild(retryBtn);

  const note = document.createElement("span");
  note.className = "text-[10.5px] text-zinc-400";
  note.textContent = "لو ظهرت رسالة أن الخدمة مشغولة، اضغط إعادة المحاولة";
  actions.appendChild(btnGroup);
  actions.appendChild(note);

  const loadNewSeed = () => {
    currentUrl = buildUrl(Math.floor(Math.random() * 999999));
    dlLink.href = currentUrl;
    status.textContent = "جاري إعادة توليد الصورة... ⏳";
    status.className = "text-xs text-indigo-300 text-center py-3";
    status.classList.remove("hidden");
    img.classList.add("hidden");
    img.src = currentUrl;
  };
  retryBtn.addEventListener("click", loadNewSeed);

  img.onload = () => {
    status.classList.add("hidden");
    img.classList.remove("hidden");
    actions.classList.remove("hidden");
  };
  img.onerror = () => {
    status.textContent = "الخدمة المجانية لتوليد الصور مزدحمة الآن — اضغط إعادة المحاولة بعد لحظات.";
    status.className = "text-xs text-amber-300 text-center py-3";
    actions.classList.remove("hidden");
  };

  wrap.appendChild(status);
  wrap.appendChild(img);
  wrap.appendChild(actions);
  bubble.appendChild(wrap);
  img.src = currentUrl;
}

function formatBotMarkdown(text) {
  let html = escapeHtml(text);
  const codeTokens = [];
  const stash = (fragment) => {
    const id = `@@CODE_${codeTokens.length}@@`;
    codeTokens.push(fragment);
    return id;
  };
  // عرض الاختبارات التفاعلية (```quiz)
  html = html.replace(/```quiz\s*\n?([\s\S]*?)```/gi, (_, rawJson) => {
    const clean = rawJson
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, "&")
      .trim();
    try {
      const parsed = JSON.parse(clean);
      const encoded = encodeURIComponent(JSON.stringify(parsed));
      return stash(`<div class="ai-quiz-placeholder" data-payload="${encoded}"></div>`);
    } catch {
      return stash(`<pre class="my-2 p-3 rounded-xl bg-black text-sky-300 text-xs overflow-x-auto font-mono border border-zinc-800 text-left max-w-full" dir="ltr"><code>${rawJson.trim()}</code></pre>`);
    }
  });
  // عرض بطاقات الحفظ والمراجعة (```flashcards)
  html = html.replace(/```flashcards\s*\n?([\s\S]*?)```/gi, (_, rawJson) => {
    const clean = rawJson
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, "&")
      .trim();
    try {
      const parsed = JSON.parse(clean);
      const encoded = encodeURIComponent(JSON.stringify(parsed));
      return stash(`<div class="ai-flashcards-placeholder" data-payload="${encoded}"></div>`);
    } catch {
      return stash(`<pre class="my-2 p-3 rounded-xl bg-black text-sky-300 text-xs overflow-x-auto font-mono border border-zinc-800 text-left max-w-full" dir="ltr"><code>${rawJson.trim()}</code></pre>`);
    }
  });
  // عرض مخططات SVG الآمنة مباشرة كرسوم تخطيطية احترافية داخل المحادثة والـ PDF
  html = html.replace(/```svg\s*\n([\s\S]*?)```/gi, (_, rawSvg) => {
    const unescaped = rawSvg
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, "&");
    const safeSvg = unescaped
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
      .replace(/\son\w+\s*=\s*(".*?"|'.*?'|[^\s>]+)/gi, "")
      .replace(/javascript:/gi, "");
    if (!/<svg[\s>]/i.test(safeSvg)) {
      return stash(`<pre class="my-2 p-3 rounded-xl bg-black text-sky-300 text-xs overflow-x-auto font-mono border border-zinc-800 text-left max-w-full" dir="ltr"><code class="block whitespace-pre">${rawSvg.trim()}</code></pre>`);
    }
    let svgDoc = safeSvg.trim();
    if (!/xmlns\s*=/.test(svgDoc)) svgDoc = svgDoc.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    return stash(`<div class="ai-svg-diagram my-3 p-3 rounded-2xl bg-slate-950 border border-indigo-500/30 overflow-x-auto max-w-full" dir="ltr"><img alt="رسم تخطيطي" style="max-width:100%;height:auto;display:block;margin:0 auto" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgDoc)}"></div>`);
  });
  // حماية الأكواد حتى لا تتحوّل الروابط بداخلها إلى <a>
  const codeFontStyle = "direction:ltr;text-align:left;unicode-bidi:isolate;font-family:ui-monospace,'Cascadia Code','Courier New','Cairo','Segoe UI',Tahoma,Arial,sans-serif;";
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (_, lang, code) =>
    stash(`<pre class="my-2 p-3 rounded-xl bg-black text-sky-300 text-xs overflow-x-auto border border-zinc-800 text-left max-w-full" dir="ltr" style="${codeFontStyle}"><code class="block whitespace-pre" dir="ltr" style="${codeFontStyle}">${code.trim()}</code></pre>`)
  );
  html = html.replace(/`([^`]+)`/g, (_, code) =>
    stash(`<code class="px-1.5 py-0.5 rounded bg-zinc-800 text-indigo-300 font-mono text-xs">${code}</code>`)
  );
  // تحويل روابط Markdown: [العنوان](https://...)
  html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)<]+)\)/g, (_, label, url) =>
    stash(`<a href="${url}" target="_blank" rel="noopener noreferrer" class="text-sky-400 hover:text-sky-300 underline underline-offset-2 font-medium break-all" dir="auto">${label}</a>`)
  );
  // تحويل الروابط المباشرة: https://...
  html = html.replace(/(https?:\/\/[^\s<"'\]]+)/g, (url) => {
    const cleanUrl = url.replace(/[.,;!?)]+$/, "");
    const trail = url.slice(cleanUrl.length);
    return stash(`<a href="${cleanUrl}" target="_blank" rel="noopener noreferrer" class="text-sky-400 hover:text-sky-300 underline underline-offset-2 break-all" dir="ltr">${cleanUrl}</a>`) + trail;
  });
  // عرض المعادلات الرياضية ($$...$$ و $...$) بشكل منسق LTR بدون عكس في العربي
  const formatMathExpr = (expr) => expr
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, "($1 / $2)")
    .replace(/\\sqrt\{([^}]+)\}/g, "√($1)")
    .replace(/\\times/g, "×")
    .replace(/\\div/g, "÷")
    .replace(/\\pm/g, "±")
    .replace(/\\neq/g, "≠")
    .replace(/\\leq/g, "≤")
    .replace(/\\geq/g, "≥")
    .replace(/\\cdot/g, "·")
    .trim();
  html = html.replace(/\$\$([^$]+?)\$\$/g, (_, expr) =>
    stash(`<div class="my-2 px-3 py-2 rounded-lg bg-slate-900/90 border border-indigo-500/30 text-indigo-200 font-semibold text-sm text-center overflow-x-auto" dir="ltr" style="unicode-bidi:isolate;">${formatMathExpr(expr)}</div>`)
  );
  html = html.replace(/\$([^$\n]+?)\$/g, (_, expr) => {
    if (!/[=+\-*/^×÷≠≤≥\\0-9a-zA-Z]/.test(expr)) return `$${expr}$`;
    return stash(`<span class="inline-block px-1.5 py-0.5 mx-0.5 rounded bg-indigo-950/60 border border-indigo-500/30 text-indigo-200 font-semibold text-xs" dir="ltr" style="unicode-bidi:isolate;">${formatMathExpr(expr)}</span>`);
  });
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong class="font-bold text-white">$1</strong>');
  html = html.replace(/(^|[\s(])\*([^\s*][^\n*]{0,120}?[^\s*]|[^\s*])\*(?=[\s).,،:؛!?]|$)/g, '$1<em class="italic text-zinc-200">$2</em>');
  html = html.replace(/^##### (.+)$/gm, '<h5 class="text-xs font-bold text-sky-200 mt-2 mb-0.5">$1</h5>');
  html = html.replace(/^#### (.+)$/gm, '<h4 class="text-xs font-extrabold text-sky-300 mt-2.5 mb-1">$1</h4>');
  html = html.replace(/^### (.+)$/gm, '<h3 class="text-sm font-bold text-indigo-300 mt-3 mb-1">$1</h3>');
  html = html.replace(/^## (.+)$/gm, '<h2 class="text-base font-extrabold text-indigo-200 mt-3 mb-1.5">$1</h2>');
  html = html.replace(/^# (.+)$/gm, '<h1 class="text-lg font-extrabold text-white mt-2 mb-2">$1</h1>');
  // تحويل جداول Markdown (| عمود | عمود |) إلى جداول HTML منظمة للشات والـ PDF
  html = html.replace(/(?:^\|.+\|\s*\n)+/gm, (block) => {
    const rows = block.trim().split("\n").map(r => r.trim()).filter(r => r.startsWith("|"));
    if (rows.length < 2) return block;
    const isSep = (r) => /^\|[\s:|-]+\|$/.test(r);
    const hasSep = isSep(rows[1]);
    const parseCells = (r) => r.slice(1, -1).split("|").map(c => c.trim());
    let out = '<div class="overflow-x-auto my-2"><table class="ai-md-table w-full border-collapse text-xs"><thead><tr>';
    const headerCells = parseCells(rows[0]);
    out += headerCells.map(c => `<th class="border border-zinc-700 bg-slate-900 text-white px-2.5 py-1.5 text-right font-bold">${c}</th>`).join("") + "</tr></thead><tbody>";
    const bodyRows = hasSep ? rows.slice(2) : rows.slice(1);
    for (const row of bodyRows) {
      if (isSep(row)) continue;
      out += "<tr>" + parseCells(row).map(c => `<td class="border border-zinc-700/70 px-2.5 py-1.5 text-right">${c}</td>`).join("") + "</tr>";
    }
    return out + "</tbody></table></div>\n";
  });
  // مربعات الملاحظات الملوّنة تلقائياً حسب النوع (شرح الكود / مثال واقعي / تدريب / تنبيه)
  html = html.replace(/^&gt; (.+)$/gm, (_, body) => {
    let cls = "ai-callout my-2 px-3 py-2 rounded-lg bg-indigo-950/60 border-r-4 border-indigo-500 text-zinc-100";
    if (/شرح الكود|شرح المثال|توضيح الكود/.test(body)) {
      cls = "ai-callout ai-callout-code my-2 px-3 py-2 rounded-lg bg-slate-900/80 border-r-4 border-slate-400 text-zinc-100";
    } else if (/مثال من الحياة|مثال واقعي|تشبيه واقعي|الحياة الواقعية/.test(body)) {
      cls = "ai-callout ai-callout-real my-2 px-3 py-2 rounded-lg bg-sky-950/60 border-r-4 border-sky-400 text-sky-100";
    } else if (/تدريب سريع|خاتمة|نصيحة|ملخص أخير/.test(body)) {
      cls = "ai-callout ai-callout-green my-2 px-3 py-2 rounded-lg bg-emerald-950/60 border-r-4 border-emerald-400 text-emerald-100";
    } else if (/تحذير|تنبيه|ملاحظة مهمة/.test(body)) {
      cls = "ai-callout ai-callout-amber my-2 px-3 py-2 rounded-lg bg-amber-950/60 border-r-4 border-amber-400 text-amber-100";
    }
    return `<div class="${cls}">${body}</div>`;
  });
  html = html.replace(/^\s*(?:---|\*\*\*)\s*$/gm, '<hr class="my-3 border-zinc-700/60" />');
  html = html.replace(/^(?:[ \t]{2,})[-*] (.+)$/gm, '<div class="flex items-start gap-1.5 my-0.5 pr-5"><span class="text-sky-400 mt-1">◦</span><span>$1</span></div>');
  html = html.replace(/^[-*] (.+)$/gm, '<div class="flex items-start gap-1.5 my-0.5"><span class="text-indigo-400 mt-1">•</span><span>$1</span></div>');
  codeTokens.forEach((frag, i) => {
    html = html.replace(`@@CODE_${i}@@`, () => frag);
  });
  return html;
}

function _isAppInBackground() {
  if (document.hidden) return true;
  if (typeof document.hasFocus === "function" && !document.hasFocus()) return true;
  return false;
}

async function streamTextIntoElement(targetEl, fullText) {
  if (_isAppInBackground() || /```(?:quiz|flashcards|svg)\b/i.test(fullText) || (targetEl?.dataset?.instantRender === "1")) {
    targetEl.innerHTML = formatBotMarkdown(fullText);
    if (typeof hydrateInteractiveWidgets === "function") hydrateInteractiveWidgets(targetEl);
    el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
    return;
  }
  const words = fullText.split(" ");
  let current = "";
  let skipAnimation = false;
  let wakeTimer = null;
  const onLeave = () => {
    skipAnimation = true;
    if (typeof wakeTimer === "function") wakeTimer();
  };
  document.addEventListener("visibilitychange", onLeave);
  window.addEventListener("blur", onLeave);
  window.addEventListener("pagehide", onLeave);
  try {
    for (let i = 0; i < words.length; i++) {
      if (skipAnimation || _isAppInBackground()) break;
      current += (i === 0 ? "" : " ") + words[i];
      targetEl.innerHTML = formatBotMarkdown(current) + '<span class="inline-block w-1.5 h-4 spectrum-gradient rounded-full align-middle animate-pulse mr-1"></span>';
      el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
      if (appState.activeChatId && Date.now() - _lastBroadcastAt > 250) {
        _lastBroadcastAt = Date.now();
        _broadcastLiveChat({ chatId: String(appState.activeChatId), phase: "stream", text: current });
      }
      await new Promise((resolve) => {
        const tid = setTimeout(() => { wakeTimer = null; resolve(); }, 20);
        wakeTimer = () => { clearTimeout(tid); wakeTimer = null; resolve(); };
      });
    }
  } finally {
    document.removeEventListener("visibilitychange", onLeave);
    window.removeEventListener("blur", onLeave);
    window.removeEventListener("pagehide", onLeave);
  }
  targetEl.innerHTML = formatBotMarkdown(fullText);
  if (typeof hydrateInteractiveWidgets === "function") hydrateInteractiveWidgets(targetEl);
  el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
}

// =========================================================================
// 8. عناصر الواجهة (DOM)
// =========================================================================
const el = {
  statusDot: document.getElementById("statusDot"),
  btnOpenSettings: document.getElementById("btnOpenSettings"),
  btnCloseSettings: document.getElementById("btnCloseSettings"),
  settingsDrawer: document.getElementById("settingsDrawer"),
  drawerBackdrop: document.getElementById("drawerBackdrop"),
  btnToggleSearchChats: document.getElementById("btnToggleSearchChats"),
  chatSearchBox: document.getElementById("chatSearchBox"),
  chatSearchInput: document.getElementById("chatSearchInput"),
  navOpenImages: document.getElementById("navOpenImages"),
  navToggleRulesMode: document.getElementById("navToggleRulesMode"),
  rulesModePill: document.getElementById("rulesModePill"),
  btnDrawerNewChat: document.getElementById("btnDrawerNewChat"),
  btnOpenSettingsModal: document.getElementById("btnOpenSettingsModal"),
  settingsModal: document.getElementById("settingsModal"),
  btnCloseSettingsModal: document.getElementById("btnCloseSettingsModal"),
  btnSaveChat: document.getElementById("btnSaveChat"),
  btnExportChat: document.getElementById("btnExportChat"),
  btnClearChat: document.getElementById("btnClearChat"),
  chatMessages: document.getElementById("chatMessages"),
  welcomeHero: document.getElementById("welcomeHero"),
  spectrumThinkingBar: document.getElementById("spectrumThinkingBar"),
  spectrumInputShell: document.getElementById("spectrumInputShell"),
  chatForm: document.getElementById("chatForm"),
  userInput: document.getElementById("userInput"),
  btnSend: document.getElementById("btnSend"),
  savedCountBadge: document.getElementById("savedCountBadge"),
  savedChatsList: document.getElementById("savedChatsList"),
  personaPreset: document.getElementById("personaPreset"),
  systemPromptInput: document.getElementById("systemPromptInput"),
  useProxyToggle: document.getElementById("useProxyToggle"),
  apiKeyInput: document.getElementById("apiKeyInput"),
  apiModeLabel: document.getElementById("apiModeLabel"),
  // الصور والمحرر
  btnAttachImage: document.getElementById("btnAttachImage"),
  imageFileInput: document.getElementById("imageFileInput"),
  attachmentBar: document.getElementById("attachmentBar"),
  attachmentPreview: document.getElementById("attachmentPreview"),
  attachmentName: document.getElementById("attachmentName"),
  btnEditAttachedImage: document.getElementById("btnEditAttachedImage"),
  btnRemoveAttachment: document.getElementById("btnRemoveAttachment"),
  imageEditorModal: document.getElementById("imageEditorModal"),
  btnCloseEditor: document.getElementById("btnCloseEditor"),
  editorCanvas: document.getElementById("editorCanvas"),
  filterBrightness: document.getElementById("filterBrightness"),
  filterContrast: document.getElementById("filterContrast"),
  filterSaturate: document.getElementById("filterSaturate"),
  filterBlur: document.getElementById("filterBlur"),
  valBrightness: document.getElementById("valBrightness"),
  valContrast: document.getElementById("valContrast"),
  valSaturate: document.getElementById("valSaturate"),
  valBlur: document.getElementById("valBlur"),
  btnToggleGray: document.getElementById("btnToggleGray"),
  btnToggleSepia: document.getElementById("btnToggleSepia"),
  btnRotateRight: document.getElementById("btnRotateRight"),
  btnFlipH: document.getElementById("btnFlipH"),
  btnApplyEditedImage: document.getElementById("btnApplyEditedImage"),
  btnDownloadEdited: document.getElementById("btnDownloadEdited"),
  btnResetEditor: document.getElementById("btnResetEditor"),
  // المكالمة الصوتية
  btnStartCall: document.getElementById("btnStartCall"),
  voiceCallModal: document.getElementById("voiceCallModal"),
  callLangSelect: document.getElementById("callLangSelect"),
  callOrb: document.getElementById("callOrb"),
  callStatusLabel: document.getElementById("callStatusLabel"),
  callTimer: document.getElementById("callTimer"),
  callTranscript: document.getElementById("callTranscript"),
  btnToggleMute: document.getElementById("btnToggleMute"),
  btnToggleCallCamera: document.getElementById("btnToggleCallCamera"),
  btnFlipCallCamera: document.getElementById("btnFlipCallCamera"),
  callVideoContainer: document.getElementById("callVideoContainer"),
  callVideoPreview: document.getElementById("callVideoPreview"),
  btnEndCall: document.getElementById("btnEndCall")
};

// =========================================================================
// 9. إرفاق الصور ومحرر الصور السريع
// =========================================================================
const editorState = {
  sourceImg: null,
  brightness: 100,
  contrast: 100,
  saturate: 100,
  blur: 0,
  grayscale: false,
  sepia: false,
  rotation: 0,
  flipH: false
};

function clearPendingImage() {
  appState.pendingImage = null;
  el.imageFileInput.value = "";
  el.attachmentBar.classList.add("hidden");
  el.attachmentPreview.src = "";
}

function setPendingImage(name, mimeType, dataUrl) {
  const base64 = dataUrl.split(",")[1] || "";
  appState.pendingImage = { name, mimeType, base64, dataUrl };
  el.attachmentPreview.src = dataUrl;
  el.attachmentName.textContent = name;
  el.attachmentBar.classList.remove("hidden");
}

el.btnAttachImage.addEventListener("click", () => { if (typeof toggleToolsSheet === "function") toggleToolsSheet(); else el.imageFileInput.click(); });
el.btnRemoveAttachment.addEventListener("click", clearPendingImage);
el.imageFileInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => setPendingImage(file.name, file.type || "image/png", String(reader.result));
  reader.readAsDataURL(file);
});

// حالة أدوات الرسم والنص الإضافية لمحرر الصور الاحترافي
const editorExtra = {
  invert: false,
  tab: "filters",      // filters | draw | text
  drawMode: "brush",   // brush | rect | blur
  brushColor: "#ffffff",
  brushSize: 16,
  history: [],         // [{ type: 'stroke'|'rect'|'blur'|'text', ... }]
  activeStroke: null,
  activeRect: null
};

const edEl = {
  hint: document.getElementById("editorHint"),
  undo: document.getElementById("btnEditorUndo"),
  tabFilters: document.getElementById("editorTabFilters"),
  tabDraw: document.getElementById("editorTabDraw"),
  tabText: document.getElementById("editorTabText"),
  panelFilters: document.getElementById("editorPanelFilters"),
  panelDraw: document.getElementById("editorPanelDraw"),
  panelText: document.getElementById("editorPanelText"),
  btnInvert: document.getElementById("btnToggleInvert"),
  btnPresetScan: document.getElementById("btnPresetScan"),
  btnBrush: document.getElementById("btnDrawModeBrush"),
  btnRect: document.getElementById("btnDrawModeRect"),
  btnBlur: document.getElementById("btnDrawModeBlur"),
  brushColor: document.getElementById("editorBrushColor"),
  brushSize: document.getElementById("editorBrushSize"),
  valBrushSize: document.getElementById("valBrushSize"),
  btnClearDrawings: document.getElementById("btnClearDrawings"),
  textInput: document.getElementById("editorTextInput"),
  textColor: document.getElementById("editorTextColor"),
  textBgColor: document.getElementById("editorTextBgColor"),
  textHasBg: document.getElementById("editorTextHasBg"),
  textSize: document.getElementById("editorTextSize"),
  valTextSize: document.getElementById("valTextSize"),
  btnClearTexts: document.getElementById("btnClearTexts")
};

function getCanvasPoint(e) {
  const rect = el.editorCanvas.getBoundingClientRect();
  const scaleX = el.editorCanvas.width / rect.width;
  const scaleY = el.editorCanvas.height / rect.height;
  return {
    x: (e.clientX - rect.left) * scaleX,
    y: (e.clientY - rect.top) * scaleY
  };
}

function setEditorTab(tab) {
  editorExtra.tab = tab;
  const tabs = [
    [edEl.tabFilters, edEl.panelFilters, "filters"],
    [edEl.tabDraw, edEl.panelDraw, "draw"],
    [edEl.tabText, edEl.panelText, "text"]
  ];
  tabs.forEach(([btn, panel, key]) => {
    if (!btn || !panel) return;
    const active = key === tab;
    panel.classList.toggle("hidden", !active);
    btn.className = active
      ? "py-1.5 rounded-lg bg-indigo-600 text-white font-bold transition-colors"
      : "py-1.5 rounded-lg text-zinc-300 hover:bg-zinc-800 font-semibold transition-colors";
  });
  if (el.editorCanvas) {
    el.editorCanvas.style.cursor = tab === "draw" ? "crosshair" : tab === "text" ? "text" : "default";
  }
  if (edEl.hint) {
    if (tab === "draw") {
      edEl.hint.textContent = "اسحب بإصبعك أو بالماوس فوق الصورة للرسم أو التغطية أو الطمس";
      edEl.hint.classList.remove("hidden");
    } else if (tab === "text") {
      edEl.hint.textContent = "اكتب النص في المربع ثم اضغط في أي مكان فوق الصورة لوضعه";
      edEl.hint.classList.remove("hidden");
    } else {
      edEl.hint.classList.add("hidden");
    }
  }
}

function setDrawMode(mode) {
  editorExtra.drawMode = mode;
  [[edEl.btnBrush, "brush"], [edEl.btnRect, "rect"], [edEl.btnBlur, "blur"]].forEach(([btn, key]) => {
    if (!btn) return;
    const active = key === mode;
    btn.className = active
      ? "py-1.5 rounded-xl bg-indigo-950 border border-indigo-500 text-indigo-200 font-bold"
      : "py-1.5 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-200 font-semibold";
  });
}

function drawOverlayItem(ctx, item) {
  if (item.type === "stroke" && item.points.length > 0) {
    ctx.save();
    ctx.strokeStyle = item.color;
    ctx.lineWidth = item.size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(item.points[0].x, item.points[0].y);
    for (let i = 1; i < item.points.length; i++) {
      ctx.lineTo(item.points[i].x, item.points[i].y);
    }
    ctx.stroke();
    ctx.restore();
  } else if (item.type === "rect") {
    ctx.save();
    ctx.fillStyle = item.color;
    ctx.fillRect(item.x, item.y, item.w, item.h);
    ctx.restore();
  } else if (item.type === "blur") {
    const x = Math.round(Math.min(item.x, item.x + item.w));
    const y = Math.round(Math.min(item.y, item.y + item.h));
    const w = Math.max(4, Math.round(Math.abs(item.w)));
    const h = Math.max(4, Math.round(Math.abs(item.h)));
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.filter = "blur(12px)";
    ctx.drawImage(el.editorCanvas, 0, 0);
    ctx.restore();
  } else if (item.type === "text") {
    ctx.save();
    ctx.font = `700 ${item.size}px "Cairo", "Segoe UI", Tahoma, Arial, sans-serif`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    const metrics = ctx.measureText(item.text);
    const padX = 12;
    const padY = 8;
    const boxW = metrics.width + padX * 2;
    const boxH = item.size + padY * 2;
    if (item.hasBg) {
      ctx.fillStyle = item.bgColor;
      ctx.fillRect(item.x - boxW / 2, item.y - boxH / 2, boxW, boxH);
    }
    ctx.fillStyle = item.color;
    ctx.fillText(item.text, item.x, item.y);
    ctx.restore();
  }
}

function renderEditorCanvas() {
  if (!editorState.sourceImg) return;
  const img = editorState.sourceImg;
  const canvas = el.editorCanvas;
  const ctx = canvas.getContext("2d");
  const rad = (editorState.rotation * Math.PI) / 180;
  const swap = editorState.rotation % 180 !== 0;
  const scale = Math.min(1, 900 / Math.max(img.width, img.height));
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);

  canvas.width = swap ? h : w;
  canvas.height = swap ? w : h;

  ctx.save();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.filter = `brightness(${editorState.brightness}%) contrast(${editorState.contrast}%) saturate(${editorState.saturate}%) blur(${editorState.blur}px) grayscale(${editorState.grayscale ? 100 : 0}%) sepia(${editorState.sepia ? 100 : 0}%) invert(${editorExtra.invert ? 100 : 0}%)`;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(rad);
  ctx.scale(editorState.flipH ? -1 : 1, 1);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();

  for (const item of editorExtra.history) {
    drawOverlayItem(ctx, item);
  }
  if (editorExtra.activeStroke) drawOverlayItem(ctx, editorExtra.activeStroke);
  if (editorExtra.activeRect) drawOverlayItem(ctx, editorExtra.activeRect);
}

function resetEditorControls() {
  Object.assign(editorState, { brightness: 100, contrast: 100, saturate: 100, blur: 0, grayscale: false, sepia: false, rotation: 0, flipH: false });
  editorExtra.invert = false;
  editorExtra.history = [];
  editorExtra.activeStroke = null;
  editorExtra.activeRect = null;
  el.filterBrightness.value = 100;
  el.filterContrast.value = 100;
  el.filterSaturate.value = 100;
  el.filterBlur.value = 0;
  el.valBrightness.textContent = "100%";
  el.valContrast.textContent = "100%";
  el.valSaturate.textContent = "100%";
  el.valBlur.textContent = "0px";
  el.btnToggleGray.classList.remove("border-indigo-500", "bg-indigo-950");
  el.btnToggleSepia.classList.remove("border-indigo-500", "bg-indigo-950");
  edEl.btnInvert?.classList.remove("border-indigo-500", "bg-indigo-950");
  setEditorTab("filters");
  setDrawMode("brush");
  renderEditorCanvas();
}

el.btnEditAttachedImage.addEventListener("click", () => {
  if (!appState.pendingImage) return;
  const img = new Image();
  img.onload = () => {
    editorState.sourceImg = img;
    resetEditorControls();
    el.imageEditorModal.classList.remove("hidden");
    if (window.lucide) window.lucide.createIcons();
  };
  img.src = appState.pendingImage.dataUrl;
});
el.btnCloseEditor.addEventListener("click", () => el.imageEditorModal.classList.add("hidden"));
el.btnResetEditor.addEventListener("click", resetEditorControls);
edEl.undo?.addEventListener("click", () => { editorExtra.history.pop(); renderEditorCanvas(); });

edEl.tabFilters?.addEventListener("click", () => setEditorTab("filters"));
edEl.tabDraw?.addEventListener("click", () => setEditorTab("draw"));
edEl.tabText?.addEventListener("click", () => setEditorTab("text"));

edEl.btnBrush?.addEventListener("click", () => setDrawMode("brush"));
edEl.btnRect?.addEventListener("click", () => setDrawMode("rect"));
edEl.btnBlur?.addEventListener("click", () => setDrawMode("blur"));

edEl.brushColor?.addEventListener("input", (e) => { editorExtra.brushColor = e.target.value; });
edEl.brushSize?.addEventListener("input", (e) => {
  editorExtra.brushSize = Number(e.target.value);
  if (edEl.valBrushSize) edEl.valBrushSize.textContent = `${editorExtra.brushSize}px`;
});
document.querySelectorAll("[data-quick-color]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const col = btn.getAttribute("data-quick-color");
    editorExtra.brushColor = col;
    if (edEl.brushColor) edEl.brushColor.value = col;
  });
});
edEl.textSize?.addEventListener("input", (e) => {
  if (edEl.valTextSize) edEl.valTextSize.textContent = `${e.target.value}px`;
});
edEl.btnClearDrawings?.addEventListener("click", () => {
  editorExtra.history = editorExtra.history.filter((item) => item.type === "text");
  renderEditorCanvas();
});
edEl.btnClearTexts?.addEventListener("click", () => {
  editorExtra.history = editorExtra.history.filter((item) => item.type !== "text");
  renderEditorCanvas();
});

// التفاعل باللمس والماوس فوق لوحة الرسم
el.editorCanvas.addEventListener("pointerdown", (e) => {
  const pt = getCanvasPoint(e);
  if (editorExtra.tab === "text") {
    const txt = edEl.textInput?.value.trim();
    if (!txt) {
      edEl.textInput?.focus();
      return;
    }
    editorExtra.history.push({
      type: "text",
      text: txt,
      x: pt.x,
      y: pt.y,
      color: edEl.textColor?.value || "#111827",
      bgColor: edEl.textBgColor?.value || "#ffffff",
      hasBg: Boolean(edEl.textHasBg?.checked),
      size: Number(edEl.textSize?.value || 26)
    });
    renderEditorCanvas();
    return;
  }
  if (editorExtra.tab !== "draw") return;
  el.editorCanvas.setPointerCapture?.(e.pointerId);
  if (editorExtra.drawMode === "brush") {
    editorExtra.activeStroke = {
      type: "stroke",
      color: editorExtra.brushColor,
      size: editorExtra.brushSize,
      points: [pt]
    };
  } else {
    editorExtra.activeRect = {
      type: editorExtra.drawMode === "blur" ? "blur" : "rect",
      color: editorExtra.brushColor,
      x: pt.x,
      y: pt.y,
      w: 0,
      h: 0
    };
  }
  renderEditorCanvas();
});

el.editorCanvas.addEventListener("pointermove", (e) => {
  if (!editorExtra.activeStroke && !editorExtra.activeRect) return;
  const pt = getCanvasPoint(e);
  if (editorExtra.activeStroke) {
    editorExtra.activeStroke.points.push(pt);
  } else if (editorExtra.activeRect) {
    editorExtra.activeRect.w = pt.x - editorExtra.activeRect.x;
    editorExtra.activeRect.h = pt.y - editorExtra.activeRect.y;
  }
  renderEditorCanvas();
});

const finishEditorPointer = () => {
  if (editorExtra.activeStroke) {
    editorExtra.history.push(editorExtra.activeStroke);
    editorExtra.activeStroke = null;
    renderEditorCanvas();
  }
  if (editorExtra.activeRect) {
    if (Math.abs(editorExtra.activeRect.w) > 3 || Math.abs(editorExtra.activeRect.h) > 3) {
      editorExtra.history.push(editorExtra.activeRect);
    }
    editorExtra.activeRect = null;
    renderEditorCanvas();
  }
};
el.editorCanvas.addEventListener("pointerup", finishEditorPointer);
el.editorCanvas.addEventListener("pointercancel", finishEditorPointer);

el.filterBrightness.addEventListener("input", (e) => { editorState.brightness = Number(e.target.value); el.valBrightness.textContent = `${editorState.brightness}%`; renderEditorCanvas(); });
el.filterContrast.addEventListener("input", (e) => { editorState.contrast = Number(e.target.value); el.valContrast.textContent = `${editorState.contrast}%`; renderEditorCanvas(); });
el.filterSaturate.addEventListener("input", (e) => { editorState.saturate = Number(e.target.value); el.valSaturate.textContent = `${editorState.saturate}%`; renderEditorCanvas(); });
el.filterBlur.addEventListener("input", (e) => { editorState.blur = Number(e.target.value); el.valBlur.textContent = `${editorState.blur}px`; renderEditorCanvas(); });
el.btnToggleGray.addEventListener("click", () => {
  editorState.grayscale = !editorState.grayscale;
  el.btnToggleGray.classList.toggle("border-indigo-500", editorState.grayscale);
  el.btnToggleGray.classList.toggle("bg-indigo-950", editorState.grayscale);
  renderEditorCanvas();
});
el.btnToggleSepia.addEventListener("click", () => {
  editorState.sepia = !editorState.sepia;
  el.btnToggleSepia.classList.toggle("border-indigo-500", editorState.sepia);
  el.btnToggleSepia.classList.toggle("bg-indigo-950", editorState.sepia);
  renderEditorCanvas();
});
edEl.btnInvert?.addEventListener("click", () => {
  editorExtra.invert = !editorExtra.invert;
  edEl.btnInvert.classList.toggle("border-indigo-500", editorExtra.invert);
  edEl.btnInvert.classList.toggle("bg-indigo-950", editorExtra.invert);
  renderEditorCanvas();
});
edEl.btnPresetScan?.addEventListener("click", () => {
  editorState.brightness = 112;
  editorState.contrast = 148;
  editorState.saturate = 0;
  editorState.blur = 0;
  editorState.grayscale = true;
  el.filterBrightness.value = 112;
  el.filterContrast.value = 148;
  el.filterSaturate.value = 0;
  el.filterBlur.value = 0;
  el.valBrightness.textContent = "112%";
  el.valContrast.textContent = "148%";
  el.valSaturate.textContent = "0%";
  el.valBlur.textContent = "0px";
  el.btnToggleGray.classList.add("border-indigo-500", "bg-indigo-950");
  renderEditorCanvas();
});
el.btnRotateRight.addEventListener("click", () => { editorState.rotation = (editorState.rotation + 90) % 360; renderEditorCanvas(); });
el.btnFlipH.addEventListener("click", () => { editorState.flipH = !editorState.flipH; renderEditorCanvas(); });
el.btnApplyEditedImage.addEventListener("click", () => {
  const editedUrl = el.editorCanvas.toDataURL("image/png");
  const baseName = (appState.pendingImage?.name || "image").replace(/\.[^.]+$/, "");
  setPendingImage(`${baseName}-edited.png`, "image/png", editedUrl);
  el.imageEditorModal.classList.add("hidden");
});
el.btnDownloadEdited.addEventListener("click", () => {
  const a = document.createElement("a");
  a.href = el.editorCanvas.toDataURL("image/png");
  a.download = `ai-teacher-edited-${Date.now()}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
});

// =========================================================================
// 10. وضع المكالمة الصوتية المباشرة
// =========================================================================
const MAX_CALL_SECONDS = 120; // حد زمني آمن للمكالمة (دقيقتان) للحفاظ على الرصيد
const callState = {
  active: false,
  muted: false,
  cameraOn: false,
  facingMode: "environment",
  stream: null,
  recognition: null,
  timerId: null,
  seconds: 0,
  voiceEngine: "natural"
};

function stopCallCamera() {
  if (callState.stream) {
    callState.stream.getTracks().forEach(t => { try { t.stop(); } catch {} });
    callState.stream = null;
  }
  callState.cameraOn = false;
  if (el.callVideoPreview) el.callVideoPreview.srcObject = null;
  el.callVideoContainer?.classList.add("hidden");
  el.callOrb?.classList.remove("hidden");
  if (el.btnToggleCallCamera) {
    el.btnToggleCallCamera.innerHTML = '<i data-lucide="video-off" class="w-6 h-6"></i>';
    el.btnToggleCallCamera.classList.remove("bg-blue-600", "text-white", "border-blue-500");
    if (window.lucide) window.lucide.createIcons();
  }
}

async function startCallCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    el.callTranscript.textContent = "المتصفح لا يدعم فتح الكاميرا هنا.";
    return;
  }
  stopCallCamera();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: callState.facingMode, width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false
    });
    callState.stream = stream;
    callState.cameraOn = true;
    if (el.callVideoPreview) el.callVideoPreview.srcObject = stream;
    el.callVideoContainer?.classList.remove("hidden");
    el.callOrb?.classList.add("hidden");
    if (el.btnToggleCallCamera) {
      el.btnToggleCallCamera.innerHTML = '<i data-lucide="video" class="w-6 h-6"></i>';
      el.btnToggleCallCamera.classList.add("bg-blue-600", "text-white", "border-blue-500");
      if (window.lucide) window.lucide.createIcons();
    }
  } catch {
    el.callTranscript.textContent = "تعذّر فتح الكاميرا. تأكد من السماح للمتصفح بالوصول إلى الكاميرا.";
  }
}

function captureCallFrame() {
  if (!callState.cameraOn || !el.callVideoPreview || !el.callVideoPreview.videoWidth) return null;
  const vw = el.callVideoPreview.videoWidth;
  const vh = el.callVideoPreview.videoHeight;
  const maxW = 640;
  const scale = vw > maxW ? (maxW / vw) : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(vw * scale);
  canvas.height = Math.round(vh * scale);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(el.callVideoPreview, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
  const commaIdx = dataUrl.indexOf(",");
  return {
    name: "camera-frame.jpg",
    mimeType: "image/jpeg",
    base64: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : "",
    dataUrl
  };
}

function formatCallTime(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function setCallVisual(state, statusText) {
  el.callStatusLabel.textContent = statusText;
  el.callOrb.classList.toggle("is-speaking", state === "speaking");
}

const DIALECT_INSTRUCTIONS = {
  "ar-EG": "أجب باللهجة المصرية العامية المفهومة والواضحة، بأسلوب طبيعي وقصير ومناسب لمكالمة صوتية، بدون رموز أو إيموجي أو تنسيق ماركداون.",
  "ar-SA": "أجب باللهجة السعودية الخليجية المفهومة والواضحة، بأسلوب طبيعي وقصير ومناسب لمكالمة صوتية، بدون رموز أو إيموجي أو تنسيق ماركداون.",
  "ar-LB": "أجب باللهجة الشامية المفهومة والواضحة، بأسلوب طبيعي وقصير ومناسب لمكالمة صوتية، بدون رموز أو إيموجي أو تنسيق ماركداون.",
  "ar-MA": "أجب بلهجة مغاربية واضحة ومبسّطة ومفهومة، بأسلوب طبيعي وقصير ومناسب لمكالمة صوتية، بدون رموز أو إيموجي أو تنسيق ماركداون.",
  "ar-IQ": "أجب باللهجة العراقية الواضحة والمفهومة، بأسلوب طبيعي وقصير ومناسب لمكالمة صوتية، بدون رموز أو إيموجي أو تنسيق ماركداون.",
  "ar-001": "أجب باللغة العربية الفصحى السلسة والواضحة، بأسلوب قصير ومناسب لمكالمة صوتية، بدون رموز أو إيموجي أو تنسيق ماركداون.",
  "en-US": "Reply in clear, natural American English suitable for a voice call. Keep it concise, with no emojis, symbols, or markdown formatting.",
  "en-GB": "Reply in clear, natural British English suitable for a voice call. Keep it concise, with no emojis, symbols, or markdown formatting.",
  "fr-FR": "Répondez en français clair et naturel adapté à un appel vocal. Soyez concis, sans emojis ni formatage markdown.",
  "es-ES": "Responde en español claro y natural, breve y adecuado para una llamada de voz, sin emojis ni formato markdown.",
  "de-DE": "Antworte in klarem, natürlichem Deutsch, kurz und passend für ein Sprachgespräch, ohne Emojis oder Markdown.",
  "it-IT": "Rispondi in italiano chiaro e naturale, breve e adatto a una chiamata vocale, senza emoji né markdown.",
  "pt-BR": "Responda em português claro e natural, curto e adequado para chamada de voz, sem emojis ou markdown.",
  "tr-TR": "Sesli görüşmeye uygun, kısa, açık ve doğal Türkçe ile yanıt ver. Emoji veya markdown kullanma.",
  "ru-RU": "Отвечай на понятном и естественном русском языке, кратко и удобно для голосового звонка, без эмодзи и markdown.",
  "zh-CN": "请用清晰自然的简体中文简短回答，适合语音通话，不要使用表情符号或Markdown格式。",
  "ja-JP": "音声通話に適した自然で分かりやすい日本語で簡潔に答えてください。絵文字やMarkdownは使わないでください。",
  "ko-KR": "음성 통화에 어울리는 자연스럽고 명확한 한국어로 간결하게 답해주세요. 이모지와 마크다운은 사용하지 마세요."
};

const SPEECH_RATE_KEY = "ai_teacher_speech_rate_v1";
function getSpeechRate() {
  try {
    const val = parseFloat(localStorage.getItem(SPEECH_RATE_KEY));
    if (!Number.isNaN(val) && val >= 0.5 && val <= 1.8) return val;
  } catch {}
  return 1.0;
}
function saveSpeechRate(val) {
  const clamped = Math.max(0.5, Math.min(1.8, Number(val) || 1.0));
  try { localStorage.setItem(SPEECH_RATE_KEY, String(clamped)); } catch {}
  return clamped;
}

let cachedVoices = [];
if ("speechSynthesis" in window) {
  const loadVoices = () => { cachedVoices = window.speechSynthesis.getVoices() || []; };
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

function pickBestVoice(targetLang) {
  const voices = cachedVoices.length ? cachedVoices : (window.speechSynthesis?.getVoices?.() || []);
  if (!voices.length) return null;
  const langLower = targetLang.toLowerCase();
  const baseLang = langLower.split("-")[0];

  const scoreVoice = (v) => {
    const vl = (v.lang || "").toLowerCase();
    const vn = (v.name || "").toLowerCase();
    let score = 0;
    if (vl === langLower) score += 100;
    else if (vl.startsWith(baseLang)) score += 60;
    else return -1;
    if (v.localService) score += 30;
    if (/natural|neural|enhanced|premium/.test(vn)) score += 10;
    if (/online/.test(vn) && !v.localService) score -= 15;
    if (/ar-eg|egypt|shakir|salma/.test(vl + " " + vn) && langLower === "ar-eg") score += 20;
    if (/ar-sa|saudi|hamed|zariyah/.test(vl + " " + vn) && langLower === "ar-sa") score += 20;
    return score;
  };

  let best = null;
  let bestScore = -1;
  for (const v of voices) {
    const s = scoreVoice(v);
    if (s > bestScore) { bestScore = s; best = v; }
  }
  return best;
}

function cleanTextForSpeech(raw) {
  return String(raw || "")
    .replace(/```[\s\S]*?```/g, "يوجد مثال برمجي مكتوب أمامك في الشات.")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_`~#>|•\[\](){}]/g, " ")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function splitIntoSpeechChunks(text, maxLen = 170) {
  const sentences = text.split(/(?<=[.!?؟!\n،])\s+/).filter(Boolean);
  const chunks = [];
  let buf = "";
  for (const s of sentences) {
    if ((buf + " " + s).trim().length <= maxLen) {
      buf = (buf + " " + s).trim();
    } else {
      if (buf) chunks.push(buf);
      buf = s;
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}


let currentTtsAudio = null;

function stopNaturalTts() {
  if (currentTtsAudio) {
    try {
      currentTtsAudio.pause();
      currentTtsAudio.currentTime = 0;
    } catch {}
    currentTtsAudio = null;
  }
}

const ttsAudioCache = new Map();

const TTS_VOICE_KEY = "ai_teacher_tts_voice_v1";
const VALID_TTS_VOICES = new Set(["browser", "Aoede", "Kore", "Zephyr", "Puck", "Charon", "Fenrir"]);
function getSelectedTtsVoice() {
  try {
    const v = localStorage.getItem(TTS_VOICE_KEY) || "browser";
    return VALID_TTS_VOICES.has(v) ? v : "browser";
  } catch { return "browser"; }
}
function saveSelectedTtsVoice(v) {
  const clean = VALID_TTS_VOICES.has(v) ? v : "browser";
  try { localStorage.setItem(TTS_VOICE_KEY, clean); } catch {}
  return clean;
}

function trimForFastNaturalTts(text, maxLen = 280) {
  const cleaned = cleanTextForSpeech(text);
  if (cleaned.length <= maxLen) return cleaned;
  const slice = cleaned.slice(0, maxLen);
  const lastStop = Math.max(slice.lastIndexOf("."), slice.lastIndexOf("؟"), slice.lastIndexOf("!"), slice.lastIndexOf("،"), slice.lastIndexOf(","));
  return (lastStop > 80 ? slice.slice(0, lastStop + 1) : slice).trim();
}

window.__lastTtsError = "";
let sharedUnlockedAudio = null;
function unlockSharedAudio() {
  try {
    if (!sharedUnlockedAudio) {
      sharedUnlockedAudio = new Audio();
      sharedUnlockedAudio.preload = "auto";
    }
    // صمت قصير لفتح قفل الصوت على متصفحات الموبايل
    sharedUnlockedAudio.src = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
    sharedUnlockedAudio.play().catch(() => {});
  } catch {}
}

async function playNaturalTts(text, lang, onDone) {
  stopNaturalTts();
  window.__lastTtsError = "";
  const clean = trimForFastNaturalTts(text, 550);
  if (!clean) { if (onDone) onDone(); return true; }

  const voiceName = getSelectedTtsVoice();
  const cacheKey = `${voiceName}|${lang}|${clean}`;
  const dataUrlToBlobUrl = (dataUrl) => {
    try {
      const parts = dataUrl.split(",");
      const mimeMatch = parts[0].match(/:(.*?);/);
      const mime = mimeMatch ? mimeMatch[1] : "audio/wav";
      const bin = atob(parts[1] || "");
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return URL.createObjectURL(new Blob([arr], { type: mime }));
    } catch {
      return dataUrl;
    }
  };

  const playDataUrl = async (dataUrl) => {
    const blobUrl = dataUrlToBlobUrl(dataUrl);
    const isBlob = blobUrl.startsWith("blob:");
    const cleanup = () => { if (isBlob) { try { URL.revokeObjectURL(blobUrl); } catch {} } };
    const audio = sharedUnlockedAudio || new Audio();
    audio.pause();
    audio.src = blobUrl;
    audio.volume = 1.0;
    audio.muted = false;
    audio.playbackRate = getSpeechRate();
    audio.load();
    currentTtsAudio = audio;
    audio.onended = () => {
      cleanup();
      if (currentTtsAudio === audio) currentTtsAudio = null;
      if (onDone) onDone();
    };
    audio.onerror = () => {
      cleanup();
      window.__lastTtsError = "AUDIO_DECODE_ERROR";
      if (currentTtsAudio === audio) currentTtsAudio = null;
      if (onDone) onDone();
    };
    try {
      await audio.play();
      return true;
    } catch (e) {
      cleanup();
      window.__lastTtsError = `PLAY_BLOCKED: ${e?.name || "error"}`;
      return false;
    }
  };

  if (ttsAudioCache.has(cacheKey)) {
    try { return await playDataUrl(ttsAudioCache.get(cacheKey)); } catch { return false; }
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: clean, lang, voiceName }),
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!res.ok) {
        let srvMsg = "";
        try { const errJ = await res.json(); srvMsg = errJ?.error || ""; } catch {}
        window.__lastTtsError = `HTTP ${res.status}${srvMsg ? " — " + String(srvMsg).slice(0, 90) : ""}`;
        if (attempt === 0 && [502, 503, 504].includes(res.status)) {
          await new Promise((r) => setTimeout(r, 450));
          continue;
        }
        return false;
      }
      const data = await res.json();
      if (!data?.audioBase64) { window.__lastTtsError = "NO_AUDIO_DATA"; return false; }
      const dataUrl = `data:${data.mimeType || "audio/wav"};base64,${data.audioBase64}`;
      if (ttsAudioCache.size > 32) {
        const firstKey = ttsAudioCache.keys().next().value;
        ttsAudioCache.delete(firstKey);
      }
      ttsAudioCache.set(cacheKey, dataUrl);
      return await playDataUrl(dataUrl);
    } catch (err) {
      clearTimeout(timer);
      window.__lastTtsError = err?.name === "AbortError" ? "TIMEOUT_15S" : `NET_ERROR: ${err?.message || "failed"}`;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 450));
        continue;
      }
      return false;
    }
  }
  return false;
}

function stopSpeechOutput() {
  stopNaturalTts();
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
}

const NATURAL_DAILY_CAP = 25;
const NATURAL_USAGE_KEY = "ai_teacher_natural_voice_usage_v1";
function getNaturalUsageToday() {
  try {
    const d = JSON.parse(localStorage.getItem(NATURAL_USAGE_KEY) || "{}");
    return d.day === new Date().toDateString() ? (Number(d.count) || 0) : 0;
  } catch { return 0; }
}
function bumpNaturalUsage() {
  try {
    localStorage.setItem(NATURAL_USAGE_KEY, JSON.stringify({ day: new Date().toDateString(), count: getNaturalUsageToday() + 1 }));
  } catch {}
}
function showVoiceFallbackNotice(kind) {
  if (callState.voiceNoticeShown) return;
  callState.voiceNoticeShown = true;
  const isAr = (document.documentElement.lang || "ar").startsWith("ar");
  if (kind === "error") {
    createMessageBubble(
      "bot",
      isAr
        ? "ملحوظة صغيرة: حصلت مشكلة مؤقتة في الصوت الطبيعي، فكمّلنا بالصوت العادي عشان المكالمة تفضل شغالة. ده طبيعي ومفيش أي عطل."
        : "Quick note: the natural voice had a temporary issue, so we're continuing with the standard voice to keep your call going. Nothing is wrong.",
      isAr ? "تنبيه الصوت" : "Voice Notice"
    );
    return;
  }
  const daily = kind === "daily";
  createMessageBubble(
    "bot",
    isAr
      ? (daily
          ? "ملحوظة صغيرة: استخدمت حصتك اليومية من الصوت الطبيعي (" + NATURAL_DAILY_CAP + " رد)، فكمّلنا بالصوت الافتراضي المجاني. ده طبيعي ومفيش أي عطل، والصوت الطبيعي هيرجعلك بكرة."
          : "ملحوظة صغيرة: الصوت الطبيعي المجاني وصل لحده المؤقت، فكمّلنا بالصوت الافتراضي المجاني عشان المكالمة تفضل شغالة. ده طبيعي ومفيش أي عطل، والصوت الطبيعي هيرجع تلقائيًا لما الرصيد يتجدد.")
      : (daily
          ? "Quick note: you've used today's natural-voice allowance (" + NATURAL_DAILY_CAP + " replies), so we're continuing with the free default voice. Nothing is wrong, and the natural voice will be back tomorrow."
          : "Quick note: the free natural voice has reached its temporary limit, so we're continuing with the free default voice to keep your call going. Nothing is wrong, and the natural voice will be back once the quota renews."),
    isAr ? "تنبيه الصوت" : "Voice Notice"
  );
}

function postQuotaReachedVoiceChoice() {
  if (window.__quotaChoiceShownThisMinute) return;
  window.__quotaChoiceShownThisMinute = true;
  setTimeout(() => { window.__quotaChoiceShownThisMinute = false; }, 60000);

  const isAr = (document.documentElement.lang || "ar").startsWith("ar");
  const { bubble } = createMessageBubble(
    "bot",
    isAr
      ? "تم الوصول لحد الاستخدام المجاني للصوت الطبيعي مؤقتًا. تحبّي تستني لما الرصيد يتجدد ولا تكمّلي بالصوت الافتراضي مؤقتًا؟"
      : "The free natural voice quota is temporarily reached. Would you like to wait for renewal or continue with the default browser voice?",
    isAr ? "تنبيه الصوت" : "Voice Notice"
  );
  const actions = document.createElement("div");
  actions.className = "flex flex-wrap gap-2 mt-3";

  const btnWait = document.createElement("button");
  btnWait.type = "button";
  btnWait.className = "px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors";
  btnWait.textContent = isAr ? "سأنتظر تجديد الرصيد" : "Wait for quota renewal";
  btnWait.addEventListener("click", () => {
    callState.voiceEngine = "natural";
    actions.remove();
  });

  const btnUseDefault = document.createElement("button");
  btnUseDefault.type = "button";
  btnUseDefault.className = "px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 text-xs font-bold transition-colors";
  btnUseDefault.textContent = isAr ? "استخدام الصوت الافتراضي مؤقتًا" : "Use default voice temporarily";
  btnUseDefault.addEventListener("click", () => {
    saveSelectedTtsVoice("browser");
    const vs = document.getElementById("voiceNameSelect");
    const cvs = document.getElementById("callVoiceSelect");
    if (vs) vs.value = "browser";
    if (cvs) cvs.value = "browser";
    callState.voiceEngine = "browser";
    actions.remove();
    if (!callState.active) startVoiceCall("browser");
  });

  actions.appendChild(btnWait);
  actions.appendChild(btnUseDefault);
  bubble.appendChild(actions);
  el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
}

async function speakTextForCall(text, lang, onDone) {
  stopSpeechOutput();
  const clean = cleanTextForSpeech(text);
  if (!clean) { if (onDone) onDone(); return; }

  const isAr = (document.documentElement.lang || "ar").startsWith("ar");
  // يعمل صوت المتصفح الافتراضي مجانًا بلا حدود (كافتراضي أو بعد حد 25 رد يوميًا / HTTP 429)
  if (callState.voiceEngine === "browser" && "speechSynthesis" in window) {
    const cleanSpeech = _stripEmojisForSpeech(clean.replace(/https?:\/\/\S+/g, "")).slice(0, 3000);
    if (!cleanSpeech) { if (onDone) onDone(); return; }
    const targetLang = /[\u0600-\u06FF]/.test(cleanSpeech) ? "ar-SA" : (lang === "ar-001" ? "ar-SA" : (lang || "en-US"));
    const sentences = cleanSpeech.match(/[^.!?؟۔]+[.!?؟۔]?/g) || [cleanSpeech];
    const chunks = [];
    let cur = "";
    for (const sn of sentences) {
      if ((cur + sn).length > 180 && cur) { chunks.push(cur.trim()); cur = sn; } else cur += sn;
    }
    if (cur.trim()) chunks.push(cur.trim());
    const validChunks = chunks.filter((c) => c && c.length > 0);
    if (!validChunks.length) { if (onDone) onDone(); return; }

    const voices = (window.speechSynthesis.getVoices && window.speechSynthesis.getVoices()) || [];
    const voice = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(targetLang.slice(0, 2))) || null;
    // إذا كانت اللغة عربية والجهاز لا يحتوي على صوت عربي محلي، نحوّل تلقائيًا للصوت الطبيعي
    if (targetLang.startsWith("ar") && !voice && getNaturalUsageToday() < NATURAL_DAILY_CAP) {
      setCallVisual("thinking", isAr ? "جاري تجهيز الصوت العربي..." : "Preparing Arabic voice...");
      let ok = false;
      try { ok = await playNaturalTts(cleanSpeech, lang || "ar-EG", onDone); } catch {}
      if (ok) { bumpNaturalUsage(); return; }
    }
    const rawRate = parseFloat(localStorage.getItem("ai_teacher_speech_rate_v1"));
    const rate = Number.isFinite(rawRate) && rawRate >= 0.5 && rawRate <= 2 ? rawRate : 1;

    let idx = 0;
    let chunkTimer = null;
    setCallVisual("speaking", isAr ? "يتحدث بالصوت الافتراضي..." : "Speaking (default voice)...");
    const speakNext = () => {
      clearTimeout(chunkTimer);
      if (!callState.active || idx >= validChunks.length) {
        if (onDone) onDone();
        return;
      }
      const part = validChunks[idx++];
      let advanced = false;
      const advance = () => {
        if (advanced) return;
        advanced = true;
        clearTimeout(chunkTimer);
        speakNext();
      };
      const u = new SpeechSynthesisUtterance(part);
      u.lang = targetLang;
      if (voice) u.voice = voice;
      u.volume = 1;
      u.rate = rate;
      u.onend = advance;
      u.onerror = advance;
      chunkTimer = setTimeout(advance, Math.max(6000, part.length * 160));
      try {
        if (window.speechSynthesis.paused) window.speechSynthesis.resume();
        window.speechSynthesis.speak(u);
      } catch {
        advance();
      }
    };
    speakNext();
    return;
  }

  if (getNaturalUsageToday() >= NATURAL_DAILY_CAP && "speechSynthesis" in window) {
    showVoiceFallbackNotice("daily");
    callState.voiceEngine = "browser";
    await speakTextForCall(text, lang, onDone);
    return;
  }

  callState.timerPaused = true;
  setCallVisual("thinking", isAr ? "جاري تجهيز الصوت الطبيعي..." : "Preparing natural voice...");
  let playedNatural = false;
  try {
    playedNatural = await playNaturalTts(clean, lang, onDone);
  } finally {
    callState.timerPaused = false;
  }
  if (playedNatural) { bumpNaturalUsage(); return; }

  const lastErr = String(window.__lastTtsError || "");
  const is429 = lastErr.includes("HTTP 429");
  if ("speechSynthesis" in window) {
    const isRateLimitOnly = is429 && /يرجى الانتظار|rate|wait|per minute|retry/i.test(lastErr);
    showVoiceFallbackNotice(is429 ? "quota" : "error");
    callState.voiceEngine = "browser";
    await speakTextForCall(text, lang, onDone);
    callState.voiceEngine = (isRateLimitOnly || !is429) ? "natural" : "browser";
    return;
  }
  if (is429) {
    setCallVisual("idle", isAr ? "انتهى الحد المجاني مؤقتًا" : "Free quota reached");
    postQuotaReachedVoiceChoice();
  } else {
    setCallVisual("idle", isAr
      ? `تعذّر تشغيل الصوت الطبيعي (${window.__lastTtsError || "خطأ مؤقت"})`
      : `Natural voice error (${window.__lastTtsError || "temporary"})`);
  }
  if (onDone) onDone();
}

function startListeningCycle() {
  if (!callState.active || callState.muted) return;
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    el.callTranscript.textContent = "متصفحك لا يدعم التعرف الصوتي. استخدم Chrome أو Edge على الهاتف أو الكمبيوتر.";
    return;
  }
  try { callState.recognition?.stop(); } catch {}
  const rec = new SpeechRec();
  rec.lang = el.callLangSelect.value === "ar-001" ? "ar-SA" : el.callLangSelect.value;
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  callState.recognition = rec;
  setCallVisual("listening", "جاري الاستماع إليك...");

  let finished = false; // انتهت هذه الجلسة (نتيجة أو خطأ أو نهاية)
  const restart = (ms) => setTimeout(() => {
    if (callState.active && !callState.muted && !callState.processing && callState.recognition === rec) startListeningCycle();
  }, ms);

  rec.onresult = async (event) => {
    const transcript = event.results?.[0]?.[0]?.transcript?.trim();
    if (!transcript || !callState.active || finished) return;
    finished = true;
    try { rec.abort(); } catch {}
    callState.errStreak = 0;
    callState.processing = true;
    const frame = captureCallFrame();
    el.callTranscript.textContent = `أنت: «${transcript}»${frame ? " (مع لقطة من الكاميرا)" : ""}`;
    callState.timerPaused = true;
    setCallVisual("thinking", "جاري التفكير...");
    createMessageBubble("user", transcript, "", frame ? frame.dataUrl : null);
    const { bubble, metaEl } = createMessageBubble("bot", "جاري التفكير...", frame ? "مكالمة فيديو" : "مكالمة صوتية");
    const chosenLang = el.callLangSelect.value;
    const dialectHint = DIALECT_INSTRUCTIONS[chosenLang] || DIALECT_INSTRUCTIONS["ar-EG"];
    const callSystemPrompt = `${el.systemPromptInput.value}\n\n[تعليمات المكالمة الصوتية]: ${dialectHint} أجب بسرعة وبإيجاز واضح ومفيد في 2 إلى 4 جمل قصيرة ومباشرة تناسب المكالمة الصوتية، بدون مقدمات طويلة أو رموز برمجية أو علامات تنسيق.`;
    let result;
    try {
      result = await callLanguageModel(
        transcript, callSystemPrompt, el.apiKeyInput.value,
        el.useProxyToggle.checked, frame
      );
    } catch {
      result = { reply: "حصلت مشكلة مؤقتة في الاتصال. جرّب تقولها مرة تانية.", sourceNote: "خطأ في الاتصال" };
    } finally {
      callState.timerPaused = false;
    }
    bubble.innerHTML = formatBotMarkdown(result.reply);
    metaEl.textContent = `${result.sourceNote} • ${frame ? "مكالمة فيديو" : "مكالمة صوتية"}`;
    el.callTranscript.textContent = result.reply.replace(/[*`#]/g, "").trim();

    // لا نكرر الاستدعاء، ولا نترك المكالمة معلّقة لو لم ينتهِ الصوت أبدًا
    let doneCalled = false;
    const done = () => {
      if (doneCalled) return;
      doneCalled = true;
      clearTimeout(watchdog);
      callState.timerPaused = false;
      callState.processing = false;
      if (callState.active && !callState.muted) startListeningCycle();
    };
    const watchdog = setTimeout(done, 25000);
    Promise.resolve(speakTextForCall(result.reply, el.callLangSelect.value, done)).catch(done);
  };

  rec.onerror = (e) => {
    if (finished) return;
    finished = true;
    const code = (e && e.error) || "";
    if (code === "not-allowed" || code === "service-not-allowed" || code === "audio-capture") {
      callState.errStreak = 999;
      setCallVisual("idle", "الميكروفون غير متاح");
      el.callTranscript.textContent = "اسمح باستخدام الميكروفون من إعدادات المتصفح ثم ابدأ المكالمة من جديد.";
      return;
    }
    if (code === "aborted") return;
    callState.errStreak = (callState.errStreak || 0) + 1;
    if (callState.errStreak > 20) {
      setCallVisual("idle", "لا أسمع صوتًا");
      el.callTranscript.textContent = "لا أسمع صوتًا. اضغط زر الميكروفون مرتين لإعادة الاستماع أو ابدأ مكالمة جديدة.";
      return;
    }
    restart(450);
  };

  rec.onend = () => {
    if (finished) return;
    finished = true;
    restart(300);
  };

  try { rec.start(); } catch {
    callState.errStreak = (callState.errStreak || 0) + 1;
    if (callState.errStreak <= 20) restart(800);
  }
}

function updateCallTimerDisplay() {
  const remaining = Math.max(0, MAX_CALL_SECONDS - callState.seconds);
  el.callTimer.textContent = `المتبقي ${formatCallTime(remaining)}`;
  el.callTimer.classList.toggle("text-amber-400", remaining <= 20);
  el.callTimer.classList.toggle("text-zinc-400", remaining > 20);
}

function postCallEndedChoiceMessage() {
  const isAr = (document.documentElement.lang || "ar").startsWith("ar");
  const { bubble } = createMessageBubble(
    "bot",
    isAr
      ? "انتهى وقت المكالمة الصوتية (دقيقتان). يمكنك بدء مكالمة جديدة بالصوت الطبيعي في أي وقت."
      : "Your 2-minute voice call has ended. You can start a new call with the natural voice anytime.",
    isAr ? "تنبيه المكالمة" : "Call Notice"
  );
  const actions = document.createElement("div");
  actions.className = "flex flex-wrap gap-2 mt-3";

  const btnNatural = document.createElement("button");
  btnNatural.type = "button";
  btnNatural.className = "px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors";
  btnNatural.textContent = isAr ? "مكالمة جديدة بالصوت الطبيعي" : "New call with natural voice";
  btnNatural.addEventListener("click", () => startVoiceCall("natural"));

  actions.appendChild(btnNatural);
  bubble.appendChild(actions);
  el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
}

function startVoiceCall(engine) {
  unlockSharedAudio();
  try {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.getVoices();
    }
  } catch {}
  if (appState.mode !== "llm") toggleRulesMode(false);
  callState.active = true;
  callState.muted = false;
  callState.seconds = 0;
  callState.voiceNoticeShown = false;
  callState.timerPaused = false;
  callState.processing = false;
  callState.errStreak = 0;
  callState.voiceEngine = engine ? (engine === "browser" ? "browser" : "natural") : (getSelectedTtsVoice() === "browser" ? "browser" : "natural");
  stopCallCamera();
  updateCallTimerDisplay();
  el.callTranscript.textContent = "تحدّث الآن أو اضغط زر الكاميرا ليشرح لك AI Teacher ما تراه بصوته مباشرةً...";
  el.btnToggleMute.innerHTML = '<i data-lucide="mic" class="w-6 h-6"></i>';
  el.btnToggleMute.classList.remove("bg-amber-600", "text-white");
  el.voiceCallModal.classList.remove("hidden");
  if (window.lucide) window.lucide.createIcons();
  clearInterval(callState.timerId);
  callState.timerId = setInterval(() => {
    if (callState.timerPaused) return;
    callState.seconds += 1;
    updateCallTimerDisplay();
    if (callState.seconds >= MAX_CALL_SECONDS) {
      endVoiceCall();
      postCallEndedChoiceMessage();
    }
  }, 1000);
  startListeningCycle();
}

function endVoiceCall() {
  callState.active = false;
  callState.processing = false;
  callState.timerPaused = false;
  clearInterval(callState.timerId);
  try { callState.recognition?.stop(); } catch {}
  stopCallCamera();
  stopSpeechOutput();
  el.voiceCallModal.classList.add("hidden");
}

el.btnStartCall.addEventListener("click", () => startVoiceCall());
el.btnEndCall.addEventListener("click", endVoiceCall);
el.btnToggleCallCamera?.addEventListener("click", () => {
  if (callState.cameraOn) stopCallCamera();
  else startCallCamera();
});
el.btnFlipCallCamera?.addEventListener("click", () => {
  callState.facingMode = callState.facingMode === "environment" ? "user" : "environment";
  if (callState.cameraOn) startCallCamera();
});
el.btnToggleMute.addEventListener("click", () => {
  callState.muted = !callState.muted;
  if (callState.muted) {
    try { callState.recognition?.stop(); } catch {}
    setCallVisual("idle", "الميكروفون مكتوم");
    el.btnToggleMute.innerHTML = '<i data-lucide="mic-off" class="w-6 h-6"></i>';
    el.btnToggleMute.classList.add("bg-amber-600", "text-white");
  } else {
    el.btnToggleMute.innerHTML = '<i data-lucide="mic" class="w-6 h-6"></i>';
    el.btnToggleMute.classList.remove("bg-amber-600", "text-white");
    if (!callState.processing) startListeningCycle();
  }
});

// =========================================================================
// 11. القائمة الجانبية الحديثة + النوافذ المختصرة + الرسائل
// =========================================================================
function openDrawer() {
  el.settingsDrawer.classList.remove("translate-x-full");
  el.drawerBackdrop.classList.remove("hidden");
}

function closeDrawer() {
  el.settingsDrawer.classList.add("translate-x-full");
  el.drawerBackdrop.classList.add("hidden");
}

function toggleRulesMode(forceState) {
  const enableRules = typeof forceState === "boolean" ? forceState : appState.mode !== "rules";
  appState.mode = enableRules ? "rules" : "llm";
  el.rulesModePill.textContent = enableRules ? "مفعّل" : "مغلق";
  el.rulesModePill.className = enableRules
    ? "text-[11px] px-2 py-0.5 rounded-full bg-amber-950 text-amber-300 border border-amber-800/60"
    : "text-[11px] px-2 py-0.5 rounded-full bg-zinc-900 text-zinc-400 border border-zinc-800";
  el.statusDot.className = enableRules ? "w-2 h-2 rounded-full bg-amber-400" : "w-2 h-2 rounded-full bg-emerald-400";
}

function renderSavedChats(filterText = "") {
  const all = loadSavedChats();
  el.savedCountBadge.textContent = all.length;
  const q = filterText.trim().toLowerCase();
  const sortedAll = all.slice().sort((a, b) => {
    const pDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    if (pDiff !== 0) return pDiff;
    return (Number(b.updatedAtMs) || 0) - (Number(a.updatedAtMs) || 0);
  });
  const filtered = q ? sortedAll.filter(c => String(c.title || "").toLowerCase().includes(q)) : sortedAll;

  if (filtered.length === 0) {
    el.savedChatsList.innerHTML = '<div class="px-3 py-6 text-center text-xs text-zinc-500">لا توجد محادثات محفوظة بعد</div>';
    return;
  }

  el.savedChatsList.innerHTML = filtered.map(item => {
    const isActive = item.id === appState.activeChatId;
    const isPinned = Boolean(item.pinned);
    return `
      <div class="group flex items-center justify-between gap-1.5 px-3 py-2 rounded-full cursor-pointer transition-colors ${isActive ? "bg-zinc-900 text-white" : "text-zinc-300 hover:bg-zinc-900/70"}" data-load-id="${item.id}">
        <span class="truncate text-sm font-medium flex-1 min-w-0">${isPinned ? "📌 " : ""}${escapeHtml(item.title)}</span>
        <div class="flex items-center gap-0.5 shrink-0">
          <button type="button" data-pin-id="${item.id}" aria-label="تثبيت" title="${isPinned ? "إلغاء التثبيت" : "تثبيت"}" class="opacity-80 sm:opacity-60 group-hover:opacity-100 p-1.5 sm:p-1 rounded-full hover:bg-zinc-800 ${isPinned ? "text-amber-400 opacity-100" : "hover:text-amber-300"} transition-opacity">
            <i data-lucide="pin" class="w-3.5 h-3.5 pointer-events-none"></i>
          </button>
          <button type="button" data-rename-id="${item.id}" aria-label="إعادة تسمية" title="إعادة تسمية" class="opacity-80 sm:opacity-60 group-hover:opacity-100 p-1.5 sm:p-1 rounded-full hover:bg-zinc-800 hover:text-sky-400 transition-opacity">
            <i data-lucide="pencil" class="w-3.5 h-3.5 pointer-events-none"></i>
          </button>
          <button type="button" data-delete-id="${item.id}" aria-label="حذف" title="حذف" class="opacity-80 sm:opacity-60 group-hover:opacity-100 p-1.5 sm:p-1 rounded-full hover:bg-zinc-800 hover:text-rose-400 transition-opacity">
            <i data-lucide="trash-2" class="w-3.5 h-3.5 pointer-events-none"></i>
          </button>
        </div>
      </div>
    `;
  }).join("");

  el.savedChatsList.querySelectorAll("[data-load-id]").forEach(row => {
    row.addEventListener("click", (e) => {
      if (e.target.closest("[data-delete-id],[data-pin-id],[data-rename-id]")) return;
      const target = loadSavedChats().find(c => c.id === row.dataset.loadId);
      if (!target) return;
      openSavedChat(target);
      closeDrawer();
    });
  });

  el.savedChatsList.querySelectorAll("[data-pin-id]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const pinId = btn.dataset.pinId;
      const list = loadSavedChats();
      const idx = list.findIndex(c => c.id === pinId);
      if (idx === -1) return;
      list[idx] = { ...list[idx], pinned: !list[idx].pinned };
      persistSavedChats(list);
      renderSavedChats(el.chatSearchInput?.value || "");
    });
  });

  el.savedChatsList.querySelectorAll("[data-rename-id]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const renId = btn.dataset.renameId;
      const list = loadSavedChats();
      const idx = list.findIndex(c => c.id === renId);
      if (idx === -1) return;
      const nextTitle = (prompt("اكتب الاسم الجديد للمحادثة:", list[idx].title || "") || "").trim().slice(0, 60);
      if (!nextTitle) return;
      list[idx] = { ...list[idx], title: nextTitle, updatedAtMs: Date.now() };
      persistSavedChats(list);
      renderSavedChats(el.chatSearchInput?.value || "");
      if (typeof window.__aiTeacherSyncOneChat === "function") {
        window.__aiTeacherSyncOneChat(list[idx]);
      }
    });
  });

  el.savedChatsList.querySelectorAll("[data-delete-id]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      e.preventDefault();
      const delId = btn.dataset.deleteId;
      const filteredList = loadSavedChats().filter(c => c.id !== delId);
      persistSavedChats(filteredList);
      if (appState.activeChatId === delId) setActiveChatId(null);
      renderSavedChats(el.chatSearchInput?.value || "");
      if (typeof window.__aiTeacherDeleteOneChat === "function") {
        window.__aiTeacherDeleteOneChat(delId);
      }
    });
  });

  if (window.lucide) window.lucide.createIcons();
}

function clearChatUiOnly() {
  Array.from(el.chatMessages.children).forEach(child => {
    if (child.id !== "welcomeHero") child.remove();
  });
}

function openSavedChat(target) {
  if (!target) return;
  setActiveChatId(target.id);
  appState.conversationHistory = Array.isArray(target.history) ? target.history.map(t => ({ ...t })) : [];
  clearChatUiOnly();
  for (const turn of appState.conversationHistory) {
    createMessageBubble(turn.role === "user" ? "user" : "bot", getTurnText(turn), "");
  }
  renderSavedChats(el.chatSearchInput?.value || "");
}

function startNewChat() {
  setActiveChatId(null);
  appState.conversationHistory = [];
  clearPendingImage();
  clearChatUiOnly();
  if (el.welcomeHero) el.welcomeHero.classList.remove("hidden");
  renderSavedChats(el.chatSearchInput?.value || "");
  closeDrawer();
}


// ===== دعم قراءة وتصدير ملفات PDF (مجاني 100% داخل المتصفح مع دعم كامل للعربية RTL) =====
const PDFJS_CDN = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
const PDFJS_WORKER_CDN = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
let pdfJsLoadingPromise = null;

function loadPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (pdfJsLoadingPromise) return pdfJsLoadingPromise;
  pdfJsLoadingPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = PDFJS_CDN;
    script.async = true;
    script.onload = () => {
      if (window.pdfjsLib) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_CDN;
        resolve(window.pdfjsLib);
      } else {
        reject(new Error("تعذر تحميل محرك قراءة PDF"));
      }
    };
    script.onerror = () => {
      pdfJsLoadingPromise = null;
      reject(new Error("تعذر الاتصال لتحميل محرك قراءة PDF"));
    };
    document.head.appendChild(script);
  });
  return pdfJsLoadingPromise;
}

async function extractTextFromPdfFile(file, maxPages = 30, maxChars = 14000) {
  const pdfjsLib = await loadPdfJs();
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const pagesToRead = Math.min(pdf.numPages, maxPages);
  const chunks = [];
  let totalLen = 0;

  for (let i = 1; i <= pagesToRead; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s{2,}/g, " ")
      .trim();
    if (pageText) {
      const block = `[صفحة ${i}]\n${pageText}`;
      chunks.push(block);
      totalLen += block.length;
      if (totalLen >= maxChars) break;
    }
  }

  return {
    text: chunks.join("\n\n").slice(0, maxChars),
    totalPages: pdf.numPages,
    pagesRead: pagesToRead
  };
}

function exportBubbleAsPdf(bubbleEl, title = "AI Teacher") {
  if (bubbleEl?.dataset?.streaming === "1") {
    alert("استنى لحظة لحد ما الرد يخلص بالكامل وبعدين اضغط PDF.");
    return;
  }
  const cloned = document.createElement("div");
  if (bubbleEl?.dataset?.fullMarkdown) {
    cloned.innerHTML = formatBotMarkdown(bubbleEl.dataset.fullMarkdown);
  } else {
    cloned.innerHTML = bubbleEl.innerHTML;
  }
  cloned.querySelectorAll("button, .animate-pulse").forEach((b) => b.remove());
  // استخراج أول عنوان تلقائياً ليظهر في الغلاف العلوي
  const firstHeading = cloned.querySelector("h1, h2");
  let docTitle = title;
  if (firstHeading && firstHeading.textContent.trim()) {
    docTitle = firstHeading.textContent.trim();
    firstHeading.remove();
  }
  const safeFileTitle = docTitle
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/[()\[\]{}+*?:;"'<>|/\\]+/g, " ")
    .replace(/\.{2,}/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60) || "AI_Teacher_Guide";
  const contentHtml = cloned.innerHTML;
  const nowStr = new Date().toLocaleDateString("ar-EG", {
    year: "numeric",
    month: "long",
    day: "numeric"
  });

  const isRtl = document.documentElement.dir !== "ltr";
  const printDoc = `<!DOCTYPE html>
<html lang="${isRtl ? "ar" : "en"}" dir="${isRtl ? "rtl" : "ltr"}">
<head>
  <meta charset="UTF-8" />
  <title>${safeFileTitle.replace(/</g, "&lt;")}</title>
  <style>
    @page {
      size: A4;
      margin: 12mm 13mm 15mm 13mm;
      @bottom-right {
        content: "تم الإنشاء بواسطة AI Teacher";
        font-family: "Cairo", "Segoe UI", Tahoma, Arial, sans-serif;
        font-size: 9px;
        color: #64748b;
      }
      @bottom-left {
        content: "صفحة " counter(page) " من " counter(pages) " • ai-teacher-backend-kappa.vercel.app";
        font-family: "Cairo", "Segoe UI", Tahoma, Arial, sans-serif;
        font-size: 9px;
        color: #64748b;
        direction: ltr;
      }
    }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body {
      font-family: "Cairo", "Segoe UI", Tahoma, Arial, sans-serif;
      color: #1e293b;
      background: #ffffff;
      line-height: 1.8;
      font-size: 13px;
      margin: 0;
      padding: 0;
    }
    .hero {
      background: linear-gradient(135deg, #0f172a 0%, #1e1b4b 58%, #312e81 100%);
      color: #ffffff;
      border-radius: 14px;
      padding: 20px 24px;
      margin-bottom: 18px;
      border: 1px solid #4338ca;
    }
    .hero-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 6px;
    }
    .badge {
      display: inline-block;
      background: rgba(255,255,255,0.14);
      border: 1px solid rgba(255,255,255,0.24);
      border-radius: 999px;
      padding: 2px 12px;
      font-size: 11px;
      font-weight: 700;
      color: #e0e7ff;
    }
    .hero-date { font-size: 11px; color: #cbd5e1; }
    .hero h1 { margin: 6px 0 4px; font-size: 20px; font-weight: 800; color: #ffffff; }
    .hero-sub { font-size: 11.5px; color: #c7d2fe; margin: 0; }
    .content h1, .content h2 {
      font-size: 15px; font-weight: 800; color: #1e1b4b !important;
      border-bottom: 2px solid #e0e7ff; padding-bottom: 4px; margin: 16px 0 8px;
    }
    .content h3 { font-size: 13.5px; font-weight: 700; color: #312e81 !important; margin: 12px 0 6px; }
    .content p { margin: 0 0 9px; }
    .content strong { color: #0f172a !important; }
    .content .ai-callout {
      background: #eef2ff !important;
      color: #1e293b !important;
      border-right: 4px solid #4f46e5;
      border-radius: 8px;
      padding: 8px 12px;
      margin: 9px 0;
      break-inside: avoid;
      font-size: 12px;
    }
    .content .ai-callout-code { background: #f8fafc !important; border: 1px solid #cbd5e1; border-right: 4px solid #334155; color: #334155 !important; }
    .content .ai-callout-real { background: #f0f9ff !important; border-right-color: #0284c7; color: #0c4a6e !important; }
    .content .ai-callout-green { background: #ecfdf5 !important; border-right-color: #059669; color: #064e3b !important; }
    .content .ai-callout-amber { background: #fffbeb !important; border-right-color: #d97706; color: #78350f !important; }
    .content hr { border: none; border-top: 1px solid #cbd5e1; margin: 12px 0; }
    .content .ai-svg-diagram {
      background: #0f172a !important;
      border-radius: 12px;
      padding: 12px;
      margin: 14px 0;
      text-align: center;
      break-inside: avoid;
    }
    .content .ai-svg-diagram svg {
      max-width: 100%;
      height: auto;
    }
    .content pre {
      background: #0f172a !important;
      color: #f8fafc !important;
      border-radius: 8px;
      padding: 11px 14px;
      direction: ltr;
      text-align: left;
      font-size: 11.5px;
      line-height: 1.6;
      white-space: pre-wrap;
      margin: 10px 0 14px;
      break-inside: avoid;
    }
    .content code {
      background: #eef2ff !important;
      color: #312e81 !important;
      padding: 1px 5px;
      border-radius: 4px;
      font-size: 11.5px;
      direction: ltr;
      unicode-bidi: embed;
    }
    .content pre code { background: none !important; color: inherit !important; padding: 0; }
    .content table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 12px; break-inside: avoid; }
    .content th { background: #0f172a !important; color: #ffffff !important; padding: 8px 10px; text-align: start; font-weight: 700; }
    .content td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: start; }
    .content tr:nth-child(even) td { background: #f8fafc !important; }
    .content a { color: #2563eb !important; text-decoration: underline; }
    .footer {
      margin-top: 22px;
      padding-top: 8px;
      border-top: 1px solid #cbd5e1;
      display: flex;
      justify-content: space-between;
      font-size: 10.5px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="hero">
    <div class="hero-top">
      <span class="badge">AI Teacher • مستند منسّق</span>
      <span class="hero-date">${nowStr}</span>
    </div>
    <h1>${docTitle.replace(/</g, "&lt;")}</h1>
    <p class="hero-sub">ملخص عملي منظم وجاهز للمذاكرة والطباعة</p>
  </div>
  <div class="content">${contentHtml}</div>
  <div class="footer">
    <span>تم الإنشاء بواسطة AI Teacher</span>
    <span>ai-teacher-backend-kappa.vercel.app</span>
  </div>
  <script>
    window.addEventListener("load", () => {
      setTimeout(() => { window.print(); }, 280);
    });
  </script>
</body>
</html>`;

  const win = window.open("", "_blank");
  if (win) {
    win.document.open();
    win.document.write(printDoc);
    win.document.close();
    return;
  }

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);
  const idoc = iframe.contentWindow.document;
  idoc.open();
  idoc.write(printDoc);
  idoc.close();
  setTimeout(() => {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } catch {}
    setTimeout(() => iframe.remove(), 2000);
  }, 350);
}

// ===== أدوات الرد: استمع + احفظ في الدفتر + أسئلة المتابعة السريعة =====
function _replyPlainText(bubble) {
  const c = bubble.cloneNode(true);
  c.querySelectorAll("pre, code, svg, img, button, iframe, input, textarea, select").forEach((n) => n.remove());
  return String(c.innerText || c.textContent || "").replace(/\s+/g, " ").trim();
}

let _readingBtn = null;
function _resetListenBtn(btn) {
  if (!btn) return;
  btn.innerHTML = '<i data-lucide="volume-2" class="w-3.5 h-3.5"></i><span>استمع</span>';
  btn.title = "استمع لهذا الرد";
  btn.classList.remove("text-sky-400", "border-sky-500/40", "bg-sky-950/40");
  btn.classList.add("text-zinc-400", "border-zinc-800/80", "bg-zinc-900/70");
  if (window.lucide) window.lucide.createIcons();
}
function _stopReadAloud() {
  try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch {}
  try { if (typeof stopNaturalTts === "function") stopNaturalTts(); } catch {}
  if (_readingBtn) { _resetListenBtn(_readingBtn); _readingBtn = null; }
}
function _stripEmojisForSpeech(str) {
  return String(str || "")
    .replace(/\p{Extended_Pictographic}/gu, " ")
    .replace(/[\u200D\uFE0E\uFE0F\u20E3\u{1F3FB}-\u{1F3FF}\u{1F1E6}-\u{1F1FF}]/gu, "")
    .replace(/[✓✔☑✗✘★☆•●○◆◇▶►■□]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function readAloudReply(bubble, btn) {
  if (!("speechSynthesis" in window)) return;
  if (_readingBtn === btn) { _stopReadAloud(); return; }
  _stopReadAloud();
  const clean = _stripEmojisForSpeech(_replyPlainText(bubble).replace(/https?:\/\/\S+/g, "")).slice(0, 3000);
  if (!clean) return;
  const lang = /[\u0600-\u06FF]/.test(clean) ? "ar-SA" : "en-US";
  // نقسّم النص إلى مقاطع قصيرة لأن بعض المتصفحات توقف القراءة الطويلة
  const sentences = clean.match(/[^.!?؟۔]+[.!?؟۔]?/g) || [clean];
  const chunks = []; let cur = "";
  for (const sn of sentences) {
    if ((cur + sn).length > 180 && cur) { chunks.push(cur.trim()); cur = sn; } else cur += sn;
  }
  if (cur.trim()) chunks.push(cur.trim());
  const voices = (window.speechSynthesis.getVoices && window.speechSynthesis.getVoices()) || [];
  const voice = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(lang.slice(0, 2)));
  _readingBtn = btn;
  btn.innerHTML = '<i data-lucide="square" class="w-3.5 h-3.5"></i><span>إيقاف</span>';
  btn.title = "إيقاف القراءة";
  btn.classList.remove("text-zinc-400", "border-zinc-800/80", "bg-zinc-900/70");
  btn.classList.add("text-sky-400", "border-sky-500/40", "bg-sky-950/40");
  if (window.lucide) window.lucide.createIcons();
  // إذا كان الرد عربيًا والجهاز لا يحتوي على حزمة صوت عربي، نستخدم الصوت الطبيعي تلقائيًا
  if (lang.startsWith("ar") && !voice && typeof playNaturalTts === "function") {
    playNaturalTts(clean.slice(0, 550), "ar-EG", () => { if (_readingBtn === btn) _stopReadAloud(); })
      .then((ok) => { if (!ok && _readingBtn === btn) _stopReadAloud(); })
      .catch(() => { if (_readingBtn === btn) _stopReadAloud(); });
    return;
  }
  let idx = 0;
  const next = () => {
    if (_readingBtn !== btn) return;            // تم الإيقاف
    if (idx >= chunks.length) { _stopReadAloud(); return; }
    const u = new SpeechSynthesisUtterance(chunks[idx++]);
    u.lang = lang; if (voice) u.voice = voice;
    try { const r = parseFloat(localStorage.getItem("ai_teacher_speech_rate_v1")); if (r >= 0.5 && r <= 2) u.rate = r; } catch {}
    u.onend = next; u.onerror = () => { if (_readingBtn === btn) _stopReadAloud(); };
    window.speechSynthesis.speak(u);
  };
  next();
}

document.getElementById("btnClearChat")?.addEventListener("click", _stopReadAloud);

function saveReplyToNotebook(bubble, btn) {
  const text = _replyPlainText(bubble);
  if (!text) return;
  const list = readNotebooks();
  const body = text.slice(0, 4000);
  if (!(list[0] && list[0].body === body)) {
    const title = text.slice(0, 40).replace(/[*#_`>]/g, "").trim() || "ملاحظة من المعلّم";
    list.unshift({ title, body, createdAt: new Date().toISOString() });
    saveNotebooks(list);
    try { renderNotebooks(); } catch {}
  }
  btn.innerHTML = '<i data-lucide="check" class="w-3 h-3 text-emerald-400"></i><span class="text-emerald-400">تم الحفظ</span>';
  if (window.lucide) window.lucide.createIcons();
}

function clearFollowUpChips() {
  const old = document.getElementById("followUpChips");
  if (old) old.remove();
}
function showFollowUpChips() {
  clearFollowUpChips();
  const last = el.chatMessages.lastElementChild;
  if (!last || !last.classList.contains("items-end")) return;   // آخر رسالة من المعلّم فقط
  const bubble = last.querySelector(".rounded-3xl");
  if (!bubble || bubble.querySelector("button, input, iframe, img")) return;
  if (_replyPlainText(bubble).length < 80) return;
  const row = document.createElement("div");
  row.id = "followUpChips";
  row.className = "flex flex-wrap gap-2 justify-end px-10 mt-2";
  [["بسّطها أكثر", "بسّط الشرح السابق أكثر بأسلوب بسيط ومختصر."],
   ["أعطني مثالًا", "أعطني مثالًا عمليًا على ما شرحته."],
   ["اختبرني", "اعمل لي اختبارًا قصيرًا من 3 أسئلة على ما شرحته."]].forEach(([label, prompt]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "text-[12px] px-3 py-1.5 rounded-full bg-zinc-900 hover:bg-indigo-950 border border-zinc-700 hover:border-indigo-500 text-zinc-300 hover:text-indigo-200 transition-colors";
    b.textContent = label;
    b.addEventListener("click", () => { clearFollowUpChips(); handleSendMessage(prompt); });
    row.appendChild(b);
  });
  el.chatMessages.appendChild(row);
  el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
}

function createMessageBubble(sender, initialText = "", meta = "", imageDataUrl = null) {
  if (el.welcomeHero) el.welcomeHero.classList.add("hidden");

  const isUser = sender === "user";
  const wrapper = document.createElement("div");
  wrapper.className = `flex flex-col w-full min-w-0 ${isUser ? "items-start" : "items-end"}`;

  const row = document.createElement("div");
  row.className = `flex items-start gap-2.5 max-w-[92%] min-w-0 ${isUser ? "flex-row" : "flex-row-reverse"}`;

  const avatar = document.createElement("div");
  avatar.className = isUser
    ? "w-8 h-8 rounded-full bg-zinc-800 text-zinc-200 flex items-center justify-center shrink-0 mt-0.5"
    : "w-8 h-8 rounded-full bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-sm";
  avatar.innerHTML = isUser ? '<i data-lucide="user" class="w-4 h-4"></i>' : '<i data-lucide="sparkles" class="w-4 h-4"></i>';

  const bubble = document.createElement("div");
  bubble.className = isUser
    ? "bg-blue-600 text-white px-4 py-2.5 rounded-3xl rounded-tr-md text-sm leading-relaxed shadow-sm whitespace-pre-line"
    : "bg-zinc-900/90 border border-zinc-800/80 text-zinc-100 px-4 py-3 rounded-3xl rounded-tl-md text-sm leading-relaxed shadow-sm whitespace-pre-line min-w-0 max-w-full overflow-hidden break-words";

  if (imageDataUrl) {
    const imgEl = document.createElement("img");
    imgEl.src = imageDataUrl;
    imgEl.alt = "صورة مرفقة";
    imgEl.className = "max-w-[240px] max-h-[200px] rounded-2xl mb-2 border border-white/15 object-cover";
    bubble.appendChild(imgEl);
  }

  if (isUser) {
    if (initialText) {
      const textNode = document.createElement("div");
      textNode.textContent = initialText;
      bubble.appendChild(textNode);
    }
  } else {
    if (initialText) {
      bubble.dataset.fullMarkdown = initialText;
      bubble.innerHTML = formatBotMarkdown(initialText);
      if (typeof hydrateInteractiveWidgets === "function") hydrateInteractiveWidgets(bubble);
    } else {
      bubble.innerHTML = "";
    }
  }

  if (!isUser) {
    const topListenRow = document.createElement("div");
    topListenRow.className = "flex items-center justify-end gap-1.5 mb-1.5 px-10";
    const topListenBtn = document.createElement("button");
    topListenBtn.type = "button";
    topListenBtn.className = "text-[11px] text-zinc-400 hover:text-sky-400 bg-zinc-900/70 hover:bg-sky-950/40 border border-zinc-800/80 hover:border-sky-500/40 px-2 py-0.5 rounded-full inline-flex items-center gap-1 transition-colors";
    topListenBtn.title = "استمع لهذا الرد";
    topListenBtn.innerHTML = '<i data-lucide="volume-2" class="w-3.5 h-3.5"></i><span>استمع</span>';
    topListenBtn.addEventListener("click", () => readAloudReply(bubble, topListenBtn));
    topListenRow.appendChild(topListenBtn);
    wrapper.appendChild(topListenRow);
  }

  row.appendChild(avatar);
  row.appendChild(bubble);
  wrapper.appendChild(row);

  const footerRow = document.createElement("div");
  footerRow.className = "flex items-center gap-2 mt-1 px-10";
  const metaEl = document.createElement("span");
  metaEl.className = "text-[11px] text-zinc-500";
  metaEl.textContent = meta;
  footerRow.appendChild(metaEl);

  if (!isUser) {
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "text-[11px] text-zinc-500 hover:text-indigo-400 inline-flex items-center gap-1 transition-colors";
    copyBtn.innerHTML = '<i data-lucide="copy" class="w-3 h-3"></i><span>نسخ</span>';
    copyBtn.addEventListener("click", () => {
      navigator.clipboard?.writeText(bubble.innerText).catch(() => {});
      copyBtn.innerHTML = '<i data-lucide="check" class="w-3 h-3 text-emerald-400"></i><span class="text-emerald-400">تم النسخ</span>';
      if (window.lucide) window.lucide.createIcons();
    });
    footerRow.appendChild(copyBtn);

    const pdfBtn = document.createElement("button");
    pdfBtn.type = "button";
    pdfBtn.className = "text-[11px] text-zinc-500 hover:text-emerald-400 inline-flex items-center gap-1 transition-colors";
    pdfBtn.title = "حفظ أو طباعة هذا الرد كملف PDF";
    pdfBtn.innerHTML = '<i data-lucide="file-down" class="w-3 h-3"></i><span>PDF</span>';
    pdfBtn.addEventListener("click", () => {
      exportBubbleAsPdf(bubble, "AI Teacher");
    });
    footerRow.appendChild(pdfBtn);

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "text-[11px] text-zinc-500 hover:text-amber-400 inline-flex items-center gap-1 transition-colors";
    saveBtn.title = "احفظ هذا الرد في دفتر الملاحظات";
    saveBtn.innerHTML = '<i data-lucide="bookmark-plus" class="w-3 h-3"></i><span>احفظ</span>';
    saveBtn.addEventListener("click", () => saveReplyToNotebook(bubble, saveBtn));
    footerRow.appendChild(saveBtn);
  }

  wrapper.appendChild(footerRow);
  el.chatMessages.appendChild(wrapper);
  el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
  if (window.lucide) window.lucide.createIcons();
  return { bubble, metaEl, avatar };
}

function updateApiBadge() {
  if (el.useProxyToggle.checked) {
    el.apiModeLabel.textContent = "متصل تلقائيًا (خادم آمن)";
    el.apiModeLabel.className = "text-[11px] px-2.5 py-0.5 rounded-full bg-violet-950 text-violet-300 border border-violet-800/60 font-semibold";
    el.apiKeyInput.disabled = true;
    el.apiKeyInput.classList.add("hidden");
  } else {
    el.apiKeyInput.disabled = false;
    el.apiKeyInput.classList.remove("hidden");
    const hasKey = el.apiKeyInput.value.trim().length > 10;
    el.apiModeLabel.textContent = hasKey ? "اتصال حقيقي" : "وضع تجريبي (بدون اتصال)";
    el.apiModeLabel.className = hasKey
      ? "text-[11px] px-2.5 py-0.5 rounded-full bg-indigo-950 text-indigo-300 border border-indigo-800/60 font-semibold"
      : "text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800/60 font-semibold";
  }
}

function isDiagramRequest(text) {
  if (!text) return false;
  return /(?:مخطط|رسم\s*توضيحي|خريطة\s*ذهنية|مخطط\s*انسيابي|انسيابي|هيكل|diagram|flowchart|blueprint|mind\s*map|svg|architecture)/i.test(text) &&
    /(?:اعمل|اعملي|ارسم|ارسمل|صمم|صمّم|انشئ|أنشئ|وضح|وضّح|مخطط|خريطة|draw|create|make|build|generate|show|design)/i.test(text);
}

function isPdfCreationRequest(text) {
  if (!text) return false;
  return /(?:pdf|ب[يى]\s*د[يى]\s*ا?ف|ملف\s*للطباعة)/i.test(text) &&
    /(?:اعمل|اعملي|اصنع|انشئ|أنشئ|حول|حوّل|صدر|صدّر|جهز|جهّز|اكتب|سوي|ملخص|مذكرة|تقرير|ورقة|كـ|في\s*شكل|بصيغة|make|create|generate|export|convert|save|download|turn\s+into|as\s+a)/i.test(text);
}

async function _handleSendMessageInner(text) {
  const message = text.trim();
  const attached = appState.pendingImage;
  if (!message && !attached) return;

  el.userInput.value = "";
  clearPendingImage();
  const _liveText = message || "حلّل هذه الصورة من فضلك";
  if (!appState.activeChatId) setActiveChatId(Date.now().toString());
  createMessageBubble("user", _liveText, "", attached?.dataUrl || null);
  _broadcastLiveChat({ chatId: String(appState.activeChatId), phase: "user", userText: _liveText });
  try { bumpStudyStreak(); } catch {}

  if (appState.mode === "rules" && !attached) {
    const result = getRuleBasedReply(message);
    createMessageBubble("bot", result.reply, result.matchedKeyword ? "وضع القواعد" : "");
  } else {
    if (appState.mode === "rules" && attached) toggleRulesMode(false);
    el.btnSend.disabled = true;
    el.btnSend.querySelector("span").textContent = "يفكّر...";
    el.spectrumThinkingBar.classList.remove("hidden");
    el.spectrumInputShell.classList.add("is-active");
    const { bubble, metaEl, avatar } = createMessageBubble("bot", "", "");
    avatar.classList.add("spectrum-gradient");
    bubble.innerHTML = '<span class="spectrum-text font-bold">جاري التفكير بألوان الطيف...</span>';

    let effectivePrompt = el.systemPromptInput.value;
    const _memEnabled = (() => { try { return localStorage.getItem("ai_teacher_memory_enabled_v1") !== "0"; } catch { return true; } })();
    if (_memEnabled && typeof getLearnedNotesPromptText === "function") {
      const learnedAddon = getLearnedNotesPromptText();
      if (learnedAddon) effectivePrompt += "\n\n" + learnedAddon;
    }
    try {
      const _customInstr = (localStorage.getItem("ai_teacher_custom_instructions_v1") || "").trim();
      if (_customInstr) effectivePrompt += "\n\n[تعليمات المستخدم المخصّصة]: " + _customInstr;
      const _aboutMe = _memEnabled ? (localStorage.getItem("ai_teacher_about_me_v1") || "").trim() : "";
      if (_aboutMe) effectivePrompt += "\n\n[لمحة عن المستخدم لتخصيص الشرح]: " + _aboutMe;
    } catch {}
    if (typeof TOOL_MODE_PROMPTS !== "undefined" && activeToolMode && TOOL_MODE_PROMPTS[activeToolMode]) {
      effectivePrompt += "\n\n" + TOOL_MODE_PROMPTS[activeToolMode];
    }
    const wantsPdf = isPdfCreationRequest(message);
    const wantsDiagram = isDiagramRequest(message);
    const wantsQuiz = isQuizRequest(message);
    const wantsFlashcards = isFlashcardsRequest(message);
    const wantsImageGen = isImageGenRequest(message) || activeToolMode === "image_gen";
    const wantsSearchLinks = !wantsImageGen && isSearchLinksRequest(message);
    if (!wantsImageGen && !wantsQuiz && !wantsFlashcards && activeToolMode !== "canvas") {
      effectivePrompt += "\n\n[أسلوب الشرح الشامل والمفصّل]: سواء كان الرد في الشات العادي أو في PDF، قدّم دائماً إجابة شاملة ومتكاملة بدون اختصار مخلّ أو تخطي مواضيع أساسية. إذا طلب المستخدم لغة برمجة كاملة أو منهجاً كاملاً، فغطِّ جميع المحاور الأساسية والمتقدمة بالتفصيل المنظم في وحدات/أقسام واضحة تشمل: (1) الشرح النظري العميق ولماذا الفكرة مهمة، (2) جداول مقارنة بصيغة Markdown عند الحاجة، (3) أمثلة كود كاملة وواضحة بتعليقات إنجليزية قصيرة يتبعها فوراً `> شرح الكود: ...` بالعربي خطوة بخطوة، (4) مربع `> مثال من الحياة الواقعية: ...`، (5) `> تدريب سريع: ...` مع الحل المختصر.";
    }
    if (wantsPdf || wantsDiagram) {
      effectivePrompt += "\n\n[قالب ملف PDF الاحترافي]: المستخدم يطلب ملف PDF. التطبيق يصدّر ردك مباشرة ككتاب PDF منسّق مع ترقيم صفحات، لذلك لا تقل أبداً إنك لا تستطيع إنشاء PDF، ولا تكتب أي مقدمات أو خاتمات دردشة (مثل أهلاً بك يا بطل أو هل تحتاج شيئاً آخر). ابدأ مباشرةً بعنوان نظيف بدون إيموجي بصيغة `# العنوان`، ثم أقسام `## 1. ...` تتضمن: شرحاً نظرياً عميقاً، جدول مقارنة بصيغة Markdown (`| العمود | العمود |`) عند الحاجة، أمثلة كود واضحة يتبعها مباشرةً `> شرح الكود: ...`، ومربع `> مثال من الحياة الواقعية: ...`، واختم بـ `> تدريب سريع: ...` مع الحل المختصر أو `> خاتمة: ...`.";
    }
    if (wantsDiagram) {
      effectivePrompt += "\n\nمهم جداً: المستخدم يطلب مخططاً رسمياً/تخطيطياً. التطبيق يعرض كود SVG مباشرة كرسم احترافي داخل الشات وداخل الـ PDF! أضف داخل ردك مخطط SVG واضحاً واحترافياً داخل كتلة ```svg ... ``` باستخدام `viewBox=\"0 0 800 420\"`، خلفية داكنة `#0f172a`، بطاقات مستديرة بحواف ملونة (`rx=\"12\"`، ألوان Indigo/Cyan/Emerald/Amber)، أسهم توصيل واضحة، ونصوص عربية قصيرة وواضحة ومرتّبة بدون تداخل. لا تستخدم `<script>` ولا صور خارجية.";
    }
    if (wantsQuiz) {
      effectivePrompt += "\n\nمهم جداً: المستخدم يطلب اختباراً تفاعلياً. التطبيق يعرض كتلة ```quiz ... ``` كاختبار حقيقي قابل للحل والتصحيح الفوري! ضع داخل ردك كتلة ```quiz تحتوي JSON صالحاً تماماً بهذا الشكل (4 أو 5 أسئلة): {\"title\": \"عنوان الاختبار\", \"questions\": [{\"q\": \"نص السؤال\", \"options\": [\"خيار 1\", \"خيار 2\", \"خيار 3\", \"خيار 4\"], \"answer\": 0, \"explain\": \"توضيح مختصر\"}]}.";
    }
    if (wantsFlashcards) {
      effectivePrompt += "\n\nمهم جداً: المستخدم يطلب بطاقات حفظ ومراجعة. التطبيق يعرض كتلة ```flashcards ... ``` كبطاقات تفاعلية تنقلب بالضغط! ضع داخل ردك كتلة ```flashcards تحتوي JSON صالحاً تماماً بهذا الشكل (5 أو 6 بطاقات): {\"title\": \"عنوان المجموعة\", \"cards\": [{\"front\": \"السؤال أو المصطلح\", \"back\": \"الإجابة أو التعريف المختصر\"}]}.";
    }
    if (wantsSearchLinks) {
      effectivePrompt += "\n\nمهم جداً: المستخدم يطلب روابط أو فيديوهات أو مصادر. لا تخترع روابط قديمة أو وهمية! قدّم الشرح أو المصطلحات البحثية المناسبة فقط، وسيضيف التطبيق تلقائياً روابط بحث مباشرة وشغّالة من YouTube وGoogle أسفل ردك.";
    }
    if (wantsImageGen) {
      effectivePrompt += "\n\nمهم جداً: المستخدم يطلب توليد صورة جديدة مجاناً. لا تقل إنك لا تستطيع توليد الصور! ابدأ ردك حتماً في أول سطر بهذا التنسيق الدقيق (بالإنجليزية فقط وبدون علامات تنصيص أو نجمات): IMAGE_PROMPT: <detailed realistic English description of the exact requested subject, natural candid photography, real daylight, authentic textures, lifelike lighting, shot on DSLR 50mm lens, sharp focus, no text, no watermark>. ثم اكتب في السطر الثاني جملة عربية قصيرة واحدة فقط تصف الصورة — بدون جداول أو أكواد برمجية أو شرح مطوّل. (لا تغيّر إلى كرتون أو رسم إلا إذا طلب المستخدم ذلك صراحةً.)";
    }
    let finalMessage = message;
    if (pendingTextAttachments.length > 0) {
      const totalLimit = 18000;
      const perFileLimit = Math.max(3000, Math.floor(totalLimit / pendingTextAttachments.length));
      const mergedAtt = pendingTextAttachments.map((att, idx) =>
        `[مرفق ${idx + 1}: ${att.name}]\n${String(att.content || "").slice(0, perFileLimit)}`
      ).join("\n\n---\n\n");
      const defaultAsk = pendingTextAttachments.length > 1
        ? "حلّل هذه المرفقات معاً وقارن أو ادمج أهم ما فيها بوضوح."
        : "حلّل هذا المرفق ولخّص أهم ما فيه.";
      finalMessage = `${mergedAtt}\n\n${message || defaultAsk}`;
      clearPendingTextAttachment();
    }
    bubble.dataset.streaming = "1";
    if (wantsPdf || wantsDiagram) bubble.dataset.instantRender = "1";
    const result = await callLanguageModel(
      finalMessage, effectivePrompt, el.apiKeyInput.value,
      el.useProxyToggle.checked, attached
    );
    let displayReply = result.reply || "";
    let extractedImagePrompt = "";
    if (wantsImageGen && displayReply) {
      const m = displayReply.match(/\*{0,2}`?IMAGE_PROMPT`?\*{0,2}\s*[:：]\s*([^\n]+)/i);
      if (m) {
        extractedImagePrompt = m[1].replace(/^[`"'*]+|[`"'*]+$/g, "").trim();
        displayReply = displayReply
          .replace(/^\s*\*{0,2}`?IMAGE_PROMPT`?\*{0,2}\s*[:：]\s*[^\n]*\n?/gim, "")
          .replace(/\n{3,}/g, "\n\n")
          .trim();
      }
    }
    bubble.dataset.fullMarkdown = displayReply;

    await streamTextIntoElement(bubble, displayReply);
    bubble.dataset.streaming = "0";
    if (wantsImageGen && result.reply) {
      const m = extractedImagePrompt ? [null, extractedImagePrompt] : result.reply.match(/\*{0,2}`?IMAGE_PROMPT`?\*{0,2}\s*[:：]\s*([^\n]+)/i);
      const wantsStylized = /كرتون|أنمي|انمي|رسم يدوي|كارتون|cartoon|anime|illustration|sketch/i.test(message);
      let engPrompt = m ? m[1].replace(/^[`"'*]+|[`"'*]+$/g, "").trim() : "";
      if (!engPrompt) {
        const cleanedTopic = String(message || "")
          .replace(/(?:ارسم|اعملي|اعمل|اعمل لي|ولّد|ولد|صمّم|صمم|انشئ|أنشئ|هات|عاوز|عايز|عايزة)\s*(?:لي)?\s*(?:صورة|صوره|رسمة|رسمه|توضيحية|تعليمية|بسيطة|واقعية|حقيقية|طبيعية|لـ|عن|من)?/gi, " ")
          .replace(/\s+/g, " ")
          .trim() || "natural educational scene";
        engPrompt = cleanedTopic;
      }
      if (!wantsStylized && !/photorealistic|realistic photo|dslr|photograph/i.test(engPrompt)) {
        engPrompt += ", photorealistic natural photography, real daylight, authentic textures, shot on DSLR 50mm lens, sharp focus, no text, no watermark";
      }
      appendGeneratedImageCard(bubble, engPrompt);
    }
    if (wantsSearchLinks) {
      appendSearchLinksCard(bubble, message);
    }
    avatar.classList.remove("spectrum-gradient");
    el.spectrumThinkingBar.classList.add("hidden");
    el.spectrumInputShell.classList.remove("is-active");
    metaEl.textContent = result.sourceNote;
    el.btnSend.disabled = false;
    try {
      if (_isAppInBackground() && localStorage.getItem("ai_teacher_notify_reply_v1") === "1" && typeof window.__aiTeacherNotify === "function") {
        window.__aiTeacherNotify("AI Teacher", "اكتمل الرد في محادثتك ✅");
      }
    } catch {}
    if (wantsPdf) {
      const headingEl = bubble.querySelector("h1, h2");
      const rawTitle = (headingEl?.textContent || "AI_Teacher_Guide").trim();
      const shortTitle = rawTitle
        .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
        .replace(/[()\[\]{}+*?:;"'<>|/\\]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 34) || "AI_Teacher_Guide";

      const actionWrap = document.createElement("div");
      actionWrap.className = "mt-3 pt-2.5 border-t border-zinc-700/60";
      const card = document.createElement("div");
      card.className = "flex items-center justify-between gap-3 px-3.5 py-3 rounded-2xl bg-zinc-950/90 border border-zinc-700/80 shadow-sm";
      card.innerHTML = `
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-9 h-9 rounded-lg bg-rose-600 text-white flex items-center justify-center text-[10px] font-extrabold tracking-tight shrink-0 shadow">PDF</div>
          <div class="min-w-0">
            <div class="text-sm font-bold text-white truncate">${escapeHtml(shortTitle)}.pdf</div>
            <div class="text-[11px] text-zinc-400">PDF • جاهز للفتح والحفظ</div>
          </div>
        </div>
      `;
      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "px-4 py-1.5 rounded-full bg-zinc-800 hover:bg-indigo-600 text-white text-xs font-bold border border-zinc-600/80 transition-colors cursor-pointer shrink-0";
      openBtn.textContent = "فتح";
      openBtn.addEventListener("click", () => {
        exportBubbleAsPdf(bubble, shortTitle);
      });
      card.appendChild(openBtn);
      actionWrap.appendChild(card);
      bubble.appendChild(actionWrap);
    }
    autoSaveActiveChatIfNeeded();
    if (appState.activeChatId && result?.reply) {
      _broadcastLiveChat({
        chatId: String(appState.activeChatId),
        phase: "done",
        text: result.reply,
        history: (appState.conversationHistory || []).map(t => ({ role: t.role, parts: [{ text: getTurnText(t) || "[صورة مرفقة]" }] }))
      });
    }
    if (typeof maybePromptForRating === "function") maybePromptForRating();
    if (activeToolMode === "canvas" && result.reply && typeof openCanvasWithContent === "function") {
      openCanvasWithContent(result.reply);
    }
    el.btnSend.querySelector("span").textContent = "إرسال";
  }
}

async function handleSendMessage(text) {
  if (appState.__sending) return;
  appState.__sending = true;
  clearFollowUpChips();
  try {
    await _handleSendMessageInner(text);
    try { showFollowUpChips(); } catch {}
  } catch {
    try {
      el.btnSend.disabled = false;
      const lbl = el.btnSend.querySelector("span");
      if (lbl) lbl.textContent = "إرسال";
      el.spectrumThinkingBar.classList.add("hidden");
      el.spectrumInputShell.classList.remove("is-active");
      el.chatMessages.querySelectorAll(".spectrum-text").forEach((n) => {
        n.classList.remove("spectrum-text");
        n.textContent = "حصلت مشكلة غير متوقعة. حاول إرسال رسالتك مرة أخرى.";
      });
      el.chatMessages.querySelectorAll('[data-streaming="1"]').forEach((n) => { n.dataset.streaming = "0"; });
    } catch {}
  } finally {
    appState.__sending = false;
  }
}

// ربط الأحداث
el.btnOpenSettings.addEventListener("click", openDrawer);
el.btnCloseSettings.addEventListener("click", closeDrawer);
el.drawerBackdrop.addEventListener("click", closeDrawer);
el.btnToggleSearchChats.addEventListener("click", () => {
  el.chatSearchBox.classList.toggle("hidden");
  if (!el.chatSearchBox.classList.contains("hidden")) el.chatSearchInput.focus();
});
el.chatSearchInput.addEventListener("input", (e) => renderSavedChats(e.target.value));
el.navOpenImages.addEventListener("click", () => { closeDrawer(); el.imageFileInput.click(); });
el.navToggleRulesMode.addEventListener("click", () => toggleRulesMode());
el.btnDrawerNewChat.addEventListener("click", startNewChat);
el.btnClearChat.addEventListener("click", startNewChat);
el.btnOpenSettingsModal.addEventListener("click", () => { closeDrawer(); el.settingsModal.classList.remove("hidden"); });
el.btnCloseSettingsModal.addEventListener("click", () => el.settingsModal.classList.add("hidden"));

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeDrawer();
    el.settingsModal.classList.add("hidden");
    el.imageEditorModal.classList.add("hidden");
    if (callState.active) endVoiceCall();
  }
});

el.personaPreset.addEventListener("change", (e) => {
  const val = e.target.value;
  if (PERSONA_PRESETS[val]) {
    el.systemPromptInput.value = PERSONA_PRESETS[val];
    return;
  }
  if (val.startsWith("custom:") && typeof window.getCustomPersonaPrompt === "function") {
    const pTxt = window.getCustomPersonaPrompt(val.slice(7));
    if (pTxt) el.systemPromptInput.value = pTxt;
  }
});
el.useProxyToggle.addEventListener("change", updateApiBadge);
el.apiKeyInput.addEventListener("input", updateApiBadge);
el.btnSaveChat.addEventListener("click", () => { saveCurrentConversation(); openDrawer(); });
el.btnExportChat.addEventListener("click", exportConversationAsMarkdown);
el.chatForm.addEventListener("submit", (e) => { e.preventDefault(); handleSendMessage(el.userInput.value); });
document.querySelectorAll(".quick-prompt").forEach(btn => {
  btn.addEventListener("click", () => handleSendMessage(btn.innerText.trim()));
});

let _userDisabledProxy = false;
el.useProxyToggle.addEventListener("change", () => {
  _userDisabledProxy = !el.useProxyToggle.checked;
});

async function autoDetectSecureProxy() {
  if (_userDisabledProxy || el.useProxyToggle.checked) return;
  try {
    const res = await fetch("/api/health", { method: "GET", cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    if (data && data.ok && data.keyConfigured && !_userDisabledProxy) {
      el.useProxyToggle.checked = true;
      updateApiBadge();
    }
  } catch {}
}

window.addEventListener("online", () => { autoDetectSecureProxy(); });
window.addEventListener("focus", () => {
  if (navigator.onLine && !el.useProxyToggle.checked) autoDetectSecureProxy();
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && navigator.onLine && !el.useProxyToggle.checked) autoDetectSecureProxy();
});

renderSavedChats();
(function restoreLastActiveSavedChat() {
  const lastId = getActiveChatIdFromStorage();
  if (!lastId) return;
  const target = loadSavedChats().find(c => c.id === lastId);
  if (target) openSavedChat(target);
  else setActiveChatId(null);
})();
updateApiBadge();
autoDetectSecureProxy();
setTimeout(() => {
  if (navigator.onLine && !el.useProxyToggle.checked && !_userDisabledProxy) autoDetectSecureProxy();
}, 3000);
if (window.lucide) window.lucide.createIcons();


// =========================================================================
// 11. نظام تقييم البرنامج (تلقائي بعد 3 رسائل + زر في القائمة الجانبية)
// =========================================================================
const RATING_SUBMITTED_KEY = "ai_teacher_rating_submitted_v1";
const RATING_LOCAL_LIST_KEY = "ai_teacher_ratings_local_v1";
const RATING_TRIGGER_COUNT = 3;
const RATING_LABELS = {
  1: "يحتاج تحسين كبير",
  2: "مقبول",
  3: "جيد",
  4: "جيد جدًا!",
  5: "ممتاز جدًا! 🌟"
};

let ratingMessageCount = 0;
let ratingDismissedThisSession = false;
let selectedRatingStars = 0;

const ratingEl = {
  navOpenRating: document.getElementById("navOpenRating"),
  modal: document.getElementById("ratingModal"),
  btnClose: document.getElementById("btnCloseRatingModal"),
  btnLater: document.getElementById("btnLaterRating"),
  btnSubmit: document.getElementById("btnSubmitRating"),
  btnDone: document.getElementById("btnDoneRating"),
  formView: document.getElementById("ratingFormView"),
  successView: document.getElementById("ratingSuccessView"),
  hintLabel: document.getElementById("ratingHintLabel"),
  commentInput: document.getElementById("ratingCommentInput"),
  starBtns: Array.from(document.querySelectorAll(".rating-star-btn"))
};

function paintRatingStars(count) {
  ratingEl.starBtns.forEach(btn => {
    const n = Number(btn.dataset.star);
    btn.classList.toggle("text-amber-400", n <= count);
    btn.classList.toggle("text-zinc-600", n > count);
  });
}

function openRatingModal() {
  if (!ratingEl.modal) return;
  ratingEl.formView.classList.remove("hidden");
  ratingEl.successView.classList.add("hidden");
  ratingEl.commentInput.value = "";
  selectedRatingStars = 0;
  paintRatingStars(0);
  ratingEl.hintLabel.textContent = "اختر عدد النجوم";
  ratingEl.btnSubmit.disabled = true;
  ratingEl.modal.classList.remove("hidden");
  if (typeof loadRatingHighlights === "function") loadRatingHighlights();
  if (window.lucide) window.lucide.createIcons();
}

function closeRatingModal(markDismissed = false) {
  if (!ratingEl.modal) return;
  ratingEl.modal.classList.add("hidden");
  if (markDismissed) ratingDismissedThisSession = true;
}

function maybePromptForRating() {
  ratingMessageCount += 1;
  if (ratingMessageCount < RATING_TRIGGER_COUNT) return;
  if (ratingDismissedThisSession) return;
  try {
    if (localStorage.getItem(RATING_SUBMITTED_KEY) === "1") return;
  } catch {}
  ratingDismissedThisSession = true;
  setTimeout(openRatingModal, 1200);
}

if (ratingEl.modal) {
  ratingEl.navOpenRating?.addEventListener("click", () => {
    if (typeof closeDrawer === "function") closeDrawer();
    openRatingModal();
  });
  ratingEl.btnClose?.addEventListener("click", () => closeRatingModal(true));
  ratingEl.btnLater?.addEventListener("click", () => closeRatingModal(true));
  ratingEl.btnDone?.addEventListener("click", () => closeRatingModal(true));
  ratingEl.modal.addEventListener("click", (e) => {
    if (e.target === ratingEl.modal) closeRatingModal(true);
  });

  ratingEl.starBtns.forEach(btn => {
    btn.addEventListener("mouseenter", () => {
      const hoverVal = Number(btn.dataset.star);
      paintRatingStars(hoverVal);
      ratingEl.hintLabel.textContent = RATING_LABELS[hoverVal] || "";
    });
    btn.addEventListener("mouseleave", () => {
      paintRatingStars(selectedRatingStars);
      ratingEl.hintLabel.textContent = selectedRatingStars ? (RATING_LABELS[selectedRatingStars] || "") : "اختر عدد النجوم";
    });
    btn.addEventListener("click", () => {
      selectedRatingStars = Number(btn.dataset.star);
      paintRatingStars(selectedRatingStars);
      ratingEl.hintLabel.textContent = RATING_LABELS[selectedRatingStars] || "";
      ratingEl.btnSubmit.disabled = false;
    });
  });

  ratingEl.btnSubmit?.addEventListener("click", async () => {
    if (selectedRatingStars < 1 || selectedRatingStars > 5) return;
    ratingEl.btnSubmit.disabled = true;
    const payload = {
      rating: selectedRatingStars,
      comment: ratingEl.commentInput.value.trim().slice(0, 500),
      createdAt: new Date().toISOString()
    };

    try {
      await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
    } catch {}

    try {
      localStorage.setItem(RATING_SUBMITTED_KEY, "1");
      const saved = JSON.parse(localStorage.getItem(RATING_LOCAL_LIST_KEY) || "[]");
      saved.push(payload);
      localStorage.setItem(RATING_LOCAL_LIST_KEY, JSON.stringify(saved.slice(-50)));
    } catch {}

    if (selectedRatingStars <= 3 && payload.comment && typeof addLearnedNote === "function") {
      addLearnedNote(payload.comment);
    }
    if (typeof loadRatingHighlights === "function") loadRatingHighlights();
    const storeRateBtn = document.getElementById("btnRateOnStore");
    if (storeRateBtn) {
      storeRateBtn.classList.toggle("hidden", selectedRatingStars < 4);
    }
    ratingEl.formView.classList.add("hidden");
    ratingEl.successView.classList.remove("hidden");
    if (window.lucide) window.lucide.createIcons();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !ratingEl.modal.classList.contains("hidden")) {
      closeRatingModal(true);
    }
  });
}


// =========================================================================
// 12. قائمة المرفقات والأدوات + دفاتر الملاحظات + Canvas
// =========================================================================
const NOTEBOOKS_STORAGE_KEY = "ai_teacher_notebooks_v1";
const TOOL_MODE_LABELS = {
  image_gen: "إنشاء الصور",
  music: "إنشاء الموسيقى",
  canvas: "Canvas",
  deep_research: "Deep Research",
  guided_learning: "التعلّم الموجّه"
};
const TOOL_MODE_PROMPTS = {
  image_gen: "أنت في وضع إنشاء الصور المجاني: مهما كان وصف المستخدم قصيراً، ابدأ أول سطر حتماً بـ IMAGE_PROMPT: متبوعاً بوصف إنجليزي دقيق وواقعي للصورة المطلوبة (تصوير فوتوغرافي طبيعي واقعي ما لم يطلب المستخدم كرتون أو أنمي)، ثم اكتب في السطر الثاني جملة عربية قصيرة كاملة.",
  music: "أنت في وضع إنشاء الموسيقى: ساعد المستخدم في كتابة كلمات أغنية مميزة مع تحديد الأسلوب الموسيقي والإيقاع وتتابع الكوردات ووصف تفصيلي للحن والتوزيع الموسيقي. وضّح بلطف عند الحاجة أنك تقدّم النص والتأليف الموسيقي وليس ملف صوتي MP3.",
  canvas: "أنت في وضع Canvas: إذا طلب المستخدم صفحة ويب أو تطبيقاً أو أداة تفاعلية (HTML/CSS/JS)، فأخرج كود HTML كاملاً ومستقلاً ومختصراً ومغلق الوسوم داخل كتلة ```html واحدة فقط بدون مقدمات طويلة أو شرح مطوّل قبل أو بعد الكود حتى يكتمل ويعمل فوراً في المعاينة الحية. أما المقالات أو الشرائح فنسّقها بعناوين واضحة.",
  deep_research: "أنت في وضع Deep Research: أعد تقريرًا بحثيًا عميقًا ومفصلًا ومنظمًا بعناوين واضحة: ملخص تنفيذي، المحاور الرئيسية بالتفصيل، مقارنات أو أمثلة عملية، وخلاصة وتوصيات.",
  guided_learning: "أنت في وضع التعلّم الموجّه: علّم المستخدم خطوة بخطوة بطريقة تفاعلية، اشرح كل فكرة ببساطة ثم اسأله سؤالًا قصيرًا للتحقق من فهمه قبل الانتقال للخطوة التالية بدل إعطاء الحل النهائي دفعة واحدة."
};

let activeToolMode = null;
let pendingTextAttachments = [];

const toolsEl = {
  sheet: document.getElementById("toolsSheet"),
  backdrop: document.getElementById("toolsSheetBackdrop"),
  activeToolBar: document.getElementById("activeToolBar"),
  cameraInput: document.getElementById("cameraFileInput"),
  generalFileInput: document.getElementById("generalFileInput"),
  pickFiles: document.getElementById("toolPickFiles"),
  pickCamera: document.getElementById("toolPickCamera"),
  pickImages: document.getElementById("toolPickImages"),
  listPickImages: document.getElementById("toolListPickImages"),
  listPickCamera: document.getElementById("toolListPickCamera"),
  openNotebooks: document.getElementById("toolOpenNotebooks"),
  modeBtns: Array.from(document.querySelectorAll(".tool-mode-btn")),
  // Notebooks
  nbModal: document.getElementById("notebooksModal"),
  nbClose: document.getElementById("btnCloseNotebooksModal"),
  nbTitle: document.getElementById("notebookTitleInput"),
  nbBody: document.getElementById("notebookBodyInput"),
  nbSave: document.getElementById("btnSaveNotebook"),
  nbList: document.getElementById("notebooksList"),
  // Canvas
  cvModal: document.getElementById("canvasModal"),
  cvClose: document.getElementById("btnCloseCanvasModal"),
  cvEditor: document.getElementById("canvasContentEditor"),
  cvPreview: document.getElementById("canvasPreviewFrame"),
  cvTabCode: document.getElementById("btnCanvasTabCode"),
  cvTabPreview: document.getElementById("btnCanvasTabPreview"),
  cvCopy: document.getElementById("btnCanvasCopy"),
  cvDownload: document.getElementById("btnCanvasDownload")
};

function closeToolsSheet() {
  toolsEl.sheet?.classList.add("hidden");
  toolsEl.backdrop?.classList.add("hidden");
}

function toggleToolsSheet() {
  if (!toolsEl.sheet) return;
  const willOpen = toolsEl.sheet.classList.contains("hidden");
  toolsEl.sheet.classList.toggle("hidden", !willOpen);
  toolsEl.backdrop?.classList.toggle("hidden", !willOpen);
  if (willOpen && window.lucide) window.lucide.createIcons();
}

function renderActiveToolBar() {
  if (!toolsEl.activeToolBar) return;
  const chips = [];
  if (activeToolMode && TOOL_MODE_LABELS[activeToolMode]) {
    chips.push(
      `<span class="inline-flex items-center gap-1.5 text-xs px-3 py-1 rounded-full bg-indigo-950/90 border border-indigo-700/60 text-indigo-200 font-semibold">` +
      `<span>${escapeHtml(TOOL_MODE_LABELS[activeToolMode])}</span>` +
      (activeToolMode === "canvas" ? `<button type="button" id="chipOpenCanvasNow" class="text-[11px] underline text-blue-300 mr-1">فتح</button>` : "") +
      `<button type="button" id="chipClearToolMode" aria-label="إزالة الوضع" class="hover:text-white">×</button></span>`
    );
  }
  const pdfCount = pendingTextAttachments.filter(att => att.isPdf && att.file).length;
  pendingTextAttachments.forEach((att, idx) => {
    chips.push(
      `<span class="inline-flex items-center gap-1.5 text-xs px-3 py-1 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-200 font-medium max-w-[230px]">` +
      `<span class="truncate">📄 ${escapeHtml(att.name)}</span>` +
      `<button type="button" data-clear-att="${idx}" aria-label="إزالة المرفق" class="hover:text-rose-400 shrink-0">×</button></span>`
    );
  });
  if (pdfCount >= 2) {
    chips.push(
      `<button type="button" id="btnMergeAttachedPdfs" class="inline-flex items-center gap-1.5 text-xs px-3 py-1 rounded-full bg-rose-600/90 hover:bg-rose-500 text-white font-bold border border-rose-400/50 transition">` +
      `<span>دمج ${pdfCount} ملفات PDF</span></button>`
    );
  }
  toolsEl.activeToolBar.innerHTML = chips.join("");
  toolsEl.activeToolBar.classList.toggle("hidden", chips.length === 0);
  document.getElementById("chipClearToolMode")?.addEventListener("click", () => {
    activeToolMode = null;
    renderActiveToolBar();
  });
  document.getElementById("chipOpenCanvasNow")?.addEventListener("click", () => {
    toolsEl.cvModal?.classList.remove("hidden");
  });
  toolsEl.activeToolBar.querySelectorAll("[data-clear-att]").forEach(btn => {
    btn.addEventListener("click", () => clearPendingTextAttachment(Number(btn.dataset.clearAtt)));
  });
  document.getElementById("btnMergeAttachedPdfs")?.addEventListener("click", mergeAttachedPdfs);
}

function addUniqueTextAttachment(item) {
  const key = item.file ? `${item.name}|${item.file.size}|${item.file.lastModified}` : `${item.name}|${String(item.content || "").length}`;
  if (pendingTextAttachments.some(a => {
    const k = a.file ? `${a.name}|${a.file.size}|${a.file.lastModified}` : `${a.name}|${String(a.content || "").length}`;
    return k === key;
  })) return false;
  pendingTextAttachments.push(item);
  return true;
}

function clearPendingTextAttachment(idx = null) {
  if (typeof idx === "number" && idx >= 0 && idx < pendingTextAttachments.length) {
    pendingTextAttachments.splice(idx, 1);
  } else {
    pendingTextAttachments = [];
  }
  if (pendingTextAttachments.length === 0 && toolsEl.generalFileInput) {
    toolsEl.generalFileInput.value = "";
  }
  renderActiveToolBar();
}

function loadPdfLib() {
  if (window.PDFLib) return Promise.resolve(window.PDFLib);
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-pdflib="1"]');
    if (existing) {
      existing.addEventListener("load", () => resolve(window.PDFLib));
      existing.addEventListener("error", reject);
      return;
    }
    const s = document.createElement("script");
    s.src = "https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js";
    s.dataset.pdflib = "1";
    s.onload = () => resolve(window.PDFLib);
    s.onerror = () => reject(new Error("تعذّر تحميل أداة دمج PDF"));
    document.head.appendChild(s);
  });
}

async function mergeAttachedPdfs() {
  const pdfItems = pendingTextAttachments.filter(att => att.isPdf && att.file);
  if (pdfItems.length < 2) return;
  const { bubble: statusBubble } = createMessageBubble("bot", `جاري دمج **${pdfItems.length}** ملفات PDF على جهازك بدون قصّ...`, "PDF");
  try {
    const { PDFDocument } = await loadPdfLib();
    const mergedPdf = await PDFDocument.create();
    let totalPages = 0;
    for (const item of pdfItems) {
      const bytes = await item.file.arrayBuffer();
      const srcPdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const copied = await mergedPdf.copyPages(srcPdf, srcPdf.getPageIndices());
      copied.forEach(p => mergedPdf.addPage(p));
      totalPages += copied.length;
    }
    const mergedBytes = await mergedPdf.save();
    const blob = new Blob([mergedBytes], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const mergedName = `Merged_${pdfItems.length}_Files.pdf`;
    statusBubble.innerHTML =
      `<div class="text-sm text-zinc-100 mb-2">تم دمج <strong>${pdfItems.length}</strong> ملفات PDF بنجاح بالكامل (${totalPages} صفحة) ✅</div>` +
      `<div class="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-zinc-900 border border-zinc-700/80 shadow-md">` +
      `<div class="flex items-center gap-3 min-w-0">` +
      `<span class="inline-flex items-center justify-center px-2 py-1 rounded-md bg-rose-600 text-white text-[11px] font-extrabold shrink-0">PDF</span>` +
      `<div class="min-w-0"><div class="text-sm font-bold text-white truncate" dir="ltr">${escapeHtml(mergedName)}</div>` +
      `<div class="text-[11px] text-zinc-400">PDF • ${totalPages} صفحة • جاهز للفتح والحفظ</div></div></div>` +
      `<a href="${url}" download="${escapeHtml(mergedName)}" target="_blank" rel="noopener noreferrer" class="px-4 py-1.5 rounded-full bg-zinc-800 hover:bg-zinc-700 border border-zinc-600 text-xs font-bold text-white shrink-0">تحميل</a></div>`;
    clearPendingTextAttachment();
  } catch (err) {
    statusBubble.innerHTML = formatMarkdown("حصل خطأ أثناء دمج ملفات **PDF**. تأكد من اتصالك بالإنترنت أو إن الملفات غير محمية بكلمة سر.");
  }
}

function loadImageFileIntoAttachment(file) {
  if (!file || !file.type.startsWith("image/")) return;
  const reader = new FileReader();
  reader.onload = () => {
    const dataUrl = String(reader.result || "");
    const commaIdx = dataUrl.indexOf(",");
    appState.pendingImage = {
      name: file.name || "camera-photo.jpg",
      mimeType: file.type || "image/jpeg",
      base64: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : "",
      dataUrl
    };
    el.attachmentPreview.src = dataUrl;
    el.attachmentName.textContent = appState.pendingImage.name;
    el.attachmentBar.classList.remove("hidden");
  };
  reader.readAsDataURL(file);
}

function _extractCleanCanvasCode(rawText) {
  const s = String(rawText || "");
  const htmlClosed = s.match(/```(?:html|htm)\s*([\s\S]*?)```/i);
  if (htmlClosed) return { content: htmlClosed[1].trim(), isHtmlFence: true };
  const htmlOpen = s.match(/```(?:html|htm)\s*([\s\S]*)$/i);
  if (htmlOpen) return { content: htmlOpen[1].replace(/```\s*$/, "").trim(), isHtmlFence: true };
  const anyClosed = s.match(/```[\w-]*\s*([\s\S]*?)```/);
  if (anyClosed) return { content: anyClosed[1].trim(), isHtmlFence: false };
  const anyOpen = s.match(/```[\w-]*\s*([\s\S]*)$/);
  if (anyOpen) return { content: anyOpen[1].replace(/```\s*$/, "").trim(), isHtmlFence: false };
  return { content: s.trim(), isHtmlFence: false };
}

function openCanvasWithContent(rawText) {
  if (!toolsEl.cvModal || !toolsEl.cvEditor) return;
  const { content, isHtmlFence } = _extractCleanCanvasCode(rawText);
  toolsEl.cvEditor.value = content;
  const hasCompleteStyle = !/<style/i.test(content) || /<\/style>/i.test(content);
  if (isHtmlFence && hasCompleteStyle && /<!doctype|<html|<body|<div|<h1/i.test(content)) {
    setCanvasTab("preview");
  } else {
    setCanvasTab("code");
  }
  toolsEl.cvModal.classList.remove("hidden");
}

function setCanvasTab(tab) {
  if (!toolsEl.cvEditor || !toolsEl.cvPreview) return;
  const showPreview = tab === "preview";
  toolsEl.cvEditor.classList.toggle("hidden", showPreview);
  toolsEl.cvPreview.classList.toggle("hidden", !showPreview);
  toolsEl.cvTabCode?.classList.toggle("bg-blue-600", !showPreview);
  toolsEl.cvTabCode?.classList.toggle("text-white", !showPreview);
  toolsEl.cvTabCode?.classList.toggle("bg-zinc-800", showPreview);
  toolsEl.cvTabPreview?.classList.toggle("bg-blue-600", showPreview);
  toolsEl.cvTabPreview?.classList.toggle("text-white", showPreview);
  toolsEl.cvTabPreview?.classList.toggle("bg-zinc-800", !showPreview);
  if (showPreview) {
    const rawVal = toolsEl.cvEditor.value;
    const { content: val } = _extractCleanCanvasCode(rawVal);
    const isHtml = /<!doctype|<html|<body|<div|<script|<style|<h[1-6]/i.test(val);
    toolsEl.cvPreview.srcdoc = isHtml
      ? val
      : `<!doctype html><html dir="rtl" lang="ar"><body style="font-family:'Cairo',system-ui,sans-serif;padding:24px;line-height:1.8;white-space:pre-wrap;background:#fff;color:#111;">${escapeHtml(val)}</body></html>`;
  }
}

function readNotebooks() {
  try {
    const parsed = JSON.parse(localStorage.getItem(NOTEBOOKS_STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveNotebooks(list) {
  try { localStorage.setItem(NOTEBOOKS_STORAGE_KEY, JSON.stringify(list.slice(0, 50))); } catch {}
}

function renderNotebooks() {
  if (!toolsEl.nbList) return;
  const list = readNotebooks();
  if (list.length === 0) {
    toolsEl.nbList.innerHTML = `<p class="text-xs text-zinc-500 text-center py-4">لا توجد ملاحظات محفوظة بعد.</p>`;
    return;
  }
  toolsEl.nbList.innerHTML = list.map((nb, idx) => `
    <div class="p-3 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-1.5">
      <div class="flex items-center justify-between gap-2">
        <p class="text-sm font-bold text-white truncate">${escapeHtml(nb.title)}</p>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" data-attach-nb="${idx}" class="text-[11px] px-2.5 py-1 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white font-semibold">إرفاق</button>
          <button type="button" data-del-nb="${idx}" class="text-[11px] px-2 py-1 rounded-full bg-zinc-800 hover:bg-rose-900 text-zinc-300 hover:text-rose-200">حذف</button>
        </div>
      </div>
      <p class="text-xs text-zinc-400 line-clamp-2 whitespace-pre-wrap">${escapeHtml(nb.body)}</p>
    </div>
  `).join("");
  toolsEl.nbList.querySelectorAll("[data-attach-nb]").forEach(btn => {
    btn.addEventListener("click", () => {
      const nb = readNotebooks()[Number(btn.dataset.attachNb)];
      if (!nb) return;
      addUniqueTextAttachment({ name: `ملاحظة: ${nb.title}`, content: nb.body, isPdf: false });
      renderActiveToolBar();
      toolsEl.nbModal?.classList.add("hidden");
    });
  });
  toolsEl.nbList.querySelectorAll("[data-del-nb]").forEach(btn => {
    btn.addEventListener("click", () => {
      const cur = readNotebooks();
      cur.splice(Number(btn.dataset.delNb), 1);
      saveNotebooks(cur);
      renderNotebooks();
    });
  });
}

if (toolsEl.sheet) {
  toolsEl.backdrop?.addEventListener("click", closeToolsSheet);
  toolsEl.pickFiles?.addEventListener("click", () => { closeToolsSheet(); toolsEl.generalFileInput?.click(); });
  toolsEl.pickCamera?.addEventListener("click", () => { closeToolsSheet(); toolsEl.cameraInput?.click(); });
  toolsEl.pickImages?.addEventListener("click", () => { closeToolsSheet(); el.imageFileInput?.click(); });
  toolsEl.listPickImages?.addEventListener("click", () => { closeToolsSheet(); el.imageFileInput?.click(); });
  toolsEl.listPickCamera?.addEventListener("click", () => { closeToolsSheet(); toolsEl.cameraInput?.click(); });
  toolsEl.openNotebooks?.addEventListener("click", () => { closeToolsSheet(); renderNotebooks(); toolsEl.nbModal?.classList.remove("hidden"); });

  toolsEl.cameraInput?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) loadImageFileIntoAttachment(file);
    toolsEl.cameraInput.value = "";
  });

  toolsEl.generalFileInput?.addEventListener("change", (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    toolsEl.generalFileInput.value = "";
    files.forEach((file) => {
      if (file.type.startsWith("image/")) {
        loadImageFileIntoAttachment(file);
        return;
      }
      if (file.name.toLowerCase().endsWith(".pdf")) {
        const { bubble: statusBubble } = createMessageBubble("bot", `جاري قراءة ملف **${file.name}**...`, "PDF");
        extractTextFromPdfFile(file)
          .then(({ text, totalPages, pagesRead }) => {
            addUniqueTextAttachment({ name: file.name, content: text || "", isPdf: true, file });
            renderActiveToolBar();
            if (!text.trim()) {
              statusBubble.innerHTML = formatMarkdown(`تم إرفاق **${file.name}** للدمج (لكن الملف صور/سكان بدون نص قابل للقراءة بالمحادثة).`);
              return;
            }
            const pagesNote = totalPages > pagesRead ? ` (أول ${pagesRead} من ${totalPages} صفحة)` : ` (${totalPages} صفحة)`;
            const mergeHint = pendingTextAttachments.filter(a => a.isPdf && a.file).length >= 2
              ? "\nتقدري تضغطي **دمج ملفات PDF** فوق مربع الكتابة لدمجهم فوراً على جهازك بالكامل!"
              : "";
            statusBubble.innerHTML = formatMarkdown(`تمت قراءة **${file.name}** بنجاح${pagesNote} ✅\nاكتب سؤالك الآن واضغط **إرسال**!${mergeHint}`);
            el.userInput.focus();
          })
          .catch(() => {
            addUniqueTextAttachment({ name: file.name, content: "", isPdf: true, file });
            renderActiveToolBar();
            statusBubble.innerHTML = formatMarkdown(`تم إرفاق **${file.name}** للدمج، لكن تعذّر استخراج النص منه للمحادثة.`);
          });
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        addUniqueTextAttachment({ name: file.name, content: String(reader.result || "").slice(0, 12000), isPdf: false });
        renderActiveToolBar();
      };
      reader.readAsText(file);
    });
  });

  toolsEl.modeBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.toolMode;
      activeToolMode = mode;
      renderActiveToolBar();
      closeToolsSheet();
      if (mode === "canvas" && !el.userInput.value.trim()) {
        toolsEl.cvModal?.classList.remove("hidden");
      } else {
        el.userInput.focus();
      }
    });
  });

  // Notebooks
  toolsEl.nbClose?.addEventListener("click", () => toolsEl.nbModal?.classList.add("hidden"));
  toolsEl.nbModal?.addEventListener("click", (e) => { if (e.target === toolsEl.nbModal) toolsEl.nbModal.classList.add("hidden"); });
  toolsEl.nbSave?.addEventListener("click", () => {
    const title = toolsEl.nbTitle.value.trim();
    const body = toolsEl.nbBody.value.trim();
    if (!title || !body) return;
    const list = readNotebooks();
    list.unshift({ title, body, createdAt: new Date().toISOString() });
    saveNotebooks(list);
    toolsEl.nbTitle.value = "";
    toolsEl.nbBody.value = "";
    renderNotebooks();
  });

  // Canvas
  toolsEl.cvClose?.addEventListener("click", () => toolsEl.cvModal?.classList.add("hidden"));
  toolsEl.cvModal?.addEventListener("click", (e) => { if (e.target === toolsEl.cvModal) toolsEl.cvModal.classList.add("hidden"); });
  toolsEl.cvTabCode?.addEventListener("click", () => setCanvasTab("code"));
  toolsEl.cvTabPreview?.addEventListener("click", () => setCanvasTab("preview"));
  toolsEl.cvCopy?.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(toolsEl.cvEditor.value); } catch {}
    toolsEl.cvCopy.textContent = "تم النسخ ✓";
    setTimeout(() => { toolsEl.cvCopy.textContent = "نسخ"; }, 1400);
  });
  toolsEl.cvDownload?.addEventListener("click", () => {
    const content = toolsEl.cvEditor.value;
    const isHtml = /<!doctype|<html|<body|<div/i.test(content);
    const blob = new Blob([content], { type: isHtml ? "text/html;charset=utf-8" : "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = isHtml ? "ai-teacher-canvas.html" : "ai-teacher-canvas.txt";
    a.click();
    URL.revokeObjectURL(a.href);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeToolsSheet();
      toolsEl.nbModal?.classList.add("hidden");
      toolsEl.cvModal?.classList.add("hidden");
    }
  });
}


// =========================================================================
// 13. التعلّم من الأخطاء + عرض التقييمات الإيجابية المحفوظة
// =========================================================================
const LEARNED_NOTES_KEY = "ai_teacher_learned_notes_v1";

function readLearnedNotes() {
  try {
    const parsed = JSON.parse(localStorage.getItem(LEARNED_NOTES_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLearnedNotes(list) {
  try { localStorage.setItem(LEARNED_NOTES_KEY, JSON.stringify(list.slice(0, 30))); } catch {}
}

function addLearnedNote(text) {
  const clean = String(text || "").trim().slice(0, 300);
  if (!clean) return;
  const list = readLearnedNotes();
  if (!list.includes(clean)) {
    list.unshift(clean);
    saveLearnedNotes(list);
  }
  renderLearnedNotes();
}

function getLearnedNotesPromptText() {
  const list = readLearnedNotes();
  if (!list.length) return "";
  return "[ملاحظات تحسين وتصحيح أخطاء سابقة من المستخدم — التزم بها دائمًا]:\n- " + list.join("\n- ");
}

function renderLearnedNotes() {
  const container = document.getElementById("learnedNotesList");
  if (!container) return;
  const list = readLearnedNotes();
  if (!list.length) {
    container.innerHTML = `<p class="text-[11px] text-zinc-500">لا توجد ملاحظات محفوظة بعد.</p>`;
    return;
  }
  container.innerHTML = list.map((note, idx) => `
    <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-[11px] text-zinc-200">
      <span class="truncate">• ${escapeHtml(note)}</span>
      <button type="button" data-del-learned="${idx}" class="text-zinc-500 hover:text-rose-400 shrink-0">×</button>
    </div>
  `).join("");
  container.querySelectorAll("[data-del-learned]").forEach(btn => {
    btn.addEventListener("click", () => {
      const cur = readLearnedNotes();
      cur.splice(Number(btn.dataset.delLearned), 1);
      saveLearnedNotes(cur);
      renderLearnedNotes();
    });
  });
}

async function loadRatingHighlights() {
  const statsBar = document.getElementById("ratingStatsBar");
  const avgText = document.getElementById("ratingAvgText");
  const countText = document.getElementById("ratingCountText");
  const box = document.getElementById("ratingHighlightsBox");
  const listEl = document.getElementById("ratingHighlightsList");
  if (!box || !listEl) return;

  let count = 0;
  let average = 0;
  let highlights = [];

  try {
    const res = await fetch("/api/feedback/summary", { method: "GET" });
    if (res.ok) {
      const data = await res.json();
      if (data && data.ok) {
        count = Number(data.count || 0);
        average = Number(data.average || 0);
        highlights = Array.isArray(data.highlights) ? data.highlights : [];
      }
    }
  } catch {}

  if (!count) {
    try {
      const local = JSON.parse(localStorage.getItem(RATING_LOCAL_LIST_KEY) || "[]");
      if (Array.isArray(local) && local.length) {
        count = local.length;
        average = Number((local.reduce((s, x) => s + Number(x.rating || 0), 0) / count).toFixed(1));
        highlights = local.filter(x => Number(x.rating) >= 4 && x.comment && x.comment.trim()).slice(-5).reverse();
      }
    } catch {}
  }

  if (count > 0 && statsBar && avgText && countText) {
    avgText.textContent = `⭐ ${average} / 5`;
    countText.textContent = `${count} تقييم`;
    statsBar.classList.remove("hidden");
  } else if (statsBar) {
    statsBar.classList.add("hidden");
  }

  if (highlights.length > 0) {
    listEl.innerHTML = highlights.map(item => `
      <div class="p-2 rounded-xl bg-zinc-900/90 border border-zinc-800/80 text-[11px] text-zinc-200 leading-relaxed">
        <span class="text-amber-400 font-bold ml-1">${"★".repeat(Math.min(5, Math.max(4, Number(item.rating) || 5)))}</span>
        <span>${escapeHtml(item.comment)}</span>
      </div>
    `).join("");
    box.classList.remove("hidden");
  } else {
    box.classList.add("hidden");
  }
}

document.getElementById("btnAddLearnedNote")?.addEventListener("click", () => {
  const input = document.getElementById("learnedNoteInput");
  if (!input) return;
  addLearnedNote(input.value);
  input.value = "";
});
document.getElementById("btnClearLearnedNotes")?.addEventListener("click", () => {
  saveLearnedNotes([]);
  renderLearnedNotes();
});
renderLearnedNotes();


// ===== أسئلة مقترحة متجددة في واجهة البداية عند كل فتح =====
const WELCOME_PROMPT_POOL = [
  "ارسم لي صورة واقعية لدورة الماء في الطبيعة",
  "ولّد لي صورة فوتوغرافية لقلعة أثرية وقت الغروب",
  "ارسم لي صورة تعليمية واقعية للخلية النباتية",
  "اعمل لي ملخص PDF بسيط عن حالات المادة الثلاث",
  "اعمل لي امتحان تفاعلي عن قواعد اللغة الإنجليزية",
  "اعمل لي بطاقات حفظ لتعريفات الفيزياء الأساسية",
  "ارسم لي صورة تعليمية للنظام الشمسي في الفضاء",
  "اعمل لي درس بايثون كامل للمبتدئين PDF منسّق",
  "ارسم لي مخطط رسمي يوضح كيف يعمل الإنترنت",
  "اعمل لي ملخص PDF لقوانين نيوتن للحركة",
  "ارسم لي مخطط انسيابي لخطوات تعلّم البرمجة",
  "اكتب لي مثال كود بايثون بسيط ومشروح",
  "اشرح لي الذكاء الاصطناعي ببساطة",
  "ساعدني أنظم جدول مذاكرة لأسبوع الامتحانات",
  "علّمني 5 جمل إنجليزية مهمة للحياة اليومية",
  "الفرق بين HTML و CSS و JavaScript",
  "اقترح لي أفكار مشاريع بسيطة للمبتدئين",
  "علّمني طريقة سهلة لحفظ المعلومات بسرعة",
  "اشرح لي كيف يعمل الإنترنت في 5 سطور",
  "اكتب لي صفحة ويب ترحيبية بسيطة بـ HTML و CSS",
  "ساعدني أستعد لمقابلة عمل بأهم 5 أسئلة",
  "اشرح لي مفهوم البرمجة الكائنية بمثال من الواقع",
  "ترجم لي فكرة مشروعي للإنجليزية بأسلوب احترافي",
  "اقترح لي طرق عملية لتحسين التركيز أثناء المذاكرة",
  "علّمني كيف أبدأ في تعلم اللغة الفرنسية بسهولة",
  "اشرح لي كيف أحمي حساباتي على الإنترنت من الاختراق",
  "اكتب لي قصة قصيرة مشوقة ومناسبة للشباب"
];

const WELCOME_PROMPT_POOLS_BY_LANG = {
  en: [
    "Generate a realistic photo of the water cycle in nature",
    "Generate a photorealistic coastal castle at sunset",
    "Create a clean PDF summary of the three states of matter",
    "Make an interactive quiz about English grammar",
    "Create flashcards for basic physics definitions",
    "Generate an educational illustration of the solar system",
    "Create a full beginner Python lesson as a PDF",
    "Draw a diagram explaining how the internet works",
    "Make a PDF summary of Newton's Laws of Motion",
    "Explain how the internet works in 5 simple lines",
    "Write a simple Python code example for beginners",
    "Teach me how to start learning a new language easily",
    "Explain artificial intelligence in simple terms",
    "How can I protect my online accounts from hacking?",
    "Write a short, inspiring story for students"
  ],
  de: [
    "Erkläre in 5 einfachen Zeilen, wie das Internet funktioniert",
    "Schreibe ein einfaches Python-Beispiel für Anfänger",
    "Wie lerne ich am einfachsten eine neue Sprache?",
    "Erkläre künstliche Intelligenz ganz einfach",
    "Wie schütze ich meine Online-Konten vor Hackern?",
    "Schreibe eine kurze, inspirierende Geschichte"
  ],
  fr: [
    "Explique comment fonctionne Internet en 5 lignes simples",
    "Écris un exemple simple de code Python pour débutants",
    "Comment commencer à apprendre une nouvelle langue facilement ?",
    "Explique l’intelligence artificielle simplement",
    "Comment protéger mes comptes en ligne contre le piratage ?",
    "Écris une courte histoire inspirante"
  ],
  es: [
    "Explica cómo funciona Internet en 5 líneas simples",
    "Escribe un ejemplo sencillo de código Python",
    "¿Cómo empezar a aprender un nuevo idioma fácilmente?",
    "Explica la inteligencia artificial de forma sencilla",
    "¿Cómo protejo mis cuentas en línea de hackeos?",
    "Escribe una historia corta e inspiradora"
  ],
  it: [
    "Spiega come funziona Internet in 5 righe semplici",
    "Scrivi un semplice esempio di codice Python",
    "Come iniziare a imparare una nuova lingua facilmente?",
    "Spiega l’intelligenza artificiale in modo semplice",
    "Come proteggere i miei account online dagli hacker?",
    "Scrivi una breve storia ispiratrice"
  ],
  pt: [
    "Explique como a internet funciona em 5 linhas simples",
    "Escreva um exemplo simples de código Python",
    "Como começar a aprender um novo idioma facilmente?",
    "Explique inteligência artificial de forma simples",
    "Como proteger minhas contas online contra invasões?",
    "Escreva uma história curta e inspiradora"
  ],
  tr: [
    "İnternetin nasıl çalıştığını 5 basit satırda açıkla",
    "Yeni başlayanlar için basit bir Python kodu yaz",
    "Yeni bir dil öğrenmeye kolayca nasıl başlarım?",
    "Yapay zekayı basitçe açıkla",
    "Çevrimiçi hesaplarımı hacklenmeye karşı nasıl korurum?",
    "Kısa ve ilham verici bir hikaye yaz"
  ],
  ru: [
    "Объясни, как работает интернет, в 5 простых строках",
    "Напиши простой пример кода на Python для новичков",
    "Как легко начать учить новый язык?",
    "Объясни искусственный интеллект простыми словами",
    "Как защитить мои аккаунты в интернете от взлома?",
    "Напиши короткую вдохновляющую историю"
  ],
  zh: [
    "用 5 句简单的话解释互联网是如何工作的",
    "写一个适合初学者的简单 Python 代码示例",
    "如何轻松开始学习一门新语言？",
    "用简单的话解释人工智能",
    "如何保护我的网络账号不被盗？",
    "写一个简短且励志的小故事"
  ],
  ja: [
    "インターネットの仕組みを5行で簡単に説明して",
    "初心者向けのシンプルな Python コードを書いて",
    "新しい言語を簡単に学び始める方法は？",
    "AI（人工知能）をわかりやすく説明して",
    "オンラインアカウントをハッキングから守る方法は？",
    "短くて前向きな物語を書いて"
  ],
  ko: [
    "인터넷이 작동하는 원리를 5줄로 쉽게 설명해 줘",
    "초보자를 위한 간단한 Python 코드 예제를 작성해 줘",
    "새로운 언어를 쉽게 배우기 시작하는 방법은?",
    "인공지능을 쉽게 설명해 줘",
    "온라인 계정을 해킹으로부터 어떻게 보호할까?",
    "짧고 영감을 주는 이야기를 써 줘"
  ]
};

function randomizeWelcomePrompts() {
  const buttons = Array.from(document.querySelectorAll(".quick-prompt"));
  if (!buttons.length) return;

  const uiLang = (document.documentElement.lang || "ar").split("-")[0];
  const basePool = uiLang === "ar" ? WELCOME_PROMPT_POOL : (WELCOME_PROMPT_POOLS_BY_LANG[uiLang] || WELCOME_PROMPT_POOLS_BY_LANG.en);
  const shuffle = (arr) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  let pool = shuffle(basePool);
  if (uiLang === "ar" && basePool.length >= 10) {
    // تنوّع متوازن: بطاقتان من الميزات الجديدة + بطاقتان من الأسئلة المتنوعة في كل فتح
    const newOnes = shuffle(basePool.slice(0, 7)).slice(0, 2);
    const classicOnes = shuffle(basePool.slice(7)).slice(0, 2);
    pool = shuffle([...newOnes, ...classicOnes]);
  }
  let lastFirst = "";
  try { lastFirst = localStorage.getItem("ai_teacher_last_prompt_v1") || ""; } catch {}
  if (pool.length > 1 && pool[0] === lastFirst) {
    [pool[0], pool[1]] = [pool[1], pool[0]];
  }

  try { localStorage.setItem("ai_teacher_last_prompt_v1", pool[0]); } catch {}

  const getQuickPromptIcon = (t) => {
    const s = String(t || "").toLowerCase();
    if (/ارسم|ولّد|ولد|صورة|صوره|مخطط|رسم|image|photo|illustration|draw|diagram/.test(s)) return ["image-plus", "text-violet-400"];
    if (/pdf|ملخص|تلخيص|summary|lesson/.test(s)) return ["file-text", "text-rose-400"];
    if (/امتحان|اختبار|بطاقات|quiz|flashcard/.test(s)) return ["sparkles", "text-amber-400"];
    if (/كود|بايثون|برمج|html|css|javascript|python|code|web/.test(s)) return ["code-2", "text-indigo-400"];
    if (/جدول|مذاكرة|حفظ|مقابلة|تركيز|فرنس|انجليز|إنجليز|ترجم/.test(s)) return ["book-open", "text-emerald-400"];
    return ["lightbulb", "text-amber-400"];
  };

  buttons.forEach((btn, idx) => {
    const span = btn.querySelector("span");
    const text = pool[idx % pool.length];
    if (span) span.textContent = text;
    const oldIcon = btn.querySelector("svg, i[data-lucide]");
    if (oldIcon) {
      const [iconName, iconColor] = getQuickPromptIcon(text);
      const newIcon = document.createElement("i");
      newIcon.setAttribute("data-lucide", iconName);
      newIcon.className = `w-4 h-4 ${iconColor} shrink-0`;
      oldIcon.replaceWith(newIcon);
    }
  });
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    try { window.lucide.createIcons(); } catch {}
  }
}

window.randomizeWelcomePrompts = randomizeWelcomePrompts;
randomizeWelcomePrompts();

const _clearActiveToolOnNewChat = () => {
  activeToolMode = null;
  if (typeof renderActiveToolChip === "function") renderActiveToolChip();
  else if (toolsEl && toolsEl.activeToolBar) {
    toolsEl.activeToolBar.innerHTML = "";
    toolsEl.activeToolBar.classList.add("hidden");
  }
  setTimeout(randomizeWelcomePrompts, 30);
};
document.getElementById("navNewChat")?.addEventListener("click", _clearActiveToolOnNewChat);
document.getElementById("btnClearChat")?.addEventListener("click", _clearActiveToolOnNewChat);


// ===== ربط البريد الإلكتروني والترحيب الشخصي وصورة البروفايل =====
const USER_PROFILE_KEY = "ai_teacher_user_profile_v1";
let pendingAvatarDataUrl = undefined;

function getUserProfile() {
  try {
    const raw = localStorage.getItem(USER_PROFILE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (data && typeof data.name === "string" && data.name.trim()) {
      return {
        name: data.name.trim(),
        email: (data.email || "").trim(),
        avatar: typeof data.avatar === "string" ? data.avatar : ""
      };
    }
  } catch {}
  return null;
}

function saveUserProfile(profile) {
  try {
    if (profile && profile.name) {
      const payload = {
        name: profile.name.trim(),
        email: (profile.email || "").trim()
      };
      if (profile.avatar) payload.avatar = profile.avatar;
      localStorage.setItem(USER_PROFILE_KEY, JSON.stringify(payload));
    } else {
      localStorage.removeItem(USER_PROFILE_KEY);
    }
  } catch {}
}

function getTimeGreeting() {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return "صباح الخير";
  if (h >= 12 && h < 18) return "أهلًا بك";
  return "مساء الخير";
}

const WELCOME_HEADLINES_WITH_NAME = [
  (n) => `مرحبًا ${n}، ماذا يدور في ذهنك؟`,
  (n) => `أهلًا ${n}، كيف أساعدك اليوم؟`,
  (n) => `جاهز نتعلّم حاجة جديدة يا ${n}؟`,
  (n) => `${getTimeGreeting()} يا ${n}، بماذا نبدأ اليوم؟`,
  (n) => `منوّر يا ${n}، عندك سؤال النهارده؟`,
  (n) => `إيه اللي حابب تفهمه بسرعة يا ${n}؟`,
  (n) => `يلا بينا ننجز حاجة حلوة يا ${n}!`,
  (n) => `أهلًا يا ${n}، في إيه تحب نشتغل دلوقتي؟`
];

const WELCOME_HEADLINES_ANON = [
  "مرحبًا، ماذا يدور في ذهنك؟",
  "أهلًا بك، كيف أساعدك اليوم؟",
  "جاهز نتعلّم حاجة جديدة النهارده؟",
  "بماذا تحب أن نبدأ اليوم؟",
  "عندك سؤال صعب؟ اسألني وهشرحهولك ببساطة!",
  "يلا بينا ننجز حاجة حلوة النهارده!"
];

function pickNonRepeatingIndex(storageKey, len) {
  let last = -1;
  try { last = Number(localStorage.getItem(storageKey)); } catch {}
  if (len <= 1) return 0;
  let idx = Math.floor(Math.random() * len);
  if (idx === last) idx = (idx + 1 + Math.floor(Math.random() * (len - 1))) % len;
  try { localStorage.setItem(storageKey, String(idx)); } catch {}
  return idx;
}

function renderAvatarInto(el, profile, sizeClass = "text-xs") {
  if (!el) return;
  if (profile?.avatar && (profile.avatar.startsWith("data:image/") || /^https:\/\/[a-z0-9-]+\.googleusercontent\.com\//i.test(profile.avatar))) {
    el.innerHTML = `<img referrerpolicy="no-referrer" src="${profile.avatar}" alt="${escapeHtml(profile.name || "")}" style="width:100%;height:100%;object-fit:cover;display:block;border-radius:9999px;" />`;
  } else if (profile?.name && profile.name.trim()) {
    const initial = profile.name.trim().charAt(0).toUpperCase();
    el.innerHTML = `<span class="${sizeClass} font-bold text-blue-200 leading-none select-none">${escapeHtml(initial)}</span>`;
  } else {
    el.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:55%;height:55%;" class="text-zinc-300"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
  }
}

function updateAllAccountAvatars() {
  const profile = getUserProfile();
  renderAvatarInto(document.getElementById("headerAccountAvatar"), profile, "text-sm");
  renderAvatarInto(document.getElementById("navAccountAvatar"), profile, "text-xs");
  renderAvatarInto(document.getElementById("heroAccountAvatar"), profile, "text-[9px]");
  const preview = document.getElementById("accountAvatarPreview");
  const removeBtn = document.getElementById("btnRemoveAvatar");
  const tempProfile = {
    name: (document.getElementById("accountNameInput")?.value || profile?.name || "").trim(),
    avatar: pendingAvatarDataUrl !== undefined ? pendingAvatarDataUrl : (profile?.avatar || "")
  };
  if (preview) renderAvatarInto(preview, tempProfile, "text-lg");
  if (removeBtn) removeBtn.classList.toggle("hidden", !tempProfile.avatar);
}

function applyUserGreeting() {
  const profile = getUserProfile();
  const titleEl = document.getElementById("welcomeHeroTitle");
  const heroBtn = document.getElementById("btnHeroLinkAccount");
  const heroLabel = document.getElementById("heroLinkAccountLabel");
  const navLabel = document.getElementById("navAccountLabel");
  const navBadge = document.getElementById("navAccountBadge");
  const logoutBtn = document.getElementById("btnLogoutAccount");

  if (profile) {
    const idx = pickNonRepeatingIndex("ai_teacher_last_headline_name_v1", WELCOME_HEADLINES_WITH_NAME.length);
    if (titleEl) titleEl.textContent = WELCOME_HEADLINES_WITH_NAME[idx](profile.name);
    if (heroBtn) heroBtn.classList.add("hidden");
    if (heroLabel) heroLabel.textContent = profile.name;
    if (navLabel) navLabel.textContent = profile.name;
    if (navBadge) navBadge.classList.remove("hidden");
    if (logoutBtn) logoutBtn.classList.remove("hidden");
  } else {
    const idx = pickNonRepeatingIndex("ai_teacher_last_headline_anon_v1", WELCOME_HEADLINES_ANON.length);
    if (titleEl) titleEl.textContent = WELCOME_HEADLINES_ANON[idx];
    if (heroBtn) heroBtn.classList.remove("hidden");
    if (heroLabel) heroLabel.textContent = "اربط بريدك الإلكتروني ليظهر ترحيب باسمك";
    if (navLabel) navLabel.textContent = "ربط الإيميل";
    if (navBadge) navBadge.classList.add("hidden");
    if (logoutBtn) logoutBtn.classList.add("hidden");
  }
  updateAllAccountAvatars();
}

function openAccountModal() {
  pendingAvatarDataUrl = undefined;
  const modal = document.getElementById("accountModal");
  const nameIn = document.getElementById("accountNameInput");
  const emailIn = document.getElementById("accountEmailInput");
  const statusEl = document.getElementById("accountStatusMsg");
  const profile = getUserProfile();
  if (nameIn) nameIn.value = profile?.name || "";
  if (emailIn) emailIn.value = profile?.email || "";
  if (statusEl) { statusEl.textContent = ""; statusEl.classList.add("hidden"); }
  if (typeof closeDrawer === "function") closeDrawer();
  modal?.classList.remove("hidden");
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons();
  }
  updateAllAccountAvatars();
}

function closeAccountModal() {
  document.getElementById("accountModal")?.classList.add("hidden");
}

function compressAvatarFile(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const size = 160;
          const canvas = document.createElement("canvas");
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext("2d");
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
          resolve(canvas.toDataURL("image/jpeg", 0.82));
        } catch {
          resolve("");
        }
      };
      img.onerror = () => resolve("");
      img.src = reader.result;
    };
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
}

document.getElementById("btnHeaderAccount")?.addEventListener("click", openAccountModal);
document.getElementById("navOpenAccount")?.addEventListener("click", openAccountModal);
document.getElementById("btnHeroLinkAccount")?.addEventListener("click", openAccountModal);
document.getElementById("btnCloseAccountModal")?.addEventListener("click", closeAccountModal);
document.getElementById("accountModal")?.addEventListener("click", (e) => {
  if (e.target.id === "accountModal") closeAccountModal();
});

document.getElementById("accountAvatarInput")?.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const compressed = await compressAvatarFile(file);
  if (compressed) {
    pendingAvatarDataUrl = compressed;
    updateAllAccountAvatars();
  }
});

document.getElementById("btnRemoveAvatar")?.addEventListener("click", () => {
  pendingAvatarDataUrl = "";
  const input = document.getElementById("accountAvatarInput");
  if (input) input.value = "";
  updateAllAccountAvatars();
});

document.getElementById("accountNameInput")?.addEventListener("input", updateAllAccountAvatars);

document.getElementById("accountForm")?.addEventListener("submit", (e) => {
  e.preventDefault();
  const name = (document.getElementById("accountNameInput")?.value || "").trim().slice(0, 40);
  const email = (document.getElementById("accountEmailInput")?.value || "").trim().slice(0, 120);
  const statusEl = document.getElementById("accountStatusMsg");
  if (!name || !email || !email.includes("@")) return;
  const existing = getUserProfile();
  const avatar = pendingAvatarDataUrl !== undefined ? pendingAvatarDataUrl : (existing?.avatar || "");
  saveUserProfile({ name, email, avatar });
  pendingAvatarDataUrl = undefined;
  applyUserGreeting();
  if (statusEl) {
    statusEl.textContent = `تم حفظ حسابك وصورتك يا ${name} بنجاح!`;
    statusEl.classList.remove("hidden");
  }
  setTimeout(closeAccountModal, 800);
});

document.getElementById("btnLogoutAccount")?.addEventListener("click", () => {
  pendingAvatarDataUrl = undefined;
  saveUserProfile(null);
  applyUserGreeting();
  closeAccountModal();
});

document.getElementById("btnDrawerNewChat")?.addEventListener("click", () => {
  setTimeout(() => {
    applyUserGreeting();
    if (typeof randomizeWelcomePrompts === "function") randomizeWelcomePrompts();
  }, 40);
});

applyUserGreeting();


// ===== مركز الإعدادات الشامل والبحث السريع وسرعة النطق =====
(function initSettingsHub() {
  const menuView = document.getElementById("settingsMenuView");
  const backBtn = document.getElementById("btnSettingsBack");
  const headerTitle = document.getElementById("settingsHeaderTitle");
  const searchInput = document.getElementById("settingsSearchInput");
  const panels = Array.from(document.querySelectorAll(".settings-panel"));
  const menuItems = Array.from(document.querySelectorAll(".settings-menu-item"));
  const langSelect = document.getElementById("settingsLangSelect");
  const callLang = document.getElementById("callLangSelect");
  const rateSlider = document.getElementById("speechRateSlider");
  const rateValue = document.getElementById("speechRateValue");
  const ratePresets = Array.from(document.querySelectorAll(".rate-preset-btn"));

  const SECTION_TITLES = {
    "sec-general": { ar: "عام واللغة", en: "General & Language" },
    "sec-voice": { ar: "الصوت وسرعة الرد", en: "Voice & Speed" },
    "sec-usage": { ar: "الاستخدام والحدود", en: "Usage & Limits" },
    "sec-security": { ar: "الأمان وتسجيل الدخول", en: "Security & Sign-in" },
    "sec-canvas": { ar: "الأكواد والمعاينة (Canvas)", en: "Code & Preview (Canvas)" },
    "sec-storage": { ar: "التخزين والسجل والبيانات", en: "Storage & Data" },
    "sec-privacy": { ar: "مركز الخصوصية والسلامة", en: "Privacy & Safety" },
    "sec-help": { ar: "مساعدة", en: "Help" },
    "sec-report": { ar: "الإبلاغ عن مشكلة", en: "Report an Issue" },
    "sec-about": { ar: "لمحة", en: "About" },
    "sec-changelog": { ar: "التحديثات", en: "Updates" }
  };
  let activeSettingsPanel = null;
  function getUiLang() {
    return document.documentElement.lang === "ar" ? "ar" : "en";
  }

  function calcLocalStorageKB() {
    try {
      let bytes = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i) || "";
        const v = localStorage.getItem(k) || "";
        bytes += (k.length + v.length) * 2;
      }
      return (bytes / 1024).toFixed(1) + " KB";
    } catch { return "0 KB"; }
  }

  function refreshSettingsStats() {
    try {
      const chats = typeof getSavedChats === "function" ? getSavedChats() : [];
      const chatsEl = document.getElementById("statChatsCount");
      if (chatsEl) chatsEl.textContent = String(chats.length);
    } catch {}
    try {
      const notesRaw = JSON.parse(localStorage.getItem("ai_teacher_notes_v1") || "[]");
      const notesEl = document.getElementById("statNotesCount");
      if (notesEl) notesEl.textContent = String(Array.isArray(notesRaw) ? notesRaw.length : 0);
    } catch {}
    try {
      const lessonsRaw = JSON.parse(localStorage.getItem("ai_teacher_learned_notes_v1") || "[]");
      const lessonsEl = document.getElementById("statLessonsCount");
      if (lessonsEl) lessonsEl.textContent = String(Array.isArray(lessonsRaw) ? lessonsRaw.length : 0);
    } catch {}
    const storageEl = document.getElementById("statStorageSize");
    if (storageEl) storageEl.textContent = calcLocalStorageKB();

    const acctEl = document.getElementById("settingsAccountState");
    if (acctEl && typeof getUserProfile === "function") {
      const p = getUserProfile();
      acctEl.textContent = p ? p.name : "بدون تسجيل";
      acctEl.className = p ? "text-[11px] text-emerald-400 font-semibold" : "text-[11px] text-zinc-400";
    }
  }

  const supportGroup = document.getElementById("settingsSupportGroup");
  function showMenu() {
    activeSettingsPanel = null;
    panels.forEach((p) => p.classList.add("hidden"));
    menuView?.classList.remove("hidden");
    supportGroup?.classList.remove("hidden");
    backBtn?.classList.add("hidden");
    if (headerTitle) {
      const label = getUiLang() === "en" ? "Settings" : "الإعدادات";
      headerTitle.innerHTML = `<i data-lucide="settings" class="w-5 h-5 text-blue-400"></i><span>${label}</span>`;
    }
    if (window.lucide?.createIcons) window.lucide.createIcons();
    refreshSettingsStats();
  }

  function openPanel(targetId) {
    if (!targetId || !document.getElementById(targetId)) return;
    activeSettingsPanel = targetId;
    menuView?.classList.add("hidden");
    supportGroup?.classList.add("hidden");
    panels.forEach((p) => p.classList.toggle("hidden", p.id !== targetId));
    backBtn?.classList.remove("hidden");
    if (headerTitle) {
      const t = SECTION_TITLES[targetId];
      headerTitle.textContent = t ? t[getUiLang()] : (getUiLang() === "en" ? "Settings" : "الإعدادات");
    }
    refreshSettingsStats();
  }

  menuItems.forEach((btn) => {
    const target = btn.dataset.settingsTarget;
    if (!target) return;
    btn.addEventListener("click", () => openPanel(target));
  });
  document.getElementById("themeSelect")?.addEventListener("click", (e) => e.stopPropagation());
  document.getElementById("uiLangSelect")?.addEventListener("click", (e) => e.stopPropagation());
  backBtn?.addEventListener("click", showMenu);

  // البحث المباشر في قائمة الإعدادات
  searchInput?.addEventListener("input", () => {
    const q = searchInput.value.trim().toLowerCase();
    if (q) showMenu();
    menuItems.forEach((btn) => {
      const hay = ((btn.textContent || "") + " " + (btn.dataset.search || "")).toLowerCase();
      btn.classList.toggle("hidden", Boolean(q) && !hay.includes(q));
    });
  });

  // مزامنة اللغة بين الإعدادات والمكالمة الصوتية
  const savedLangKey = "ai_teacher_voice_lang_v1";
  try {
    const savedLang = localStorage.getItem(savedLangKey);
    if (savedLang && DIALECT_INSTRUCTIONS[savedLang]) {
      if (langSelect) langSelect.value = savedLang;
      if (callLang) callLang.value = savedLang;
    }
  } catch {}
  langSelect?.addEventListener("change", () => {
    if (callLang) callLang.value = langSelect.value;
    try { localStorage.setItem(savedLangKey, langSelect.value); } catch {}
  });
  callLang?.addEventListener("change", () => {
    if (langSelect) langSelect.value = callLang.value;
    try { localStorage.setItem(savedLangKey, callLang.value); } catch {}
  });

  // سرعة الرد الصوتي
  function updateRateUI(rate) {
    const r = saveSpeechRate(rate);
    if (rateSlider) rateSlider.value = String(r);
    if (rateValue) rateValue.textContent = `${r.toFixed(2).replace(/\.00$/, ".0")}x`;
  }
  updateRateUI(getSpeechRate());
  rateSlider?.addEventListener("input", () => updateRateUI(rateSlider.value));
  ratePresets.forEach((btn) => {
    btn.addEventListener("click", () => updateRateUI(btn.dataset.rate));
  });

  // تجربة الصوت
  const SAMPLE_PHRASES = {
    "ar": "أهلًا بك! أنا معلمك الذكي AI Teacher، وهذه سرعة النطق المختارة.",
    "en": "Hello! I am AI Teacher, and this is your selected speaking speed.",
    "fr": "Bonjour! Je suis AI Teacher, voici votre vitesse de lecture.",
    "es": "¡Hola! Soy AI Teacher, esta es tu velocidad de voz.",
    "de": "Hallo! Ich bin AI Teacher, das ist deine gewählte Sprechgeschwindigkeit.",
    "it": "Ciao! Sono AI Teacher, questa è la velocità scelta.",
    "pt": "Olá! Eu sou AI Teacher, esta é a velocidade escolhida.",
    "tr": "Merhaba! Ben AI Teacher, seçtiğin konuşma hızı budur.",
    "ru": "Привет! Я AI Teacher, это выбранная скорость речи.",
    "zh": "你好！我是 AI Teacher，这是你选择的语速。",
    "ja": "こんにちは！AI Teacherです。これが選んだ読み上げ速度です。",
    "ko": "안녕하세요! AI Teacher입니다. 선택하신 말하기 속도입니다."
  };
  document.getElementById("btnTestVoice")?.addEventListener("click", async () => {
    stopSpeechOutput();
    const lang = langSelect?.value || "ar-EG";
    const base = lang.split("-")[0];
    const phrase = SAMPLE_PHRASES[base] || SAMPLE_PHRASES.ar;
    const testBtn = document.getElementById("btnTestVoice");
    const span = testBtn?.querySelector("span");
    const oldTxt = span ? span.textContent : "";
    const isAr = (document.documentElement.lang || "ar").startsWith("ar");
    if (getSelectedTtsVoice() === "browser") {
      const voices = (window.speechSynthesis?.getVoices && window.speechSynthesis.getVoices()) || [];
      const arVoice = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(base));
      if (base === "ar" && !arVoice && typeof playNaturalTts === "function") {
        if (testBtn) testBtn.disabled = true;
        if (span) span.textContent = isAr ? "جاري تشغيل الصوت الطبيعي..." : "Playing natural voice...";
        unlockSharedAudio();
        const ok = await playNaturalTts(phrase, lang);
        if (testBtn) testBtn.disabled = false;
        if (span) span.textContent = oldTxt;
        let statusEl = document.getElementById("voiceTestStatus");
        if (!statusEl && testBtn?.parentElement) {
          statusEl = document.createElement("p");
          statusEl.id = "voiceTestStatus";
          statusEl.className = "text-[11px] text-center font-medium";
          testBtn.parentElement.appendChild(statusEl);
        }
        if (statusEl) {
          statusEl.textContent = ok
            ? (isAr ? "جهازك لا يحتوي على صوت عربي محلي — تم التشغيل بالصوت الطبيعي تلقائيًا ✅" : "No local Arabic voice found — played with natural voice.")
            : (isAr ? "تعذّر تشغيل الصوت الآن — تأكدي من رفع صوت الميديا والاتصال." : "Could not play audio right now.");
          statusEl.className = `text-[11px] text-center font-medium ${ok ? "text-emerald-400" : "text-amber-400"}`;
        }
        return;
      }
      if ("speechSynthesis" in window) {
        const utter = new SpeechSynthesisUtterance(phrase);
        utter.lang = arVoice?.lang || (lang === "ar-001" ? "ar-SA" : lang);
        if (arVoice) utter.voice = arVoice;
        utter.rate = getSpeechRate();
        window.speechSynthesis.speak(utter);
      }
      return;
    }
    if (testBtn) testBtn.disabled = true;
    if (span) span.textContent = isAr ? "جاري تجهيز الصوت الطبيعي..." : "Preparing natural voice...";
    unlockSharedAudio();
    const played = await playNaturalTts(phrase, lang);
    if (testBtn) testBtn.disabled = false;
    if (span) span.textContent = oldTxt;
    let statusEl = document.getElementById("voiceTestStatus");
    if (!statusEl && testBtn?.parentElement) {
      statusEl = document.createElement("p");
      statusEl.id = "voiceTestStatus";
      statusEl.className = "text-[11px] text-center font-medium";
      testBtn.parentElement.appendChild(statusEl);
    }
    if (played) {
      if (statusEl) {
        statusEl.textContent = isAr ? "تم إرسال الصوت للتشغيل بنجاح (تأكدي من رفع صوت الميديا)." : "Audio started playing successfully (check media volume).";
        statusEl.className = "text-[11px] text-center font-medium text-emerald-400";
      }
    } else {
      const isQuota = String(window.__lastTtsError || "").includes("HTTP 429");
      if (isQuota) {
        if (statusEl) {
          statusEl.textContent = isAr
            ? "انتهى الحد المجاني للصوت الطبيعي مؤقتًا — سيتجدد تلقائيًا قريبًا."
            : "Free natural voice quota temporarily reached — it will renew soon.";
          statusEl.className = "text-[11px] text-center font-medium text-amber-400";
        }
        if (typeof postQuotaReachedVoiceChoice === "function") {
          postQuotaReachedVoiceChoice();
        }
      } else {
        const reason = window.__lastTtsError ? `\n(${window.__lastTtsError})` : "";
        if (statusEl) {
          statusEl.textContent = (isAr ? "فشل التشغيل: " : "Playback failed: ") + (window.__lastTtsError || "unknown");
          statusEl.className = "text-[11px] text-center font-medium text-rose-400";
        }
        alert(isAr
          ? `تعذّر تشغيل الصوت الطبيعي حاليًا.${reason}`
          : `Natural voice is temporarily unavailable.${reason}`);
      }
    }
  });

  // تجديد أسئلة الترحيب
  document.getElementById("btnSettingsShufflePrompts")?.addEventListener("click", () => {
    if (typeof randomizeWelcomePrompts === "function") randomizeWelcomePrompts();
    if (typeof applyUserGreeting === "function") applyUserGreeting();
    document.getElementById("settingsModal")?.classList.add("hidden");
  });

  // فتح نافذة الحساب
  document.getElementById("btnSettingsOpenAccount")?.addEventListener("click", () => {
    document.getElementById("settingsModal")?.classList.add("hidden");
    if (typeof openAccountModal === "function") openAccountModal();
  });

  // تصدير البيانات
  document.getElementById("btnExportAllData")?.addEventListener("click", () => {
    try {
      const dump = {};
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k) dump[k] = localStorage.getItem(k);
      }
      const blob = new Blob([JSON.stringify(dump, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "ai-teacher-backup.json";
      a.click();
      URL.revokeObjectURL(url);
    } catch {}
  });

  // مسح المحادثات فقط
  document.getElementById("btnClearSavedChatsOnly")?.addEventListener("click", () => {
    if (!confirm("هل تريد مسح جميع المحادثات المحفوظة؟")) return;
    try { localStorage.removeItem("ai_teacher_saved_chats_v1"); } catch {}
    if (typeof renderSavedChats === "function") renderSavedChats("");
    refreshSettingsStats();
  });

  // مسح جميع البيانات المحلية
  document.getElementById("btnWipeAllLocalData")?.addEventListener("click", () => {
    if (!confirm("سيتم مسح جميع المحادثات والملاحظات والحساب والإعدادات المحلية. هل أنت متأكد؟")) return;
    try { localStorage.clear(); } catch {}
    location.reload();
  });

  // إعادة ضبط القائمة الرئيسية عند فتح الإعدادات
  const resetAndShowSettingsMenu = () => {
    if (searchInput) searchInput.value = "";
    menuItems.forEach((b) => b.classList.remove("hidden"));
    showMenu();
  };
  document.getElementById("btnOpenSettings")?.addEventListener("click", resetAndShowSettingsMenu);
  document.getElementById("btnOpenSettingsModal")?.addEventListener("click", resetAndShowSettingsMenu);
})();


// ===== مختبر التدريب البرمجي متعدد اللغات (JS + HTML + Python Pyodide + 13 لغة أخرى) =====
(function initCodeLab() {
  const DONE_KEY = "ai_teacher_codelab_done_v1";
  const PYODIDE_CDN = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js";
  const modal = document.getElementById("codeLabModal");
  if (!modal) return;

  let pyodideInstance = null;
  let pyodideLoadingPromise = null;

  async function ensurePyodide(onStatus) {
    if (pyodideInstance) return pyodideInstance;
    if (pyodideLoadingPromise) return pyodideLoadingPromise;
    pyodideLoadingPromise = (async () => {
      if (onStatus) onStatus("جاري تحميل بيئة Python الحقيقية (أول مرة فقط)...");
      if (!window.loadPyodide) {
        await new Promise((resolve, reject) => {
          const s = document.createElement("script");
          s.src = PYODIDE_CDN;
          s.async = true;
          s.onload = resolve;
          s.onerror = () => reject(new Error("تعذّر تحميل Pyodide — تأكد من الاتصال بالإنترنت."));
          document.head.appendChild(s);
        });
      }
      pyodideInstance = await window.loadPyodide({
        indexURL: "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/"
      });
      return pyodideInstance;
    })().catch((err) => {
      pyodideLoadingPromise = null;
      throw err;
    });
    return pyodideLoadingPromise;
  }

  const CHALLENGES = [
    {
      id: "js-hello",
      lang: "javascript",
      title: "1. اطبع رسالة ترحيب",
      level: "مبتدئ",
      desc: "استخدم console.log لطباعة كلمة: مرحبا",
      hint: "اكتب: console.log(\"مرحبا\");",
      starter: '// اطبع كلمة "مرحبا"\nconsole.log("");\n',
      jsTest: `const __out = __logs.join("\\n").trim(); __out.includes("مرحبا") ? { ok: true, msg: "ممتاز! الكود طبع رسالة الترحيب بنجاح." } : { ok: false, msg: "الناتج غير مطابق. المتوقع يحتوي على «مرحبا»، والناتج الحالي: " + (__out || "(فارغ)") }`
    },
    {
      id: "js-add",
      lang: "javascript",
      title: "2. دالة جمع رقمين",
      level: "مبتدئ",
      desc: "أكمل الدالة add(a, b) بحيث تُرجع مجموع الرقمين a و b.",
      hint: "استخدم return a + b; داخل الدالة.",
      starter: "function add(a, b) {\n  // اكتب الحل هنا\n  \n}\n",
      jsTest: `typeof add !== "function" ? { ok: false, msg: "الدالة add غير موجودة أو اسمها مختلف." } : (add(2,3)===5 && add(-1,5)===4 && add(0,0)===0 ? { ok: true, msg: "إجابة صحيحة! جميع الاختبارات نجحت: add(2,3)=5, add(-1,5)=4." } : { ok: false, msg: "النتيجة غير صحيحة: add(2,3) أعادت " + add(2,3) + " (المتوقع 5)." })`
    },
    {
      id: "js-even",
      lang: "javascript",
      title: "3. زوجي أم فردي؟",
      level: "مبتدئ",
      desc: "أكمل الدالة isEven(n) لترجع true إذا كان الرقم زوجيًا و false إذا كان فرديًا.",
      hint: "استخدم باقي القسمة: return n % 2 === 0;",
      starter: "function isEven(n) {\n  // اكتب الحل هنا\n  \n}\n",
      jsTest: `typeof isEven !== "function" ? { ok: false, msg: "الدالة isEven غير موجودة." } : (isEven(4)===true && isEven(7)===false && isEven(0)===true ? { ok: true, msg: "رائع! اختبارات isEven(4)=true, isEven(7)=false, isEven(0)=true نجحت." } : { ok: false, msg: "النتيجة خاطئة: isEven(4)=" + isEven(4) + ", isEven(7)=" + isEven(7) })`
    },
    {
      id: "js-sum-array",
      lang: "javascript",
      title: "4. مجموع عناصر مصفوفة",
      level: "متوسط",
      desc: "أكمل الدالة sumArray(arr) لحساب وإرجاع مجموع كل الأرقام داخل المصفوفة.",
      hint: "يمكنك استخدام حلقة for أو arr.reduce((a, b) => a + b, 0).",
      starter: "function sumArray(arr) {\n  // اكتب الحل هنا\n  \n}\n",
      jsTest: `typeof sumArray !== "function" ? { ok: false, msg: "الدالة sumArray غير موجودة." } : (sumArray([1,2,3,4])===10 && sumArray([10,-5])===5 ? { ok: true, msg: "ممتاز! sumArray([1,2,3,4])=10 و sumArray([10,-5])=5." } : { ok: false, msg: "النتيجة خاطئة: sumArray([1,2,3,4]) أعادت " + sumArray([1,2,3,4]) + " (المتوقع 10)." })`
    },
    {
      id: "js-reverse",
      lang: "javascript",
      title: "5. عكس نص",
      level: "متوسط",
      desc: "أكمل الدالة reverseText(str) لتُرجع النص معكوسًا (مثال: 'abc' → 'cba').",
      hint: "استخدم: return str.split('').reverse().join('');",
      starter: "function reverseText(str) {\n  // اكتب الحل هنا\n  \n}\n",
      jsTest: `typeof reverseText !== "function" ? { ok: false, msg: "الدالة reverseText غير موجودة." } : (reverseText("abc")==="cba" && reverseText("ai")==="ia" ? { ok: true, msg: "أحسنت! reverseText('abc')='cba' و reverseText('ai')='ia'." } : { ok: false, msg: "النتيجة خاطئة: reverseText('abc') أعادت " + reverseText("abc") + " (المتوقع 'cba')." })`
    },
    {
      id: "html-button",
      lang: "html",
      title: "6. زر HTML ملوّن",
      level: "مبتدئ",
      desc: "اكتب كود HTML يحتوي على زر <button> مكتوب داخله «ابدأ الآن».",
      hint: "مثال: <button style=\"background:#2563eb;color:#fff;padding:10px 20px;border:none;border-radius:8px;\">ابدأ الآن</button>",
      starter: '<div style="text-align:center;padding:24px;font-family:sans-serif;">\n  <!-- أضف الزر هنا -->\n  \n</div>\n',
      test: (code) => {
        const doc = new DOMParser().parseFromString(code, "text/html");
        const btns = Array.from(doc.querySelectorAll("button"));
        const match = btns.find((b) => (b.textContent || "").includes("ابدأ الآن"));
        return match
          ? { ok: true, msg: "ممتاز! تم إنشاء زر «ابدأ الآن» بنجاح وظهر في المعاينة بالأسفل." }
          : { ok: false, msg: "لم يتم العثور على وسم <button> يحتوي على النص «ابدأ الآن»." };
      }
    },
    {
      id: "py-add",
      lang: "python",
      title: "7. Python: دالة جمع رقمين",
      level: "مبتدئ",
      desc: "اكتب دالة بايثون باسم add(a, b) تُرجع مجموع الرقمين (يُختبر فعليًا عبر Pyodide).",
      hint: "def add(a, b):\n    return a + b",
      starter: "def add(a, b):\n    # اكتب الحل هنا\n    pass\n",
      pyTest: `\nassert "add" in globals(), "الدالة add غير موجودة"\nassert add(2, 3) == 5, f"add(2,3) أعادت {add(2,3)} (المتوقع 5)"\nassert add(-1, 5) == 4, f"add(-1,5) أعادت {add(-1,5)} (المتوقع 4)"\n`
    },
    {
      id: "py-max",
      lang: "python",
      title: "8. Python: أكبر رقم",
      level: "متوسط",
      desc: "اكتب دالة max_num(a, b) تُرجع الرقم الأكبر بين a و b (يُختبر فعليًا عبر Pyodide).",
      hint: "return max(a, b)",
      starter: "def max_num(a, b):\n    # اكتب الحل هنا\n    pass\n",
      pyTest: `\nassert "max_num" in globals(), "الدالة max_num غير موجودة"\nassert max_num(4, 9) == 9, f"max_num(4,9) أعادت {max_num(4,9)} (المتوقع 9)"\nassert max_num(12, 3) == 12, f"max_num(12,3) أعادت {max_num(12,3)} (المتوقع 12)"\n`
    }
  ];

  const FREE_STARTERS = {
    javascript: '// تشغيل حقيقي مباشر في المتصفح\nconst name = "AI Teacher";\nconsole.log("أهلًا من " + name);\n',
    html: '<div style="text-align:center;padding:24px;font-family:sans-serif;direction:rtl;">\n  <h2 style="color:#2563eb;">أهلًا بك!</h2>\n  <p>يمكنك تضمين مكتبات مثل Tailwind أو Chart.js عبر CDN.</p>\n</div>\n',
    python: '# تشغيل حقيقي لـ Python ومكتباتها (مثل math و json و numpy)\nimport math\n\nprint("جذر 144 =", math.sqrt(144))\nprint("مرحبا من Python الحقيقي!")\n',
    typescript: 'function greet(name: string): string {\n  return `مرحبا يا ${name}`;\n}\nconsole.log(greet("شهد"));\n',
    sql: 'CREATE TABLE students (id INT, name TEXT, score INT);\nINSERT INTO students VALUES (1, "شهد", 98);\nSELECT * FROM students WHERE score >= 90;\n',
    c: '#include <stdio.h>\nint main() {\n    printf("Hello from C!\\n");\n    return 0;\n}\n',
    cpp: '#include <iostream>\nusing namespace std;\nint main() {\n    cout << "Hello from C++!" << endl;\n    return 0;\n}\n',
    java: 'public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello from Java!");\n    }\n}\n',
    csharp: 'using System;\nclass Program {\n    static void Main() {\n        Console.WriteLine("Hello from C#!");\n    }\n}\n',
    php: '<?php\n$name = "شهد";\necho "مرحبا يا $name";\n?>\n',
    go: 'package main\nimport "fmt"\nfunc main() {\n    fmt.Println("Hello from Go!")\n}\n',
    rust: 'fn main() {\n    println!("Hello from Rust!");\n}\n',
    kotlin: 'fun main() {\n    println("Hello from Kotlin!")\n}\n',
    swift: 'import Foundation\nprint("Hello from Swift!")\n',
    dart: 'void main() {\n  print("Hello from Dart!");\n}\n',
    ruby: 'def greet(name)\n  "مرحبا يا #{name}"\nend\nputs greet("شهد")\n'
  };

  function checkGenericBrackets(code) {
    if (!code.trim()) return { ok: false, msg: "المحرر فارغ، اكتب كودًا أولًا." };
    const pairs = { "(": ")", "{": "}", "[": "]" };
    const closers = new Set(Object.values(pairs));
    const stack = [];
    for (const ch of code) {
      if (pairs[ch]) stack.push(pairs[ch]);
      else if (closers.has(ch)) {
        if (stack.pop() !== ch) return { ok: false, msg: `خطأ في الأقواس: القوس «${ch}» غير متطابق.` };
      }
    }
    if (stack.length) return { ok: false, msg: `خطأ في الأقواس: يوجد قوس مفتوح لم يُغلق (متوقع «${stack[stack.length - 1]}»).` };
    return { ok: true, msg: "البنية الأساسية (الأقواس) سليمة! للمحاكاة الكاملة للناتج ومراجعة المكتبات اضغط «اسأل AI Teacher يصححه»." };
  }

  function getDoneSet() {
    try {
      const arr = JSON.parse(localStorage.getItem(DONE_KEY) || "[]");
      return new Set(Array.isArray(arr) ? arr : []);
    } catch { return new Set(); }
  }
  function saveDoneSet(set) {
    try { localStorage.setItem(DONE_KEY, JSON.stringify(Array.from(set))); } catch {}
  }

  let mode = "challenges";
  const tabChallenges = document.getElementById("tabCodeLabChallenges");
  const tabPlayground = document.getElementById("tabCodeLabPlayground");
  const challengeBar = document.getElementById("codeLabChallengeBar");
  const langBar = document.getElementById("codeLabLangBar");
  const challengeSelect = document.getElementById("codeLabChallengeSelect");
  const langSelect = document.getElementById("codeLabLangSelect");
  const titleEl = document.getElementById("codeLabChallengeTitle");
  const metaEl = document.getElementById("codeLabChallengeMeta");
  const descEl = document.getElementById("codeLabChallengeDesc");
  const hintEl = document.getElementById("codeLabHintText");
  const editor = document.getElementById("codeLabEditor");
  const resultBox = document.getElementById("codeLabResultBox");
  const resultStatus = document.getElementById("codeLabResultStatus");
  const resultOutput = document.getElementById("codeLabResultOutput");
  const previewWrap = document.getElementById("codeLabPreviewWrap");
  const previewFrame = document.getElementById("codeLabPreviewFrame");
  const progressBadge = document.getElementById("codeLabProgressBadge");
  const navBadge = document.getElementById("navCodeLabProgress");
  const runBtn = document.getElementById("btnCodeLabRun");

  function refreshProgressUI() {
    const done = getDoneSet();
    if (progressBadge) progressBadge.textContent = `${done.size} / ${CHALLENGES.length}`;
    if (navBadge) navBadge.textContent = `${done.size}/${CHALLENGES.length}`;
    if (challengeSelect) {
      const curVal = challengeSelect.value;
      challengeSelect.innerHTML = CHALLENGES.map((c) => {
        const mark = done.has(c.id) ? "✅ " : "";
        return `<option value="${c.id}">${mark}${c.title} (${c.lang.toUpperCase()})</option>`;
      }).join("");
      if (curVal && CHALLENGES.some((c) => c.id === curVal)) challengeSelect.value = curVal;
    }
  }

  function showResult(ok, statusMsg, outputText = "", neutral = false) {
    if (!resultBox || !resultStatus || !resultOutput) return;
    resultBox.classList.remove(
      "hidden",
      "bg-emerald-950/60", "border-emerald-700/60",
      "bg-rose-950/60", "border-rose-700/60",
      "bg-blue-950/60", "border-blue-700/60"
    );
    if (neutral) {
      resultBox.classList.add("bg-blue-950/60", "border-blue-700/60");
      resultStatus.className = "font-bold text-sm text-blue-300";
      resultStatus.textContent = "⏳ " + statusMsg;
    } else if (ok) {
      resultBox.classList.add("bg-emerald-950/60", "border-emerald-700/60");
      resultStatus.className = "font-bold text-sm text-emerald-300";
      resultStatus.textContent = "✅ " + statusMsg;
    } else {
      resultBox.classList.add("bg-rose-950/60", "border-rose-700/60");
      resultStatus.className = "font-bold text-sm text-rose-300";
      resultStatus.textContent = "❌ " + statusMsg;
    }
    if (outputText) {
      resultOutput.textContent = outputText;
      resultOutput.classList.remove("hidden");
    } else {
      resultOutput.classList.add("hidden");
    }
  }

  function hideResult() {
    resultBox?.classList.add("hidden");
    previewWrap?.classList.add("hidden");
  }

  function loadSelectedChallenge() {
    const ch = CHALLENGES.find((c) => c.id === challengeSelect?.value) || CHALLENGES[0];
    if (titleEl) titleEl.textContent = ch.title;
    if (metaEl) metaEl.textContent = `${ch.level} • ${ch.lang.toUpperCase()}`;
    if (descEl) descEl.textContent = ch.desc;
    if (hintEl) { hintEl.textContent = "تلميح: " + ch.hint; hintEl.classList.add("hidden"); }
    if (editor) editor.value = ch.starter;
    hideResult();
  }

  function setMode(newMode) {
    mode = newMode;
    const isCh = mode === "challenges";
    tabChallenges?.classList.toggle("bg-indigo-600", isCh);
    tabChallenges?.classList.toggle("text-white", isCh);
    tabChallenges?.classList.toggle("bg-zinc-900", !isCh);
    tabChallenges?.classList.toggle("text-zinc-300", !isCh);
    tabPlayground?.classList.toggle("bg-indigo-600", !isCh);
    tabPlayground?.classList.toggle("text-white", !isCh);
    tabPlayground?.classList.toggle("bg-zinc-900", isCh);
    tabPlayground?.classList.toggle("text-zinc-300", isCh);
    challengeBar?.classList.toggle("hidden", !isCh);
    langBar?.classList.remove("hidden");
    hideResult();
    if (isCh) loadSelectedChallenge();
    else if (editor) editor.value = FREE_STARTERS[langSelect?.value || "javascript"] || "";
  }

  function runJsInSandbox(code, testExpr) {
    return new Promise((resolve) => {
      const token = "codelab_" + Math.random().toString(36).slice(2);
      const iframe = document.createElement("iframe");
      iframe.setAttribute("sandbox", "allow-scripts");
      iframe.style.display = "none";

      let settled = false;
      const cleanup = () => {
        window.removeEventListener("message", onMessage);
        clearTimeout(timer);
        iframe.remove();
      };

      const onMessage = (ev) => {
        if (ev.source !== iframe.contentWindow) return;
        const d = ev.data;
        if (!d || d.token !== token || settled) return;
        settled = true;
        cleanup();
        resolve({ logs: d.logs || [], error: d.error || "", testResult: d.testResult || null });
      };

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({ logs: [], error: "تجاوز الكود مدة التشغيل المسموحة (3 ثوانٍ) — تحقق من وجود حلقة لا نهائية.", testResult: null });
      }, 3000);

      window.addEventListener("message", onMessage);

      const safeCodeJson = JSON.stringify(code).replace(/</g, "\\u003c");
      const safeTestJson = JSON.stringify(testExpr || "").replace(/</g, "\\u003c");
      const safeTokenJson = JSON.stringify(token);

      iframe.srcdoc = `<!DOCTYPE html><html><body><script>
        (function() {
          const __token = ${safeTokenJson};
          const __logs = [];
          const __fmt = (a) => {
            try { return typeof a === "object" ? JSON.stringify(a) : String(a); }
            catch { return String(a); }
          };
          const console = {
            log: (...args) => __logs.push(args.map(__fmt).join(" ")),
            warn: (...args) => __logs.push(args.map(__fmt).join(" ")),
            error: (...args) => __logs.push("خطأ: " + args.map(__fmt).join(" "))
          };
          try {
            const __userCode = ${safeCodeJson};
            const __testExpr = ${safeTestJson};
            let __testResult = null;
            if (__testExpr) {
              __testResult = eval(__userCode + "\n;(" + __testExpr + ")");
            } else {
              eval(__userCode);
            }
            parent.postMessage({ token: __token, logs: __logs, testResult: __testResult }, "*");
          } catch (err) {
            parent.postMessage({ token: __token, logs: __logs, error: String(err && err.message ? err.message : err) }, "*");
          }
        })();
      <\/script></body></html>`;
      document.body.appendChild(iframe);
    });
  }

  async function runCode() {
    const code = editor?.value || "";
    const ch = mode === "challenges" ? (CHALLENGES.find((c) => c.id === challengeSelect?.value) || CHALLENGES[0]) : null;
    const lang = ch ? ch.lang : (langSelect?.value || "javascript");
    previewWrap?.classList.add("hidden");

    if (lang === "html") {
      if (previewFrame && previewWrap) {
        previewFrame.srcdoc = code;
        previewWrap.classList.remove("hidden");
      }
      if (ch) {
        const res = ch.test(code);
        if (res.ok) { const done = getDoneSet(); done.add(ch.id); saveDoneSet(done); refreshProgressUI(); }
        showResult(res.ok, res.msg);
      } else {
        showResult(true, "تم عرض كود HTML/CSS/JS في المعاينة المباشرة (مع دعم مكتبات CDN).");
      }
      return;
    }

    if (lang === "python") {
      if (runBtn) runBtn.disabled = true;
      try {
        const py = await ensurePyodide((msg) => showResult(true, msg, "", true));
        await py.loadPackagesFromImports(code).catch(() => {});
        let out = "";
        py.setStdout({ batched: (s) => { out += s + "\n"; } });
        py.setStderr({ batched: (s) => { out += "خطأ: " + s + "\n"; } });
        await py.runPythonAsync(code);
        if (ch && ch.pyTest) {
          await py.runPythonAsync(ch.pyTest);
          const done = getDoneSet(); done.add(ch.id); saveDoneSet(done); refreshProgressUI();
          showResult(true, "إجابة صحيحة! اجتاز كود Python جميع الاختبارات الفعلية بنجاح.", out.trim());
        } else {
          showResult(true, "تم تشغيل كود Python الحقيقي بنجاح!", out.trim() || "(تم التشغيل بدون مخرجات print)");
        }
      } catch (err) {
        showResult(false, "يوجد خطأ في كود Python!", String(err?.message || err));
      } finally {
        if (runBtn) runBtn.disabled = false;
      }
      return;
    }

    if (lang === "javascript") {
      if (runBtn) runBtn.disabled = true;
      showResult(true, "جاري التشغيل داخل بيئة معزولة آمنة...", "", true);
      try {
        const payload = await runJsInSandbox(code, ch?.jsTest || "");
        if (payload.error) {
          showResult(false, "يوجد خطأ في الكود!", payload.error);
        } else if (ch && payload.testResult) {
          if (payload.testResult.ok) {
            const done = getDoneSet(); done.add(ch.id); saveDoneSet(done); refreshProgressUI();
          }
          showResult(
            payload.testResult.ok,
            payload.testResult.msg,
            payload.logs.length ? "المخرجات:\n" + payload.logs.join("\n") : ""
          );
        } else {
          showResult(
            true,
            "الكود سليم وتم تشغيله داخل بيئة معزولة آمنة!",
            payload.logs.length ? payload.logs.join("\n") : "(تم التشغيل بنجاح بدون مخرجات console.log)"
          );
        }
      } catch (err) {
        showResult(false, "تم إيقاف التشغيل أو حدث خطأ!", String(err?.message || err));
      } finally {
        if (runBtn) runBtn.disabled = false;
      }
      return;
    }

    // All other 13 languages: fast local bracket check + prompt user to click AI Teacher review
    const check = checkGenericBrackets(code);
    showResult(
      check.ok,
      check.ok
        ? `فحص ${lang.toUpperCase()} المبدئي سليم!`
        : `خطأ صياغي في ${lang.toUpperCase()}!`,
      check.msg
    );
  }

  function openCodeLab() {
    if (typeof closeDrawer === "function") closeDrawer();
    document.getElementById("settingsModal")?.classList.add("hidden");
    refreshProgressUI();
    modal.classList.remove("hidden");
    if (window.lucide?.createIcons) window.lucide.createIcons();
    if (!editor?.value) setMode("challenges");
  }

  function closeCodeLab() {
    modal.classList.add("hidden");
  }

  document.getElementById("navOpenCodeLab")?.addEventListener("click", openCodeLab);
  document.getElementById("btnSettingsOpenCodeLab")?.addEventListener("click", openCodeLab);
  document.getElementById("btnCloseCodeLab")?.addEventListener("click", closeCodeLab);
  modal.addEventListener("click", (e) => { if (e.target === modal) closeCodeLab(); });

  tabChallenges?.addEventListener("click", () => setMode("challenges"));
  tabPlayground?.addEventListener("click", () => setMode("playground"));
  challengeSelect?.addEventListener("change", loadSelectedChallenge);
  langSelect?.addEventListener("change", () => {
    const picked = langSelect.value;
    hideResult();
    if (mode === "challenges") {
      const match = CHALLENGES.find((c) => c.lang === picked);
      if (match && challengeSelect) {
        challengeSelect.value = match.id;
        loadSelectedChallenge();
        return;
      }
      setMode("playground");
      if (langSelect) langSelect.value = picked;
    }
    if (editor) editor.value = FREE_STARTERS[picked] || "";
  });
  document.getElementById("btnCodeLabHint")?.addEventListener("click", () => hintEl?.classList.toggle("hidden"));
  document.getElementById("btnCodeLabReset")?.addEventListener("click", () => {
    if (mode === "challenges") loadSelectedChallenge();
    else if (editor) editor.value = FREE_STARTERS[langSelect?.value || "javascript"] || "";
    hideResult();
  });
  runBtn?.addEventListener("click", runCode);

  document.getElementById("btnCodeLabAskAI")?.addEventListener("click", () => {
    const code = (editor?.value || "").trim();
    if (!code) return;
    const ch = mode === "challenges" ? CHALLENGES.find((c) => c.id === challengeSelect?.value) : null;
    const lang = ch ? ch.lang : (langSelect?.value || "javascript");
    const prompt = ch
      ? `راجع وشغّل تحليليًا كودي التالي في تحدي «${ch.title}» بلغة ${lang} وقولي هل هو صح أم غلط مع الناتج المتوقع وشرح مبسط:\n\`\`\`${lang}\n${code}\n\`\`\``
      : `شغّل تحليليًا وراجع الكود التالي بلغة ${lang} (بالمكتبات المستخدمة فيه)، واطلعلي هل هو صح أم فيه خطأ مع الناتج المتوقع والتصحيح لو وجد:\n\`\`\`${lang}\n${code}\n\`\`\``;
    closeCodeLab();
    const input = document.getElementById("messageInput");
    if (input) {
      input.value = prompt;
      input.focus();
      input.dispatchEvent(new Event("input"));
      document.getElementById("btnSend")?.click();
    }
  });

  window.openCodeLabWithCode = function(lang, code) {
    if (typeof closeDrawer === "function") closeDrawer();
    document.getElementById("settingsModal")?.classList.add("hidden");
    document.getElementById("canvasModal")?.classList.add("hidden");
    refreshProgressUI();
    setMode("playground");
    if (langSelect && lang) langSelect.value = lang;
    if (editor) editor.value = (code && code.trim()) ? code : (FREE_STARTERS[lang || "javascript"] || "");
    modal.classList.remove("hidden");
    if (window.lucide?.createIcons) window.lucide.createIcons();
    if (code && code.trim()) runCode();
  };

  document.getElementById("btnCanvasRunCode")?.addEventListener("click", () => {
    const cLang = document.getElementById("canvasLangSelect")?.value || "html";
    const cCode = document.getElementById("canvasContentEditor")?.value || "";
    window.openCodeLabWithCode(cLang, cCode);
  });

  refreshProgressUI();
  setMode("challenges");
})();


// ===== المظهر + اختيار الصوت + المساعدين المخصّصين + استيراد JSON + الدعم + لغة الواجهة الكاملة =====
(function initAdvancedFreeFeatures() {
  const THEME_KEY = "ai_teacher_theme_v1";
  const UI_LANG_KEY = "ai_teacher_ui_lang_v1";
  const CUSTOM_PERSONAS_KEY = "ai_teacher_custom_personas_v1";

  // 1) المظهر (داكن / فاتح)
  const themeSelect = document.getElementById("themeSelect");
  function applyTheme(theme) {
    const mode = theme === "light" ? "light" : "dark";
    document.documentElement.classList.toggle("light-mode", mode === "light");
    if (themeSelect) themeSelect.value = mode;
    try { localStorage.setItem(THEME_KEY, mode); } catch {}
  }
  try {
    applyTheme(localStorage.getItem(THEME_KEY) || "dark");
  } catch { applyTheme("dark"); }
  themeSelect?.addEventListener("change", () => applyTheme(themeSelect.value));

  // 2) اختيار نبرة الصوت (6 أصوات طبيعية) + مزامنة شاشة المكالمة
  const voiceNameSelect = document.getElementById("voiceNameSelect");
  const callVoiceSelect = document.getElementById("callVoiceSelect");
  function syncVoiceSelectors(val) {
    const clean = saveSelectedTtsVoice(val);
    if (voiceNameSelect) voiceNameSelect.value = clean;
    if (callVoiceSelect) callVoiceSelect.value = clean;
    if (typeof callState === "object") {
      callState.voiceEngine = clean === "browser" ? "browser" : "natural";
    }
  }
  syncVoiceSelectors(getSelectedTtsVoice());
  voiceNameSelect?.addEventListener("change", () => syncVoiceSelectors(voiceNameSelect.value));
  callVoiceSelect?.addEventListener("change", () => syncVoiceSelectors(callVoiceSelect.value));

  // 3) المساعدين المخصّصين (Custom Personas)
  const cpName = document.getElementById("customPersonaNameInput");
  const cpPrompt = document.getElementById("customPersonaPromptInput");
  const cpAddBtn = document.getElementById("btnAddCustomPersona");
  const cpList = document.getElementById("customPersonasList");
  const personaSelect = document.getElementById("personaPreset");

  function loadCustomPersonas() {
    try {
      const raw = JSON.parse(localStorage.getItem(CUSTOM_PERSONAS_KEY) || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch { return []; }
  }
  function saveCustomPersonas(list) {
    try { localStorage.setItem(CUSTOM_PERSONAS_KEY, JSON.stringify(list)); } catch {}
  }
  window.getCustomPersonaPrompt = function (id) {
    const found = loadCustomPersonas().find((item) => item.id === id);
    return found ? found.prompt : "";
  };

  function syncCustomPersonasToSelect() {
    if (!personaSelect) return;
    const oldGroup = personaSelect.querySelector("optgroup[data-custom-personas='1']");
    if (oldGroup) oldGroup.remove();
    const list = loadCustomPersonas();
    if (!list.length) return;
    const group = document.createElement("optgroup");
    group.setAttribute("data-custom-personas", "1");
    group.label = document.documentElement.lang === "en" ? "Custom Personas" : "مساعدين مخصّصين";
    list.forEach((item) => {
      const opt = document.createElement("option");
      opt.value = "custom:" + item.id;
      opt.textContent = item.name;
      group.appendChild(opt);
    });
    personaSelect.appendChild(group);
  }

  function renderCustomPersonas() {
    syncCustomPersonasToSelect();
    if (!cpList) return;
    const isEn = document.documentElement.lang === "en";
    const list = loadCustomPersonas();
    if (!list.length) {
      cpList.innerHTML = `<p class="text-[11px] text-zinc-500 text-center py-1">${isEn ? "No custom personas yet." : "لا يوجد مساعدين مخصّصين بعد."}</p>`;
      return;
    }
    cpList.innerHTML = "";
    list.forEach((item) => {
      const row = document.createElement("div");
      row.className = "flex items-center justify-between gap-2 p-2 rounded-xl bg-zinc-950 border border-zinc-800";
      const info = document.createElement("div");
      info.className = "min-w-0 flex-1";
      const title = document.createElement("div");
      title.className = "text-xs font-bold text-zinc-100 truncate";
      title.textContent = item.name;
      const preview = document.createElement("div");
      preview.className = "text-[10px] text-zinc-400 truncate";
      preview.textContent = item.prompt;
      info.appendChild(title);
      info.appendChild(preview);

      const actions = document.createElement("div");
      actions.className = "flex items-center gap-1 shrink-0";
      const useBtn = document.createElement("button");
      useBtn.type = "button";
      useBtn.className = "px-2 py-1 rounded-lg bg-indigo-600/25 hover:bg-indigo-600/40 text-indigo-300 text-[10px] font-bold";
      useBtn.textContent = isEn ? "Use" : "تفعيل";
      useBtn.addEventListener("click", () => {
        if (personaSelect) personaSelect.value = "custom:" + item.id;
        if (el.systemPromptInput) el.systemPromptInput.value = item.prompt;
      });
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 text-[10px] font-bold";
      delBtn.textContent = isEn ? "Delete" : "حذف";
      delBtn.addEventListener("click", () => {
        saveCustomPersonas(loadCustomPersonas().filter((x) => x.id !== item.id));
        renderCustomPersonas();
      });
      actions.appendChild(useBtn);
      actions.appendChild(delBtn);
      row.appendChild(info);
      row.appendChild(actions);
      cpList.appendChild(row);
    });
  }

  cpAddBtn?.addEventListener("click", () => {
    const name = (cpName?.value || "").trim();
    const prompt = (cpPrompt?.value || "").trim();
    if (!name || !prompt) return;
    const list = loadCustomPersonas();
    const id = String(Date.now());
    list.unshift({ id, name, prompt });
    saveCustomPersonas(list.slice(0, 20));
    if (cpName) cpName.value = "";
    if (cpPrompt) cpPrompt.value = "";
    if (personaSelect) personaSelect.value = "custom:" + id;
    if (el.systemPromptInput) el.systemPromptInput.value = prompt;
    renderCustomPersonas();
  });
  renderCustomPersonas();

  // 4) استيراد البيانات (Import JSON)
  const importBtn = document.getElementById("btnImportAllData");
  const importInput = document.getElementById("importDataFileInput");
  const importStatus = document.getElementById("importDataStatus");
  importBtn?.addEventListener("click", () => importInput?.click());
  importInput?.addEventListener("change", () => {
    const file = importInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const isEn = document.documentElement.lang === "en";
      try {
        const parsed = JSON.parse(String(reader.result || "{}"));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("invalid");
        }
        let imported = 0;
        Object.keys(parsed).forEach((k) => {
          if (typeof parsed[k] === "string" && k.length < 120) {
            localStorage.setItem(k, parsed[k]);
            imported++;
          }
        });
        if (importStatus) {
          importStatus.textContent = isEn
            ? `Restored ${imported} items. Reloading...`
            : `تم استيراد ${imported} عنصرًا بنجاح. جاري التحديث...`;
          importStatus.className = "text-[11px] text-center font-medium text-emerald-400";
          importStatus.classList.remove("hidden");
        }
        setTimeout(() => location.reload(), 900);
      } catch {
        if (importStatus) {
          importStatus.textContent = isEn ? "Invalid JSON backup file." : "ملف النسخة الاحتياطية غير صالح.";
          importStatus.className = "text-[11px] text-center font-medium text-rose-400";
          importStatus.classList.remove("hidden");
        }
      }
      importInput.value = "";
    };
    reader.readAsText(file);
  });

  // 5) الإبلاغ عن مشكلة (عبر /api/feedback المجاني)
  const reportBtn = document.getElementById("btnSubmitIssueReport");
  const reportInput = document.getElementById("reportIssueInput");
  const reportStatus = document.getElementById("reportIssueStatus");
  reportBtn?.addEventListener("click", async () => {
    const isEn = document.documentElement.lang === "en";
    const text = (reportInput?.value || "").trim();
    if (!text) {
      if (reportStatus) {
        reportStatus.textContent = isEn ? "Please describe the issue first." : "اكتب وصف المشكلة أولًا.";
        reportStatus.className = "text-[11px] text-center font-medium text-amber-400";
        reportStatus.classList.remove("hidden");
      }
      return;
    }
    reportBtn.disabled = true;
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: 1, comment: `[Bug Report] ${text}`.slice(0, 500) })
      });
      if (!res.ok) throw new Error("fail");
      if (reportInput) reportInput.value = "";
      if (reportStatus) {
        reportStatus.textContent = isEn ? "Report sent! Thank you for helping improve AI Teacher." : "تم إرسال البلاغ بنجاح! شكرًا لمساعدتنا في تطوير AI Teacher.";
        reportStatus.className = "text-[11px] text-center font-medium text-emerald-400";
        reportStatus.classList.remove("hidden");
      }
    } catch {
      if (reportStatus) {
        reportStatus.textContent = isEn ? "Saved locally — please try again later when online." : "تعذّر الإرسال الآن، تأكد من الاتصال وجرّب لاحقًا.";
        reportStatus.className = "text-[11px] text-center font-medium text-rose-400";
        reportStatus.classList.remove("hidden");
      }
    } finally {
      reportBtn.disabled = false;
    }
  });

  // 6) لغة الواجهة الكاملة (عربي RTL ↔ إنجليزي LTR)
  const I18N = {
    ar: {
      menu_general: "عام واللغة",
      menu_voice: "الصوت وسرعة الرد",
      menu_usage: "الاستخدام والحدود",
      menu_security: "الأمان وتسجيل الدخول",
      menu_canvas: "الأكواد والمعاينة (Canvas)",
      menu_storage: "التخزين والسجل والبيانات",
      menu_privacy: "مركز الخصوصية والسلامة",
      menu_theme: "المظهر",
      menu_ui_lang: "لغة الواجهة",
      support_section_title: "الحصول على الدعم",
      menu_help: "مساعدة",
      menu_report: "الإبلاغ عن مشكلة",
      menu_about: "لمحة",
      menu_changelog: "التحديثات",
      custom_personas_title: "مساعدين مخصّصين",
      custom_personas_desc: "أنشئ شخصيات تعليمية خاصة بك واحفظها على جهازك (مثل: معلم رياضيات، مدرب إنجليزي).",
      custom_personas_add: "إضافة وحفظ المساعد",
      voice_name_label: "نبرة الصوت المفضّلة",
      voice_test_btn: "تجربة الصوت بالسرعة المختارة",
      storage_export: "تصدير المحادثات والبيانات (JSON)",
      storage_import: "استيراد نسخة احتياطية (JSON)",
      help_title: "دليل سريع لاستخدام AI Teacher",
      help_q1: "• <strong>مكالمات الصوت والفيديو:</strong> اضغط أيقونة الهاتف في شريط الكتابة للتحدث بـ 18 لغة ولهجة مع رد صوتي طبيعي.",
      help_q2: "• <strong>مختبر البرمجة وCanvas:</strong> جرّب JavaScript وHTML/CSS وPython حقيقيًا داخل المتصفح، مع فحص ومراجعة ذكية لـ 13 لغة إضافية.",
      help_q3: "• <strong>حفظ البيانات ونقلها:</strong> يمكنك تصدير نسخة احتياطية (JSON) من قسم التخزين واستيرادها على أي جهاز آخر مجانًا.",
      help_q4: "• <strong>المساعدين المخصّصين:</strong> من قسم «عام واللغة» أنشئ معلمك الخاص بالتعليمات التي تناسبك.",
      report_title: "الإبلاغ عن مشكلة أو اقتراح",
      report_desc: "اكتب تفاصيل المشكلة التي واجهتك أو الميزة التي تتمنى إضافتها، وسيصلنا بلاغك فورًا.",
      report_send_btn: "إرسال البلاغ",
      about_version: "الإصدار المجاني v2.4",
      about_desc: "منصتك التعليمية التفاعلية المجانية للدردشة الذكية، مكالمات الصوت والفيديو بـ 18 لغة ولهجة، مختبر البرمجة لـ 16 لغة، محرر الصور، ودفاتر الملاحظات — مع حفظ بياناتك محليًا على جهازك.",
      changelog_title: "أحدث التحديثات",
      changelog_v24: "• إضافة المظهر الفاتح/الداكن ولغة الواجهة الكاملة (عربي RTL ↔ إنجليزي LTR).<br>• اختيار نبرة الصوت المفضّلة (6 أصوات طبيعية).<br>• المساعدين المخصّصين، استيراد النسخ الاحتياطية (JSON)، وقسم الدعم الكامل.",
      changelog_v23: "• نطق صوتي طبيعي فائق الوضوح وسرعة تشغيل مضبوطة.<br>• دعم 18 لغة ولهجة عربية وعالمية في الصوت والمكالمات.",
      changelog_v22: "• مختبر التدريب البرمجي (16 لغة + تشغيل Python حقيقي عبر Pyodide وJavaScript معزول) وربطه بـ Canvas.",
      hero_title_default: "أهلًا بك في AI Teacher",
      hero_subtitle: "اسألني أي شيء، أرفق صورة لتحليلها أو تعديلها، أو ابدأ مكالمة صوتية مباشرة",
      hero_link_account: "اربط بريدك الإلكتروني ليظهر ترحيب باسمك",
      input_placeholder: "اسأل AI Teacher...",
      send_btn: "إرسال",
      settings_search_ph: "البحث في الإعدادات...",
      chat_search_ph: "ابحث في المحادثات...",
      drawer_new_chat: "محادثة جديدة",
      drawer_images: "الصور",
      drawer_codelab: "مختبر التدريب البرمجي",
      drawer_rating: "تقييم البرنامج",
      drawer_rules: "وضع القواعد",
      drawer_chats: "المحادثات",
      cp_name_ph: "اسم المساعد (مثال: مدرّب بايثون)...",
      cp_prompt_ph: "تعليمات المساعد وأسلوبه...",
      report_ph: "اشرح المشكلة هنا...",
      theme_dark: "داكن",
      theme_light: "فاتح",
      ui_auto: "تلقائي",
      back_arrow: "arrow-right",
      chevron: "chevron-left"
    },
    en: {
      menu_general: "General & Language",
      menu_voice: "Voice & Speed",
      menu_usage: "Usage & Limits",
      menu_security: "Security & Sign-in",
      menu_canvas: "Code & Preview (Canvas)",
      menu_storage: "Storage & Data",
      menu_privacy: "Privacy & Safety",
      menu_theme: "Appearance",
      menu_ui_lang: "App Language",
      support_section_title: "Get Support",
      menu_help: "Help",
      menu_report: "Report an Issue",
      menu_about: "About",
      menu_changelog: "Updates",
      custom_personas_title: "Custom Personas",
      custom_personas_desc: "Create your own custom tutors saved locally (e.g., Math Tutor, English Coach).",
      custom_personas_add: "Save Custom Persona",
      voice_name_label: "Preferred Voice",
      voice_test_btn: "Test Voice at Selected Speed",
      storage_export: "Export Chats & Data (JSON)",
      storage_import: "Import Backup (JSON)",
      help_title: "Quick Guide to AI Teacher",
      help_q1: "• <strong>Voice & Video Calls:</strong> Tap the phone icon to talk in 18 languages and dialects with natural AI voice.",
      help_q2: "• <strong>Code Lab & Canvas:</strong> Run JavaScript, HTML/CSS, and real Python in the browser, plus smart checks for 13 more languages.",
      help_q3: "• <strong>Backup & Move Data:</strong> Export a JSON backup from Storage and import it on any other device for free.",
      help_q4: "• <strong>Custom Personas:</strong> Create your own tutor personality under General & Language.",
      report_title: "Report an Issue or Suggestion",
      report_desc: "Describe any bug you encountered or a feature you'd like to see.",
      report_send_btn: "Send Report",
      about_version: "Free Edition v2.4",
      about_desc: "Your free interactive AI learning companion for smart chat, voice & video calls in 18 languages, a 16-language Code Lab, image editor, and notebooks — stored locally on your device.",
      changelog_title: "Latest Updates",
      changelog_v24: "• Light/Dark theme and full UI language switch (Arabic RTL ↔ English LTR).<br>• Voice tone picker (6 natural voices).<br>• Custom personas, JSON backup import, and full Support section.",
      changelog_v23: "• Natural, crystal-clear AI voice with adjustable speed.<br>• 18 Arabic dialects and world languages in voice & calls.",
      changelog_v22: "• Code Lab (16 languages + real Pyodide Python & sandboxed JS) synced with Canvas.",
      hero_title_default: "Welcome to AI Teacher",
      hero_subtitle: "Ask me anything, attach an image to analyze or edit, or start a live voice call",
      hero_link_account: "Link your email for a personalized greeting",
      input_placeholder: "Ask AI Teacher...",
      send_btn: "Send",
      settings_search_ph: "Search settings...",
      chat_search_ph: "Search chats...",
      drawer_new_chat: "New Chat",
      drawer_images: "Images",
      drawer_codelab: "Code Lab",
      drawer_rating: "Rate App",
      drawer_rules: "Rules Mode",
      drawer_chats: "Chats",
      cp_name_ph: "Persona name (e.g., Python Coach)...",
      cp_prompt_ph: "Instructions and teaching style...",
      report_ph: "Describe the issue here...",
      theme_dark: "Dark",
      theme_light: "Light",
      ui_auto: "Auto",
      back_arrow: "arrow-left",
      chevron: "chevron-right"
    }
  };

  Object.assign(I18N, {
    de: {
      menu_general: "Allgemein & Sprache", menu_voice: "Stimme & Tempo", menu_usage: "Nutzung & Limits",
      menu_security: "Sicherheit & Konto", menu_canvas: "Code & Vorschau (Canvas)", menu_storage: "Speicher & Daten",
      menu_privacy: "Datenschutz", menu_theme: "Design", menu_ui_lang: "App-Sprache",
      support_section_title: "Support", menu_help: "Hilfe", menu_report: "Problem melden",
      menu_about: "Über", menu_changelog: "Updates", hero_title_default: "Willkommen bei AI Teacher",
      hero_subtitle: "Frag mich alles, hänge ein Bild an oder starte einen Live-Sprachanruf",
      hero_link_account: "E-Mail für persönliche Begrüßung verknüpfen", input_placeholder: "AI Teacher fragen...",
      send_btn: "Senden", settings_search_ph: "Einstellungen suchen...", chat_search_ph: "Chats suchen...",
      drawer_new_chat: "Neuer Chat", drawer_images: "Bilder", drawer_codelab: "Code-Labor",
      drawer_rating: "App bewerten", drawer_rules: "Regelmodus", drawer_chats: "Chats",
      theme_dark: "Dunkel", theme_light: "Hell", ui_auto: "Auto", settings_label: "Einstellungen"
    },
    fr: {
      menu_general: "Général & Langue", menu_voice: "Voix & Vitesse", menu_usage: "Utilisation & Limites",
      menu_security: "Sécurité & Compte", menu_canvas: "Code & Aperçu (Canvas)", menu_storage: "Stockage & Données",
      menu_privacy: "Confidentialité", menu_theme: "Apparence", menu_ui_lang: "Langue de l’app",
      support_section_title: "Assistance", menu_help: "Aide", menu_report: "Signaler un problème",
      menu_about: "À propos", menu_changelog: "Mises à jour", hero_title_default: "Bienvenue sur AI Teacher",
      hero_subtitle: "Posez une question, joignez une image ou lancez un appel vocal en direct",
      hero_link_account: "Associez votre e-mail pour un accueil personnalisé", input_placeholder: "Demander à AI Teacher...",
      send_btn: "Envoyer", settings_search_ph: "Rechercher...", chat_search_ph: "Rechercher dans les chats...",
      drawer_new_chat: "Nouveau chat", drawer_images: "Images", drawer_codelab: "Labo Code",
      drawer_rating: "Noter l’app", drawer_rules: "Mode règles", drawer_chats: "Chats",
      theme_dark: "Sombre", theme_light: "Clair", ui_auto: "Auto", settings_label: "Paramètres"
    },
    es: {
      menu_general: "General e idioma", menu_voice: "Voz y velocidad", menu_usage: "Uso y límites",
      menu_security: "Seguridad y cuenta", menu_canvas: "Código y vista previa (Canvas)", menu_storage: "Almacenamiento y datos",
      menu_privacy: "Privacidad", menu_theme: "Apariencia", menu_ui_lang: "Idioma de la app",
      support_section_title: "Soporte", menu_help: "Ayuda", menu_report: "Informar un problema",
      menu_about: "Acerca de", menu_changelog: "Novedades", hero_title_default: "Bienvenido a AI Teacher",
      hero_subtitle: "Pregúntame lo que quieras, adjunta una imagen o inicia una llamada de voz",
      hero_link_account: "Vincula tu correo para un saludo personalizado", input_placeholder: "Pregunta a AI Teacher...",
      send_btn: "Enviar", settings_search_ph: "Buscar ajustes...", chat_search_ph: "Buscar chats...",
      drawer_new_chat: "Nuevo chat", drawer_images: "Imágenes", drawer_codelab: "Laboratorio de código",
      drawer_rating: "Calificar app", drawer_rules: "Modo reglas", drawer_chats: "Chats",
      theme_dark: "Oscuro", theme_light: "Claro", ui_auto: "Auto", settings_label: "Ajustes"
    },
    it: {
      menu_general: "Generale e lingua", menu_voice: "Voce e velocità", menu_usage: "Utilizzo e limiti",
      menu_security: "Sicurezza e account", menu_canvas: "Codice e anteprima (Canvas)", menu_storage: "Archiviazione e dati",
      menu_privacy: "Privacy", menu_theme: "Aspetto", menu_ui_lang: "Lingua app",
      support_section_title: "Supporto", menu_help: "Aiuto", menu_report: "Segnala un problema",
      menu_about: "Info", menu_changelog: "Aggiornamenti", hero_title_default: "Benvenuto in AI Teacher",
      hero_subtitle: "Chiedimi qualsiasi cosa, allega un’immagine o avvia una chiamata vocale",
      hero_link_account: "Collega la tua email per un saluto personalizzato", input_placeholder: "Chiedi a AI Teacher...",
      send_btn: "Invia", settings_search_ph: "Cerca impostazioni...", chat_search_ph: "Cerca chat...",
      drawer_new_chat: "Nuova chat", drawer_images: "Immagini", drawer_codelab: "Lab Codice",
      drawer_rating: "Valuta app", drawer_rules: "Modalità regole", drawer_chats: "Chat",
      theme_dark: "Scuro", theme_light: "Chiaro", ui_auto: "Auto", settings_label: "Impostazioni"
    },
    pt: {
      menu_general: "Geral e idioma", menu_voice: "Voz e velocidade", menu_usage: "Uso e limites",
      menu_security: "Segurança e conta", menu_canvas: "Código e prévia (Canvas)", menu_storage: "Armazenamento e dados",
      menu_privacy: "Privacidade", menu_theme: "Aparência", menu_ui_lang: "Idioma do app",
      support_section_title: "Suporte", menu_help: "Ajuda", menu_report: "Relatar problema",
      menu_about: "Sobre", menu_changelog: "Atualizações", hero_title_default: "Bem-vindo ao AI Teacher",
      hero_subtitle: "Pergunte qualquer coisa, envie uma imagem ou inicie uma chamada de voz",
      hero_link_account: "Vincule seu e-mail para uma saudação personalizada", input_placeholder: "Pergunte ao AI Teacher...",
      send_btn: "Enviar", settings_search_ph: "Pesquisar ajustes...", chat_search_ph: "Pesquisar chats...",
      drawer_new_chat: "Novo chat", drawer_images: "Imagens", drawer_codelab: "Lab de Código",
      drawer_rating: "Avaliar app", drawer_rules: "Modo regras", drawer_chats: "Chats",
      theme_dark: "Escuro", theme_light: "Claro", ui_auto: "Auto", settings_label: "Configurações"
    },
    tr: {
      menu_general: "Genel ve Dil", menu_voice: "Ses ve Hız", menu_usage: "Kullanım ve Limitler",
      menu_security: "Güvenlik ve Hesap", menu_canvas: "Kod ve Önizleme (Canvas)", menu_storage: "Depolama ve Veriler",
      menu_privacy: "Gizlilik", menu_theme: "Görünüm", menu_ui_lang: "Uygulama Dili",
      support_section_title: "Destek", menu_help: "Yardım", menu_report: "Sorun Bildir",
      menu_about: "Hakkında", menu_changelog: "Güncellemeler", hero_title_default: "AI Teacher’a Hoş Geldiniz",
      hero_subtitle: "İstediğini sor, görsel ekle veya canlı sesli arama başlat",
      hero_link_account: "Kişisel karşılama için e-posta bağla", input_placeholder: "AI Teacher’a sor...",
      send_btn: "Gönder", settings_search_ph: "Ayarlarda ara...", chat_search_ph: "Sohbetlerde ara...",
      drawer_new_chat: "Yeni Sohbet", drawer_images: "Görseller", drawer_codelab: "Kod Lab",
      drawer_rating: "Uygulamayı Puanla", drawer_rules: "Kural Modu", drawer_chats: "Sohbetler",
      theme_dark: "Koyu", theme_light: "Açık", ui_auto: "Oto", settings_label: "Ayarlar"
    },
    ru: {
      menu_general: "Общие и язык", menu_voice: "Голос и скорость", menu_usage: "Использование и лимиты",
      menu_security: "Безопасность и вход", menu_canvas: "Код и предпросмотр (Canvas)", menu_storage: "Хранилище и данные",
      menu_privacy: "Конфиденциальность", menu_theme: "Тема", menu_ui_lang: "Язык интерфейса",
      support_section_title: "Поддержка", menu_help: "Помощь", menu_report: "Сообщить о проблеме",
      menu_about: "О приложении", menu_changelog: "Обновления", hero_title_default: "Добро пожаловать в AI Teacher",
      hero_subtitle: "Спросите что угодно, прикрепите изображение или начните голосовой звонок",
      hero_link_account: "Привяжите email для персонального приветствия", input_placeholder: "Спросите AI Teacher...",
      send_btn: "Отправить", settings_search_ph: "Поиск настроек...", chat_search_ph: "Поиск чатов...",
      drawer_new_chat: "Новый чат", drawer_images: "Изображения", drawer_codelab: "Код-лаб",
      drawer_rating: "Оценить", drawer_rules: "Режим правил", drawer_chats: "Чаты",
      theme_dark: "Тёмная", theme_light: "Светлая", ui_auto: "Авто", settings_label: "Настройки"
    },
    zh: {
      menu_general: "常规与语言", menu_voice: "语音与语速", menu_usage: "使用与限制",
      menu_security: "安全与账号", menu_canvas: "代码与预览 (Canvas)", menu_storage: "存储与数据",
      menu_privacy: "隐私与安全", menu_theme: "外观", menu_ui_lang: "界面语言",
      support_section_title: "获取支持", menu_help: "帮助", menu_report: "反馈问题",
      menu_about: "关于", menu_changelog: "更新日志", hero_title_default: "欢迎使用 AI Teacher",
      hero_subtitle: "随时提问、上传图片分析或编辑，或发起实时语音通话",
      hero_link_account: "绑定邮箱以显示专属问候", input_placeholder: "问问 AI Teacher...",
      send_btn: "发送", settings_search_ph: "搜索设置...", chat_search_ph: "搜索对话...",
      drawer_new_chat: "新对话", drawer_images: "图片", drawer_codelab: "代码实验室",
      drawer_rating: "评价应用", drawer_rules: "规则模式", drawer_chats: "对话",
      theme_dark: "深色", theme_light: "浅色", ui_auto: "自动", settings_label: "设置"
    },
    ja: {
      menu_general: "一般と言語", menu_voice: "音声と速度", menu_usage: "利用状況と上限",
      menu_security: "セキュリティ", menu_canvas: "コードとプレビュー (Canvas)", menu_storage: "保存とデータ",
      menu_privacy: "プライバシー", menu_theme: "外観", menu_ui_lang: "表示言語",
      support_section_title: "サポート", menu_help: "ヘルプ", menu_report: "問題を報告",
      menu_about: "アプリについて", menu_changelog: "更新情報", hero_title_default: "AI Teacher へようこそ",
      hero_subtitle: "質問、画像の解析・編集、リアルタイム音声通話ができます",
      hero_link_account: "メールを連携して挨拶を表示", input_placeholder: "AI Teacher に質問...",
      send_btn: "送信", settings_search_ph: "設定を検索...", chat_search_ph: "チャットを検索...",
      drawer_new_chat: "新規チャット", drawer_images: "画像", drawer_codelab: "コードラボ",
      drawer_rating: "アプリを評価", drawer_rules: "ルールモード", drawer_chats: "チャット",
      theme_dark: "ダーク", theme_light: "ライト", ui_auto: "自動", settings_label: "設定"
    },
    ko: {
      menu_general: "일반 및 언어", menu_voice: "음성 및 속도", menu_usage: "사용량 및 한도",
      menu_security: "보안 및 계정", menu_canvas: "코드 및 미리보기 (Canvas)", menu_storage: "저장소 및 데이터",
      menu_privacy: "개인정보 보호", menu_theme: "테마", menu_ui_lang: "앱 언어",
      support_section_title: "지원", menu_help: "도움말", menu_report: "문제 신고",
      menu_about: "정보", menu_changelog: "업데이트", hero_title_default: "AI Teacher에 오신 것을 환영합니다",
      hero_subtitle: "무엇이든 물어보고, 이미지를 첨부하거나 실시간 음성 통화를 시작하세요",
      hero_link_account: "이메일을 연결해 맞춤 인사를 받아보세요", input_placeholder: "AI Teacher에게 질문...",
      send_btn: "전송", settings_search_ph: "설정 검색...", chat_search_ph: "채팅 검색...",
      drawer_new_chat: "새 채팅", drawer_images: "이미지", drawer_codelab: "코드 랩",
      drawer_rating: "앱 평가", drawer_rules: "규칙 모드", drawer_chats: "채팅",
      theme_dark: "다크", theme_light: "라이트", ui_auto: "자동", settings_label: "설정"
    }
  });

  const SUPPORTED_UI_LANGS = Object.keys(I18N);
  function resolveUiLang(pref) {
    if (SUPPORTED_UI_LANGS.includes(pref)) return pref;
    const navBase = (navigator.language || "ar").toLowerCase().split("-")[0];
    return SUPPORTED_UI_LANGS.includes(navBase) ? navBase : "ar";
  }

  const uiLangSelect = document.getElementById("uiLangSelect");
  window.applyUiLanguage = function (pref) {
    const chosen = (pref === "auto" || SUPPORTED_UI_LANGS.includes(pref)) ? pref : "auto";
    try { localStorage.setItem(UI_LANG_KEY, chosen); } catch {}
    const lang = resolveUiLang(chosen);
    const isAr = lang === "ar";
    const dict = Object.assign({}, I18N.en, I18N[lang]);
    dict.back_arrow = isAr ? "arrow-right" : "arrow-left";
    dict.chevron = isAr ? "chevron-left" : "chevron-right";
    document.documentElement.lang = lang;
    document.documentElement.dir = isAr ? "rtl" : "ltr";
    if (uiLangSelect) uiLangSelect.value = chosen;

    // Update all [data-i18n] elements
    document.querySelectorAll("[data-i18n]").forEach((node) => {
      const k = node.getAttribute("data-i18n");
      if (dict[k]) node.innerHTML = dict[k];
    });

    // Core UI elements
    const heroSub = document.getElementById("welcomeHeroSubtitle");
    if (heroSub) heroSub.textContent = dict.hero_subtitle;
    const heroTitle = document.getElementById("welcomeHeroTitle");
    if (heroTitle && !(typeof getUserProfile === "function" && getUserProfile())) {
      heroTitle.textContent = dict.hero_title_default;
    } else if (heroTitle && typeof getUserProfile === "function" && getUserProfile()) {
      const p = getUserProfile();
      const WELCOME_BY_LANG = {
        ar: `أهلًا يا ${p.name}`,
        en: `Welcome back, ${p.name}`,
        de: `Willkommen zurück, ${p.name}`,
        fr: `Bon retour, ${p.name}`,
        es: `¡Hola de nuevo, ${p.name}!`,
        it: `Bentornato, ${p.name}`,
        pt: `Bem-vindo de volta, ${p.name}`,
        tr: `Tekrar hoş geldin, ${p.name}`,
        ru: `С возвращением, ${p.name}`,
        zh: `欢迎回来，${p.name}`,
        ja: `おかえりなさい、${p.name}`,
        ko: `다시 오신 것을 환영합니다, ${p.name}`
      };
      heroTitle.textContent = WELCOME_BY_LANG[lang] || WELCOME_BY_LANG.en;
    }
    const heroLinkLbl = document.getElementById("heroLinkAccountLabel");
    if (heroLinkLbl) heroLinkLbl.textContent = dict.hero_link_account;
    if (el.userInput) el.userInput.placeholder = dict.input_placeholder;
    const sendSpan = document.querySelector("#btnSend span");
    if (sendSpan) sendSpan.textContent = dict.send_btn;

    const settingsSearch = document.getElementById("settingsSearchInput");
    if (settingsSearch) settingsSearch.placeholder = dict.settings_search_ph;
    const chatSearch = document.getElementById("chatSearchInput");
    if (chatSearch) chatSearch.placeholder = dict.chat_search_ph;

    const drawerNewSpan = document.querySelector("#btnDrawerNewChat span");
    if (drawerNewSpan) drawerNewSpan.textContent = dict.drawer_new_chat;
    const navImgSpan = document.querySelector("#navOpenImages span");
    if (navImgSpan) navImgSpan.textContent = dict.drawer_images;
    const navCodeSpan = document.querySelector("#navOpenCodeLab > span > span");
    if (navCodeSpan) navCodeSpan.textContent = dict.drawer_codelab;
    const navRateSpan = document.querySelector("#navOpenRating span");
    if (navRateSpan) navRateSpan.textContent = dict.drawer_rating;
    const navRulesSpan = document.querySelector("#navToggleRulesMode > span > span");
    if (navRulesSpan) navRulesSpan.textContent = dict.drawer_rules;
    const chatsHdr = document.querySelector("#settingsDrawer .text-xs.font-semibold.text-zinc-500");
    if (chatsHdr) chatsHdr.textContent = dict.drawer_chats;

    // Theme & UI lang select option labels
    if (themeSelect) {
      const d = themeSelect.querySelector("option[value='dark']");
      const l = themeSelect.querySelector("option[value='light']");
      if (d) d.textContent = dict.theme_dark;
      if (l) l.textContent = dict.theme_light;
    }
    if (uiLangSelect) {
      const a = uiLangSelect.querySelector("option[value='auto']");
      if (a) a.textContent = dict.ui_auto;
    }

    // Placeholders
    if (cpName) cpName.placeholder = dict.cp_name_ph;
    if (cpPrompt) cpPrompt.placeholder = dict.cp_prompt_ph;
    if (reportInput) reportInput.placeholder = dict.report_ph;

    // Direction-aware chevrons & back arrow
    const backIcon = document.querySelector("#btnSettingsBack i");
    if (backIcon) backIcon.setAttribute("data-lucide", dict.back_arrow);
    document.querySelectorAll(".settings-menu-item > i[data-lucide^='chevron']").forEach((ic) => {
      ic.setAttribute("data-lucide", dict.chevron);
    });
    const settingsHdrTitle = document.getElementById("settingsHeaderTitle");
    if (settingsHdrTitle && document.getElementById("btnSettingsBack")?.classList.contains("hidden")) {
      settingsHdrTitle.innerHTML = `<i data-lucide="settings" class="w-5 h-5 text-blue-400"></i><span>${dict.settings_label || (isAr ? "الإعدادات" : "Settings")}</span>`;
    }

    // Update voice labels for Arabic / English
    const voiceLabelsFull = lang === "en"
      ? { browser: "Default Voice (Free & Unlimited)", Aoede: "Aoede — Female (Warm)", Kore: "Kore — Female (Clear)", Zephyr: "Zephyr — Female (Smooth)", Puck: "Puck — Young Male (Lively)", Charon: "Charon — Male (Deep)", Fenrir: "Fenrir — Male (Strong)" }
      : { browser: "الصوت الافتراضي (مجاني بلا حدود)", Aoede: "Aoede — بنت (دافئ وهادئ)", Kore: "Kore — بنت (واضح وحيوي)", Zephyr: "Zephyr — بنت (سلس وعصري)", Puck: "Puck — شاب / ولد (نشيط ومرح)", Charon: "Charon — راجل (عميق وهادئ)", Fenrir: "Fenrir — راجل (قوي وواثق)" };
    const voiceLabelsShort = lang === "en"
      ? { browser: "Default (Free)", Aoede: "Female — Aoede", Kore: "Female — Kore", Zephyr: "Female — Zephyr", Puck: "Boy — Puck", Charon: "Man — Charon", Fenrir: "Man — Fenrir" }
      : { browser: "افتراضي (مجاني)", Aoede: "بنت — Aoede", Kore: "بنت — Kore", Zephyr: "بنت — Zephyr", Puck: "شاب — Puck", Charon: "راجل — Charon", Fenrir: "راجل — Fenrir" };
    if (voiceNameSelect) {
      Object.keys(voiceLabelsFull).forEach((k) => {
        const o = voiceNameSelect.querySelector(`option[value="${k}"]`);
        if (o) o.textContent = voiceLabelsFull[k];
      });
    }
    if (callVoiceSelect) {
      Object.keys(voiceLabelsShort).forEach((k) => {
        const o = callVoiceSelect.querySelector(`option[value="${k}"]`);
        if (o) o.textContent = voiceLabelsShort[k];
      });
    }

    if (window.lucide?.createIcons) window.lucide.createIcons();
    if (typeof randomizeWelcomePrompts === "function") randomizeWelcomePrompts();
    renderCustomPersonas();
  };

  let savedUiPref = "auto";
  try { savedUiPref = localStorage.getItem(UI_LANG_KEY) || "auto"; } catch {}
  window.applyUiLanguage(savedUiPref);
  uiLangSelect?.addEventListener("change", () => window.applyUiLanguage(uiLangSelect.value));
})();


// ===== زر إرسال رسالة صوتية مباشرة من شريط الكتابة (مجاني 100%) =====
(function initVoiceMessageButton() {
  const btn = document.getElementById("btnVoiceMessage");
  const input = document.getElementById("userInput");
  const form = document.getElementById("chatForm");
  if (!btn || !input || !form) return;

  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;
  let isRecording = false;
  let finalTranscript = "";
  let savedPlaceholder = "";

  function setRecordingUI(active) {
    isRecording = active;
    if (active) {
      btn.className = "w-10 h-10 rounded-xl bg-rose-600 text-white border border-rose-500 animate-pulse flex items-center justify-center transition-colors shrink-0";
      btn.innerHTML = `<i data-lucide="square" class="w-4 h-4 fill-current"></i>`;
      savedPlaceholder = input.placeholder;
      input.placeholder = document.documentElement.lang === "en" ? "Listening... speak now" : "جاري الاستماع... تحدّث الآن";
    } else {
      btn.className = "w-10 h-10 rounded-xl bg-zinc-900 text-zinc-300 border border-zinc-800 hover:text-white hover:bg-zinc-800 flex items-center justify-center transition-colors shrink-0";
      btn.innerHTML = `<i data-lucide="mic" class="w-4 h-4"></i>`;
      if (savedPlaceholder) input.placeholder = savedPlaceholder;
    }
    if (window.lucide?.createIcons) window.lucide.createIcons();
  }

  function stopAndSend(autoSend) {
    try { recognition?.stop(); } catch {}
    setRecordingUI(false);
    const text = (input.value || finalTranscript || "").trim();
    if (autoSend && text) {
      input.value = text;
      if (typeof form.requestSubmit === "function") {
        form.requestSubmit();
      } else {
        document.getElementById("btnSend")?.click();
      }
    }
  }

  btn.addEventListener("click", () => {
    const isEn = document.documentElement.lang === "en";
    if (!SpeechRec) {
      alert(isEn
        ? "Voice message input is not supported in this browser. Please try Chrome or Edge."
        : "ميزة الرسالة الصوتية غير مدعومة في هذا المتصفح، جرّب Chrome أو Edge.");
      return;
    }
    if (isRecording) {
      stopAndSend(true);
      return;
    }

    stopSpeechOutput();
    finalTranscript = "";
    const langSelect = document.getElementById("settingsLangSelect");
    const chosenLang = (langSelect && langSelect.value) || "ar-EG";
    recognition = new SpeechRec();
    recognition.lang = chosenLang === "ar-001" ? "ar-SA" : chosenLang;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          finalTranscript += (finalTranscript ? " " : "") + res[0].transcript;
        } else {
          interim += res[0].transcript;
        }
      }
      input.value = (finalTranscript + (interim ? " " + interim : "")).trim();
    };

    recognition.onerror = () => {
      setRecordingUI(false);
    };

    recognition.onend = () => {
      if (isRecording) {
        stopAndSend(true);
      }
    };

    try {
      setRecordingUI(true);
      recognition.start();
    } catch {
      setRecordingUI(false);
    }
  });
})();


// =========================================================================
// المزامنة السحابية الاختيارية عبر Supabase (مجانية وآمنة بـ RLS)
// =========================================================================
const SUPABASE_URL = "https://tuzbaqyyrzqdsgndhhzq.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_2I9S6JSk1QoOlL6O5-RMHw_9NRFG9cv";

let _supabaseClient = null;
let _supabaseUser = null;
let _realtimeChannel = null;
let _realtimeUserId = null;
const _deviceSessionId = Math.random().toString(36).slice(2) + Date.now().toString(36);
let _liveMirrorBubble = null;
let _liveMirrorChatId = null;
let _lastBroadcastAt = 0;

function _broadcastLiveChat(payload) {
  if (!_realtimeChannel || !_supabaseUser) return;
  try {
    _realtimeChannel.send({
      type: "broadcast",
      event: "chat_live",
      payload: { ...payload, from: _deviceSessionId }
    });
  } catch {}
}

function _handleLiveBroadcast(evt) {
  try {
    const p = evt?.payload;
    if (!p || p.from === _deviceSessionId || !p.chatId) return;
    const chatId = String(p.chatId);
    const activeId = String(appState.activeChatId || "");
    const onEmptyScreen = !activeId && (!appState.conversationHistory || appState.conversationHistory.length === 0);
    // اعرض البث المباشر إذا كنت على نفس المحادثة أو على شاشة البداية الفارغة
    if (activeId !== chatId && !onEmptyScreen) return;

    if (p.phase === "user") {
      if (onEmptyScreen || activeId !== chatId) {
        setActiveChatId(chatId);
        if (!Array.isArray(appState.conversationHistory)) appState.conversationHistory = [];
      }
      createMessageBubble("user", String(p.userText || ""), "");
      const { bubble } = createMessageBubble("bot", "جاري التفكير...", "بث مباشر");
      _liveMirrorBubble = bubble;
      _liveMirrorChatId = chatId;
      el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
      return;
    }

    if (p.phase === "stream" && _liveMirrorChatId === chatId) {
      if (!_liveMirrorBubble || !_liveMirrorBubble.isConnected) {
        const { bubble } = createMessageBubble("bot", "", "بث مباشر");
        _liveMirrorBubble = bubble;
      }
      const txt = String(p.text || "");
      _liveMirrorBubble.innerHTML = formatBotMarkdown(txt) + '<span class="inline-block w-1.5 h-4 spectrum-gradient rounded-full align-middle animate-pulse mr-1"></span>';
      el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
      return;
    }

    if (p.phase === "done") {
      const full = String(p.text || "");
      if (_liveMirrorBubble && _liveMirrorBubble.isConnected && _liveMirrorChatId === chatId) {
        _liveMirrorBubble.dataset.fullMarkdown = full;
        _liveMirrorBubble.innerHTML = formatBotMarkdown(full);
        if (typeof hydrateInteractiveWidgets === "function") hydrateInteractiveWidgets(_liveMirrorBubble);
        el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
      }
      _liveMirrorBubble = null;
      _liveMirrorChatId = null;
      if (Array.isArray(p.history) && p.history.length) {
        appState.conversationHistory = p.history;
      }
      setActiveChatId(chatId);
      renderSavedChats(el.chatSearchInput?.value || "");
    }
  } catch {}
}

function _stopRealtimeSync() {
  if (_realtimeChannel && _supabaseClient) {
    try { _supabaseClient.removeChannel(_realtimeChannel); } catch {}
  }
  _realtimeChannel = null;
  _realtimeUserId = null;
}

function _applyRealtimeSavedChat(payload) {
  try {
    const evt = String(payload?.eventType || "").toUpperCase();
    if (evt === "DELETE") {
      const delId = String(payload?.old?.id || "");
      if (!delId) return;
      const next = loadSavedChats().filter(c => String(c.id) !== delId);
      persistSavedChats(next);
      renderSavedChats(el.chatSearchInput?.value || "");
      return;
    }
    const r = payload?.new;
    if (!r || !r.id) return;
    const id = String(r.id);
    const remoteTs = r.updated_at ? (Date.parse(r.updated_at) || Date.now()) : Date.now();
    const remoteMsgs = Array.isArray(r.messages) ? r.messages : [];
    const list = loadSavedChats();
    const idx = list.findIndex(c => String(c.id) === id);
    const cur = idx !== -1 ? list[idx] : null;
    const curLen = Array.isArray(cur?.history) ? cur.history.length : 0;
    const curTs = Number(cur?.updatedAtMs) || 0;

    if (cur && remoteMsgs.length < curLen) return;
    if (cur && remoteMsgs.length === curLen && remoteTs <= curTs) return;

    const updatedObj = {
      ...(cur || {}),
      id,
      title: (cur && cur.title) || r.title || "محادثة محفوظة",
      createdAt: (cur && cur.createdAt) || new Date(remoteTs).toLocaleString("ar-EG"),
      updatedAt: new Date(remoteTs).toLocaleString("ar-EG"),
      updatedAtMs: Math.max(remoteTs, curTs),
      history: remoteMsgs
    };

    const next = list.filter(c => String(c.id) !== id);
    next.unshift(updatedObj);
    persistSavedChats(next.slice(0, 30));
    renderSavedChats(el.chatSearchInput?.value || "");

    // إذا كانت نفس المحادثة مفتوحة الآن على الشاشة، حدّثها فوراً بدون تحديث الصفحة
    if (String(appState.activeChatId || "") === id && !el.btnSend?.disabled && !_liveMirrorBubble) {
      const screenLen = Array.isArray(appState.conversationHistory) ? appState.conversationHistory.length : 0;
      if (remoteMsgs.length > screenLen) {
        openSavedChat(updatedObj);
      }
    }
  } catch {}
}

function _startRealtimeSync(sb, user) {
  if (!sb || !user || !user.id) { _stopRealtimeSync(); return; }
  if (_realtimeChannel && _realtimeUserId === user.id) return;
  _stopRealtimeSync();
  try {
    _realtimeUserId = user.id;
    _realtimeChannel = sb
      .channel(`ai-teacher-live-${user.id}`, { config: { broadcast: { self: false } } })
      .on("broadcast", { event: "chat_live" }, (evt) => _handleLiveBroadcast(evt))
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "saved_chats", filter: `user_id=eq.${user.id}` },
        (payload) => _applyRealtimeSavedChat(payload)
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "user_data", filter: `user_id=eq.${user.id}` },
        () => { _syncUserData(false).catch(() => {}); }
      )
      .subscribe();
  } catch {}
}

function _cloudEl(id) { return document.getElementById(id); }

function _setCloudStatus(msg, isError = false) {
  const s = _cloudEl("cloudSyncStatus");
  if (!s) return;
  if (!msg) { s.classList.add("hidden"); s.textContent = ""; return; }
  s.textContent = msg;
  s.className = "text-[11px] text-center font-medium " + (isError ? "text-rose-400" : "text-emerald-400");
  s.classList.remove("hidden");
}

function _renderCloudAuthState(user) {
  _supabaseUser = user || null;
  const badge = _cloudEl("cloudSyncBadge");
  const outBox = _cloudEl("cloudSyncSignedOut");
  const inBox = _cloudEl("cloudSyncSignedIn");
  const emailEl = _cloudEl("cloudUserEmail");
  if (!badge || !outBox || !inBox) return;

  if (user) {
    badge.textContent = "متصلة ✅";
    badge.className = "text-[10px] px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-600/50 text-emerald-300 font-semibold";
    outBox.classList.add("hidden");
    inBox.classList.remove("hidden");
    if (emailEl) emailEl.textContent = user.email || "حساب متصل";
    try { _applyGoogleProfile(user); } catch {}
    _getSupabaseClient().then(sb => _startRealtimeSync(sb, user)).catch(() => {});
  } else {
    _stopRealtimeSync();
    badge.textContent = "غير متصلة";
    badge.className = "text-[10px] px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-400";
    inBox.classList.add("hidden");
    outBox.classList.remove("hidden");
  }
}

function _loadSupabaseSdk() {
  if (window.supabase && typeof window.supabase.createClient === "function") {
    return Promise.resolve(window.supabase);
  }
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-supabase-sdk="1"]');
    if (existing) {
      existing.addEventListener("load", () => resolve(window.supabase));
      existing.addEventListener("error", reject);
      return;
    }
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
    s.dataset.supabaseSdk = "1";
    s.onload = () => resolve(window.supabase);
    s.onerror = () => { s.remove(); reject(new Error("تعذّر تحميل أداة المزامنة")); };
    document.head.appendChild(s);
  });
}

async function _getSupabaseClient() {
  if (_supabaseClient) return _supabaseClient;
  const sdk = await _loadSupabaseSdk();
  _supabaseClient = sdk.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  });
  _supabaseClient.auth.onAuthStateChange((_event, session) => {
    const u = session?.user || null;
    _renderCloudAuthState(u);
    if (u) {
      syncSavedChatsWithCloud(false).catch(() => {});
      _syncUserData(false).catch(() => {});
    }
  });
  return _supabaseClient;
}

async function _pushOneChatToCloud(chat) {
  if (!_supabaseUser || !chat || !chat.id) return;
  try {
    const sb = await _getSupabaseClient();
    await sb.from("saved_chats").upsert({
      id: String(chat.id),
      user_id: _supabaseUser.id,
      title: String(chat.title || "محادثة محفوظة").slice(0, 120),
      messages: _stripImagesFromHistory(chat.history),
      updated_at: new Date(Number(chat.updatedAtMs) || Date.now()).toISOString()
    }, { onConflict: "id" });
  } catch {}
}
window.__aiTeacherSyncOneChat = _pushOneChatToCloud;

async function _deleteOneChatFromCloud(chatId) {
  if (!chatId) return;
  try {
    const sb = await _getSupabaseClient();
    const { data: { session } } = await sb.auth.getSession();
    const user = session?.user || _supabaseUser;
    if (!user) return;
    await sb.from("saved_chats").delete().eq("id", String(chatId)).eq("user_id", user.id);
  } catch {}
}
window.__aiTeacherDeleteOneChat = _deleteOneChatFromCloud;

async function syncSavedChatsWithCloud(showFeedback = true) {
  try {
    const sb = await _getSupabaseClient();
    const { data: { session } } = await sb.auth.getSession();
    const user = session?.user || null;
    _renderCloudAuthState(user);
    if (!user) {
      if (showFeedback) _setCloudStatus("سجّل دخولك أولاً لتفعيل المزامنة.", true);
      return;
    }
    if (showFeedback) _setCloudStatus("جاري مزامنة المحادثات...");

    const { data: remoteRows, error } = await sb
      .from("saved_chats")
      .select("id,title,messages,updated_at")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .limit(30);
    if (error) throw error;

    const local = loadSavedChats();
    const mergedMap = new Map();
    const remoteById = new Map();
    const toPush = [];

    // ضم المحادثات المحلية أولاً
    for (const c of local) {
      if (c && c.id) mergedMap.set(String(c.id), c);
    }

    const getChatTs = (c) => Number(c?.updatedAtMs) || 0;
    const getChatLen = (c) => (Array.isArray(c?.history) ? c.history.length : 0);

    // دمج السحابية مع اختيار النسخة الأحدث أو الأطول (الأكثر رسائل) لنفس المحادثة
    for (const r of (remoteRows || [])) {
      const id = String(r.id);
      const remoteTs = r.updated_at ? (Date.parse(r.updated_at) || 0) : 0;
      const remoteMsgs = Array.isArray(r.messages) ? r.messages : [];
      const remoteObj = {
        id,
        title: r.title || "محادثة محفوظة",
        createdAt: r.updated_at ? new Date(r.updated_at).toLocaleString("ar-EG") : "",
        updatedAt: r.updated_at ? new Date(r.updated_at).toLocaleString("ar-EG") : "",
        updatedAtMs: remoteTs,
        history: remoteMsgs
      };
      remoteById.set(id, { ts: remoteTs, len: remoteMsgs.length });

      const cur = mergedMap.get(id);
      if (!cur) {
        mergedMap.set(id, remoteObj);
      } else {
        const localLen = getChatLen(cur);
        const localTs = getChatTs(cur);
        const remoteWins =
          remoteMsgs.length > localLen ||
          (remoteMsgs.length === localLen && remoteTs > localTs);
        if (remoteWins) {
          mergedMap.set(id, {
            ...cur,
            title: cur.title || remoteObj.title,
            updatedAt: remoteObj.updatedAt,
            updatedAtMs: Math.max(remoteTs, localTs),
            history: remoteMsgs
          });
        }
      }
    }

    const mergedList = Array.from(mergedMap.values())
      .sort((a, b) => getChatTs(b) - getChatTs(a))
      .slice(0, 30);
    persistSavedChats(mergedList);
    renderSavedChats(el.chatSearchInput?.value || "");
    if (appState.activeChatId && !el.btnSend?.disabled) {
      const activeUpdated = mergedList.find(c => String(c.id) === String(appState.activeChatId));
      const curScreenLen = Array.isArray(appState.conversationHistory) ? appState.conversationHistory.length : 0;
      if (activeUpdated && Array.isArray(activeUpdated.history) && activeUpdated.history.length > curScreenLen) {
        openSavedChat(activeUpdated);
      }
    }

    // رفع المحادثات الجديدة أو التي تحتوي على رسائل أحدث محلياً
    for (const c of mergedList) {
      const id = String(c.id);
      const rInfo = remoteById.get(id);
      const cLen = getChatLen(c);
      const cTs = getChatTs(c);
      if (!rInfo || cLen > rInfo.len || (cLen === rInfo.len && cTs > rInfo.ts)) {
        toPush.push(c);
      }
    }
    if (toPush.length > 0) {
      const { error: upErr } = await sb.from("saved_chats").upsert(
        toPush.map(c => ({
          id: String(c.id),
          user_id: user.id,
          title: String(c.title || "محادثة محفوظة").slice(0, 120),
          messages: _stripImagesFromHistory(c.history),
          updated_at: new Date(getChatTs(c) || Date.now()).toISOString()
        })),
        { onConflict: "id" }
      );
      if (upErr) throw upErr;
    }

    if (showFeedback) _setCloudStatus(`تمت المزامنة بنجاح (${mergedList.length} محادثة) ✅`);
  } catch (err) {
    if (showFeedback) { const d = [err?.code, err?.message || String(err)].filter(Boolean).join(": "); _setCloudStatus(`تعذّرت مزامنة المحادثات (${d})`, true); }
  }
}

(function initCloudSyncUi() {
  const btnSignIn = _cloudEl("btnCloudSignIn");
  const btnSignUp = _cloudEl("btnCloudSignUp");
  const btnOut = _cloudEl("btnCloudSignOut");
  const btnSync = _cloudEl("btnCloudSyncNow");
  const emailInput = _cloudEl("cloudEmailInput");
  const passwordInput = _cloudEl("cloudPasswordInput");
  const profileEmailInput = _cloudEl("accountEmailInput");
  if (!btnSignIn || !btnSignUp) return;

  // تعبئة الإيميل تلقائياً من خانة الحساب المحلية لتجنّب كتابته مرتين
  const syncEmailFromProfile = () => {
    if (!emailInput || emailInput.value.trim()) return;
    const pEmail = (profileEmailInput?.value || "").trim();
    if (pEmail && pEmail.includes("@")) emailInput.value = pEmail;
  };
  profileEmailInput?.addEventListener("input", () => {
    if (emailInput && !emailInput.matches(":focus")) {
      emailInput.value = profileEmailInput.value.trim();
    }
  });

  const validateCreds = () => {
    const email = (emailInput?.value || profileEmailInput?.value || "").trim();
    const password = passwordInput?.value || "";
    if (!email || !email.includes("@")) {
      _setCloudStatus("اكتب بريداً إلكترونياً صحيحاً أولاً.", true);
      return null;
    }
    if (password.length < 6) {
      _setCloudStatus("كلمة المرور لازم تكون 6 أحرف على الأقل.", true);
      return null;
    }
    if (emailInput && !emailInput.value.trim()) emailInput.value = email;
    return { email, password };
  };

  const mapAuthError = (err) => {
    const m = String(err?.message || "").toLowerCase();
    if (m.includes("invalid login credentials")) return "الإيميل أو كلمة المرور غير صحيحة.";
    if (m.includes("email not confirmed")) return "الإيميل غير مؤكد بعد — أوقف خيار Confirm email من Supabase أو افتح رسالة التأكيد في بريدك.";
    if (m.includes("user already registered") || m.includes("already been registered")) return "الحساب موجود بالفعل — اضغط زر «دخول».";
    if (m.includes("password should be at least")) return "كلمة المرور لازم تكون 6 أحرف على الأقل.";
    if (m.includes("rate limit")) return "محاولات كثيرة متتالية — انتظر دقيقة وجرّب تاني.";
    return err?.message ? `تعذّر تسجيل الدخول (${err.message})` : "تعذّر تسجيل الدخول حالياً.";
  };

  const handleSignedIn = async (user, msg) => {
    _renderCloudAuthState(user);
    if (passwordInput) passwordInput.value = "";
    _setCloudStatus(msg);
    try { await syncSavedChatsWithCloud(false); } catch {}
    try { await _syncUserData(false, true); } catch {}
  };

  const doSignIn = async () => {
    const creds = validateCreds();
    if (!creds) return;
    try {
      btnSignIn.disabled = true;
      btnSignUp.disabled = true;
      _setCloudStatus("جاري تسجيل الدخول والمزامنة...");
      const sb = await _getSupabaseClient();
      const { data, error } = await sb.auth.signInWithPassword(creds);
      if (error) throw error;
      if (!data?.session?.user) throw new Error("لم يتم فتح جلسة دخول.");
      await handleSignedIn(data.session.user, "تم تسجيل الدخول وتفعيل المزامنة ✅");
    } catch (err) {
      _setCloudStatus(mapAuthError(err), true);
    } finally {
      btnSignIn.disabled = false;
      btnSignUp.disabled = false;
    }
  };

  const doSignUp = async () => {
    const creds = validateCreds();
    if (!creds) return;
    try {
      btnSignIn.disabled = true;
      btnSignUp.disabled = true;
      _setCloudStatus("جاري إنشاء الحساب...");
      const sb = await _getSupabaseClient();
      const { data, error } = await sb.auth.signUp({
        email: creds.email,
        password: creds.password,
        options: { emailRedirectTo: window.location.origin + window.location.pathname }
      });
      if (error) throw error;
      if (data?.session?.user) {
        await handleSignedIn(data.session.user, "تم إنشاء حسابك وتفعيل المزامنة بين الأجهزة ✅");
      } else {
        _setCloudStatus("تم إنشاء الحساب ✅ — أرسلنا رسالة تأكيد إلى بريدك. افتح الرابط ثم ارجع واضغط «دخول».");
      }
    } catch (err) {
      _setCloudStatus(mapAuthError(err), true);
    } finally {
      btnSignIn.disabled = false;
      btnSignUp.disabled = false;
    }
  };

  btnSignIn.addEventListener("click", doSignIn);
  btnSignUp.addEventListener("click", doSignUp);
  passwordInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); doSignIn(); }
  });

  btnSync?.addEventListener("click", async () => { await syncSavedChatsWithCloud(true); await _syncUserData(true, true); });

  const btnDelData = _cloudEl("btnCloudDeleteData");
  btnDelData?.addEventListener("click", async () => {
    if (!confirm("سيتم حذف نسخة بياناتك من السحابة نهائيًا (المحادثات المحفوظة والدفاتر والإعدادات) وتسجيل خروجك. بياناتك على هذا الجهاز تبقى كما هي. هل تريد المتابعة؟")) return;
    try {
      _setCloudStatus("جاري حذف بياناتك من السحابة...");
      const sb = await _getSupabaseClient();
      const { data: sess } = await sb.auth.getSession();
      const uid = sess?.session?.user?.id;
      if (!uid) throw new Error("no session");
      const r1 = await sb.from("user_data").delete().eq("user_id", uid);
      const r2 = await sb.from("saved_chats").delete().eq("user_id", uid);
      if (r1.error || r2.error) throw (r1.error || r2.error);
      btnOut?.click();
      setTimeout(() => _setCloudStatus("تم حذف بياناتك من السحابة وتسجيل خروجك ✅"), 400);
    } catch {
      _setCloudStatus("تعذّر حذف البيانات الآن، حاول مرة أخرى.", true);
    }
  });

  btnOut?.addEventListener("click", async () => {
    try {
      const sb = await _getSupabaseClient();
      await sb.auth.signOut();
      _renderCloudAuthState(null);
      try {
        const p = getUserProfile();
        if (p && /googleusercontent\.com/i.test(p.avatar || "")) { saveUserProfile(null); applyUserGreeting(); }
      } catch {}
      _setCloudStatus("تم تسجيل الخروج من المزامنة السحابية.");
    } catch {}
  });

  // التحقق التلقائي من الجلسة عند الفتح (بعد رابط التأكيد أو وجود جلسة محفوظة)
  const checkExistingSession = (showMsg = false) => {
    _getSupabaseClient()
      .then(sb => sb.auth.getSession())
      .then(({ data }) => {
        if (data?.session?.user) {
          _renderCloudAuthState(data.session.user);
          syncSavedChatsWithCloud(showMsg).catch(() => {});
        }
      })
      .catch(() => {});
  };

  const hashOrQuery = window.location.hash + window.location.search;
  const hasAuthParam = /access_token=|refresh_token=|code=|type=magiclink|type=signup|type=recovery|token_hash=/i.test(hashOrQuery);
  let hasStoredSbSession = false;
  try {
    hasStoredSbSession = Object.keys(localStorage).some(k => k.startsWith("sb-") && k.endsWith("-auth-token"));
  } catch {}

  if (hasAuthParam || hasStoredSbSession) {
    checkExistingSession(hasAuthParam);
  }

  // عند فتح نافذة الحساب، نتحقق دائماً من حالة الجلسة الحقيقية
  const accModal = _cloudEl("accountModal");
  if (accModal && window.MutationObserver) {
    const obs = new MutationObserver(() => {
      if (!accModal.classList.contains("hidden")) {
        syncEmailFromProfile();
        checkExistingSession(false);
      }
    });
    obs.observe(accModal, { attributes: true, attributeFilter: ["class"] });
  }
})();

// =========================================================================
// مزامنة بيانات الحساب بين الأجهزة + صورة واسم حساب Google
// (الدفاتر، دروس التعلّم، المساعدون المخصّصون، تقدّم المختبر، الإعدادات)
// =========================================================================
const _SYNC_META_KEY = "ai_teacher_sync_meta_v1";
const _SYNC_PUSHED_KEY = "ai_teacher_sync_pushed_v1";
const _SYNC_LISTS = {
  "ai_teacher_notebooks_v1": { cap: 50, id: (x) => (x && (x.id || ((x.createdAt || "") + "|" + (x.title || "")))) || JSON.stringify(x), sort: "createdAt" },
  "ai_teacher_learned_notes_v1": { cap: 30, id: (x) => (typeof x === "string" ? x : JSON.stringify(x)) },
  "ai_teacher_custom_personas_v1": { cap: 30, id: (x) => (x && x.id) || JSON.stringify(x) },
  "ai_teacher_codelab_done_v1": { cap: 200, id: (x) => String(x) }
};
const _SYNC_VALUES = [
  "ai_teacher_speech_rate_v1", "ai_teacher_tts_voice_v1", "ai_teacher_theme_v1",
  "ai_teacher_ui_lang_v1", "ai_teacher_voice_lang_v1", "ai_teacher_streak_v1", "ai_teacher_memory_enabled_v1", "ai_teacher_custom_instructions_v1", "ai_teacher_about_me_v1"
];
const _SYNC_ALL = Object.keys(_SYNC_LISTS).concat(_SYNC_VALUES);

const _origSetItem = Storage.prototype.setItem;
const _origRemoveItem = Storage.prototype.removeItem;

function _jsonRead(key) {
  try { return JSON.parse(localStorage.getItem(key) || "{}") || {}; } catch { return {}; }
}
function _jsonWrite(key, obj) {
  try { _origSetItem.call(localStorage, key, JSON.stringify(obj)); } catch {}
}

let _syncPushTimer = null;
function _syncMark(key) {
  if (_SYNC_ALL.indexOf(key) === -1) return;
  const meta = _jsonRead(_SYNC_META_KEY);
  meta[key] = Date.now();
  _jsonWrite(_SYNC_META_KEY, meta);
  if (_supabaseUser) {
    clearTimeout(_syncPushTimer);
    _syncPushTimer = setTimeout(() => { _syncPushDirty().catch(() => {}); }, 3000);
  }
}
Storage.prototype.setItem = function (k, v) {
  _origSetItem.call(this, k, v);
  if (this === window.localStorage) _syncMark(k);
};
Storage.prototype.removeItem = function (k) {
  _origRemoveItem.call(this, k);
  if (this === window.localStorage) _syncMark(k);
};

function _stripImagesFromHistory(history) {
  if (!Array.isArray(history)) return [];
  return history.map((turn) => {
    if (!turn || !Array.isArray(turn.parts)) return turn;
    const parts = turn.parts.filter((p) => !(p && (p.inline_data || p.inlineData)));
    if (parts.length === turn.parts.length) return turn;
    if (!parts.length) parts.push({ text: "[صورة مرفقة — لا تُزامَن بين الأجهزة]" });
    return Object.assign({}, turn, { parts });
  });
}

function _parseList(v) {
  try { const a = JSON.parse(v || "[]"); return Array.isArray(a) ? a : []; } catch { return []; }
}
function _mergeLists(local, remote, cfg) {
  const seen = new Set(); const out = [];
  for (const item of local.concat(remote)) {
    const id = cfg.id(item);
    if (seen.has(id)) continue;
    seen.add(id); out.push(item);
  }
  if (cfg.sort) out.sort((a, b) => String((b && b[cfg.sort]) || "").localeCompare(String((a && a[cfg.sort]) || "")));
  return out.slice(0, cfg.cap);
}

async function _syncPushDirty(forceRows) {
  if (!_supabaseUser) return;
  const sb = await _getSupabaseClient();
  const meta = _jsonRead(_SYNC_META_KEY);
  const pushed = _jsonRead(_SYNC_PUSHED_KEY);
  const rows = forceRows ? forceRows.slice() : [];
  if (!forceRows) {
    for (const k of _SYNC_ALL) {
      if ((meta[k] || 0) > (pushed[k] || 0)) {
        const v = localStorage.getItem(k);
        if (v !== null) rows.push({ key: k, value: v, ts: meta[k] });
      }
    }
  }
  if (!rows.length) return;
  const { error } = await sb.from("user_data").upsert(
    rows.map((r) => ({ user_id: _supabaseUser.id, key: r.key, value: r.value, updated_at: new Date(Number(r.ts) || Date.now()).toISOString() })),
    { onConflict: "user_id,key" }
  );
  if (error) throw error;
  for (const r of rows) pushed[r.key] = r.ts;
  _jsonWrite(_SYNC_PUSHED_KEY, pushed);
}

let _syncRunning = false;
let _syncLastRun = 0;
async function _syncUserData(showFeedback = false, allowReload = false) {
  if (_syncRunning) return;
  if (!showFeedback && Date.now() - _syncLastRun < 15000) return;
  _syncRunning = true;
  try {
    const sb = await _getSupabaseClient();
    const { data: { session } } = await sb.auth.getSession();
    const user = session?.user || null;
    if (!user) return;
    _supabaseUser = user;
    const { data: remote, error } = await sb.from("user_data").select("key,value,updated_at").eq("user_id", user.id);
    if (error) throw error;
    const byKey = {};
    for (const r of (remote || [])) byKey[r.key] = r;

    const meta = _jsonRead(_SYNC_META_KEY);
    const pushed = _jsonRead(_SYNC_PUSHED_KEY);
    const toPush = [];
    const changedLocal = [];

    for (const k of _SYNC_ALL) {
      const r = byKey[k];
      const lv = localStorage.getItem(k);
      const rt = r ? (Date.parse(r.updated_at) || 0) : 0;
      const lt = meta[k] || 0;
      const cfg = _SYNC_LISTS[k];
      if (cfg) {
        const a = _parseList(lv), b = _parseList(r && r.value);
        if (!a.length && !b.length) continue;
        const mj = JSON.stringify(_mergeLists(a, b, cfg));
        if (mj !== (lv || "[]")) {
          _origSetItem.call(localStorage, k, mj);
          changedLocal.push(k);
        }
        if (!r || mj !== r.value) {
          const ts = Date.now(); meta[k] = ts; toPush.push({ key: k, value: mj, ts });
        } else { meta[k] = rt; pushed[k] = rt; }
      } else if (r && rt > lt && r.value !== lv) {
        _origSetItem.call(localStorage, k, r.value);
        meta[k] = rt; pushed[k] = rt; changedLocal.push(k);
      } else if (lv !== null && (!r || lt > rt) && (!r || r.value !== lv)) {
        const ts = lt || Date.now(); meta[k] = ts; toPush.push({ key: k, value: lv, ts });
      }
    }
    _jsonWrite(_SYNC_META_KEY, meta);
    _jsonWrite(_SYNC_PUSHED_KEY, pushed);
    if (toPush.length) await _syncPushDirty(toPush);
    _syncLastRun = Date.now();

    if (changedLocal.indexOf("ai_teacher_notebooks_v1") !== -1) { try { renderNotebooks(); } catch {} }
    if (changedLocal.indexOf("ai_teacher_learned_notes_v1") !== -1) { try { renderLearnedNotes(); } catch {} }
    const needsReload = changedLocal.some((k) => k !== "ai_teacher_notebooks_v1" && k !== "ai_teacher_learned_notes_v1");
    if (needsReload && (allowReload || !sessionStorage.getItem("ai_sync_reloaded"))) {
      try { sessionStorage.setItem("ai_sync_reloaded", "1"); } catch {}
      if (showFeedback) _setCloudStatus("تمت المزامنة ✅ — جاري تطبيق إعداداتك...");
      setTimeout(() => location.reload(), showFeedback ? 1200 : 400);
      return;
    }
    if (showFeedback) _setCloudStatus("تمت مزامنة كل بياناتك بنجاح ✅");
  } catch (err) {
    if (showFeedback) { const d = [err?.code, err?.message || String(err)].filter(Boolean).join(": "); _setCloudStatus(`تعذّرت مزامنة البيانات (${d})`, true); }
  } finally {
    _syncRunning = false;
  }
}

// صورة واسم حساب Google
function _applyGoogleProfile(user) {
  const m = user.user_metadata || {};
  const email = user.email || m.email || "";
  const gName = String(m.full_name || m.name || (email ? email.split("@")[0] : "")).trim().slice(0, 40);
  const pic = String(m.avatar_url || m.picture || "");
  if (!gName || (!pic && !m.full_name && !m.name)) return; // لا نغيّر الملف الشخصي إلا لحسابات Google
  const cur = getUserProfile();
  const manualAvatar = cur && cur.avatar && cur.avatar.startsWith("data:image/");
  const googlePic = /^https:\/\/[a-z0-9-]+\.googleusercontent\.com\//i.test(pic) ? pic : "";
  const sameAccount = cur && cur.email && cur.email.toLowerCase() === email.toLowerCase();
  const next = {
    name: sameAccount && cur.name ? cur.name : gName,
    email,
    avatar: manualAvatar ? cur.avatar : (googlePic || (sameAccount ? (cur.avatar || "") : ""))
  };
  if (cur && cur.name === next.name && cur.email === next.email && cur.avatar === next.avatar) return;
  saveUserProfile(next);
  applyUserGreeting();
}

document.addEventListener("visibilitychange", () => {
  if (!_supabaseUser) return;
  if (document.hidden) { _syncPushDirty().catch(() => {}); }
  else { _syncUserData(false).catch(() => {}); }
});

// استعادة الجلسة تلقائيًا عند فتح التطبيق إذا كان المستخدم مسجّلًا من قبل
(function restoreCloudSession() {
  try {
    const has = Object.keys(localStorage).some((k) => /^sb-.*-auth-token$/.test(k));
    if (!has) return;
    _getSupabaseClient()
      .then((sb) => sb.auth.getSession())
      .then(({ data }) => { if (data?.session?.user) _renderCloudAuthState(data.session.user); })
      .catch(() => {});
  } catch {}
})();


// =========================================================================
// عداد الإنجاز اليومي (Streak) + تصدير المحادثة كاملة كـ PDF
// =========================================================================
const STREAK_KEY = "ai_teacher_streak_v1";

function _todayIsoDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getStudyStreak() {
  try {
    const raw = JSON.parse(localStorage.getItem(STREAK_KEY) || "{}");
    return { count: Math.max(0, Number(raw.count) || 0), lastDate: String(raw.lastDate || "") };
  } catch {
    return { count: 0, lastDate: "" };
  }
}

function bumpStudyStreak() {
  const today = _todayIsoDate();
  const cur = getStudyStreak();
  if (cur.lastDate === today) { renderStudyStreakBadge(); return; }
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const yesterday = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, "0")}-${String(y.getDate()).padStart(2, "0")}`;
  const nextCount = cur.lastDate === yesterday ? cur.count + 1 : 1;
  try { localStorage.setItem(STREAK_KEY, JSON.stringify({ count: nextCount, lastDate: today })); } catch {}
  renderStudyStreakBadge();
}

function renderStudyStreakBadge() {
  const badge = document.getElementById("studyStreakBadge");
  if (!badge) return;
  const { count } = getStudyStreak();
  if (count > 0) {
    badge.textContent = `🔥 ${count} يوم`;
    badge.classList.remove("hidden");
  } else {
    badge.classList.add("hidden");
  }
}

function exportFullConversationAsPdf() {
  const history = Array.isArray(appState.conversationHistory) ? appState.conversationHistory : [];
  if (!history.length) {
    alert("لا توجد محادثة حالية لتصديرها كـ PDF.");
    return;
  }
  const active = appState.activeChatId ? loadSavedChats().find(c => c.id === appState.activeChatId) : null;
  const title = (active?.title || "محادثة AI Teacher").trim();
  const mdParts = [`# ${title}`];
  for (const turn of history) {
    const txt = (getTurnText(turn) || "").trim();
    if (!txt) continue;
    mdParts.push(turn.role === "user" ? `## أنت\n\n${txt}` : `## AI Teacher\n\n${txt}`);
  }
  const temp = document.createElement("div");
  temp.innerHTML = formatBotMarkdown(mdParts.join("\n\n---\n\n"));
  if (typeof exportBubbleAsPdf === "function") {
    exportBubbleAsPdf(temp, title);
  }
}

document.getElementById("btnExportFullChatPdf")?.addEventListener("click", () => {
  if (typeof closeDrawer === "function") closeDrawer();
  exportFullConversationAsPdf();
});

renderStudyStreakBadge();


// ===== الذكاء المخصّص (ذاكرة + تعليمات مخصّصة + لمحة عنك + إشعار الرد) =====
(function initPersonalIntelSettings() {
  const MEM_KEY = "ai_teacher_memory_enabled_v1";
  const INSTR_KEY = "ai_teacher_custom_instructions_v1";
  const ABOUT_KEY = "ai_teacher_about_me_v1";
  const NOTIFY_KEY = "ai_teacher_notify_reply_v1";

  const toggleMem = document.getElementById("toggleMemoryEnabled");
  const instrInput = document.getElementById("customInstructionsInput");
  const aboutInput = document.getElementById("aboutMeInput");
  const toggleNotify = document.getElementById("toggleNotifyReply");
  const btnSave = document.getElementById("btnSavePersonalIntel");
  const btnClear = document.getElementById("btnClearPersonalIntel");
  const statusEl = document.getElementById("personalIntelStatus");

  if (!toggleMem || !instrInput || !aboutInput || !btnSave) return;

  function loadPersonalIntelUI() {
    try {
      toggleMem.checked = localStorage.getItem(MEM_KEY) !== "0";
      instrInput.value = localStorage.getItem(INSTR_KEY) || "";
      aboutInput.value = localStorage.getItem(ABOUT_KEY) || "";
      if (toggleNotify) {
        toggleNotify.checked = localStorage.getItem(NOTIFY_KEY) === "1";
        // لو الإذن اتسحب من المتصفح لاحقًا نوقف الخيار حتى لا يظهر "مفعّل" وهو لا يعمل
        if (toggleNotify.checked && (!("Notification" in window) || Notification.permission !== "granted")) {
          toggleNotify.checked = false;
          localStorage.setItem(NOTIFY_KEY, "0");
        }
      }
    } catch {}
  }

  function flashStatus(msg) {
    if (!statusEl) return;
    statusEl.textContent = msg;
    statusEl.classList.remove("hidden");
    clearTimeout(flashStatus._t);
    flashStatus._t = setTimeout(() => statusEl.classList.add("hidden"), 2500);
  }

  toggleMem.addEventListener("change", () => {
    try { localStorage.setItem(MEM_KEY, toggleMem.checked ? "1" : "0"); } catch {}
    flashStatus(toggleMem.checked ? "الذاكرة مفعّلة ✅" : "الذاكرة متوقفة");
  });

  if (toggleNotify) {
    toggleNotify.addEventListener("change", async () => {
      if (toggleNotify.checked) {
        if (!("Notification" in window)) {
          toggleNotify.checked = false;
          try { localStorage.setItem(NOTIFY_KEY, "0"); } catch {}
          flashStatus("المتصفح الحالي لا يدعم الإشعارات");
          return;
        }
        if (Notification.permission === "default") {
          try { await Notification.requestPermission(); } catch {}
        }
        if (Notification.permission !== "granted") {
          toggleNotify.checked = false;
          try { localStorage.setItem(NOTIFY_KEY, "0"); } catch {}
          flashStatus("فعّل إذن الإشعارات من إعدادات المتصفح أولاً");
          return;
        }
      }
      try { localStorage.setItem(NOTIFY_KEY, toggleNotify.checked ? "1" : "0"); } catch {}
      flashStatus(toggleNotify.checked ? "الإشعارات مفعّلة ✅" : "الإشعارات متوقفة");
      if (toggleNotify.checked && typeof window.__aiTeacherNotify === "function") {
        window.__aiTeacherNotify("AI Teacher", "تم تفعيل الإشعارات بنجاح ✅");
      }
    });
  }

  btnSave.addEventListener("click", () => {
    try {
      localStorage.setItem(MEM_KEY, toggleMem.checked ? "1" : "0");
      localStorage.setItem(INSTR_KEY, instrInput.value.trim().slice(0, 600));
      localStorage.setItem(ABOUT_KEY, aboutInput.value.trim().slice(0, 600));
      if (toggleNotify) localStorage.setItem(NOTIFY_KEY, toggleNotify.checked ? "1" : "0");
    } catch {}
    flashStatus("تم الحفظ ✅");
  });

  if (btnClear) {
    btnClear.addEventListener("click", () => {
      instrInput.value = "";
      aboutInput.value = "";
      try {
        localStorage.removeItem(INSTR_KEY);
        localStorage.removeItem(ABOUT_KEY);
      } catch {}
      flashStatus("تم المسح");
    });
  }

  loadPersonalIntelUI();
  window.addEventListener("focus", loadPersonalIntelUI);
})();

window.__aiTeacherNotify = async function (title, body) {
  try {
    if (!("Notification" in window) || Notification.permission !== "granted") return false;
    const t = String(title || "AI Teacher");
    const opts = {
      body: String(body || ""),
      icon: "/assets/icon-192.png",
      badge: "/assets/icon-192.png",
      tag: "ai-teacher-reply",
      renotify: true
    };
    if ("serviceWorker" in navigator) {
      try {
        let reg = await navigator.serviceWorker.getRegistration();
        if (!reg) {
          reg = await Promise.race([
            navigator.serviceWorker.ready,
            new Promise((resolve) => setTimeout(() => resolve(null), 2000))
          ]);
        }
        if (reg && typeof reg.showNotification === "function") {
          await reg.showNotification(t, opts);
          return true;
        }
      } catch {}
    }
    try {
      new Notification(t, { body: opts.body, icon: opts.icon, tag: opts.tag });
      return true;
    } catch {}
    return false;
  } catch {
    return false;
  }
};

// ===== تثبيت التطبيق + مشاركته + تنبيه عدم الاتصال =====
(function appExtras() {
  const btnInstall = document.getElementById("btnInstallApp");
  const btnShare = document.getElementById("btnShareApp");
  const banner = document.getElementById("offlineBanner");
  let deferredInstall = null;

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e;
    btnInstall?.classList.remove("hidden");
  });
  window.addEventListener("appinstalled", () => {
    deferredInstall = null;
    btnInstall?.classList.add("hidden");
  });
  btnInstall?.addEventListener("click", async () => {
    if (!deferredInstall) return;
    try { deferredInstall.prompt(); await deferredInstall.userChoice; } catch {}
    deferredInstall = null;
    btnInstall.classList.add("hidden");
  });

  const shareLabel = btnShare ? btnShare.textContent : "";
  const flash = (msg) => {
    if (!btnShare) return;
    btnShare.textContent = msg;
    setTimeout(() => { btnShare.textContent = shareLabel; }, 2200);
  };
  btnShare?.addEventListener("click", async () => {
    const data = {
      title: "AI Teacher — معلّمك الذكي",
      text: "معلّم ذكي مجاني بالعربي: شرح وبرمجة وتحليل صور ومكالمات صوتية.",
      url: location.origin + "/"
    };
    try {
      if (navigator.share) { await navigator.share(data); return; }
    } catch (e) {
      if (e && e.name === "AbortError") return;
    }
    try { await navigator.clipboard.writeText(data.url); flash("تم نسخ رابط التطبيق ✅"); }
    catch { flash(data.url); }
  });

  const updateOnline = () => banner?.classList.toggle("hidden", navigator.onLine);
  window.addEventListener("online", updateOnline);
  window.addEventListener("offline", updateOnline);
  updateOnline();
})();
