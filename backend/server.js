const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const express = require("express");
const multer = require("multer");
const sqlite3 = require("sqlite3").verbose();

const app = express();
const port = process.env.PORT || 3000;
const rootDir = path.resolve(__dirname, "..");
const dataDir = path.join(__dirname, "data");
const uploadDir = path.join(__dirname, "uploads");
const dbPath = path.join(dataDir, "library.db");
const sessions = new Map();

fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(uploadDir, { recursive: true });

const db = new sqlite3.Database(dbPath);

const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (_request, file, callback) => {
      const extension = path.extname(file.originalname).toLowerCase() || ".pdf";
      callback(null, `${crypto.randomUUID()}${extension}`);
    }
  }),
  limits: {
    fileSize: 50 * 1024 * 1024
  },
  fileFilter: (_request, file, callback) => {
    if (file.mimetype !== "application/pdf") {
      callback(new Error("Envie apenas arquivos PDF."));
      return;
    }
    callback(null, true);
  }
});

app.use(express.json());
app.use(express.static(rootDir));
app.use("/files", express.static(uploadDir));

function hashPassword(password) {
  return crypto.createHash("sha256").update(String(password)).digest("hex");
}

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(error) {
      if (error) {
        reject(error);
        return;
      }
      resolve({ id: this.lastID, changes: this.changes });
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (error, rows) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(rows);
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (error, row) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(row);
    });
  });
}

function makeSlug(value) {
  const base = String(value || "item")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return `${base || "item"}-${crypto.randomBytes(3).toString("hex")}`;
}

function asyncRoute(handler) {
  return (request, response, next) => {
    Promise.resolve(handler(request, response, next)).catch(next);
  };
}

function serializePerson(person) {
  return {
    id: person.id,
    name: person.name,
    username: person.username || "",
    role: person.role,
    group: person.group_name || ""
  };
}

function isAdminRole(role) {
  return role === "admin" || role === "coordinator";
}

async function getCurrentUser(request) {
  const header = request.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const userId = sessions.get(token);
  if (!userId) {
    return null;
  }
  const user = await get("SELECT * FROM people WHERE id = ?", [userId]);
  return user ? serializePerson(user) : null;
}

function requireAuth(handler) {
  return asyncRoute(async (request, response, next) => {
    const user = await getCurrentUser(request);
    if (!user) {
      response.status(401).json({ error: "Acesso negado. Entre com usuario e senha." });
      return;
    }
    request.user = user;
    return handler(request, response, next);
  });
}

function requireAdmin(handler) {
  return requireAuth(async (request, response, next) => {
    if (!isAdminRole(request.user.role)) {
      response.status(403).json({ error: "Apenas administradores e coordenadores podem acessar esta area." });
      return;
    }
    return handler(request, response, next);
  });
}

const requireAdminAccess = requireAdmin(async (_request, _response, next) => {
  next();
});

async function initDatabase() {
  await run(`
    CREATE TABLE IF NOT EXISTS people (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      username TEXT UNIQUE,
      password_hash TEXT,
      role TEXT NOT NULL CHECK (role IN ('student', 'teacher', 'coordinator', 'admin')),
      group_name TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS books (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      subject TEXT NOT NULL,
      level TEXT NOT NULL,
      minutes INTEGER NOT NULL DEFAULT 20,
      color TEXT NOT NULL DEFAULT '#1c6b5a',
      mark TEXT NOT NULL DEFAULT 'L',
      description TEXT NOT NULL DEFAULT '',
      pdf_name TEXT DEFAULT '',
      pdf_path TEXT DEFAULT '',
      question TEXT NOT NULL DEFAULT 'Qual foi a ideia principal do material?',
      answer TEXT NOT NULL DEFAULT 'Resposta pessoal',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS progress (
      student_id TEXT NOT NULL,
      book_id TEXT NOT NULL,
      progress INTEGER NOT NULL DEFAULT 0,
      correct INTEGER,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (student_id, book_id),
      FOREIGN KEY (student_id) REFERENCES people(id) ON DELETE CASCADE,
      FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
    )
  `);

  await ensurePeopleAuthColumns();

  const count = await get("SELECT COUNT(*) AS total FROM people");
  if (count.total === 0) {
    await seedDefaultData();
  }
}

async function ensurePeopleAuthColumns() {
  const columns = await all("PRAGMA table_info(people)");
  const names = columns.map((column) => column.name);

  if (!names.includes("username")) {
    await run("ALTER TABLE people ADD COLUMN username TEXT");
  }
  if (!names.includes("password_hash")) {
    await run("ALTER TABLE people ADD COLUMN password_hash TEXT");
  }

  const people = await all("SELECT * FROM people");
  for (const person of people) {
    if (!person.username || !person.password_hash) {
      const username = person.id === "prof-lucia"
        ? "prof.lucia"
        : person.id === "coord-paulo"
          ? "coord.paulo"
          : person.id;
      const defaultPassword = person.role === "teacher"
        ? "prof123"
        : person.role === "coordinator"
          ? "coord123"
          : person.role === "admin"
            ? "admin123"
            : "aluno123";
      await run(
        "UPDATE people SET username = COALESCE(username, ?), password_hash = COALESCE(password_hash, ?) WHERE id = ?",
        [username, hashPassword(defaultPassword), person.id]
      );
    }
  }

  const admin = await get("SELECT id FROM people WHERE role = 'admin' LIMIT 1");
  if (!admin) {
    await run(
      "INSERT INTO people (id, name, username, password_hash, role, group_name) VALUES (?, ?, ?, ?, ?, ?)",
      ["admin", "Administrador", "admin", hashPassword("admin123"), "admin", "Administracao"]
    );
  }
}

