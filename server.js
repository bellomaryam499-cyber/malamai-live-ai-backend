
import express from "express";
import { Pool } from "pg";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.OPENAI_API_KEY;
const MODEL = process.env.OPENAI_MODEL || "gpt-4.1-mini";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Neon PostgreSQL connection
const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000
    })
  : null;

app.disable("x-powered-by");
app.use(express.json({ limit: "20kb" }));

// Serve the existing MalamAI application
app.use(express.static(__dirname));

const buckets = new Map();

// API rate limiting
app.use("/api/", (req, res, next) => {
  const ip = req.ip || "unknown";
  const now = Date.now();

  let bucket = buckets.get(ip);

  if (!bucket || now - bucket.start > 60000) {
    bucket = { start: now, count: 0 };
  }

  bucket.count++;
  buckets.set(ip, bucket);

  if (bucket.count > 20) {
    return res.status(429).json({
      error: "Too many requests. Please wait and try again."
    });
  }

  next();
});

// Detect likely personal information
function hasLikelyPersonalData(text) {
  const patterns = [
    /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
    /\b(?:\+?\d[\d\s().-]{7,}\d)\b/,
    /\b(?:student|pupil)\s*id\s*[:#-]?\s*[A-Z0-9-]{4,}\b/i,
    /\b(?:date of birth|DOB)\s*[:#-]?\s*\d/i
  ];

  return patterns.some(pattern => pattern.test(text));
}

// General health check
app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "MalamAI Live AI Backend"
  });
});

// Database connection health check
app.get("/health/database", async (_req, res) => {
  if (!pool) {
    return res.status(503).json({
      status: "not_configured",
      database: "Neon PostgreSQL"
    });
  }

  try {
    await pool.query("SELECT 1");

    return res.json({
      status: "connected",
      database: "Neon PostgreSQL"
    });

  } catch (error) {
    console.error("Database connection check failed:", {
      name: error?.name || "UnknownError",
      code: error?.code || null,
      message: error?.message || "No error message",
      severity: error?.severity || null,
      detail: error?.detail || null,
      hint: error?.hint || null,
      where: error?.where || null,
      syscall: error?.syscall || null,
      address: error?.address || null,
      port: error?.port || null
    });

    return res.status(503).json({
      status: "unavailable",
      database: "Neon PostgreSQL"
    });
  }
});

// Verify MalamAI database tables
app.get("/health/database/tables", async (_req, res) => {
  if (!pool) {
    return res.status(503).json({
      status: "not_configured"
    });
  }

  try {
    const result = await pool.query(`
      SELECT COUNT(*)::int AS total_tables
      FROM information_schema.tables
      WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
    `);

    return res.json({
      status: "connected",
      database: "Neon PostgreSQL",
      total_tables: result.rows[0].total_tables
    });

  } catch (error) {
    console.error("Table verification failed:", error.message);

    return res.status(503).json({
      status: "unavailable"
    });
  }
});

// Main application page
app.get("/", (_req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

// MalamAI AI teaching assistant
app.post("/api/ai-agent", async (req, res) => {
  try {
    if (!API_KEY) {
      return res.status(503).json({
        error: "The AI service has not been configured yet."
      });
    }

    const {
      request,
      grade,
      subject,
      durationMinutes,
      category
    } = req.body || {};

    if (
      typeof request !== "string" ||
      request.trim().length < 3 ||
      request.length > 5000
    ) {
      return res.status(400).json({
        error: "Enter a teaching request between 3 and 5,000 characters."
      });
    }

    if (hasLikelyPersonalData(request)) {
      return res.status(400).json({
        error: "Remove pupil names, phone numbers, email addresses, Student IDs and other identifying details before trying again."
      });
    }

    const safe = value =>
      typeof value === "string"
        ? value.slice(0, 100)
        : "Not specified";

    const duration = Number.isFinite(Number(durationMinutes))
      ? Math.min(180, Math.max(5, Number(durationMinutes)))
      : 35;

    const instructions = [
      "You are MalamAI, an English-only teaching assistant for primary and school educators.",
      "Give accurate, age-appropriate and practical teaching support with clear headings.",
      "For lesson plans include objectives, resources, starter, teacher activities, learner activities, assessment and conclusion as appropriate.",
      "Do not claim alignment with a curriculum unless its official text is provided.",
      "Ask the teacher to verify against the school's approved curriculum when needed.",
      "Do not diagnose learners.",
      "Do not request or reproduce identifying pupil information.",
      "Teachers must review AI-generated material before classroom use."
    ].join(" ");

    const input = [
      "Task category: " + safe(category),
      "Class/grade: " + safe(grade),
      "Subject: " + safe(subject),
      "Suggested duration: " + duration + " minutes",
      "",
      "Teacher request:",
      request.trim()
    ].join("\n");

    const upstream = await fetch(
      "https://api.openai.com/v1/responses",
      {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + API_KEY,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: MODEL,
          instructions,
          input,
          max_output_tokens: 1800
        }),
        signal: AbortSignal.timeout(45000)
      }
    );

    const data = await upstream.json().catch(() => ({}));

    if (!upstream.ok) {
      console.error("OpenAI request failed; status:", upstream.status);

      return res.status(502).json({
        error: "The AI provider could not complete the request. Please try again later."
      });
    }

    const output = (data.output || [])
      .flatMap(item => item.content || [])
      .filter(item => item.type === "output_text")
      .map(item => item.text)
      .join("\n")
      .trim();

    if (!output) {
      return res.status(502).json({
        error: "The AI provider returned no text. Please try again."
      });
    }

    res.json({
      output,
      model: MODEL
    });

  } catch (error) {
    console.error("AI request error:", error?.name || "UnknownError");

    res.status(500).json({
      error: "The AI service is temporarily unavailable. Please try again."
    });
  }
});

// Start server
const server = app.listen(PORT, () => {
  console.log("MalamAI backend listening on port " + PORT);
});

// Graceful shutdown
async function shutdown() {
  server.close(async () => {
    if (pool) {
      await pool.end().catch(() => {});
    }

    process.exit(0);
  });
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
