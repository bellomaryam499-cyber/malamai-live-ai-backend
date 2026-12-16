
import express from "express";
import pg from "pg";
import bcrypt from "bcryptjs";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import multer from "multer";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { Pool } = pg;
const app = express();

const PORT = process.env.PORT || 10000;
const NODE_ENV = process.env.NODE_ENV || "development";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.disable("x-powered-by");

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({
  extended: true,
  limit: "1mb"
}));

const DATABASE_URL = process.env.DATABASE_URL;
const SESSION_SECRET = process.env.SESSION_SECRET;

if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is required.");
}

if (!SESSION_SECRET || SESSION_SECRET.length < 32) {
  throw new Error("SESSION_SECRET must be at least 32 characters.");
}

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

const PgSession = connectPgSimple(session);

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
    secure: NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 8 * 60 * 60 * 1000
  }
}));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1
  },
  fileFilter: (req, file, callback) => {
    const allowedTypes = [
      "application/pdf",
      "image/jpeg",
      "image/png"
    ];

    if (!allowedTypes.includes(file.mimetype)) {
      return callback(
        new Error("Only PDF, JPG and PNG files are allowed.")
      );
    }

    callback(null, true);
  }
});

function asyncHandler(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next))
      .catch(next);
  };
}

function requireLogin(req, res, next) {
  if (!req.session?.user) {
    return res.status(401).json({
      success: false,
      message: "Please log in first."
    });
  }

  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session?.user ||
        !roles.includes(req.session.user.role)) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission."
      });
    }

    next();
  };
}

function isValidUUID(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(value || "")
  );
}

function verifyFileSignature(file) {
  if (!file?.buffer) return false;

  const buffer = file.buffer;

  if (
    file.mimetype === "application/pdf" &&
    buffer.subarray(0, 5).toString() === "%PDF-"
  ) {
    return true;
  }

  if (
    file.mimetype === "image/jpeg" &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return true;
  }

  if (
    file.mimetype === "image/png" &&
    buffer.subarray(0, 8).equals(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    )
  ) {
    return true;
  }

  return false;
}

