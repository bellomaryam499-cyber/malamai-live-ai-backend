
import express from "express";
import pg from "pg";
import bcrypt from "bcryptjs";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import multer from "multer";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

// ==========================================
// 1. SERVER CONFIGURATION
// ==========================================

const { Pool } = pg;
const PgSession = connectPgSimple(session);

const app = express();

const PORT = Number(process.env.PORT) || 10000;
const DATABASE_URL = process.env.DATABASE_URL;
const SESSION_SECRET = process.env.SESSION_SECRET;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is required.");
}

if (!SESSION_SECRET || SESSION_SECRET.length < 32) {
  throw new Error(
    "SESSION_SECRET must contain at least 32 characters."
  );
}

// ==========================================
// 2. NEON POSTGRESQL CONNECTION
// ==========================================

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: {
    rejectUnauthorized: false
  },
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

pool.on("error", (error) => {
  console.error("Unexpected database error:", error);
});

// ==========================================
// 3. EXPRESS MIDDLEWARE
// ==========================================

app.disable("x-powered-by");

app.set("trust proxy", 1);

app.use(express.json({
  limit: "1mb"
}));

app.use(express.urlencoded({
  extended: false,
  limit: "1mb"
}));

// ==========================================
// 4. SECURE SESSION CONFIGURATION
// ==========================================

app.use(session({
  store: new PgSession({
    pool,
    tableName: "malamai_sessions",
    createTableIfMissing: true
  }),

  name: "malamai.sid",
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,

  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 8 * 60 * 60 * 1000
  }
}));

// ==========================================
// 5. FILE UPLOAD CONFIGURATION
// ==========================================

const evidenceStorage = multer.memoryStorage();

const evidenceUpload = multer({
  storage: evidenceStorage,

  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1
  },

  fileFilter: (req, file, callback) => {
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "application/pdf"
    ];

    if (!allowedTypes.includes(file.mimetype)) {
      const error = new Error(
        "Only JPG, PNG and PDF files are allowed."
      );

      error.status = 400;
      return callback(error);
    }

    callback(null, true);
  }
});

// ==========================================
// 6. ASYNC ERROR HANDLER
// ==========================================

function asyncHandler(handler) {
  return function (req, res, next) {
    Promise.resolve(handler(req, res, next))
      .catch(next);
  };
}

// ==========================================
// 7. LOGIN PROTECTION
// ==========================================

function requireLogin(req, res, next) {
  if (!req.session || !req.session.user ||
      !req.session.user.id) {
    return res.status(401).json({
      success: false,
      message: "Please log in to continue."
    });
  }

  next();
}

// ==========================================
// 8. ROLE PERMISSION PROTECTION
// ==========================================

function requireRole(...allowedRoles) {
  return function (req, res, next) {
    const user = req.session?.user;

    if (!user || !user.role) {
      return res.status(401).json({
        success: false,
        message: "Authentication is required."
      });
    }

    if (!allowedRoles.includes(user.role)) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to perform this action."
      });
    }

    next();
  };
}

// ==========================================
// 9. GENERAL HELPERS
// ==========================================

function generateReference(prefix = "MAL") {
  return `${prefix}-${crypto.randomUUID()}`;
}

function hashFile(buffer) {
  return crypto
    .createHash("sha256")
    .update(buffer)
    .digest("hex");
}

function getSchoolId(req) {
  return req.session?.user?.schoolId || null;
}

function getUserId(req) {
  return req.session?.user?.id || null;
}

// ==========================================
// PART 2 — REGISTRATION AND AUTHENTICATION
// ==========================================

// SCHOOL REGISTRATION

