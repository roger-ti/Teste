let data = {
  currentUser: null,
  people: [],
  books: [],
  progress: {}
};

let authToken = sessionStorage.getItem("libraryToken") || "";
let currentUser = null;
let currentStudent = "";
let currentBook = null;

const elements = {
  tabs: document.querySelector(".tabs"),
  tabButtons: document.querySelectorAll(".tab"),
  sessionBar: document.querySelector("#session-bar"),
  sessionName: document.querySelector("#session-name"),
  logoutButton: document.querySelector("#logout-button"),
  loginView: document.querySelector("#login-view"),
  loginForm: document.querySelector("#login-form"),
  loginUsername: document.querySelector("#login-username"),
  loginPassword: document.querySelector("#login-password"),
  loginHelp: document.querySelector("#login-help"),
  studentView: document.querySelector("#student-view"),
  readerView: document.querySelector("#reader-view"),
  teacherView: document.querySelector("#teacher-view"),
  adminView: document.querySelector("#admin-view"),
  studentPicker: document.querySelector("#student-picker"),
  studentSelect: document.querySelector("#student-select"),
  bookList: document.querySelector("#book-list"),
  backToLibrary: document.querySelector("#back-to-library"),
  readerCover: document.querySelector("#reader-cover"),
  readerSubject: document.querySelector("#reader-subject"),
  readerTitle: document.querySelector("#reader-title"),
  readerDescription: document.querySelector("#reader-description"),
  progressRange: document.querySelector("#progress-range"),
  progressLabel: document.querySelector("#progress-label"),
  quizQuestion: document.querySelector("#quiz-question"),
  quizOptions: document.querySelector("#quiz-options"),
  quizFeedback: document.querySelector("#quiz-feedback"),
  metrics: document.querySelector("#metrics"),
  dashboard: document.querySelector("#dashboard"),
  resetDemo: document.querySelector("#reset-demo"),
  resetAll: document.querySelector("#reset-all"),
  personForm: document.querySelector("#person-form"),
  personName: document.querySelector("#person-name"),
  personUsername: document.querySelector("#person-username"),
  personPassword: document.querySelector("#person-password"),
  personRole: document.querySelector("#person-role"),
  personGroup: document.querySelector("#person-group"),
  bookForm: document.querySelector("#book-form"),
  bookTitle: document.querySelector("#book-title"),
  bookSubject: document.querySelector("#book-subject"),
  bookLevel: document.querySelector("#book-level"),
  bookPdf: document.querySelector("#book-pdf"),
  bookQuestion: document.querySelector("#book-question"),
  bookAnswer: document.querySelector("#book-answer"),
  peopleList: document.querySelector("#people-list"),
  adminBookList: document.querySelector("#admin-book-list")
};

async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (authToken) {
    headers.set("Authorization", `Bearer ${authToken}`);
  }

  let response;
  try {
    response = await fetch(path, { ...options, headers });
  } catch {
    throw new Error("Backend nao encontrado. Inicie o servidor com npm run dev e abra http://localhost:3000.");
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || "Erro ao comunicar com o servidor.");
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
}

function isAdminRole(role) {
  return role === "admin" || role === "coordinator";
}

function canAccess(viewName) {
  if (!currentUser) {
    return false;
  }
  if (viewName === "student") {
    return currentUser.role === "student" || isAdminRole(currentUser.role);
  }
  if (viewName === "teacher") {
    return currentUser.role === "teacher" || isAdminRole(currentUser.role);
  }
  if (viewName === "admin") {
    return isAdminRole(currentUser.role);
  }
  return false;
}

function defaultViewForUser() {
  if (!currentUser) {
    return "login";
  }
  if (currentUser.role === "student") {
    return "student";
  }
  if (currentUser.role === "teacher") {
    return "teacher";
  }
  return "admin";
}

function setAuthenticated(payload) {
  authToken = payload.token || authToken;
  currentUser = payload.user || payload.currentUser || payload.data?.currentUser;
  data = payload.data || payload;
  sessionStorage.setItem("libraryToken", authToken);
}

