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

async function initDatabase() {
  await run(`
    CREATE TABLE IF NOT EXISTS people (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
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

  const count = await get("SELECT COUNT(*) AS total FROM people");
  if (count.total > 0) {
    return;
  }

  await seedDefaultData();
}

async function seedDefaultData() {
  const people = [
    ["ana", "Ana Clara", "student", "6º ano A"],
    ["bruno", "Bruno Silva", "student", "6º ano A"],
    ["carla", "Carla Mendes", "student", "8º ano B"],
    ["diego", "Diego Santos", "student", "7º ano A"],
    ["prof-lucia", "Lúcia Ramos", "teacher", "Português"],
    ["coord-paulo", "Paulo Nunes", "coordinator", "Fundamental II"]
  ];

  for (const person of people) {
    await run("INSERT INTO people (id, name, role, group_name) VALUES (?, ?, ?, ?)", person);
  }

  const books = [
    [
      "agua",
      "A Viagem da Água",
      "Ciências",
      "6º ano",
      18,
      "#1c6b5a",
      "A",
      "Material sobre ciclo da água, evaporação, condensação e preservação dos rios.",
      "Qual etapa transforma água líquida em vapor?",
      "Evaporação"
    ],
    [
      "mapas",
      "Mapas e Caminhos",
      "Geografia",
      "7º ano",
      22,
      "#2b6cb0",
      "M",
      "Leitura guiada sobre pontos cardeais, escalas e interpretação de mapas simples.",
      "Para que serve a escala em um mapa?",
      "Mostrar a proporção entre mapa e realidade"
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
    options: [book.answer, "Preciso revisar o material", "Ainda não identifiquei"]
  };
}

function serializePerson(person) {
  return {
    id: person.id,
    name: person.name,
    role: person.role,
    group: person.group_name || ""
  };
}

async function buildBootstrap() {
  const peopleRows = await all("SELECT * FROM people ORDER BY role, name");
  const bookRows = await all("SELECT * FROM books ORDER BY created_at DESC");
  const progressRows = await all("SELECT * FROM progress");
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
    people: peopleRows.map(serializePerson),
    books: bookRows.map(serializeBook),
    progress
  };
}

app.get("/api/bootstrap", asyncRoute(async (_request, response) => {
  response.json(await buildBootstrap());
}));

app.post("/api/people", asyncRoute(async (request, response) => {
  const { name, role, group } = request.body;
  if (!name || !role) {
    response.status(400).json({ error: "Nome e perfil são obrigatórios." });
    return;
  }

  const id = makeSlug(name);
  await run(
    "INSERT INTO people (id, name, role, group_name) VALUES (?, ?, ?, ?)",
    [id, name.trim(), role, (group || "").trim()]
  );
  response.status(201).json({ id, name, role, group: group || "" });
}));

app.delete("/api/people/:id", asyncRoute(async (request, response) => {
  await run("DELETE FROM progress WHERE student_id = ?", [request.params.id]);
  await run("DELETE FROM people WHERE id = ?", [request.params.id]);
  response.status(204).end();
}));

app.post("/api/books", upload.single("pdf"), asyncRoute(async (request, response) => {
  const { title, subject, level, question, answer } = request.body;
  if (!title || !subject || !level) {
    response.status(400).json({ error: "Título, disciplina e ano/turma são obrigatórios." });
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

  response.status(201).json(await buildBootstrap());
}));

app.delete("/api/books/:id", asyncRoute(async (request, response) => {
  const book = await get("SELECT pdf_path FROM books WHERE id = ?", [request.params.id]);
  await run("DELETE FROM progress WHERE book_id = ?", [request.params.id]);
  await run("DELETE FROM books WHERE id = ?", [request.params.id]);

  if (book?.pdf_path) {
    fs.rm(path.join(uploadDir, book.pdf_path), { force: true }, () => {});
  }

  response.status(204).end();
}));

app.put("/api/progress", asyncRoute(async (request, response) => {
  const { studentId, bookId, progress, correct } = request.body;
  if (!studentId || !bookId) {
    response.status(400).json({ error: "Aluno e livro são obrigatórios." });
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

app.post("/api/reset-demo-progress", asyncRoute(async (_request, response) => {
  await run("DELETE FROM progress");
  await run("INSERT INTO progress (student_id, book_id, progress, correct) VALUES (?, ?, ?, ?)", ["ana", "agua", 75, 1]);
  await run("INSERT INTO progress (student_id, book_id, progress, correct) VALUES (?, ?, ?, ?)", ["ana", "mapas", 40, 0]);
  await run("INSERT INTO progress (student_id, book_id, progress, correct) VALUES (?, ?, ?, ?)", ["bruno", "agua", 30, 0]);
  response.json(await buildBootstrap());
}));

app.post("/api/reset-all", asyncRoute(async (_request, response) => {
  const uploadedFiles = await all("SELECT pdf_path FROM books WHERE pdf_path != ''");
  await run("DELETE FROM progress");
  await run("DELETE FROM books");
  await run("DELETE FROM people");

  for (const file of uploadedFiles) {
    fs.rm(path.join(uploadDir, file.pdf_path), { force: true }, () => {});
  }

  await seedDefaultData();
  response.json(await buildBootstrap());
}));

app.use((error, _request, response, _next) => {
  response.status(400).json({ error: error.message || "Erro no servidor." });
});

initDatabase().then(() => {
  app.listen(port, () => {
    console.log(`Biblioteca rodando em http://localhost:${port}`);
  });
});