app.post(
  "/api/schools/register",
  asyncHandler(async (req, res) => {
    const {
      schoolName,
      country,
      state,
      lga,
      email,
      phone,
      address
    } = req.body;

    if (
      !schoolName ||
      !country ||
      !state ||
      !lga ||
      !email ||
      !phone
    ) {
      return res.status(400).json({
        success: false,
        message: "Complete all required school details."
      });
    }

    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const schoolResult = await client.query(
        `INSERT INTO schools
         (school_name, country, state, lga,
          email, phone, address, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'active')
         RETURNING id, school_name, status`,
        [
          String(schoolName).trim(),
          String(country).trim(),
          String(state).trim(),
          String(lga).trim(),
          String(email).trim().toLowerCase(),
          String(phone).trim(),
          address ? String(address).trim() : null
        ]
      );

      await client.query("COMMIT");

      res.status(201).json({
        success: true,
        school: schoolResult.rows[0]
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })
);

// USER REGISTRATION

app.post(
  "/api/auth/register",
  asyncHandler(async (req, res) => {
    const {
      schoolId,
      fullName,
      email,
      password,
      role
    } = req.body;

    const allowedRoles = [
      "Proprietor",
      "SchoolAdmin",
      "HeadTeacher",
      "FormMaster",
      "Teacher",
      "Bursar",
      "Accountant",
      "Supervisor",
      "ProcurementOfficer",
      "Storekeeper",
      "Parent",
      "Pupil"
    ];

    if (
      !schoolId ||
      !fullName ||
      !email ||
      !password ||
      !role ||
      !allowedRoles.includes(role)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid registration details."
      });
    }

    if (
      typeof password !== "string" ||
      password.length < 10 ||
      password.length > 128
    ) {
      return res.status(400).json({
        success: false,
        message: "Password must contain 10 to 128 characters."
      });
    }

    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const school = await client.query(
        `SELECT id FROM schools
         WHERE id = $1 AND status = 'active'`,
        [schoolId]
      );

      if (school.rowCount === 0) {
        await client.query("ROLLBACK");

        return res.status(404).json({
          success: false,
          message: "Active school not found."
        });
      }

      const passwordHash = await bcrypt.hash(password, 12);

      const userResult = await client.query(
        `INSERT INTO users
         (full_name, email, password_hash, status)
         VALUES ($1,$2,$3,'pending')
         RETURNING id, full_name, email, status`,
        [
          String(fullName).trim(),
          String(email).trim().toLowerCase(),
          passwordHash
        ]
      );

      const user = userResult.rows[0];

      await client.query(
        `INSERT INTO school_memberships
         (school_id, user_id, role, status)
         VALUES ($1,$2,$3,'pending')`,
        [schoolId, user.id, role]
      );

      await client.query("COMMIT");

      res.status(201).json({
        success: true,
        message: "Registration submitted for approval.",
        user
      });
    } catch (error) {
      await client.query("ROLLBACK");

      if (error.code === "23505") {
        return res.status(409).json({
          success: false,
          message: "This email is already registered."
        });
      }

      throw error;
    } finally {
      client.release();
    }
  })
);

// LOGIN

app.post(
  "/api/auth/login",
  asyncHandler(async (req, res) => {
    const { email, password, schoolId } = req.body;

    if (!email || !password || !schoolId) {
      return res.status(400).json({
        success: false,
        message: "Email, password and school are required."
      });
    }

    const result = await pool.query(
      `SELECT
         u.id,
         u.full_name,
         u.email,
         u.password_hash,
         u.status AS user_status,
         sm.school_id,
         sm.role,
         sm.status AS membership_status,
         s.school_name
       FROM users u
       JOIN school_memberships sm
         ON sm.user_id = u.id
       JOIN schools s
         ON s.id = sm.school_id
       WHERE LOWER(u.email) = LOWER($1)
         AND sm.school_id = $2
       LIMIT 1`,
      [String(email).trim(), schoolId]
    );

    if (result.rowCount === 0) {
      return res.status(401).json({
        success: false,
        message: "Invalid login details."
      });
    }

    const account = result.rows[0];

    const validPassword = await bcrypt.compare(
      password,
      account.password_hash
    );

    if (!validPassword) {
      return res.status(401).json({
        success: false,
        message: "Invalid login details."
      });
    }

    if (
      account.user_status !== "active" ||
      account.membership_status !== "active" ||
      account.status === "suspended"
    ) {
      return res.status(403).json({
        success: false,
        message: "Your account is awaiting approval or is inactive."
      });
    }

    await new Promise((resolve, reject) => {
      req.session.regenerate(error => {
        if (error) reject(error);
        else resolve();
      });
    });

    req.session.user = {
      id: account.id,
      fullName: account.full_name,
      email: account.email,
      schoolId: account.school_id,
      schoolName: account.school_name,
      role: account.role
    };

    await new Promise((resolve, reject) => {
      req.session.save(error => {
        if (error) reject(error);
        else resolve();
      });
    });

    res.json({
      success: true,
      message: "Login successful.",
      user: req.session.user
    });
  })
);

// CURRENT USER

app.get(
  "/api/auth/me",
  requireLogin,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      user: req.session.user
    });
  })
);

// LOGOUT