async function loadData() {
  if (!authToken) {
    setLoggedOut();
    return;
  }

  data = await api("/api/bootstrap");
  currentUser = data.currentUser;
  renderShell();
  renderAll();
  setView(defaultViewForUser());
}

function setLoggedOut() {
  authToken = "";
  currentUser = null;
  currentStudent = "";
  currentBook = null;
  sessionStorage.removeItem("libraryToken");

  elements.loginView.classList.add("active");
  elements.tabs.hidden = true;
  elements.sessionBar.hidden = true;
  elements.tabButtons.forEach((tab) => {
    tab.classList.remove("active");
    tab.hidden = true;
    tab.disabled = true;
  });
  hideViews();
}

function hideViews() {
  [elements.studentView, elements.readerView, elements.teacherView, elements.adminView].forEach((view) => {
    view.classList.remove("active");
  });
}

function renderShell() {
  elements.loginView.classList.remove("active");
  elements.tabs.hidden = false;
  elements.sessionBar.hidden = false;
  elements.sessionName.textContent = `${currentUser.name} (${getRoleLabel(currentUser.role)})`;
  elements.resetDemo.hidden = !isAdminRole(currentUser.role);

  elements.tabButtons.forEach((tab) => {
    const allowed = canAccess(tab.dataset.view);
    tab.hidden = !allowed;
    tab.disabled = !allowed;
    tab.classList.remove("active");
  });
}

function getStudents() {
  return data.people.filter((person) => person.role === "student");
}

function getRoleLabel(role) {
  const labels = {
    student: "Aluno",
    teacher: "Professor",
    coordinator: "Coordenador",
    admin: "Administrador"
  };
  return labels[role] || role;
}

function getStudentBookProgress(studentId, bookId) {
  return data.progress[studentId]?.[bookId] || { progress: 0, correct: null };
}

function setView(viewName) {
  if (viewName !== "reader" && !canAccess(viewName)) {
    viewName = defaultViewForUser();
  }

  const views = {
    student: elements.studentView,
    reader: elements.readerView,
    teacher: elements.teacherView,
    admin: elements.adminView
  };

  hideViews();
  views[viewName].classList.add("active");

  elements.tabButtons.forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.view === viewName);
  });

  if (viewName === "student") {
    renderStudents();
    renderBooks();
  }

  if (viewName === "teacher") {
    renderTeacherDashboard();
  }

  if (viewName === "admin") {
    renderAdmin();
  }
}

function renderAll() {
  renderStudents();
  renderBooks();
  renderTeacherDashboard();
  renderAdmin();
}

function renderStudents() {
  const students = getStudents();

  if (currentUser.role === "student") {
    currentStudent = currentUser.id;
    elements.studentPicker.hidden = true;
    elements.studentSelect.innerHTML = `<option value="${currentUser.id}">${currentUser.name}</option>`;
    return;
  }

  elements.studentPicker.hidden = false;
  elements.studentSelect.innerHTML = students.length
    ? students.map((student) => `<option value="${student.id}">${student.name} - ${student.group || "Sem turma"}</option>`).join("")
    : `<option value="">Nenhum aluno cadastrado</option>`;

  if (!students.some((student) => student.id === currentStudent)) {
    currentStudent = students[0]?.id || "";
  }
  elements.studentSelect.value = currentStudent;
}

