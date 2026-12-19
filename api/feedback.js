import fs from "fs";

const TMP_FILE = "/tmp/ai_teacher_feedback.json";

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