async function seedDefaultData() {
  const people = [
    ["ana", "Ana Clara", "ana", "aluno123", "student", "6 ano A"],
    ["bruno", "Bruno Silva", "bruno", "aluno123", "student", "6 ano A"],
    ["carla", "Carla Mendes", "carla", "aluno123", "student", "8 ano B"],
    ["diego", "Diego Santos", "diego", "aluno123", "student", "7 ano A"],
    ["prof-lucia", "Lucia Ramos", "prof.lucia", "prof123", "teacher", "Portugues"],
    ["coord-paulo", "Paulo Nunes", "coord.paulo", "coord123", "coordinator", "Fundamental II"],
    ["admin", "Administrador", "admin", "admin123", "admin", "Administracao"]
  ];

  for (const person of people) {
    await run(
      "INSERT INTO people (id, name, username, password_hash, role, group_name) VALUES (?, ?, ?, ?, ?, ?)",
      [person[0], person[1], person[2], hashPassword(person[3]), person[4], person[5]]
    );
  }

  const books = [
    [
      "agua",
      "A Viagem da Agua",
      "Ciencias",
      "6 ano",
      18,
      "#1c6b5a",
      "A",
      "Material sobre ciclo da agua, evaporacao, condensacao e preservacao dos rios.",
      "Qual etapa transforma agua liquida em vapor?",
      "Evaporacao"
    ],
    [
      "mapas",
      "Mapas e Caminhos",
      "Geografia",
      "7 ano",
      22,
      "#2b6cb0",
      "M",
      "Leitura guiada sobre pontos cardeais, escalas e interpretacao de mapas simples.",
      "Para que serve a escala em um mapa?",
      "Mostrar a proporcao entre mapa e realidade"
    ]
  ];

  for (const book of books) {
    await run(
      `INSERT INTO books
        (id, title, subject, level, minutes, color, mark, description, question, answer)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      book
    );
  }

  await run("INSERT INTO progress (student_id, book_id, progress, correct) VALUES (?, ?, ?, ?)", ["ana", "agua", 75, 1]);
  await run("INSERT INTO progress (student_id, book_id, progress, correct) VALUES (?, ?, ?, ?)", ["ana", "mapas", 40, 0]);
  await run("INSERT INTO progress (student_id, book_id, progress, correct) VALUES (?, ?, ?, ?)", ["bruno", "agua", 30, 0]);
}

function serializeBook(book) {
  return {
    id: book.id,
    title: book.title,
    subject: book.subject,
    level: book.level,
    minutes: book.minutes,
    color: book.color,
    mark: book.mark,
    description: book.description,
    pdfName: book.pdf_name || "",
    pdfUrl: book.pdf_path ? `/files/${book.pdf_path}` : "",
    question: book.question,
    answer: book.answer,
    options: [book.answer, "Preciso revisar o material", "Ainda nao identifiquei"]
  };
}

async function buildBootstrap(user) {
  const peopleRows = user.role === "student"
    ? await all("SELECT * FROM people WHERE id = ?", [user.id])
    : await all("SELECT * FROM people ORDER BY role, name");
  const bookRows = await all("SELECT * FROM books ORDER BY created_at DESC");
  const progressRows = user.role === "student"
    ? await all("SELECT * FROM progress WHERE student_id = ?", [user.id])
    : await all("SELECT * FROM progress");
  const progress = {};

  for (const row of progressRows) {
    if (!progress[row.student_id]) {
      progress[row.student_id] = {};
    }
    progress[row.student_id][row.book_id] = {
      progress: row.progress,
      correct: row.correct === null ? null : Boolean(row.correct)
    };
  }

  return {
    currentUser: user,
    people: peopleRows.map(serializePerson),
    books: bookRows.map(serializeBook),
    progress
  };
}

app.post("/api/login", asyncRoute(async (request, response) => {
  const { username, password } = request.body;
  const userRow = await get("SELECT * FROM people WHERE username = ?", [String(username || "").trim()]);
  if (!userRow || userRow.password_hash !== hashPassword(password || "")) {
    response.status(401).json({ error: "Usuario ou senha invalidos." });
    return;
  }

  const token = crypto.randomUUID();
  const user = serializePerson(userRow);
  sessions.set(token, user.id);
  response.json({ token, user, data: await buildBootstrap(user) });
}));

app.post("/api/logout", requireAuth(async (request, response) => {
  const header = request.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  sessions.delete(token);
  response.status(204).end();
}));

app.get("/api/bootstrap", requireAuth(async (request, response) => {
  response.json(await buildBootstrap(request.user));
}));

app.post("/api/people", requireAdmin(async (request, response) => {
  const { name, username, password, role, group } = request.body;
  if (!name || !username || !password || !role) {
    response.status(400).json({ error: "Nome, usuario, senha e perfil sao obrigatorios." });
    return;
  }

  const id = makeSlug(name);
  await run(
    "INSERT INTO people (id, name, username, password_hash, role, group_name) VALUES (?, ?, ?, ?, ?, ?)",
    [id, name.trim(), username.trim(), hashPassword(password), role, (group || "").trim()]
  );
  response.status(201).json({ id, name, username, role, group: group || "" });
}));

app.delete("/api/people/:id", requireAdmin(async (request, response) => {
  await run("DELETE FROM progress WHERE student_id = ?", [request.params.id]);
  await run("DELETE FROM people WHERE id = ?", [request.params.id]);
  response.status(204).end();
}));

app.post("/api/books", requireAdminAccess, upload.single("pdf"), asyncRoute(async (request, response) => {
  const { title, subject, level, question, answer } = request.body;
  if (!title || !subject || !level) {
    response.status(400).json({ error: "Titulo, disciplina e ano/turma sao obrigatorios." });
    return;
  }

  const id = makeSlug(title);
  const correctAnswer = (answer || "Resposta pessoal").trim();
  const fileName = request.file?.filename || "";
  const originalName = request.file?.originalname || "";
  const colors = ["#1c6b5a", "#2b6cb0", "#d94d3a", "#6a7f2b", "#7a4f9a", "#9b5a2e"];
  const count = await get("SELECT COUNT(*) AS total FROM books");
  const color = colors[count.total % colors.length];

  await run(
    `INSERT INTO books
      (id, title, subject, level, minutes, color, mark, description, pdf_name, pdf_path, question, answer)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      title.trim(),
      subject.trim(),
      level.trim(),
      20,
      color,
      title.trim().charAt(0).toUpperCase() || "L",
      originalName ? `Livro em PDF: ${originalName}` : "Livro cadastrado para estudo.",
      originalName,
      fileName,
      (question || "Qual foi a ideia principal do material?").trim(),
      correctAnswer
    ]
  );

  response.status(201).json(await buildBootstrap(request.user));
}));