function renderBooks() {
  if (!data.books.length) {
    elements.bookList.innerHTML = `<div class="empty">Nenhum livro cadastrado ainda.</div>`;
    return;
  }

  elements.bookList.innerHTML = data.books
    .map((book) => {
      const item = getStudentBookProgress(currentStudent, book.id);
      const pdfBadge = book.pdfUrl ? "PDF disponivel" : "Sem PDF";
      return `
        <article class="book-card">
          <div class="cover" style="background:${book.color}">${book.mark}</div>
          <div class="book-body">
            <div>
              <p class="eyebrow">${book.subject}</p>
              <h3>${book.title}</h3>
              <p>${book.description}</p>
            </div>
            <div class="book-meta">
              <span class="pill">${book.level}</span>
              <span class="pill">${book.minutes} min</span>
              <span class="pill">${pdfBadge}</span>
            </div>
            <div>
              <p><strong>Progresso:</strong> ${item.progress}%</p>
              <div class="book-progress" aria-hidden="true">
                <span style="width:${item.progress}%"></span>
              </div>
            </div>
            <button class="primary" data-open-book="${book.id}">Estudar livro</button>
          </div>
        </article>
      `;
    })
    .join("");
}

function openBook(bookId) {
  currentBook = data.books.find((book) => book.id === bookId);
  const item = getStudentBookProgress(currentStudent, currentBook.id);

  elements.readerCover.style.background = currentBook.color;
  elements.readerCover.textContent = currentBook.mark;
  elements.readerSubject.textContent = `${currentBook.subject} | ${currentBook.level}`;
  elements.readerTitle.textContent = currentBook.title;
  elements.readerDescription.textContent = currentBook.description;
  elements.progressRange.value = item.progress;
  elements.progressLabel.textContent = `${item.progress}%`;
  elements.quizQuestion.textContent = currentBook.question;
  elements.quizFeedback.textContent = item.correct === true
    ? "Resposta correta registrada."
    : item.correct === false
      ? "Tente novamente para melhorar seu resultado."
      : "";

  const pdfButton = currentBook.pdfUrl
    ? `<a class="primary link-button" href="${currentBook.pdfUrl}" target="_blank" rel="noreferrer">Abrir PDF</a>`
    : `<p class="notice">Este livro ainda nao tem PDF anexado.</p>`;

  elements.quizOptions.innerHTML = `
    <div class="pdf-actions">${pdfButton}</div>
    ${currentBook.options.map((option) => `<button class="quiz-option" data-answer="${option}">${option}</button>`).join("")}
  `;

  setView("reader");
}

async function saveProgress(update) {
  if (!currentStudent || !currentBook) {
    return;
  }

  const existing = getStudentBookProgress(currentStudent, currentBook.id);
  const next = { ...existing, ...update };
  if (!data.progress[currentStudent]) {
    data.progress[currentStudent] = {};
  }
  data.progress[currentStudent][currentBook.id] = next;

  await api("/api/progress", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      studentId: currentStudent,
      bookId: currentBook.id,
      progress: next.progress,
      correct: next.correct
    })
  });
}

async function updateProgress(value) {
  elements.progressLabel.textContent = `${value}%`;
  await saveProgress({ progress: Number(value) });
}

async function answerQuiz(answer, button) {
  const correct = answer === currentBook.answer;
  await saveProgress({ correct });

  elements.quizOptions.querySelectorAll(".quiz-option").forEach((option) => {
    option.classList.remove("correct", "wrong");
  });
  button.classList.add(correct ? "correct" : "wrong");
  elements.quizFeedback.textContent = correct
    ? "Muito bem. Sua resposta foi registrada."
    : "Resposta registrada. Revise o PDF e tente novamente.";
}

function calculateStudentStats(studentId) {
  const entries = Object.values(data.progress[studentId] || {});
  const readBooks = entries.filter((item) => item.progress > 0).length;
  const completed = entries.filter((item) => item.progress >= 100).length;
  const avgProgress = entries.length
    ? Math.round(entries.reduce((sum, item) => sum + item.progress, 0) / entries.length)
    : 0;
  const correctAnswers = entries.filter((item) => item.correct === true).length;
  const answered = entries.filter((item) => item.correct !== null).length;

  return {
    readBooks,
    completed,
    avgProgress,
    correctAnswers,
    answered,
    accuracy: answered ? Math.round((correctAnswers / answered) * 100) : 0
  };
}

