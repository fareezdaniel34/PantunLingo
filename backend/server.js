const express = require("express");
const cors = require("cors");
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = 5000;
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  console.error("JWT_SECRET is missing. Create backend/.env and run: npm start");
  process.exit(1);
}

const databaseFolder = path.join(__dirname, "database");
const databasePath = path.join(databaseFolder, "pantunlingo.db");
fs.mkdirSync(databaseFolder, { recursive: true });
const db = new Database(databasePath);

app.use(cors({ origin: "http://localhost:5173" }));
app.use(express.json());

// ---------- Tables ----------
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL CHECK(role IN ('student', 'lecturer', 'admin')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS pantun_drafts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    line_1 TEXT NOT NULL,
    line_2 TEXT NOT NULL,
    line_3 TEXT NOT NULL,
    line_4 TEXT NOT NULL,
    rhyme_pattern TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (student_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    user_name TEXT,
    user_role TEXT,
    action TEXT NOT NULL,
    details TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS activities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lecturer_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    theme TEXT NOT NULL,
    instructions TEXT,
    due_date TEXT,
    is_open INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (lecturer_id) REFERENCES users(id)
  );
`);

// Add new columns to an existing database without losing data.
function addColumnIfMissing(table, column, definition) {
  const columns = db
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .map((item) => item.name);

  if (!columns.includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    console.log(`Added column ${table}.${column}`);
  }
}

addColumnIfMissing("users", "password_hash", "TEXT");
addColumnIfMissing("users", "is_active", "INTEGER NOT NULL DEFAULT 1"); // 1 = active, 0 = deactivated
addColumnIfMissing("pantun_drafts", "feedback", "TEXT");
addColumnIfMissing("pantun_drafts", "score", "INTEGER");
addColumnIfMissing("pantun_drafts", "submitted_at", "TEXT");
addColumnIfMissing("pantun_drafts", "reviewed_at", "TEXT");
addColumnIfMissing("pantun_drafts", "activity_id", "INTEGER"); // NULL = free writing

// ---------- Demo accounts (development only) ----------
const demoUsers = [
  { fullName: "Nur Aina", email: "student@pantunlingo.com", role: "student", password: "student123" },
  { fullName: "Dr. Lecturer", email: "lecturer@pantunlingo.com", role: "lecturer", password: "lecturer123" },
  { fullName: "Administrator", email: "admin@pantunlingo.com", role: "admin", password: "admin123" },
];

for (const user of demoUsers) {
  const existing = db
    .prepare("SELECT id, password_hash FROM users WHERE email = ?")
    .get(user.email);

  if (!existing) {
    db.prepare(
      "INSERT INTO users (full_name, email, role, password_hash) VALUES (?, ?, ?, ?)",
    ).run(user.fullName, user.email, user.role, bcrypt.hashSync(user.password, 10));
    console.log(`Demo ${user.role} account created.`);
  } else if (!existing.password_hash) {
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(
      bcrypt.hashSync(user.password, 10),
      existing.id,
    );
    console.log(`Password set for demo ${user.role}.`);
  }
}

// ---------- Audit log helper ----------
// Never put passwords or tokens in "details".
function logAction(user, action, details = "") {
  try {
    db.prepare(`
      INSERT INTO audit_logs (user_id, user_name, user_role, action, details)
      VALUES (?, ?, ?, ?, ?)
    `).run(user?.id ?? null, user?.full_name ?? null, user?.role ?? null, action, details);
  } catch (error) {
    console.error("Failed to write audit log:", error.message);
  }
}

// ---------- Auth helpers ----------
function toPublicUser(user) {
  return {
    id: user.id,
    fullName: user.full_name,
    email: user.email,
    role: user.role,
  };
}

// requireAuth() = any logged-in user. requireAuth("lecturer") = lecturers only.
function requireAuth(...allowedRoles) {
  return (request, response, next) => {
    const header = request.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;

    if (!token) {
      return response.status(401).json({ success: false, message: "Please log in first." });
    }

    try {
      const payload = jwt.verify(token, JWT_SECRET);
      const user = db
        .prepare("SELECT id, full_name, email, role, is_active FROM users WHERE id = ?")
        .get(Number(payload.sub));

      if (!user) {
        return response.status(401).json({ success: false, message: "Account not found." });
      }

      // Kick out users who were deactivated after they logged in.
      if (user.is_active === 0) {
        return response.status(401).json({
          success: false,
          message: "This account has been deactivated.",
        });
      }

      if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
        return response.status(403).json({
          success: false,
          message: "You do not have permission to do this.",
        });
      }

      request.user = user;
      return next();
    } catch {
      return response.status(401).json({
        success: false,
        message: "Session expired. Please log in again.",
      });
    }
  };
}

function isValidPantun(body) {
  const { title, line1, line2, line3, line4, rhymePattern } = body;
  return (
    title?.trim() &&
    line1?.trim() &&
    line2?.trim() &&
    line3?.trim() &&
    line4?.trim() &&
    rhymePattern?.trim()
  );
}

function parseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// Pantun counts as late if submitted (Malaysia time, UTC+8) after the due date.
const LATE_SQL = `
  CASE WHEN a.due_date IS NOT NULL AND p.submitted_at IS NOT NULL
            AND date(p.submitted_at, '+8 hours') > a.due_date
       THEN 1 ELSE 0 END
`;

// ---------- Public routes ----------
app.get("/api/health", (request, response) => {
  response.json({ success: true, message: "PantunLingo backend is running." });
});

app.post("/api/auth/login", (request, response) => {
  const { email, password } = request.body;

  if (!email?.trim() || !password) {
    return response.status(400).json({
      success: false,
      message: "Please enter your email and password.",
    });
  }

  const cleanEmail = email.trim().toLowerCase();
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(cleanEmail);

  // Same message for wrong email or wrong password (do not reveal which).
  if (!user || !user.password_hash || !bcrypt.compareSync(password, user.password_hash)) {
    logAction(user ?? null, "LOGIN_FAILED", `Failed login for ${cleanEmail}`);
    return response.status(401).json({
      success: false,
      message: "Incorrect email or password.",
    });
  }

  if (user.is_active === 0) {
    logAction(user, "LOGIN_BLOCKED", "Deactivated account tried to log in");
    return response.status(403).json({
      success: false,
      message: "This account has been deactivated. Please contact the administrator.",
    });
  }

  const token = jwt.sign({ sub: String(user.id), role: user.role }, JWT_SECRET, {
    expiresIn: "8h",
  });

  logAction(user, "LOGIN", "Logged in");
  return response.json({ success: true, token, user: toPublicUser(user) });
});

app.get("/api/auth/me", requireAuth(), (request, response) => {
  response.json({ success: true, user: toPublicUser(request.user) });
});

// ---------- Student: drafts ----------
// "/mine" must come before "/:draftId".
app.get("/api/drafts/mine", requireAuth("student"), (request, response) => {
  const drafts = db
    .prepare(`
      SELECT p.id, p.title, p.line_1, p.line_2, p.line_3, p.line_4, p.rhyme_pattern,
             p.status, p.created_at, p.updated_at, p.activity_id,
             a.title AS activity_title, a.due_date AS activity_due_date, a.is_open AS activity_is_open
      FROM pantun_drafts p
      LEFT JOIN activities a ON a.id = p.activity_id
      WHERE p.student_id = ? AND p.status = 'draft'
      ORDER BY p.updated_at DESC, p.id DESC
    `)
    .all(request.user.id);

  response.json({ success: true, drafts });
});

app.post("/api/drafts", requireAuth("student"), (request, response) => {
  if (!isValidPantun(request.body)) {
    return response.status(400).json({
      success: false,
      message: "Please complete the title and all four pantun lines.",
    });
  }

  const { title, line1, line2, line3, line4, rhymePattern } = request.body;

  // Optional: link this pantun to an activity.
  let activityId = null;
  if (request.body.activityId !== undefined && request.body.activityId !== null && request.body.activityId !== "") {
    activityId = parseId(request.body.activityId);
    if (!activityId) {
      return response.status(400).json({ success: false, message: "Invalid activity." });
    }

    const activity = db.prepare("SELECT id, title, is_open FROM activities WHERE id = ?").get(activityId);
    if (!activity) {
      return response.status(404).json({ success: false, message: "Activity not found." });
    }
    if (!activity.is_open) {
      return response.status(400).json({ success: false, message: "This activity is closed." });
    }

    const already = db
      .prepare("SELECT id FROM pantun_drafts WHERE student_id = ? AND activity_id = ?")
      .get(request.user.id, activityId);
    if (already) {
      return response.status(409).json({
        success: false,
        message: "You already have a pantun for this activity. Edit it in My Drafts.",
      });
    }
  }

  const result = db
    .prepare(`
      INSERT INTO pantun_drafts
        (student_id, title, line_1, line_2, line_3, line_4, rhyme_pattern, activity_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      request.user.id,
      title.trim(),
      line1.trim(),
      line2.trim(),
      line3.trim(),
      line4.trim(),
      rhymePattern.trim(),
      activityId,
    );

  const draft = db
    .prepare("SELECT * FROM pantun_drafts WHERE id = ?")
    .get(result.lastInsertRowid);

  logAction(
    request.user,
    "DRAFT_CREATE",
    `Created draft "${draft.title}" (#${draft.id})${activityId ? ` for activity #${activityId}` : ""}`,
  );
  response.status(201).json({ success: true, message: "Draft saved successfully.", draft });
});