app.delete("/api/books/:id", requireAdmin(async (request, response) => {
  const book = await get("SELECT pdf_path FROM books WHERE id = ?", [request.params.id]);
  await run("DELETE FROM progress WHERE book_id = ?", [request.params.id]);
  await run("DELETE FROM books WHERE id = ?", [request.params.id]);

  if (book?.pdf_path) {
    fs.rm(path.join(uploadDir, book.pdf_path), { force: true }, () => {});
  }

  response.status(204).end();
}));

app.put("/api/progress", requireAuth(async (request, response) => {
  const { studentId, bookId, progress, correct } = request.body;
  if (!studentId || !bookId) {
    response.status(400).json({ error: "Aluno e livro sao obrigatorios." });
    return;
  }
  if (request.user.role === "student" && request.user.id !== studentId) {
    response.status(403).json({ error: "Aluno so pode registrar o proprio progresso." });
    return;
  }

  const normalizedProgress = Number.isFinite(Number(progress)) ? Number(progress) : 0;
  const normalizedCorrect = correct === null || correct === undefined ? null : correct ? 1 : 0;

  await run(
    `INSERT INTO progress (student_id, book_id, progress, correct, updated_at)
     VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(student_id, book_id) DO UPDATE SET
       progress = excluded.progress,
       correct = COALESCE(excluded.correct, progress.correct),
       updated_at = CURRENT_TIMESTAMP`,
    [studentId, bookId, normalizedProgress, normalizedCorrect]
  );

  response.json({ ok: true });
}));

app.post("/api/reset-demo-progress", requireAdmin(async (request, response) => {
  await run("DELETE FROM progress");
  await run("INSERT INTO progress (student_id, book_id, progress, correct) VALUES (?, ?, ?, ?)", ["ana", "agua", 75, 1]);
  await run("INSERT INTO progress (student_id, book_id, progress, correct) VALUES (?, ?, ?, ?)", ["ana", "mapas", 40, 0]);
  await run("INSERT INTO progress (student_id, book_id, progress, correct) VALUES (?, ?, ?, ?)", ["bruno", "agua", 30, 0]);
  response.json(await buildBootstrap(request.user));
}));

app.post("/api/reset-all", requireAdmin(async (request, response) => {
  const uploadedFiles = await all("SELECT pdf_path FROM books WHERE pdf_path != ''");
  await run("DELETE FROM progress");
  await run("DELETE FROM books");
  await run("DELETE FROM people");

  for (const file of uploadedFiles) {
    fs.rm(path.join(uploadDir, file.pdf_path), { force: true }, () => {});
  }

  sessions.clear();
  await seedDefaultData();
  response.json(await buildBootstrap(request.user));
}));

app.use((error, _request, response, _next) => {
  response.status(400).json({ error: error.message || "Erro no servidor." });
});

initDatabase().then(() => {
  app.listen(port, () => {
    console.log(`Biblioteca rodando em http://localhost:${port}`);
  });
});
