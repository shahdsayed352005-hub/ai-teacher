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
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  const list = readList();
  const count = list.length;
  const average = count
    ? Number((list.reduce((s, x) => s + Number(x.rating || 0), 0) / count).toFixed(2))
    : 0;
  const looksUnsafe = (t) => /(https?:\/\/|www\.|@[a-z0-9]|\.(com|net|org|io|ru|xyz)\b|\+?\d[\d\s-]{8,})/i.test(t);
  const highlights = list
    .filter((x) => Number(x.rating) >= 4 && typeof x.comment === "string" && x.comment.trim().length > 0 && !looksUnsafe(x.comment))
    .slice(-10)
    .reverse();

  res.setHeader("Cache-Control", "public, max-age=60");
  return res.status(200).json({ ok: true, count, average, highlights });
}