app.get("/api/drafts/:draftId", requireAuth("student"), (request, response) => {
  const draftId = parseId(request.params.draftId);

  if (!draftId) {
    return response.status(400).json({ success: false, message: "Invalid draft ID." });
  }

  const draft = db
    .prepare(`
      SELECT p.*, a.title AS activity_title, a.theme AS activity_theme,
             a.due_date AS activity_due_date, a.is_open AS activity_is_open
      FROM pantun_drafts p
      LEFT JOIN activities a ON a.id = p.activity_id
      WHERE p.id = ? AND p.student_id = ?
    `)
    .get(draftId, request.user.id);

  if (!draft) {
    return response.status(404).json({ success: false, message: "Draft not found." });
  }

  response.json({ success: true, draft });
});

app.put("/api/drafts/:draftId", requireAuth("student"), (request, response) => {
  const draftId = parseId(request.params.draftId);

  if (!draftId) {
    return response.status(400).json({ success: false, message: "Invalid draft ID." });
  }

  if (!isValidPantun(request.body)) {
    return response.status(400).json({
      success: false,
      message: "Please complete the title and all four pantun lines.",
    });
  }

  const existing = db
    .prepare("SELECT id, status FROM pantun_drafts WHERE id = ? AND student_id = ?")
    .get(draftId, request.user.id);

  if (!existing) {
    return response.status(404).json({ success: false, message: "Draft not found." });
  }

  if (existing.status !== "draft") {
    return response.status(400).json({
      success: false,
      message: "Submitted pantun can no longer be edited.",
    });
  }

  const { title, line1, line2, line3, line4, rhymePattern } = request.body;

  db.prepare(`
    UPDATE pantun_drafts
    SET title = ?, line_1 = ?, line_2 = ?, line_3 = ?, line_4 = ?,
        rhyme_pattern = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(
    title.trim(),
    line1.trim(),
    line2.trim(),
    line3.trim(),
    line4.trim(),
    rhymePattern.trim(),
    draftId,
  );

  const draft = db.prepare("SELECT * FROM pantun_drafts WHERE id = ?").get(draftId);
  logAction(request.user, "DRAFT_UPDATE", `Updated draft "${draft.title}" (#${draftId})`);
  response.json({ success: true, message: "Draft updated successfully.", draft });
});

app.delete("/api/drafts/:draftId", requireAuth("student"), (request, response) => {
  const draftId = parseId(request.params.draftId);

  if (!draftId) {
    return response.status(400).json({ success: false, message: "Invalid draft ID." });
  }

  const draft = db
    .prepare("SELECT id, title, status FROM pantun_drafts WHERE id = ? AND student_id = ?")
    .get(draftId, request.user.id);

  if (!draft) {
    return response.status(404).json({ success: false, message: "Draft not found." });
  }

  if (draft.status !== "draft") {
    return response.status(400).json({
      success: false,
      message: "Submitted pantun cannot be deleted.",
    });
  }

  db.prepare("DELETE FROM pantun_drafts WHERE id = ?").run(draftId);
  logAction(request.user, "DRAFT_DELETE", `Deleted draft "${draft.title}" (#${draftId})`);

  response.json({
    success: true,
    message: `Draft "${draft.title}" deleted successfully.`,
    deletedDraftId: draftId,
  });
});

app.patch("/api/drafts/:draftId/submit", requireAuth("student"), (request, response) => {
  const draftId = parseId(request.params.draftId);

  if (!draftId) {
    return response.status(400).json({ success: false, message: "Invalid draft ID." });
  }

  const draft = db
    .prepare(`
      SELECT p.id, p.title, p.status, p.activity_id, a.is_open AS activity_is_open
      FROM pantun_drafts p
      LEFT JOIN activities a ON a.id = p.activity_id
      WHERE p.id = ? AND p.student_id = ?
    `)
    .get(draftId, request.user.id);

  if (!draft) {
    return response.status(404).json({ success: false, message: "Draft not found." });
  }

  if (draft.status !== "draft") {
    return response.status(400).json({
      success: false,
      message: "This pantun has already been submitted.",
    });
  }

  if (draft.activity_id && draft.activity_is_open === 0) {
    return response.status(400).json({
      success: false,
      message: "This activity has been closed by the lecturer. You can no longer submit.",
    });
  }

  db.prepare(`
    UPDATE pantun_drafts
    SET status = 'submitted', submitted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(draftId);

  const updated = db.prepare("SELECT * FROM pantun_drafts WHERE id = ?").get(draftId);
  logAction(request.user, "PANTUN_SUBMIT", `Submitted "${draft.title}" (#${draftId})`);

  response.json({
    success: true,
    message: `"${draft.title}" submitted for review.`,
    draft: updated,
  });
});

// ---------- Student: submissions ----------
app.get("/api/submissions/mine", requireAuth("student"), (request, response) => {
  const submissions = db
    .prepare(`
      SELECT p.id, p.title, p.line_1, p.line_2, p.line_3, p.line_4, p.rhyme_pattern, p.status,
             p.feedback, p.score, p.submitted_at, p.reviewed_at, p.updated_at, p.activity_id,
             a.title AS activity_title, a.due_date AS activity_due_date,
             ${LATE_SQL} AS is_late
      FROM pantun_drafts p
      LEFT JOIN activities a ON a.id = p.activity_id
      WHERE p.student_id = ? AND p.status IN ('submitted', 'reviewed')
      ORDER BY COALESCE(p.submitted_at, p.updated_at) DESC, p.id DESC
    `)
    .all(request.user.id);

  response.json({ success: true, submissions });
});

// ---------- Student: activities ----------
// Open activities, plus closed ones the student already took part in.
app.get("/api/student/activities", requireAuth("student"), (request, response) => {
  const activities = db
    .prepare(`
      SELECT a.id, a.title, a.theme, a.instructions, a.due_date, a.is_open, a.created_at,
             u.full_name AS lecturer_name,
             p.id AS my_pantun_id, p.status AS my_status, p.score AS my_score,
             ${LATE_SQL} AS is_late
      FROM activities a
      JOIN users u ON u.id = a.lecturer_id
      LEFT JOIN pantun_drafts p ON p.activity_id = a.id AND p.student_id = ?
      WHERE a.is_open = 1 OR p.id IS NOT NULL
      ORDER BY a.is_open DESC, COALESCE(a.due_date, '9999-12-31') ASC, a.id DESC
    `)
    .all(request.user.id);

  response.json({ success: true, activities });
});

// ---------- Lecturer: review ----------
const lecturerSelect = `
  SELECT p.id, p.title, p.line_1, p.line_2, p.line_3, p.line_4, p.rhyme_pattern,
         p.status, p.feedback, p.score, p.submitted_at, p.reviewed_at, p.updated_at,
         p.activity_id, a.title AS activity_title, a.due_date AS activity_due_date,
         ${LATE_SQL} AS is_late,
         u.full_name AS student_name, u.email AS student_email
  FROM pantun_drafts p
  JOIN users u ON u.id = p.student_id
  LEFT JOIN activities a ON a.id = p.activity_id
`;

app.get("/api/lecturer/submissions", requireAuth("lecturer"), (request, response) => {
  const submissions = db
    .prepare(`
      ${lecturerSelect}
      WHERE p.status IN ('submitted', 'reviewed')
      ORDER BY CASE p.status WHEN 'submitted' THEN 0 ELSE 1 END,
               COALESCE(p.submitted_at, p.updated_at) DESC
    `)
    .all();

  response.json({ success: true, submissions });
});

app.patch("/api/submissions/:draftId/review", requireAuth("lecturer"), (request, response) => {
  const draftId = parseId(request.params.draftId);
  const { score, feedback } = request.body;
  const numericScore = Number(score);

  if (!draftId) {
    return response.status(400).json({ success: false, message: "Invalid submission ID." });
  }

  if (
    score === "" ||
    score === null ||
    score === undefined ||
    !Number.isInteger(numericScore) ||
    numericScore < 0 ||
    numericScore > 100
  ) {
    return response.status(400).json({
      success: false,
      message: "Score must be a whole number between 0 and 100.",
    });
  }

  if (!feedback?.trim()) {
    return response.status(400).json({
      success: false,
      message: "Please write feedback for the student.",
    });
  }

  const submission = db
    .prepare("SELECT id, title, status FROM pantun_drafts WHERE id = ?")
    .get(draftId);

  if (!submission || submission.status === "draft") {
    return response.status(404).json({ success: false, message: "Submission not found." });
  }

  db.prepare(`
    UPDATE pantun_drafts
    SET status = 'reviewed', score = ?, feedback = ?,
        reviewed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(numericScore, feedback.trim(), draftId);

  const reviewed = db.prepare(`${lecturerSelect} WHERE p.id = ?`).get(draftId);
  logAction(
    request.user,
    "PANTUN_REVIEW",
    `Reviewed "${submission.title}" (#${draftId}) by ${reviewed.student_name}, score ${numericScore}`,
  );

  response.json({
    success: true,
    message: `"${submission.title}" reviewed successfully.`,
    submission: reviewed,
  });
});

// ---------- Lecturer: activities ----------
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function readActivityBody(body) {
  const title = String(body.title ?? "").trim();
  const theme = String(body.theme ?? "").trim();
  const instructions = String(body.instructions ?? "").trim();
  const dueDate = String(body.dueDate ?? "").trim();

  if (!title || !theme) {
    return { error: "Title and theme are required." };
  }
  if (title.length > 120 || theme.length > 120) {
    return { error: "Title and theme must be 120 characters or less." };
  }
  if (dueDate && !DATE_PATTERN.test(dueDate)) {
    return { error: "Due date must be a valid date." };
  }

  return { title, theme, instructions: instructions || null, dueDate: dueDate || null };
}

function activityRow(activityId) {
  return db
    .prepare(`
      SELECT a.id, a.title, a.theme, a.instructions, a.due_date, a.is_open,
             a.created_at, a.updated_at, u.full_name AS lecturer_name,
             SUM(CASE WHEN p.status = 'draft' THEN 1 ELSE 0 END) AS in_progress,
             SUM(CASE WHEN p.status = 'submitted' THEN 1 ELSE 0 END) AS awaiting,
             SUM(CASE WHEN p.status = 'reviewed' THEN 1 ELSE 0 END) AS reviewed,
             COUNT(p.id) AS total_pantun
      FROM activities a
      JOIN users u ON u.id = a.lecturer_id
      LEFT JOIN pantun_drafts p ON p.activity_id = a.id
      WHERE a.id = ?
      GROUP BY a.id
    `)
    .get(activityId);
}

app.get("/api/lecturer/activities", requireAuth("lecturer"), (request, response) => {
  const activities = db
    .prepare(`
      SELECT a.id, a.title, a.theme, a.instructions, a.due_date, a.is_open,
             a.created_at, a.updated_at, u.full_name AS lecturer_name,
             SUM(CASE WHEN p.status = 'draft' THEN 1 ELSE 0 END) AS in_progress,
             SUM(CASE WHEN p.status = 'submitted' THEN 1 ELSE 0 END) AS awaiting,
             SUM(CASE WHEN p.status = 'reviewed' THEN 1 ELSE 0 END) AS reviewed,
             COUNT(p.id) AS total_pantun
      FROM activities a
      JOIN users u ON u.id = a.lecturer_id
      LEFT JOIN pantun_drafts p ON p.activity_id = a.id
      GROUP BY a.id
      ORDER BY a.is_open DESC, COALESCE(a.due_date, '9999-12-31') ASC, a.id DESC
    `)
    .all();

  const totalStudents = db
    .prepare("SELECT COUNT(*) AS total FROM users WHERE role = 'student' AND is_active = 1")
    .get().total;

  response.json({ success: true, activities, totalStudents });
});

app.post("/api/lecturer/activities", requireAuth("lecturer"), (request, response) => {
  const data = readActivityBody(request.body);
  if (data.error) {
    return response.status(400).json({ success: false, message: data.error });
  }

  const result = db
    .prepare(`
      INSERT INTO activities (lecturer_id, title, theme, instructions, due_date)
      VALUES (?, ?, ?, ?, ?)
    `)
    .run(request.user.id, data.title, data.theme, data.instructions, data.dueDate);

  logAction(request.user, "ACTIVITY_CREATE", `Created activity "${data.title}" (#${result.lastInsertRowid})`);

  response.status(201).json({
    success: true,
    message: `Activity "${data.title}" created.`,
    activity: activityRow(result.lastInsertRowid),
  });
});

app.put("/api/lecturer/activities/:activityId", requireAuth("lecturer"), (request, response) => {
  const activityId = parseId(request.params.activityId);
  if (!activityId) {
    return response.status(400).json({ success: false, message: "Invalid activity ID." });
  }

  if (!db.prepare("SELECT id FROM activities WHERE id = ?").get(activityId)) {
    return response.status(404).json({ success: false, message: "Activity not found." });
  }

  const data = readActivityBody(request.body);
  if (data.error) {
    return response.status(400).json({ success: false, message: data.error });
  }

  db.prepare(`
    UPDATE activities
    SET title = ?, theme = ?, instructions = ?, due_date = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(data.title, data.theme, data.instructions, data.dueDate, activityId);

  logAction(request.user, "ACTIVITY_UPDATE", `Updated activity "${data.title}" (#${activityId})`);

  response.json({ success: true, message: "Activity updated.", activity: activityRow(activityId) });
});

// Open / close. Closed activities stop accepting new pantun and submissions.
app.patch("/api/lecturer/activities/:activityId/status", requireAuth("lecturer"), (request, response) => {
  const activityId = parseId(request.params.activityId);
  if (!activityId) {
    return response.status(400).json({ success: false, message: "Invalid activity ID." });
  }

  const activity = db.prepare("SELECT id, title, is_open FROM activities WHERE id = ?").get(activityId);
  if (!activity) {
    return response.status(404).json({ success: false, message: "Activity not found." });
  }

  const nextOpen = activity.is_open ? 0 : 1;
  db.prepare("UPDATE activities SET is_open = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(
    nextOpen,
    activityId,
  );

  logAction(
    request.user,
    nextOpen ? "ACTIVITY_OPEN" : "ACTIVITY_CLOSE",
    `${nextOpen ? "Reopened" : "Closed"} activity "${activity.title}" (#${activityId})`,
  );

  response.json({
    success: true,
    message: nextOpen ? "Activity reopened." : "Activity closed.",
    activity: activityRow(activityId),
  });
});

// Delete only if no student has written for it yet.
app.delete("/api/lecturer/activities/:activityId", requireAuth("lecturer"), (request, response) => {
  const activityId = parseId(request.params.activityId);
  if (!activityId) {
    return response.status(400).json({ success: false, message: "Invalid activity ID." });
  }

  const activity = activityRow(activityId);
  if (!activity) {
    return response.status(404).json({ success: false, message: "Activity not found." });
  }

  if (activity.total_pantun > 0) {
    return response.status(400).json({
      success: false,
      message: "Students have already written for this activity. Close it instead.",
    });
  }

  db.prepare("DELETE FROM activities WHERE id = ?").run(activityId);
  logAction(request.user, "ACTIVITY_DELETE", `Deleted activity "${activity.title}" (#${activityId})`);

  response.json({ success: true, message: `Activity "${activity.title}" deleted.` });
});

// ---------- Lecturer: students ----------
app.get("/api/lecturer/students", requireAuth("lecturer"), (request, response) => {
  const students = db
    .prepare(`
      SELECT u.id, u.full_name, u.email, u.is_active,
             SUM(CASE WHEN p.status = 'draft' THEN 1 ELSE 0 END) AS drafts,
             SUM(CASE WHEN p.status = 'submitted' THEN 1 ELSE 0 END) AS awaiting,
             SUM(CASE WHEN p.status = 'reviewed' THEN 1 ELSE 0 END) AS reviewed,
             ROUND(AVG(CASE WHEN p.status = 'reviewed' THEN p.score END), 1) AS average_score,
             MAX(p.updated_at) AS last_activity
      FROM users u
      LEFT JOIN pantun_drafts p ON p.student_id = u.id
      WHERE u.role = 'student'
      GROUP BY u.id
      ORDER BY u.full_name
    `)
    .all()
    .map((row) => ({
      ...row,
      drafts: row.drafts ?? 0,
      awaiting: row.awaiting ?? 0,
      reviewed: row.reviewed ?? 0,
    }));

  response.json({ success: true, students });
});

// Only submitted/reviewed pantun. Drafts stay private to the student.
app.get("/api/lecturer/students/:studentId/pantun", requireAuth("lecturer"), (request, response) => {
  const studentId = parseId(request.params.studentId);

  if (!studentId) {
    return response.status(400).json({ success: false, message: "Invalid student ID." });
  }

  const student = db
    .prepare("SELECT id, full_name, email FROM users WHERE id = ? AND role = 'student'")
    .get(studentId);

  if (!student) {
    return response.status(404).json({ success: false, message: "Student not found." });
  }

  const pantun = db
    .prepare(`
      SELECT p.id, p.title, p.line_1, p.line_2, p.line_3, p.line_4, p.rhyme_pattern, p.status,
             p.score, p.feedback, p.submitted_at, p.reviewed_at,
             a.title AS activity_title, ${LATE_SQL} AS is_late
      FROM pantun_drafts p
      LEFT JOIN activities a ON a.id = p.activity_id
      WHERE p.student_id = ? AND p.status IN ('submitted', 'reviewed')
      ORDER BY COALESCE(p.submitted_at, p.updated_at) DESC
    `)
    .all(studentId);

  response.json({ success: true, student, pantun });
});

// ---------- Dashboards ----------
app.get("/api/student/stats", requireAuth("student"), (request, response) => {
  const studentId = request.user.id;

  const counts = db
    .prepare(`
      SELECT
        SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS drafts,
        SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END) AS awaiting,
        SUM(CASE WHEN status = 'reviewed' THEN 1 ELSE 0 END) AS reviewed,
        ROUND(AVG(CASE WHEN status = 'reviewed' THEN score END), 1) AS averageScore
      FROM pantun_drafts
      WHERE student_id = ?
    `)
    .get(studentId);

  const recent = db
    .prepare(`
      SELECT id, title, status, score, updated_at
      FROM pantun_drafts
      WHERE student_id = ?
      ORDER BY updated_at DESC, id DESC
      LIMIT 5
    `)
    .all(studentId);

  const latestFeedback = db
    .prepare(`
      SELECT id, title, score, feedback, reviewed_at
      FROM pantun_drafts
      WHERE student_id = ? AND status = 'reviewed'
      ORDER BY reviewed_at DESC
      LIMIT 1
    `)
    .get(studentId);

  response.json({
    success: true,
    stats: {
      drafts: counts.drafts ?? 0,
      awaiting: counts.awaiting ?? 0,
      reviewed: counts.reviewed ?? 0,
      averageScore: counts.averageScore,
    },
    recent,
    latestFeedback: latestFeedback ?? null,
  });
});

app.get("/api/lecturer/stats", requireAuth("lecturer"), (request, response) => {
  const counts = db
    .prepare(`
      SELECT
        SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END) AS awaiting,
        SUM(CASE WHEN status = 'reviewed' THEN 1 ELSE 0 END) AS reviewed,
        ROUND(AVG(CASE WHEN status = 'reviewed' THEN score END), 1) AS averageScore
      FROM pantun_drafts
    `)
    .get();

  const students = db
    .prepare("SELECT COUNT(*) AS total FROM users WHERE role = 'student'")
    .get();

  const awaitingList = db
    .prepare(`
      SELECT p.id, p.title, p.rhyme_pattern, p.submitted_at, p.updated_at,
             u.full_name AS student_name
      FROM pantun_drafts p
      JOIN users u ON u.id = p.student_id
      WHERE p.status = 'submitted'
      ORDER BY COALESCE(p.submitted_at, p.updated_at) ASC
      LIMIT 5
    `)
    .all();

  response.json({
    success: true,
    stats: {
      awaiting: counts.awaiting ?? 0,
      reviewed: counts.reviewed ?? 0,
      students: students.total,
      averageScore: counts.averageScore,
    },
    awaitingList,
  });
});

// ---------- Admin: user management ----------
const ROLES = ["student", "lecturer", "admin"];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 6;

function adminUserRow(userId) {
  return db
    .prepare(`
      SELECT u.id, u.full_name, u.email, u.role, u.is_active,
             (SELECT COUNT(*) FROM pantun_drafts p WHERE p.student_id = u.id) AS pantun_count,
             (SELECT COUNT(*) FROM activities a WHERE a.lecturer_id = u.id) AS activity_count
      FROM users u
      WHERE u.id = ?
    `)
    .get(userId);
}

function readUserId(request, response) {
  const userId = parseId(request.params.userId);
  if (!userId) {
    response.status(400).json({ success: false, message: "Invalid user ID." });
    return null;
  }
  return userId;
}

app.get("/api/admin/stats", requireAuth("admin"), (request, response) => {
  const users = db
    .prepare(`
      SELECT
        SUM(CASE WHEN role = 'student' THEN 1 ELSE 0 END) AS students,
        SUM(CASE WHEN role = 'lecturer' THEN 1 ELSE 0 END) AS lecturers,
        SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END) AS admins,
        SUM(CASE WHEN is_active = 0 THEN 1 ELSE 0 END) AS inactive
      FROM users
    `)
    .get();

  const pantun = db
    .prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END) AS awaiting,
        SUM(CASE WHEN status = 'reviewed' THEN 1 ELSE 0 END) AS reviewed
      FROM pantun_drafts
    `)
    .get();

  response.json({
    success: true,
    stats: {
      students: users.students ?? 0,
      lecturers: users.lecturers ?? 0,
      admins: users.admins ?? 0,
      inactive: users.inactive ?? 0,
      pantun: pantun.total ?? 0,
      awaiting: pantun.awaiting ?? 0,
      reviewed: pantun.reviewed ?? 0,
    },
  });
});

app.get("/api/admin/users", requireAuth("admin"), (request, response) => {
  const users = db
    .prepare(`
      SELECT u.id, u.full_name, u.email, u.role, u.is_active,
             (SELECT COUNT(*) FROM pantun_drafts p WHERE p.student_id = u.id) AS pantun_count,
             (SELECT COUNT(*) FROM activities a WHERE a.lecturer_id = u.id) AS activity_count
      FROM users u
      ORDER BY u.role, u.full_name
    `)
    .all();

  response.json({ success: true, users });
});

app.post("/api/admin/users", requireAuth("admin"), (request, response) => {
  const fullName = String(request.body.fullName ?? "").trim();
  const email = String(request.body.email ?? "").trim().toLowerCase();
  const role = String(request.body.role ?? "");
  const password = String(request.body.password ?? "");

  if (!fullName || !email || !password) {
    return response.status(400).json({ success: false, message: "Name, email and password are required." });
  }
  if (!EMAIL_PATTERN.test(email)) {
    return response.status(400).json({ success: false, message: "Please enter a valid email." });
  }
  if (!ROLES.includes(role)) {
    return response.status(400).json({ success: false, message: "Invalid role." });
  }
  if (password.length < MIN_PASSWORD) {
    return response.status(400).json({
      success: false,
      message: `Password must be at least ${MIN_PASSWORD} characters.`,
    });
  }
  if (db.prepare("SELECT id FROM users WHERE email = ?").get(email)) {
    return response.status(409).json({ success: false, message: "This email is already registered." });
  }

  const result = db
    .prepare("INSERT INTO users (full_name, email, role, password_hash, is_active) VALUES (?, ?, ?, ?, 1)")
    .run(fullName, email, role, bcrypt.hashSync(password, 10));

  logAction(request.user, "USER_CREATE", `Created ${role} account ${fullName} (${email})`);

  response.status(201).json({
    success: true,
    message: `Account for ${fullName} created.`,
    user: adminUserRow(result.lastInsertRowid),
  });
});

// Edit name, email, role. Password is optional (blank = keep current).
app.put("/api/admin/users/:userId", requireAuth("admin"), (request, response) => {
  const userId = readUserId(request, response);
  if (userId === null) return;

  const before = adminUserRow(userId);
  if (!before) {
    return response.status(404).json({ success: false, message: "User not found." });
  }

  const fullName = String(request.body.fullName ?? "").trim();
  const email = String(request.body.email ?? "").trim().toLowerCase();
  const role = String(request.body.role ?? "");
  const password = String(request.body.password ?? "");

  if (!fullName || !email) {
    return response.status(400).json({ success: false, message: "Name and email are required." });
  }
  if (!EMAIL_PATTERN.test(email)) {
    return response.status(400).json({ success: false, message: "Please enter a valid email." });
  }
  if (!ROLES.includes(role)) {
    return response.status(400).json({ success: false, message: "Invalid role." });
  }
  if (userId === request.user.id && role !== "admin") {
    return response.status(400).json({ success: false, message: "You cannot remove your own admin role." });
  }
  if (db.prepare("SELECT id FROM users WHERE email = ? AND id != ?").get(email, userId)) {
    return response.status(409).json({ success: false, message: "Email is used by another user." });
  }
  if (password && password.length < MIN_PASSWORD) {
    return response.status(400).json({
      success: false,
      message: `Password must be at least ${MIN_PASSWORD} characters.`,
    });
  }

  db.prepare("UPDATE users SET full_name = ?, email = ?, role = ? WHERE id = ?").run(
    fullName,
    email,
    role,
    userId,
  );

  if (password) {
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(
      bcrypt.hashSync(password, 10),
      userId,
    );
  }

  const changes = [];
  if (before.full_name !== fullName) changes.push(`name "${before.full_name}" → "${fullName}"`);
  if (before.email !== email) changes.push(`email ${before.email} → ${email}`);
  if (before.role !== role) changes.push(`role ${before.role} → ${role}`);
  if (password) changes.push("password reset");

  logAction(
    request.user,
    "USER_UPDATE",
    `Updated ${fullName} (#${userId})${changes.length ? ": " + changes.join(", ") : ""}`,
  );

  response.json({ success: true, message: "User updated.", user: adminUserRow(userId) });
});

// Reset password only.
app.patch("/api/admin/users/:userId/password", requireAuth("admin"), (request, response) => {
  const userId = readUserId(request, response);
  if (userId === null) return;

  const password = String(request.body.password ?? "");
  if (password.length < MIN_PASSWORD) {
    return response.status(400).json({
      success: false,
      message: `Password must be at least ${MIN_PASSWORD} characters.`,
    });
  }

  const target = adminUserRow(userId);
  if (!target) {
    return response.status(404).json({ success: false, message: "User not found." });
  }

  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(bcrypt.hashSync(password, 10), userId);
  logAction(request.user, "USER_PASSWORD_RESET", `Reset password for ${target.full_name} (#${userId})`);

  response.json({ success: true, message: "Password has been reset." });
});

// Activate / deactivate. Send { isActive: true/false }, or no body to toggle.
app.patch("/api/admin/users/:userId/status", requireAuth("admin"), (request, response) => {
  const userId = readUserId(request, response);
  if (userId === null) return;

  const existing = adminUserRow(userId);
  if (!existing) {
    return response.status(404).json({ success: false, message: "User not found." });
  }

  const requested = request.body?.isActive;
  const nextActive = typeof requested === "boolean" ? (requested ? 1 : 0) : existing.is_active ? 0 : 1;

  if (userId === request.user.id && nextActive === 0) {
    return response.status(400).json({ success: false, message: "You cannot deactivate your own account." });
  }

  db.prepare("UPDATE users SET is_active = ? WHERE id = ?").run(nextActive, userId);
  logAction(
    request.user,
    nextActive ? "USER_ACTIVATE" : "USER_DEACTIVATE",
    `${nextActive ? "Activated" : "Deactivated"} ${existing.full_name} (#${userId})`,
  );

  response.json({
    success: true,
    message: nextActive ? "Account activated." : "Account deactivated.",
    user: adminUserRow(userId),
  });
});

// Delete only users with no pantun or activities (otherwise deactivate).
app.delete("/api/admin/users/:userId", requireAuth("admin"), (request, response) => {
  const userId = readUserId(request, response);
  if (userId === null) return;

  const existing = adminUserRow(userId);
  if (!existing) {
    return response.status(404).json({ success: false, message: "User not found." });
  }
  if (userId === request.user.id) {
    return response.status(400).json({ success: false, message: "You cannot delete your own account." });
  }
  if (existing.pantun_count > 0 || existing.activity_count > 0) {
    return response.status(400).json({
      success: false,
      message: "This user has pantun or activity records. Deactivate the account instead.",
    });
  }

  db.prepare("DELETE FROM users WHERE id = ?").run(userId);
  logAction(request.user, "USER_DELETE", `Deleted ${existing.role} ${existing.full_name} (${existing.email})`);

  response.json({ success: true, message: `${existing.full_name} deleted.` });
});

// ---------- Admin: audit logs ----------
app.get("/api/admin/audit-logs", requireAuth("admin"), (request, response) => {
  const action = String(request.query.action ?? "").trim();
  const search = String(request.query.search ?? "").trim();
  const limit = Math.min(Math.max(Number(request.query.limit) || 200, 1), 1000);

  const conditions = [];
  const params = [];

  if (action) {
    conditions.push("action = ?");
    params.push(action);
  }
  if (search) {
    conditions.push("(user_name LIKE ? OR details LIKE ?)");
    params.push(`%${search}%`, `%${search}%`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const logs = db
    .prepare(`
      SELECT id, user_id, user_name, user_role, action, details, created_at
      FROM audit_logs
      ${where}
      ORDER BY id DESC
      LIMIT ?
    `)
    .all(...params, limit);

  const actions = db
    .prepare("SELECT DISTINCT action FROM audit_logs ORDER BY action")
    .all()
    .map((row) => row.action);

  response.json({ success: true, logs, actions });
});
// ---------- Admin: database backups ----------
// Backup files hold all user data. backend/backups/ MUST be in .gitignore.
const backupFolder = path.join(__dirname, "backups");
fs.mkdirSync(backupFolder, { recursive: true });

// Only accept our own file names (blocks paths like "../../.env").
const BACKUP_NAME = /^pantunlingo-\d{8}-\d{6}\.db$/;

function backupStamp() {
  // Malaysia time (UTC+8), e.g. 20261129-143005
  const iso = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  return iso.slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
}

function readBackupName(request, response) {
  const name = String(request.params.name ?? "");
  if (!BACKUP_NAME.test(name)) {
    response.status(400).json({ success: false, message: "Invalid backup name." });
    return null;
  }
  const filePath = path.join(backupFolder, name);
  if (!fs.existsSync(filePath)) {
    response.status(404).json({ success: false, message: "Backup not found." });
    return null;
  }
  return { name, filePath };
}

function listBackups() {
  return fs
    .readdirSync(backupFolder)
    .filter((name) => BACKUP_NAME.test(name))
    .map((name) => {
      const stat = fs.statSync(path.join(backupFolder, name));
      return { name, size: stat.size, created_at: stat.mtime.toISOString() };
    })
    .sort((a, b) => b.name.localeCompare(a.name));
}

app.get("/api/admin/backups", requireAuth("admin"), (request, response) => {
  response.json({ success: true, backups: listBackups() });
});

app.post("/api/admin/backups", requireAuth("admin"), async (request, response) => {
  const name = `pantunlingo-${backupStamp()}.db`;
  const filePath = path.join(backupFolder, name);

  if (fs.existsSync(filePath)) {
    return response.status(409).json({ success: false, message: "Please wait a second and try again." });
  }

  try {
    // Safe online copy, works while the app is running.
    await db.backup(filePath);
    const size = fs.statSync(filePath).size;
    logAction(request.user, "BACKUP_CREATE", `Created backup ${name} (${size} bytes)`);
    response.status(201).json({ success: true, message: `Backup ${name} created.`, backups: listBackups() });
  } catch (error) {
    console.error("Backup failed:", error.message);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    response.status(500).json({ success: false, message: "Backup failed. Check the backend console." });
  }
});

app.get("/api/admin/backups/:name/download", requireAuth("admin"), (request, response) => {
  const backup = readBackupName(request, response);
  if (!backup) return;

  logAction(request.user, "BACKUP_DOWNLOAD", `Downloaded backup ${backup.name}`);
  response.download(backup.filePath, backup.name);
});

app.delete("/api/admin/backups/:name", requireAuth("admin"), (request, response) => {
  const backup = readBackupName(request, response);
  if (!backup) return;

  fs.unlinkSync(backup.filePath);
  logAction(request.user, "BACKUP_DELETE", `Deleted backup ${backup.name}`);
  response.json({ success: true, message: `Backup ${backup.name} deleted.`, backups: listBackups() });
});
app.listen(PORT, () => {
  console.log(`PantunLingo backend running at http://localhost:${PORT}`);
  console.log(`Database file: ${databasePath}`);
});