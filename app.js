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

function saveCurrentConversation() {
  if (appState.conversationHistory.length === 0) return;
  const firstUserTurn = appState.conversationHistory.find(t => t.role === "user");
  const firstUserMsg = firstUserTurn ? getTurnText(firstUserTurn) : "محادثة بدون عنوان";
  const title = (firstUserMsg || "محادثة بصورة").slice(0, 38) + (firstUserMsg.length > 38 ? "..." : "");
  const lightweightHistory = appState.conversationHistory.map(t => ({
    role: t.role,
    parts: [{ text: getTurnText(t) || "[صورة مرفقة]" }]
  }));
  const saved = loadSavedChats();
  const id = Date.now().toString();
  appState.activeChatId = id;
  saved.unshift({
    id,
    title,
    createdAt: new Date().toLocaleString("ar-EG"),
    history: lightweightHistory
  });
  persistSavedChats(saved.slice(0, 25));
  renderSavedChats(el.chatSearchInput?.value || "");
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
      maxOutputTokens: 1024
    }
  };
}

// إعادة المحاولة التلقائية عند الضغط المؤقت (503 / 429)
async function fetchWithRetry(url, options, maxRetries = 2) {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const response = await fetch(url, options);
    if (response.ok) {
      return { response, data: await response.json() };
    }
    const errData = await response.json().catch(() => ({}));
    const errMsg = errData?.error?.message || errData?.error || `HTTP ${response.status}`;
    const isTransient = response.status === 503 || response.status === 429 ||
      /high demand|temporar|overloaded/i.test(String(errMsg));

    if (!isTransient || attempt === maxRetries) {
      const err = new Error(String(errMsg));
      err.status = response.status;
      err.isTransient = isTransient;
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
    sourceNote = imageAttachment ? "محاكاة" : "محاكاة محلية";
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
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function formatBotMarkdown(text) {
  let html = escapeHtml(text);
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (_, lang, code) => {
    return `<pre class="my-2 p-3 rounded-xl bg-black text-sky-300 text-xs overflow-x-auto font-mono border border-zinc-800" dir="ltr"><code>${code.trim()}</code></pre>`;
  });
  html = html.replace(/`([^`]+)`/g, '<code class="px-1.5 py-0.5 rounded bg-zinc-800 text-indigo-300 font-mono text-xs">$1</code>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong class="font-bold text-white">$1</strong>');
  html = html.replace(/^- (.+)$/gm, '<div class="flex items-start gap-1.5 my-0.5"><span class="text-indigo-400 mt-1">•</span><span>$1</span></div>');
  return html;
}

async function streamTextIntoElement(targetEl, fullText) {
  const words = fullText.split(" ");
  let current = "";
  for (let i = 0; i < words.length; i++) {
    current += (i === 0 ? "" : " ") + words[i];
    targetEl.innerHTML = formatBotMarkdown(current) + '<span class="inline-block w-1.5 h-4 spectrum-gradient rounded-full align-middle animate-pulse mr-1"></span>';
    el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
    await new Promise(r => setTimeout(r, 20));
  }
  targetEl.innerHTML = formatBotMarkdown(fullText);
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

el.btnAttachImage.addEventListener("click", () => el.imageFileInput.click());
el.btnRemoveAttachment.addEventListener("click", clearPendingImage);
el.imageFileInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => setPendingImage(file.name, file.type || "image/png", String(reader.result));
  reader.readAsDataURL(file);
});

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
  ctx.filter = `brightness(${editorState.brightness}%) contrast(${editorState.contrast}%) saturate(${editorState.saturate}%) blur(${editorState.blur}px) grayscale(${editorState.grayscale ? 100 : 0}%) sepia(${editorState.sepia ? 100 : 0}%)`;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(rad);
  ctx.scale(editorState.flipH ? -1 : 1, 1);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

function resetEditorControls() {
  Object.assign(editorState, { brightness: 100, contrast: 100, saturate: 100, blur: 0, grayscale: false, sepia: false, rotation: 0, flipH: false });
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
  renderEditorCanvas();
}

el.btnEditAttachedImage.addEventListener("click", () => {
  if (!appState.pendingImage) return;
  const img = new Image();
  img.onload = () => {
    editorState.sourceImg = img;
    resetEditorControls();
    el.imageEditorModal.classList.remove("hidden");
  };
  img.src = appState.pendingImage.dataUrl;
});
el.btnCloseEditor.addEventListener("click", () => el.imageEditorModal.classList.add("hidden"));
el.btnResetEditor.addEventListener("click", resetEditorControls);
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
const callState = { active: false, muted: false, recognition: null, timerId: null, seconds: 0 };

function formatCallTime(sec) {
  return `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
}

function setCallVisual(state, labelText) {
  el.callStatusLabel.textContent = labelText;
  el.callOrb.classList.toggle("is-listening", state === "listening");
  el.callOrb.classList.toggle("is-speaking", state === "speaking");
}

function stopSpeechOutput() {
  try { window.speechSynthesis?.cancel(); } catch {}
}