function generateSchoolCode() {
  return `MAL-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
}

app.post("/api/register-school", asyncHandler(async (req, res) => {
  const {
    schoolName,
    countryCode,
    region,
    district,
    town,
    timezone,
    fullName,
    email,
    password
  } = req.body;

  if (
    !schoolName ||
    !countryCode ||
    !timezone ||
    !fullName ||
    !email ||
    !password
  ) {
    return res.status(400).json({
      success: false,
      message: "Please complete all required fields."
    });
  }

  if (String(password).length < 10 ||
      String(password).length > 72) {
    return res.status(400).json({
      success: false,
      message: "Password must be 10 to 72 characters."
    });
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const passwordHash = await bcrypt.hash(password, 12);

    const schoolResult = await client.query(
      `INSERT INTO schools
       (school_code, official_name, country_code, region,
        district, town, timezone, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'active')
       RETURNING id, school_code`,
      [
        generateSchoolCode(),
        String(schoolName).trim(),
        String(countryCode).toUpperCase(),
        region || null,
        district || null,
        town || null,
        timezone
      ]
    );

    const school = schoolResult.rows[0];

    const userResult = await client.query(
      `INSERT INTO users
       (email, password_hash, full_name, account_status)
       VALUES ($1,$2,$3,'pending')
       RETURNING id, email, full_name`,
      [
        String(email).trim().toLowerCase(),
        passwordHash,
        String(fullName).trim()
      ]
    );

    const user = userResult.rows[0];

    await client.query(
      `INSERT INTO school_memberships
       (school_id, user_id, role, status)
       VALUES ($1,$2,'Proprietor','pending')`,
      [school.id, user.id]
    );

    await client.query("COMMIT");

    return res.status(201).json({
      success: true,
      message: "School registration submitted for review.",
      school,
      user
    });
  } catch (error) {
    await client.query("ROLLBACK");

    if (error.code === "23505") {
      return res.status(409).json({
        success: false,
        message: "This email or school code already exists."
      });
    }

    throw error;
  } finally {
    client.release();
  }
}));

app.post("/api/auth/login", asyncHandler(async (req, res) => {
  const { email, password, schoolId } = req.body;

  if (!email || !password || !schoolId) {
    return res.status(400).json({
      success: false,
      message: "Email, password and school ID are required."
    });
  }

  if (!isValidUUID(schoolId)) {
    return res.status(400).json({
      success: false,
      message: "Invalid school ID."
    });
  }

  const result = await pool.query(
    `SELECT u.id, u.email, u.full_name, u.password_hash,
            u.account_status, m.school_id, m.role
     FROM users u
     JOIN school_memberships m ON m.user_id = u.id
     JOIN schools s ON s.id = m.school_id
     WHERE LOWER(u.email) = LOWER($1)
       AND m.school_id = $2
       AND u.account_status = 'active'
       AND m.status = 'active'
       AND s.status = 'active'
     LIMIT 1`,
    [String(email).trim(), schoolId]
  );

  if (!result.rows.length) {
    return res.status(401).json({
      success: false,
      message: "Invalid login details or inactive account."
    });
  }

  const user = result.rows[0];

  const passwordMatches = await bcrypt.compare(
    password,
    user.password_hash
  );

  if (!passwordMatches) {
    return res.status(401).json({
      success: false,
      message: "Invalid login details."
    });
  }

  await new Promise((resolve, reject) => {
    req.session.regenerate(error => {
      if (error) reject(error);
      else resolve();
    });
  });

  req.session.user = {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    schoolId: user.school_id,
    role: user.role
  };

  await new Promise((resolve, reject) => {
    req.session.save(error => {
      if (error) reject(error);
      else resolve();
    });
  });

  await pool.query(
    "UPDATE users SET last_login_at = NOW() WHERE id = $1",
    [user.id]
  );

  return res.json({
    success: true,
    message: "Login successful.",
    user: req.session.user
  });
}));

app.get("/api/auth/me", requireLogin, (req, res) => {
  res.json({
    success: true,
    user: req.session.user
  });
});

app.post("/api/auth/logout", requireLogin, (req, res, next) => {
  req.session.destroy(error => {
    if (error) return next(error);

    res.clearCookie("malamai.sid");
    res.json({
      success: true,
      message: "Logged out successfully."
    });
  });
});

app.post(
  "/api/parent-wallet/evidence",
  requireLogin,
  requireRole("Parent"),
  upload.single("evidence"),
  asyncHandler(async (req, res) => {
    const { amount, pupilId, transactionReference } = req.body;

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Payment evidence file is required."
      });
    }

    if (!verifyFileSignature(req.file)) {
      return res.status(400).json({
        success: false,
        message: "The uploaded file is invalid."
      });
    }

    const amountValue = Number(amount);

    if (!Number.isFinite(amountValue) || amountValue <= 0) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid payment amount."
      });
    }

    if (!pupilId || !isValidUUID(pupilId)) {
      return res.status(400).json({
        success: false,
        message: "A valid pupil ID is required."
      });
    }

    const user = req.session.user;
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const linkResult = await client.query(
        `SELECT id
         FROM parent_child_links
         WHERE school_id = $1
           AND parent_user_id = $2
           AND pupil_id = $3
           AND verification_status = 'verified'
         LIMIT 1`,
        [user.schoolId, user.id, pupilId]
      );

      if (!linkResult.rows.length) {
        await client.query("ROLLBACK");

        return res.status(403).json({
          success: false,
          message: "This pupil is not verified under your account."
        });
      }

      const walletResult = await client.query(
        `INSERT INTO parent_wallets
         (school_id, parent_user_id, currency_code, status)
         VALUES ($1, $2, 'NGN', 'active')
         ON CONFLICT (school_id, parent_user_id)
         DO UPDATE SET updated_at = NOW()
         RETURNING id, currency_code, status`,
        [user.schoolId, user.id]
      );

      const wallet = walletResult.rows[0];

      if (wallet.status !== "active") {
        await client.query("ROLLBACK");

        return res.status(403).json({
          success: false,
          message: "This wallet is not active."
        });
      }

      const idempotencyKey = crypto.randomUUID();

      const transactionResult = await client.query(
        `INSERT INTO wallet_transactions
         (school_id, wallet_id, transaction_type, direction,
          amount, currency_code, status, idempotency_key,
          transaction_reference, initiated_by_user_id,
          related_pupil_id, description)
         VALUES ($1, $2, 'top_up', 'credit', $3, $4,
                 'pending', $5, $6, $7, $8,
                 'Parent wallet top-up request')
         RETURNING id, amount, currency_code, status, created_at`,
        [
          user.schoolId,
          wallet.id,
          amountValue,
          wallet.currency_code,
          idempotencyKey,
          transactionReference || null,
          user.id,
          pupilId
        ]
      );

      const transaction = transactionResult.rows[0];

      const fileHash = crypto
        .createHash("sha256")
        .update(req.file.buffer)
        .digest("hex");

      await client.query(
        `INSERT INTO wallet_transaction_evidence
         (school_id, wallet_id, transaction_id,
          uploaded_by_user_id, file_name, mime_type,
          file_size_bytes, file_data, sha256_hash)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          user.schoolId,
          wallet.id,
          transaction.id,
          user.id,
          path.basename(req.file.originalname),
          req.file.mimetype,
          req.file.size,
          req.file.buffer,
          fileHash
        ]
      );

      await client.query(
        `INSERT INTO audit_logs
         (school_id, actor_user_id, action,
          entity_type, entity_id)
         VALUES ($1,$2,$3,$4,$5)`,
        [
          user.schoolId,
          user.id,
          "parent_wallet_topup_submitted",
          "wallet_transaction",
          transaction.id
        ]
      );

      await client.query("COMMIT");

      return res.status(201).json({
        success: true,
        message: "Top-up request submitted for verification.",
        transaction
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })
);

