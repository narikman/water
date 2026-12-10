const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*'); // Для теста можно так, или укажите ваш домен GitHub Pages
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-User-Api-Key');
  next();
});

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
    const chatMessages = messages.filter(m => m.role !== "system");

    const contents = chatMessages.map(m => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }]
    }));

    const body = {
      contents: contents,
      generationConfig: {
        maxOutputTokens: 4096,
        temperature: 0.7
      }
    };

    if (systemMsg) {
      body.systemInstruction = {
        parts: [{ text: systemMsg.content }]
      };
    }

    const model = "gemini-3.6-flash";
    const url = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent";

    const upstream = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify(body)
    });

    if (!upstream.ok) {
      const text = await upstream.text();
      return res.status(upstream.status).json({ error: text.slice(0, 500) });
    }

    const data = await upstream.json();
    const reply = data.candidates
      && data.candidates[0]
      && data.candidates[0].content
      && data.candidates[0].content.parts
      && data.candidates[0].content.parts[0]
      ? data.candidates[0].content.parts[0].text
      : "";
    return res.json({ reply: reply });
  } catch (err) {
    return res.status(500).json({ error: err.message || "server error" });
  }
});

app.listen(PORT, () => {
  console.log("Server on port " + PORT);
});