function renderTeacherDashboard() {
  const students = getStudents();
  const stats = students.map((student) => ({
    ...student,
    stats: calculateStudentStats(student.id)
  }));
  const activeStudents = stats.filter((student) => student.stats.readBooks > 0).length;
  const avgClass = stats.length
    ? Math.round(stats.reduce((sum, student) => sum + student.stats.avgProgress, 0) / stats.length)
    : 0;
  const completedBooks = stats.reduce((sum, student) => sum + student.stats.completed, 0);

  elements.metrics.innerHTML = `
    <article class="metric"><span>Alunos ativos</span><strong>${activeStudents}/${students.length}</strong></article>
    <article class="metric"><span>Media de progresso</span><strong>${avgClass}%</strong></article>
    <article class="metric"><span>Livros concluidos</span><strong>${completedBooks}</strong></article>
    <article class="metric"><span>Livros em PDF</span><strong>${data.books.filter((book) => book.pdfUrl).length}</strong></article>
  `;

  elements.dashboard.innerHTML = stats.length
    ? stats.map((student) => {
      const needsSupport = student.stats.avgProgress < 50 || student.stats.accuracy < 60;
      const bookLines = data.books
        .map((book) => {
          const item = getStudentBookProgress(student.id, book.id);
          const answer = item.correct === true ? "acertou" : item.correct === false ? "revisar" : "sem quiz";
          return `<li>${book.title}: ${item.progress}% | ${answer}</li>`;
        })
        .join("");

      return `
        <article class="student-row">
          <div>
            <h3>${student.name}</h3>
            <p>${student.group || "Sem turma"} | ${student.stats.readBooks} livros iniciados, ${student.stats.completed} concluidos</p>
          </div>
          <div>
            <strong>Progresso medio: ${student.stats.avgProgress}% | Acertos: ${student.stats.accuracy}%</strong>
            <ul>${bookLines}</ul>
          </div>
          <span class="status ${needsSupport ? "watch" : "good"}">
            ${needsSupport ? "Acompanhar" : "Em dia"}
          </span>
        </article>
      `;
    }).join("")
    : `<div class="empty">Nenhum aluno cadastrado.</div>`;
}

function renderAdmin() {
  elements.peopleList.innerHTML = data.people.length
    ? data.people.map((person) => `
      <article class="admin-item">
        <div>
          <strong>${person.name}</strong>
          <p>${getRoleLabel(person.role)} | usuario: ${person.username || "sem usuario"} | ${person.group || "Sem turma/setor"}</p>
        </div>
        <button class="ghost compact" data-delete-person="${person.id}">Remover</button>
      </article>
    `).join("")
    : `<div class="empty">Nenhuma pessoa cadastrada.</div>`;

  elements.adminBookList.innerHTML = data.books.length
    ? data.books.map((book) => `
      <article class="admin-item">
        <div>
          <strong>${book.title}</strong>
          <p>${book.subject} | ${book.level} | ${book.pdfName || "PDF nao anexado"}</p>
        </div>
        <div class="row-actions">
          ${book.pdfUrl ? `<a class="ghost compact link-button" href="${book.pdfUrl}" target="_blank" rel="noreferrer">PDF</a>` : ""}
          <button class="ghost compact" data-delete-book="${book.id}">Remover</button>
        </div>
      </article>
    `).join("")
    : `<div class="empty">Nenhum livro cadastrado.</div>`;
}

function showError(error) {
  const message = error.message || "Algo nao funcionou como esperado.";
  if (elements.loginView.classList.contains("active")) {
    elements.loginHelp.textContent = message;
    elements.loginHelp.classList.add("error-text");
    return;
  }
  elements.bookList.innerHTML = `<div class="empty">${message}</div>`;
}