app.get(
  "/api/parent-wallet/history",
  requireLogin,
  requireRole("Parent"),
  asyncHandler(async (req, res) => {
    const result = await pool.query(
      `SELECT
         wt.id,
         wt.transaction_type,
         wt.direction,
         wt.amount,
         wt.currency_code,
         wt.status,
         wt.transaction_reference,
         wt.related_pupil_id,
         wt.description,
         wt.created_at,
         CASE WHEN e.id IS NULL
              THEN false ELSE true END AS has_evidence
       FROM wallet_transactions wt
       JOIN parent_wallets pw
         ON pw.school_id = wt.school_id
        AND pw.id = wt.wallet_id
       LEFT JOIN wallet_transaction_evidence e
         ON e.school_id = wt.school_id
        AND e.transaction_id = wt.id
       WHERE wt.school_id = $1
         AND pw.parent_user_id = $2
       ORDER BY wt.created_at DESC`,
      [req.session.user.schoolId, req.session.user.id]
    );

    res.json({
      success: true,
      transactions: result.rows
    });
  })
);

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
  const result = await pool.query(
    `SELECT COUNT(*)::int AS table_count
     FROM information_schema.tables
     WHERE table_schema = 'public'
       AND table_type = 'BASE TABLE'`
  );

  res.json({
    status: "connected",
    tableCount: result.rows[0].table_count
  });
}));