function speakTextForCall(text, lang, onDone) {
  if (!window.speechSynthesis) { onDone?.(); return; }
  stopSpeechOutput();
  const cleanText = text.replace(/```[\s\S]*?```/g, " يوجد مثال كود في المحادثة. ").replace(/[*`#]/g, "");
  const utter = new SpeechSynthesisUtterance(cleanText);
  utter.lang = lang;
  utter.rate = 1.02;
  utter.onend = () => onDone?.();
  utter.onerror = () => onDone?.();
  setCallVisual("speaking", "AI Teacher يتحدث...");
  window.speechSynthesis.speak(utter);
}

function startListeningCycle() {
  if (!callState.active || callState.muted) return;
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    setCallVisual("idle", "المتصفح لا يدعم التعرّف الصوتي (جرّب Chrome أو Edge)");
    return;
  }
  try { callState.recognition?.stop(); } catch {}
  const rec = new SpeechRec();
  rec.lang = el.callLangSelect.value;
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  callState.recognition = rec;
  setCallVisual("listening", "جاري الاستماع إليك...");

  rec.onresult = async (event) => {
    const transcript = event.results?.[0]?.[0]?.transcript?.trim();
    if (!transcript || !callState.active) return;
    el.callTranscript.textContent = `أنت: «${transcript}»`;
    setCallVisual("speaking", "جاري التفكير...");
    createMessageBubble("user", transcript);
    const { bubble, metaEl } = createMessageBubble("bot", "جاري التفكير...", "مكالمة صوتية");
    const result = await callLanguageModel(
      transcript, el.systemPromptInput.value, el.apiKeyInput.value,
      el.useProxyToggle.checked, null
    );
    bubble.innerHTML = formatBotMarkdown(result.reply);
    metaEl.textContent = `${result.sourceNote} • مكالمة صوتية`;
    el.callTranscript.textContent = result.reply.replace(/[*`#]/g, "").slice(0, 260);
    speakTextForCall(result.reply, el.callLangSelect.value, () => {
      if (callState.active && !callState.muted) startListeningCycle();
    });
  };
  rec.onerror = () => {
    if (callState.active && !callState.muted) {
      setTimeout(() => { if (callState.active && !callState.muted) startListeningCycle(); }, 900);
    }
  };
  try { rec.start(); } catch {}
}

function startVoiceCall() {
  if (appState.mode !== "llm") toggleRulesMode(false);
  callState.active = true;
  callState.muted = false;
  callState.seconds = 0;
  el.callTimer.textContent = "00:00";
  el.callTranscript.textContent = "تحدّث الآن وسيسمعك AI Teacher ويرد عليك بصوته مباشرةً...";
  el.btnToggleMute.innerHTML = '<i data-lucide="mic" class="w-6 h-6"></i>';
  el.btnToggleMute.classList.remove("bg-amber-600", "text-white");
  el.voiceCallModal.classList.remove("hidden");
  if (window.lucide) window.lucide.createIcons();
  clearInterval(callState.timerId);
  callState.timerId = setInterval(() => {
    callState.seconds += 1;
    el.callTimer.textContent = formatCallTime(callState.seconds);
  }, 1000);
  startListeningCycle();
}

function endVoiceCall() {
  callState.active = false;
  clearInterval(callState.timerId);
  try { callState.recognition?.stop(); } catch {}
  stopSpeechOutput();
  el.voiceCallModal.classList.add("hidden");
}

el.btnStartCall.addEventListener("click", startVoiceCall);
el.btnEndCall.addEventListener("click", endVoiceCall);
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
    startListeningCycle();
  }
  if (window.lucide) window.lucide.createIcons();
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
  const filtered = q ? all.filter(c => c.title.toLowerCase().includes(q)) : all;

  if (filtered.length === 0) {
    el.savedChatsList.innerHTML = '<div class="px-3 py-6 text-center text-xs text-zinc-500">لا توجد محادثات محفوظة بعد</div>';
    return;
  }

  el.savedChatsList.innerHTML = filtered.map(item => {
    const isActive = item.id === appState.activeChatId;
    return `
      <div class="group flex items-center justify-between gap-2 px-3 py-2.5 rounded-full cursor-pointer transition-colors ${isActive ? "bg-zinc-900 text-white" : "text-zinc-300 hover:bg-zinc-900/70"}" data-load-id="${item.id}">
        <span class="truncate text-sm font-medium">${escapeHtml(item.title)}</span>
        <button type="button" data-delete-id="${item.id}" title="حذف" class="opacity-60 group-hover:opacity-100 p-1 rounded-full hover:bg-zinc-800 hover:text-rose-400 shrink-0 transition-opacity">
          <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
        </button>
      </div>
    `;
  }).join("");

  el.savedChatsList.querySelectorAll("[data-load-id]").forEach(row => {
    row.addEventListener("click", (e) => {
      if (e.target.closest("[data-delete-id]")) return;
      const target = loadSavedChats().find(c => c.id === row.dataset.loadId);
      if (!target) return;
      appState.activeChatId = target.id;
      appState.conversationHistory = target.history;
      clearChatUiOnly();
      for (const turn of target.history) {
        createMessageBubble(turn.role === "user" ? "user" : "bot", getTurnText(turn), "");
      }
      renderSavedChats(el.chatSearchInput?.value || "");
      closeDrawer();
    });
  });

  el.savedChatsList.querySelectorAll("[data-delete-id]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const filteredList = loadSavedChats().filter(c => c.id !== btn.dataset.deleteId);
      persistSavedChats(filteredList);
      renderSavedChats(el.chatSearchInput?.value || "");
    });
  });

  if (window.lucide) window.lucide.createIcons();
}

