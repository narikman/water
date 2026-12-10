const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.post("/api/chat", async (req, res) => {
  try {
    const { messages } = req.body || {};
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: "messages required" });
    }

    const userKey = req.header("X-User-Api-Key");
    const apiKey = (userKey && userKey.trim()) || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(401).json({ error: "Gemini API key not configured" });
    }

    const systemMsg = messages.find(m => m.role === "system");
    const chatMessages = messages.filter(m => m.role !== "system").slice(-4);

    const contents = chatMessages.map(m => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }]
    }));

    const body = {
      contents: contents,
      generationConfig: {
        maxOutputTokens: 200, // Чуть уменьшили, чтобы отвечал быстрее
        temperature: 0.7
      }
    };

    if (systemMsg) {
      body.systemInstruction = { parts: [{ text: systemMsg.content }] };
    }

    // Используем более стабильную и быструю модель
    const model = "gemini-3.5-flash-lite";
    const url = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent";

    // Пытаемся сделать запрос до 3 раз
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const upstream = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
          },
          body: JSON.stringify(body)
        });

        if (upstream.ok) {
          const data = await upstream.json();
          const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
          return res.json({ reply: reply });
        } else {
          const text = await upstream.text();
          // Если это 503 (перегрузка) или 429 (лимит), ждем и пробуем снова
          if ((upstream.status === 503 || upstream.status === 429) && attempt < 3) {
            await new Promise(r => setTimeout(r, 1000 * attempt)); // Ждем 1 сек, потом 2 сек
            continue; 
          }
          return res.status(upstream.status).json({ error: text.slice(0, 500) });
        }
      } catch (e) {
        if (attempt === 3) return res.status(500).json({ error: e.message });
      }
    }

  } catch (err) {
    return res.status(500).json({ error: err.message || "server error" });
  }
});

app.listen(PORT, () => {
  console.log("Server on port " + PORT);
});