app.post(
  "/api/auth/logout",
  requireLogin,
  asyncHandler(async (req, res) => {
    await new Promise((resolve, reject) => {
      req.session.destroy(error => {
        if (error) reject(error);
        else resolve();
      });
    });

    res.clearCookie("malamai.sid");

    res.json({
      success: true,
      message: "Logout successful."
    });
  })
);

// ==========================================
// PART 3 OF 4: HEALTH CHECKS & AI AGENT
// ==========================================

app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    service: "MalamAI Live AI Backend"
  });
});

app.get("/health/database", asyncHandler(async (req, res) => {
  await pool.query("SELECT 1");

  res.json({
    status: "connected",
    database: "Neon PostgreSQL"
  });
}));

app.get("/health/database/tables", asyncHandler(async (req, res) => {
  const result = await pool.query(`
    SELECT COUNT(*)::int AS total
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
  `);

  res.json({
    status: "ok",
    totalTables: result.rows[0].total
  });
}));

// ------------------------------------------
// MALAMAI AI TEACHING AGENT
// ------------------------------------------

app.post("/api/ai/teach", requireLogin, asyncHandler(async (req, res) => {
  const { subject, topic, classLevel, question } = req.body;

  if (
    typeof subject !== "string" ||
    typeof topic !== "string" ||
    typeof classLevel !== "string" ||
    typeof question !== "string"
  ) {
    return res.status(400).json({
      error: "Subject, topic, class level and question are required."
    });
  }

  const cleanSubject = subject.trim().slice(0, 100);
  const cleanTopic = topic.trim().slice(0, 150);
  const cleanClass = classLevel.trim().slice(0, 80);
  const cleanQuestion = question.trim().slice(0, 3000);

  if (!cleanSubject || !cleanTopic || !cleanClass || !cleanQuestion) {
    return res.status(400).json({
      error: "All teaching fields must contain valid text."
    });
  }

  if (!process.env.OPENAI_API_KEY) {
    return res.status(503).json({
      error: "AI service is not configured."
    });
  }

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
      instructions:
        "You are MalamAI, a professional school teaching assistant. " +
        "Give accurate, age-appropriate, inclusive teaching support. " +
        "Use simple English. Structure answers clearly. " +
        "Do not invent official curriculum requirements. " +
        "If information is uncertain, say so.",
      input:
        `Subject: ${cleanSubject}\n` +
        `Topic: ${cleanTopic}\n` +
        `Class: ${cleanClass}\n` +
        `Teacher's question: ${cleanQuestion}`,
      max_output_tokens: 1200
    })
  });

  const data = await response.json();

  if (!response.ok) {
    console.error("AI provider error:", data);
    return res.status(502).json({
      error: "The AI service could not complete the request."
    });
  }

  const answer = (data.output || [])
    .filter(item => item.type === "message")
    .flatMap(item => item.content || [])
    .filter(item => item.type === "output_text")
    .map(item => item.text)
    .join("\n");

  if (!answer) {
    return res.status(502).json({
      error: "The AI service returned an empty answer."
    });
  }

  res.json({
    status: "ok",
    assistant: "MalamAI",
    answer
  });
}));

// ==========================================
// PART 4 OF 4: SERVER COMPLETION
// ==========================================

// ROOT ROUTE
app.get("/", (req, res) => {
  res.json({
    status: "ok",
    application: "MalamAI",
    service: "MalamAI Live AI Backend",
    version: "1.0.0"
  });
});

// 404 HANDLER
app.use((req, res) => {
  res.status(404).json({
    error: "Route not found",
    path: req.originalUrl
  });
});

// CENTRAL ERROR HANDLER
app.use((err, req, res, next) => {
  console.error("Server error:", err);

  if (res.headersSent) {
    return next(err);
  }

  res.status(err.status || 500).json({
    error:
      process.env.NODE_ENV === "production"
        ? "An unexpected server error occurred."
        : err.message
  });
});

// START SERVER
const server = app.listen(PORT, () => {
  console.log(`MalamAI server running on port ${PORT}`);
});

// GRACEFUL SHUTDOWN
let isShuttingDown = false;

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`${signal} received. Closing MalamAI server...`);

  server.close(async () => {
    try {
      await pool.end();
      console.log("Database connections closed.");
      process.exit(0);
    } catch (error) {
      console.error("Shutdown error:", error);
      process.exit(1);
    }
  });

  setTimeout(() => {
    console.error("Shutdown timed out.");
    process.exit(1);
  }, 10000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