function renderBackendOffline(error) {
  const protocolWarning = window.location.protocol === "file:"
    ? "Voce abriu o arquivo direto no navegador. Agora que existe backend, abra pelo endereco do servidor."
    : "O endereco foi aberto, mas o servidor nao respondeu.";

  const message = `
    <div class="empty">
      <strong>Backend nao esta rodando.</strong><br>
      ${protocolWarning}<br><br>
      1. Instale o Node.js.<br>
      2. Abra o terminal em C:\\Users\\Palavras\\Documents\\New project.<br>
      3. Rode <strong>npm install</strong>.<br>
      4. Rode <strong>npm run dev</strong>.<br>
      5. Acesse <strong>http://localhost:3000</strong>.<br><br>
      Detalhe tecnico: ${error.message}
    </div>
  `;

  elements.loginHelp.innerHTML = message;
}

elements.loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const payload = await api("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: elements.loginUsername.value.trim(),
        password: elements.loginPassword.value
      })
    });
    setAuthenticated(payload);
    elements.loginForm.reset();
    renderShell();
    renderAll();
    setView(defaultViewForUser());
  } catch (error) {
    showError(error);
  }
});

elements.logoutButton.addEventListener("click", async () => {
  try {
    if (authToken) {
      await api("/api/logout", { method: "POST" });
    }
  } catch {
    // Logout locally even if the server session is already gone.
  }
  setLoggedOut();
});

elements.tabButtons.forEach((tab) => {
  tab.addEventListener("click", () => setView(tab.dataset.view));
});

elements.studentSelect.addEventListener("change", (event) => {
  currentStudent = event.target.value;
  renderBooks();
});

elements.bookList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-open-book]");
  if (button) {
    openBook(button.dataset.openBook);
  }
});

elements.backToLibrary.addEventListener("click", () => setView("student"));

elements.progressRange.addEventListener("input", (event) => {
  updateProgress(event.target.value).catch(showError);
});

elements.quizOptions.addEventListener("click", (event) => {
  const answerButton = event.target.closest("[data-answer]");
  if (answerButton) {
    answerQuiz(answerButton.dataset.answer, answerButton).catch(showError);
  }
});

elements.peopleList.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-delete-person]");
  if (!button) {
    return;
  }

  try {
    await api(`/api/people/${button.dataset.deletePerson}`, { method: "DELETE" });
    await loadData();
  } catch (error) {
    showError(error);
  }
});

elements.adminBookList.addEventListener("click", async (event) => {
  const deleteButton = event.target.closest("[data-delete-book]");
  if (!deleteButton) {
    return;
  }

  try {
    await api(`/api/books/${deleteButton.dataset.deleteBook}`, { method: "DELETE" });
    await loadData();
  } catch (error) {
    showError(error);
  }
});

elements.personForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("/api/people", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: elements.personName.value.trim(),
        username: elements.personUsername.value.trim(),
        password: elements.personPassword.value,
        role: elements.personRole.value,
        group: elements.personGroup.value.trim()
      })
    });
    elements.personForm.reset();
    await loadData();
  } catch (error) {
    showError(error);
  }
});

elements.bookForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData();
  formData.append("title", elements.bookTitle.value.trim());
  formData.append("subject", elements.bookSubject.value.trim());
  formData.append("level", elements.bookLevel.value.trim());
  formData.append("question", elements.bookQuestion.value.trim());
  formData.append("answer", elements.bookAnswer.value.trim());
  if (elements.bookPdf.files[0]) {
    formData.append("pdf", elements.bookPdf.files[0]);
  }

  try {
    data = await api("/api/books", {
      method: "POST",
      body: formData
    });
    elements.bookForm.reset();
    renderAll();
  } catch (error) {
    showError(error);
  }
});

elements.resetDemo.addEventListener("click", async () => {
  try {
    data = await api("/api/reset-demo-progress", { method: "POST" });
    renderAll();
  } catch (error) {
    showError(error);
  }
});

elements.resetAll.addEventListener("click", async () => {
  try {
    await api("/api/reset-all", { method: "POST" });
    setLoggedOut();
  } catch (error) {
    showError(error);
  }
});

if (authToken) {
loadData().catch((error) => {
    setLoggedOut();
    renderBackendOffline(error);
  });
} else {
  setLoggedOut();
}