app.post(
  "/api/ai-agent",
  requireLogin,
  asyncHandler(async (req, res) => {
    const apiKey = process.env.OPENAI_API_KEY;
    const model = process.env.OPENAI_MODEL || "gpt-4.1-mini";

    if (!apiKey) {
      return res.status(503).json({
        success: false,
        message: "AI service is not configured."
      });
    }

    const {
      prompt,
      question,
      subject,
      grade,
      classLevel,
      topic,
      duration
    } = req.body;

    const userQuestion = String(
      prompt || question || ""
    ).trim();

    if (!userQuestion || userQuestion.length > 8000) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid teaching question."
      });
    }

    const personalDataPattern =
      /\b\d{11}\b|password|bank account number|national identification number/i;

    if (personalDataPattern.test(userQuestion)) {
      return res.status(400).json({
        success: false,
        message: "Please remove private personal information."
      });
    }

    const teachingContext = [
      subject ? `Subject: ${subject}` : "",
      grade ? `Grade: ${grade}` : "",
      classLevel ? `Class: ${classLevel}` : "",
      topic ? `Topic: ${topic}` : "",
      duration ? `Lesson duration: ${duration}` : ""
    ].filter(Boolean).join("\n");

    const response = await fetch(
      "https://api.openai.com/v1/responses",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model,
          instructions:
            "You are MalamAI, a helpful teaching assistant. " +
            "Give accurate, age-appropriate educational support. " +
            "Use clear English and simple explanations. " +
            "Do not invent official curriculum requirements.",
          input:
            `${teachingContext}\n\nTeacher's request:\n${userQuestion}`
        }),
        signal: AbortSignal.timeout(60000)
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("AI provider error:", data);

      return res.status(502).json({
        success: false,
        message: "The AI service could not complete the request."
      });
    }

    const answer = data.output_text ||
      (data.output || [])
        .flatMap(item => item.content || [])
        .filter(item => item.type === "output_text")
        .map(item => item.text)
        .join("\n");

    if (!answer) {
      return res.status(502).json({
        success: false,
        message: "The AI service returned no answer."
      });
    }

    res.json({
      success: true,
      answer
    });
  })
);

app.get("/", (req, res) => {
  res.sendFile(
    path.join(
      __dirname,
      "MalamAI_Zone7_ParentWallet_Evidence_Addition.html"
    ),
    error => {
      if (error && !res.headersSent) {
        res.status(404).send("MalamAI application file was not found.");
      }
    }
  );
});

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "API route not found."
  });
});

app.use((error, req, res, next) => {
  console.error("Server error:", error);

  if (res.headersSent) {
    return next(error);
  }

  res.status(error.status || 500).json({
    success: false,
    message: error.message || "Internal server error."
  });
});

const server = app.listen(PORT, () => {
  console.log(`MalamAI server running on port ${PORT}`);
});

