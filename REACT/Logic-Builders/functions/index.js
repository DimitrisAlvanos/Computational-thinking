const { onRequest } = require("firebase-functions/v2/https");
const express = require("express");
const cors = require("cors");
const OpenAI = require("openai");

const app = express();

app.use(cors({ origin: true }));
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (req, res) => {
  res.json({ ok: true, message: "AI function is running" });
});

app.post("/api/ai/hint", async (req, res) => {
  try {
    const client = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });

    const {
      game,
      level,
      title,
      blocks,
      blocksUsed,
      optimalBlocks,
      currentPosition,
      collected,
      target,
      lastMessage,
      mapInfo,
    } = req.body;

    const response = await client.responses.create({
      model: "gpt-4.1-mini",
      input: [
        {
          role: "system",
          content:
            "You are an AI tutor for a beginner block-based programming game. Give helpful hints, never full solutions. Answer in Greek.",
        },
        {
          role: "user",
          content: `
Game: ${game}
Level: ${level}
Title: ${title}
Student blocks: ${JSON.stringify(blocks)}
Blocks used: ${blocksUsed}
Optimal blocks: ${optimalBlocks}
Current position: ${JSON.stringify(currentPosition)}
Collected diamonds: ${collected}/${target}
Last game message: ${lastMessage || "none"}
Map info: ${JSON.stringify(mapInfo)}

Give only ONE short hint, 1-2 sentences.
Do not reveal the exact block sequence.
If many similar move blocks exist, suggest repeat.
If there is gravel, suggest thinking about shovel.
If there are hidden items, suggest revealing/checking dirt.
If the solution is close but too long, suggest reducing blocks.
`,
        },
      ],
      max_output_tokens: 120,
    });

    res.json({
      hint: response.output_text,
    });
  } catch (error) {
    console.error("AI hint error:", error);

    if (error.status === 429 || error.code === "insufficient_quota") {
      return res.status(429).json({
        error:
          "Το AI Hint δεν είναι διαθέσιμο αυτή τη στιγμή λόγω OpenAI API quota.",
      });
    }

    if (!process.env.OPENAI_API_KEY) {
      return res.status(500).json({
        error:
          "Λείπει το OPENAI_API_KEY από τα Firebase Functions environment variables.",
      });
    }

    res.status(500).json({
      error: "Could not generate hint",
    });
  }
});

exports.api = onRequest(
  {
    region: "europe-west1",
  },
  app
);