function clearChatUiOnly() {
  Array.from(el.chatMessages.children).forEach(child => {
    if (child.id !== "welcomeHero") child.remove();
  });
}

function startNewChat() {
  appState.activeChatId = null;
  appState.conversationHistory = [];
  clearPendingImage();
  clearChatUiOnly();
  if (el.welcomeHero) el.welcomeHero.classList.remove("hidden");
  renderSavedChats(el.chatSearchInput?.value || "");
  closeDrawer();
}

function createMessageBubble(sender, initialText = "", meta = "", imageDataUrl = null) {
  if (el.welcomeHero) el.welcomeHero.classList.add("hidden");

  const isUser = sender === "user";
  const wrapper = document.createElement("div");
  wrapper.className = `flex flex-col ${isUser ? "items-start" : "items-end"}`;

  const row = document.createElement("div");
  row.className = `flex items-start gap-2.5 max-w-[92%] ${isUser ? "flex-row" : "flex-row-reverse"}`;

  const avatar = document.createElement("div");
  avatar.className = isUser
    ? "w-8 h-8 rounded-full bg-zinc-800 text-zinc-200 flex items-center justify-center shrink-0 mt-0.5"
    : "w-8 h-8 rounded-full bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-sm";
  avatar.innerHTML = isUser ? '<i data-lucide="user" class="w-4 h-4"></i>' : '<i data-lucide="sparkles" class="w-4 h-4"></i>';

  const bubble = document.createElement("div");
  bubble.className = isUser
    ? "bg-blue-600 text-white px-4 py-2.5 rounded-3xl rounded-tr-md text-sm leading-relaxed shadow-sm whitespace-pre-line"
    : "bg-zinc-900/90 border border-zinc-800/80 text-zinc-100 px-4 py-3 rounded-3xl rounded-tl-md text-sm leading-relaxed shadow-sm whitespace-pre-line";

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
    bubble.innerHTML = initialText ? formatBotMarkdown(initialText) : "";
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
    el.apiModeLabel.textContent = hasKey ? "اتصال حقيقي" : "محاكاة محلية";
    el.apiModeLabel.className = hasKey
      ? "text-[11px] px-2.5 py-0.5 rounded-full bg-indigo-950 text-indigo-300 border border-indigo-800/60 font-semibold"
      : "text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800/60 font-semibold";
  }
}

async function handleSendMessage(text) {
  const message = text.trim();
  const attached = appState.pendingImage;
  if (!message && !attached) return;

  el.userInput.value = "";
  clearPendingImage();
  createMessageBubble("user", message || "حلّل هذه الصورة من فضلك", "", attached?.dataUrl || null);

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

    const result = await callLanguageModel(
      message, el.systemPromptInput.value, el.apiKeyInput.value,
      el.useProxyToggle.checked, attached
    );

    await streamTextIntoElement(bubble, result.reply);
    avatar.classList.remove("spectrum-gradient");
    el.spectrumThinkingBar.classList.add("hidden");
    el.spectrumInputShell.classList.remove("is-active");
    metaEl.textContent = result.sourceNote;
    el.btnSend.disabled = false;
    el.btnSend.querySelector("span").textContent = "إرسال";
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

el.personaPreset.addEventListener("change", (e) => { el.systemPromptInput.value = PERSONA_PRESETS[e.target.value]; });
el.useProxyToggle.addEventListener("change", updateApiBadge);
el.apiKeyInput.addEventListener("input", updateApiBadge);
el.btnSaveChat.addEventListener("click", () => { saveCurrentConversation(); openDrawer(); });
el.btnExportChat.addEventListener("click", exportConversationAsMarkdown);
el.chatForm.addEventListener("submit", (e) => { e.preventDefault(); handleSendMessage(el.userInput.value); });
document.querySelectorAll(".quick-prompt").forEach(btn => {
  btn.addEventListener("click", () => handleSendMessage(btn.innerText.trim()));
});

async function autoDetectSecureProxy() {
  try {
    const res = await fetch("/api/health", { method: "GET" });
    if (!res.ok) return;
    const data = await res.json();
    if (data && data.ok && data.keyConfigured) {
      el.useProxyToggle.checked = true;
      updateApiBadge();
    }
  } catch {}
}

renderSavedChats();
updateApiBadge();
autoDetectSecureProxy();
if (window.lucide) window.lucide.createIcons();