async function shutdown() {
  console.log("Shutting down MalamAI server...");

  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

app.get(
  "/api/finance/ledger",
  requireLogin,
  requireRole("Proprietor", "SchoolAdmin", "HeadTeacher", "Bursar", "Accountant"),
  asyncHandler(async (req, res) => {
    const result = await pool.query(
      `SELECT id, entry_type, category, description,
              amount_minor, currency_code, transaction_date,
              reference, status, created_at
       FROM finance_ledger_entries
       WHERE school_id = $1
       ORDER BY transaction_date DESC, created_at DESC
       LIMIT 200`,
      [req.session.user.schoolId]
    );

    res.json({ success: true, entries: result.rows });
  })
);

app.post(
  "/api/finance/ledger",
  requireLogin,
  requireRole("Proprietor", "SchoolAdmin", "Bursar", "Accountant"),
  asyncHandler(async (req, res) => {
    const {
      entryType, category, description,
      amountMinor, currencyCode, transactionDate, reference
    } = req.body;

    if (!["income", "expense"].includes(entryType) ||
        !category || !description ||
        !Number.isSafeInteger(Number(amountMinor)) ||
        Number(amountMinor) <= 0 ||
        !/^[A-Z]{3}$/.test(currencyCode || "")) {
      return res.status(400).json({
        success: false,
        message: "Invalid ledger entry details."
      });
    }

    const result = await pool.query(
      `INSERT INTO finance_ledger_entries
       (school_id, entry_type, category, description,
        amount_minor, currency_code, transaction_date,
        reference, status, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,
               COALESCE($7::date, CURRENT_DATE),$8,'pending',$9)
       RETURNING *`,
      [
        req.session.user.schoolId,
        entryType,
        category,
        description,
        Number(amountMinor),
        currencyCode,
        transactionDate || null,
        reference || null,
        req.session.user.id
      ]
    );

    res.status(201).json({
      success: true,
      entry: result.rows[0]
    });
  })
);

app.get(
  "/api/inventory/items",
  requireLogin,
  requireRole("Proprietor", "SchoolAdmin", "HeadTeacher", "Bursar", "Accountant", "ProcurementOfficer", "Storekeeper"),
  asyncHandler(async (req, res) => {
    const result = await pool.query(
      `SELECT id, item_name, item_code, category,
              unit_of_measure, quantity_on_hand,
              reorder_level, unit_cost, is_active
       FROM inventory_items
       WHERE school_id = $1
       ORDER BY item_name`,
      [req.session.user.schoolId]
    );

    res.json({ success: true, items: result.rows });
  })
);

app.post(
  "/api/inventory/items",
  requireLogin,
  requireRole("Proprietor", "SchoolAdmin", "ProcurementOfficer", "Storekeeper"),
  asyncHandler(async (req, res) => {
    const {
      itemName, itemCode, category,
      unitOfMeasure, reorderLevel, unitCost
    } = req.body;

    const categories = [
      "canteen", "teaching_materials", "office_supplies",
      "cleaning", "equipment", "uniform", "other"
    ];

    if (!itemName || !categories.includes(category)) {
      return res.status(400).json({
        success: false,
        message: "Valid item name and category are required."
      });
    }

    const result = await pool.query(
      `INSERT INTO inventory_items
       (school_id, item_name, item_code, category,
        unit_of_measure, reorder_level, unit_cost)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING *`,
      [
        req.session.user.schoolId,
        itemName.trim(),
        itemCode || null,
        category,
        unitOfMeasure || "unit",
        Math.max(0, Number(reorderLevel) || 0),
        Math.max(0, Number(unitCost) || 0)
      ]
    );

    res.status(201).json({
      success: true,
      item: result.rows[0]
    });
  })
);

app.get(
  "/api/procurement/requests",
  requireLogin,
  requireRole("Proprietor", "SchoolAdmin", "HeadTeacher", "Bursar", "Accountant", "ProcurementOfficer", "Storekeeper"),
  asyncHandler(async (req, res) => {
    const result = await pool.query(
      `SELECT id, inventory_item_id, item_description,
              quantity, estimated_amount_minor,
              currency_code, supplier_name, request_reason,
              status, requested_at
       FROM finance_procurement_requests
       WHERE school_id = $1
       ORDER BY requested_at DESC
       LIMIT 200`,
      [req.session.user.schoolId]
    );

    res.json({ success: true, requests: result.rows });
  })
);

app.post(
  "/api/procurement/requests",
  requireLogin,
  requireRole("Proprietor", "SchoolAdmin", "HeadTeacher", "ProcurementOfficer", "Storekeeper"),
  asyncHandler(async (req, res) => {
    const {
      itemDescription, quantity,
      estimatedAmountMinor, currencyCode,
      supplierName, requestReason
    } = req.body;

    if (!itemDescription ||
        !Number.isFinite(Number(quantity)) ||
        Number(quantity) <= 0) {
      return res.status(400).json({
        success: false,
        message: "Item description and valid quantity are required."
      });
    }

    const result = await pool.query(
      `INSERT INTO finance_procurement_requests
       (school_id, item_description, quantity,
        estimated_amount_minor, currency_code,
        supplier_name, request_reason, status, requested_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'pending',$8)
       RETURNING *`,
      [
        req.session.user.schoolId,
        itemDescription.trim(),
        Number(quantity),
        estimatedAmountMinor == null ? null : Number(estimatedAmountMinor),
        currencyCode || null,
        supplierName || null,
        requestReason || null,
        req.session.user.id
      ]
    );

    res.status(201).json({
      success: true,
      request: result.rows[0]
    });
  })
);
