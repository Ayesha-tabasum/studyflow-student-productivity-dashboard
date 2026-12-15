(() => {
  "use strict";

  const STORAGE_KEY = "studyflow_data_v1";
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const todayISO = () => new Date().toISOString().slice(0, 10);
  const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const dateObj = value => value ? new Date(`${value}T00:00:00`) : null;
  const formatDate = value => {
    const date = dateObj(value);
    return date ? date.toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "No date";
  };
  const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));
  const defaultData = () => ({
    profile: { name: "Ayesha", dailyTarget: 3 },
    tasks: [], sessions: [], goals: [], notes: [],
    studyHistory: {}, focus: { completed: 0, history: {}, focusMinutes: 25, shortMinutes: 5, longMinutes: 15 },
    activity: [], theme: "light", selectedPlannerDay: todayISO()
  });
  const safeParse = raw => {
    try { return raw ? JSON.parse(raw) : null; } catch { return null; }
  };
  let data = (() => {
    const saved = safeParse(localStorage.getItem(STORAGE_KEY));
    return saved && typeof saved === "object" ? { ...defaultData(), ...saved } : defaultData();
  })();
  data.profile ||= defaultData().profile;
  data.tasks = Array.isArray(data.tasks) ? data.tasks : [];
  data.sessions = Array.isArray(data.sessions) ? data.sessions : [];
  data.goals = Array.isArray(data.goals) ? data.goals : [];
  data.notes = Array.isArray(data.notes) ? data.notes : [];
  data.studyHistory ||= {};
  data.focus ||= defaultData().focus;
  data.focus.history ||= {};
  data.activity = Array.isArray(data.activity) ? data.activity : [];
  let timer = { mode: "focus", remaining: Number(data.focus.focusMinutes || 25) * 60, interval: null, running: false, endAt: null };
  let activeModal = null;
  let plannerDay = data.selectedPlannerDay || todayISO();

  const save = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  const toast = (message, type = "success") => {
    const item = document.createElement("div");
    item.className = `toast ${type}`;
    item.textContent = message;
    $("#toastRegion").append(item);
    setTimeout(() => item.remove(), 3000);
  };
  const logActivity = message => {
    data.activity.unshift({ id: uid(), message, date: new Date().toISOString() });
    data.activity = data.activity.slice(0, 30);
  };
  const recordMinutes = (date, minutes, subject = "General") => {
    if (!minutes || minutes <= 0) return;
    data.studyHistory[date] ||= { minutes: 0, subjects: {} };
    data.studyHistory[date].minutes += minutes;
    data.studyHistory[date].subjects[subject] = (data.studyHistory[date].subjects[subject] || 0) + minutes;
  };
  const totalMinutes = () => Object.values(data.studyHistory).reduce((sum, day) => sum + (Number(day.minutes) || 0), 0);
  const dayMinutes = date => Number(data.studyHistory[date]?.minutes || 0);
  const completedToday = () => Number(data.focus.history[todayISO()]?.sessions || 0);
  const taskIsOverdue = task => task.dueDate && task.dueDate < todayISO() && !task.completed;
  const priorityRank = value => ({ High: 3, Medium: 2, Low: 1 }[value] || 0);
  const weekDates = (base = new Date()) => {
    const start = new Date(base);
    const mondayOffset = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - mondayOffset);
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(start);
      date.setDate(start.getDate() + index);
      return date;
    });
  };
  const dateISO = date => {
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
  };
  const dayName = value => dateObj(value).toLocaleDateString(undefined, { weekday: "long" });
  const durationText = minutes => `${Math.floor(minutes / 60)}h ${minutes % 60}m`;

  function setPage(page) {
    if (!$(`#page-${page}`)) return;
    $$(".page").forEach(section => section.classList.toggle("active", section.id === `page-${page}`));
    $$(".nav-link").forEach(link => link.classList.toggle("active", link.dataset.page === page));
    const labels = { dashboard: "Dashboard", tasks: "Tasks", planner: "Study Planner", focus: "Focus Timer", goals: "Goals", notes: "Notes", analytics: "Analytics", settings: "Settings" };
    $("#topPageTitle").textContent = labels[page] || "Dashboard";
    $("#sidebar").classList.remove("open");
    $("#mobileOverlay").classList.remove("show");
    renderPage(page);
  }
  function renderPage(page) {
    const renderers = { dashboard: renderDashboard, tasks: renderTasks, planner: renderPlanner, focus: renderFocus, goals: renderGoals, notes: renderNotes, analytics: renderAnalytics, settings: renderSettings };
    renderers[page]?.();
  }
  function renderAll() {
    ["dashboard", "tasks", "planner", "focus", "goals", "notes", "analytics", "settings"].forEach(renderPage);
    $("#todayDate").textContent = new Date().toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
    $("#welcomeTitle").innerHTML = `Good ${new Date().getHours() < 12 ? "morning" : new Date().getHours() < 17 ? "afternoon" : "evening"}, ${escapeHTML(data.profile.name)} <span>✦</span>`;
    $("#sidebarUserName").textContent = data.profile.name;
    $("#topUserName").textContent = data.profile.name;
    $(".avatar").textContent = data.profile.name.trim().charAt(0).toUpperCase() || "S";
    $("#notificationDot").style.display = data.tasks.some(task => taskIsOverdue(task) || (task.dueDate === todayISO() && !task.completed)) ? "block" : "none";
  }
  function emptyState(icon, message) {
    return `<div class="empty-state"><div class="empty-icon">${icon}</div>${escapeHTML(message)}</div>`;
  }
  function renderDashboard() {
    const completed = data.tasks.filter(task => task.completed).length;
    const pending = data.tasks.length - completed;
    $("#statTotal").textContent = data.tasks.length;
    $("#statCompleted").textContent = completed;
    $("#statPending").textContent = pending;
    $("#statHours").textContent = `${(totalMinutes() / 60).toFixed(1)}h`;
    $("#statTotalFoot").textContent = `${data.goals.length} learning goals`;
    $("#statCompletedFoot").textContent = `${data.tasks.length ? Math.round(completed / data.tasks.length * 100) : 0}% completion rate`;
    $("#statPendingFoot").textContent = data.tasks.some(taskIsOverdue) ? `${data.tasks.filter(taskIsOverdue).length} overdue` : "You're on track";
    $("#statHoursFoot").textContent = `${completedToday()} focus sessions today`;
    const todays = data.tasks.filter(task => task.dueDate === todayISO() && !task.completed);
    $("#todayTasks").innerHTML = todays.length ? todays.slice(0, 5).map(task => compactTask(task)).join("") : emptyState("✓", "No tasks due today. Enjoy the breathing room!");
    const upcoming = data.tasks.filter(task => !task.completed && task.dueDate && task.dueDate >= todayISO()).sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 4);
    $("#upcomingDeadlines").innerHTML = upcoming.length ? upcoming.map(task => `<div class="compact-item"><span class="priority-dot priority-${task.priority.toLowerCase()}"></span><div class="compact-item-main"><strong>${escapeHTML(task.title)}</strong><small>${escapeHTML(task.subject || "General")}</small></div><span class="deadline-date">${formatDate(task.dueDate)}</span></div>`).join("") : emptyState("◷", "No upcoming deadlines.");
    const goals = data.goals.filter(goal => !goal.completed).slice(0, 3);
    $("#goalSummary").innerHTML = goals.length ? goals.map(goal => `<div class="goal-mini"><div class="goal-mini-head"><strong>${escapeHTML(goal.title)}</strong><span>${Number(goal.progress) || 0}%</span></div><div class="progress-track"><span style="width:${Math.min(100, Number(goal.progress) || 0)}%"></span></div></div>`).join("") : emptyState("◎", "Add a goal to track your progress.");
    const score = productivityScore();
    $("#productivityScore").textContent = score;
    $("#scoreRing").style.background = `conic-gradient(var(--primary) ${score * 3.6}deg,#e9e9f5 0deg)`;
    $("#scoreStatus").textContent = score >= 80 ? "Excellent work!" : score >= 50 ? "Good progress!" : score > 0 ? "Keep building momentum" : "Let's get started!";
    $("#scoreMessage").textContent = score >= 80 ? "You're making today count. Keep it going." : "Complete tasks, focus sessions, and goals to raise your score.";
    const streak = calculateStreak();
    $("#streakCount").textContent = `${streak} day${streak === 1 ? "" : "s"} streak`;
    renderWeeklyChart($("#weeklyChart"));
    $("#recentActivity").innerHTML = data.activity.length ? data.activity.slice(0, 5).map(item => `<div class="compact-item"><span class="stat-icon purple">✦</span><div class="compact-item-main"><strong>${escapeHTML(item.message)}</strong><small>${new Date(item.date).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</small></div></div>`).join("") : emptyState("✦", "Your latest updates will appear here.");
  }
  function productivityScore() {
    const completedTasks = data.tasks.filter(task => task.completed && task.completedDate === todayISO()).length;
    const focus = completedToday();
    const achievedGoals = data.goals.filter(goal => goal.completed && goal.completedDate === todayISO()).length;
    return Math.min(100, completedTasks * 15 + focus * 15 + achievedGoals * 20);
  }
  function calculateStreak() {
    let count = 0;
    const date = new Date();
    if (dayMinutes(todayISO()) === 0 && completedToday() === 0) date.setDate(date.getDate() - 1);
    while (true) {
      const key = dateISO(date);
      if (dayMinutes(key) <= 0 && Number(data.focus.history[key]?.sessions || 0) <= 0) break;
      count++;
      date.setDate(date.getDate() - 1);
    }
    return count;
  }
  function compactTask(task) {
    return `<div class="compact-item"><button class="check-circle ${task.completed ? "done" : ""}" data-action="toggle-task" data-id="${task.id}" aria-label="Complete ${escapeHTML(task.title)}">${task.completed ? "✓" : ""}</button><div class="compact-item-main"><strong>${escapeHTML(task.title)}</strong><small><i class="priority-dot priority-${task.priority.toLowerCase()}"></i>${escapeHTML(task.subject || "General")}</small></div>${task.dueDate ? `<span class="deadline-date">${formatDate(task.dueDate)}</span>` : ""}</div>`;
  }
  function renderWeeklyChart(target) {
    const days = weekDates();
    const values = days.map(day => dayMinutes(dateISO(day)));
    const max = Math.max(60, ...values);
    target.innerHTML = days.map((day, index) => `<div class="bar-column"><span class="bar-value">${values[index] ? (values[index] / 60).toFixed(1) + "h" : "—"}</span><div class="bar-track"><div class="bar-fill" style="height:${values[index] / max * 100}%"></div></div><span class="bar-day">${day.toLocaleDateString(undefined, { weekday: "short" })}</span></div>`).join("");
  }
  function renderTasks() {
    const query = ($("#taskSearch")?.value || "").toLowerCase().trim();
    const status = $("#taskStatusFilter")?.value || "all";
    const priority = $("#taskPriorityFilter")?.value || "all";
    const sort = $("#taskSort")?.value || "date";
    let tasks = data.tasks.filter(task => `${task.title} ${task.description || ""} ${task.subject || ""}`.toLowerCase().includes(query));
    if (status === "pending") tasks = tasks.filter(task => !task.completed);
    if (status === "completed") tasks = tasks.filter(task => task.completed);
    if (priority !== "all") tasks = tasks.filter(task => task.priority === priority);
    tasks.sort((a, b) => sort === "date-desc" ? (b.dueDate || "0000").localeCompare(a.dueDate || "0000") : sort === "priority" ? priorityRank(b.priority) - priorityRank(a.priority) : sort === "created" ? (b.createdAt || "").localeCompare(a.createdAt || "") : (a.dueDate || "9999").localeCompare(b.dueDate || "9999"));
    $("#taskCountLabel").textContent = `${tasks.length} task${tasks.length === 1 ? "" : "s"} shown`;
    $("#taskList").innerHTML = tasks.length ? tasks.map(task => `<article class="task-card ${task.completed ? "completed" : ""}"><div class="task-card-top"><button class="check-circle ${task.completed ? "done" : ""}" data-action="toggle-task" data-id="${task.id}" aria-label="Toggle task">${task.completed ? "✓" : ""}</button><div class="task-card-content"><h3>${escapeHTML(task.title)}</h3><p>${escapeHTML(task.description || "No description added.")}</p></div><div class="task-card-actions"><button class="mini-action" data-action="edit-task" data-id="${task.id}" aria-label="Edit task">✎</button><button class="mini-action delete" data-action="delete-task" data-id="${task.id}" aria-label="Delete task">×</button></div></div><div class="task-meta"><span><i class="priority-dot priority-${task.priority.toLowerCase()}"></i>${task.priority} priority</span><span>${escapeHTML(task.subject || "General")}</span><span class="${taskIsOverdue(task) ? "overdue" : ""}">◷ ${task.dueDate ? formatDate(task.dueDate) : "No deadline"}${taskIsOverdue(task) ? " · Overdue" : ""}</span><span class="status-label ${task.completed ? "done" : ""}">${task.completed ? "Completed" : "Pending"}</span></div></article>`).join("") : emptyState("✓", "No tasks match your filters. Add a task to get started.");
  }
  function renderPlanner() {
    const days = weekDates();
    $("#weekDays").innerHTML = days.map(day => {
      const key = dateISO(day);
      return `<button class="day-button ${plannerDay === key ? "active" : ""} ${key === todayISO() ? "today" : ""}" data-action="select-day" data-date="${key}"><span>${day.toLocaleDateString(undefined, { weekday: "short" })}</span><strong>${day.getDate()}</strong></button>`;
    }).join("");
    $("#plannerWeekLabel").textContent = `${days[0].toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${days[6].toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
    const sessions = data.sessions.filter(session => session.date === plannerDay).sort((a, b) => a.start.localeCompare(b.start));
    $("#daySchedule").innerHTML = `<div class="schedule-day-title">${dayName(plannerDay)} · ${formatDate(plannerDay)}</div>` + (sessions.length ? `<div class="session-list">${sessions.map(session => `<div class="session-item"><span class="session-time">${session.start} – ${session.end}</span><span class="session-subject">${escapeHTML(session.subject)}</span><span class="session-duration">${timeDuration(session.start, session.end)} min</span><span class="session-actions"><button class="mini-action" data-action="edit-session" data-id="${session.id}">✎</button><button class="mini-action delete" data-action="delete-session" data-id="${session.id}">×</button></span></div>`).join("")}</div>` : emptyState("▤", "No study sessions planned for this day."));
  }
  const timeDuration = (start, end) => {
    const [sh, sm] = start.split(":").map(Number), [eh, em] = end.split(":").map(Number);
    return eh * 60 + em - sh * 60 - sm;
  };
  function renderFocus() {
    $("#focusSessionsToday").textContent = completedToday();
    $("#focusMinutesToday").textContent = `${Number(data.focus.history[todayISO()]?.minutes || 0)} min`;
    $("#focusMinutes").value = data.focus.focusMinutes;
    $("#shortMinutes").value = data.focus.shortMinutes;
    $("#longMinutes").value = data.focus.longMinutes;
    updateTimerDisplay();
  }
  function renderGoals() {
    const completed = data.goals.filter(goal => goal.completed).length;
    const percent = data.goals.length ? Math.round(completed / data.goals.length * 100) : 0;
    $("#goalOverall").textContent = `${percent}%`;
    $("#goalOverallBar").style.width = `${percent}%`;
    $("#goalOverviewText").textContent = `${completed} of ${data.goals.length} goals completed`;
    $("#goalList").innerHTML = data.goals.length ? data.goals.map(goal => `<article class="panel goal-card"><div class="goal-card-top"><div><h3>${escapeHTML(goal.title)}</h3><p>${escapeHTML(goal.description || "No description added.")}</p></div><div class="goal-controls"><button class="mini-action" data-action="edit-goal" data-id="${goal.id}">✎</button><button class="mini-action delete" data-action="delete-goal" data-id="${goal.id}">×</button></div></div><div class="goal-progress-info"><strong>${goal.completed ? 100 : Number(goal.progress) || 0}% complete</strong><span class="muted">${goal.targetDate ? "Target: " + formatDate(goal.targetDate) : "No target date"}</span></div><div class="progress-track"><span style="width:${goal.completed ? 100 : Math.min(100, Number(goal.progress) || 0)}%"></span></div><div class="goal-card-footer"><span>${goal.completed ? "✓ Achieved" : "In progress"}</span>${goal.completed ? "" : `<button class="text-button" data-action="complete-goal" data-id="${goal.id}">Mark complete</button>`}</div></article>`).join("") : emptyState("◎", "No goals yet. Create a learning goal and start making progress.");
  }
  function renderNotes() {
    const query = ($("#noteSearch")?.value || "").toLowerCase().trim();
    const category = $("#noteCategoryFilter")?.value || "all";
    let notes = data.notes.filter(note => `${note.title} ${note.content}`.toLowerCase().includes(query));
    if (category !== "all") notes = notes.filter(note => note.category === category);
    notes.sort((a, b) => Number(b.pinned) - Number(a.pinned) || (b.createdAt || "").localeCompare(a.createdAt || ""));
    $("#notesList").innerHTML = notes.length ? notes.map(note => `<article class="note-card"><div class="note-card-top"><span class="note-category">${escapeHTML(note.category)}</span><button class="pin-button" data-action="pin-note" data-id="${note.id}" aria-label="Pin note">${note.pinned ? "★" : "☆"}</button></div><h3>${escapeHTML(note.title)}</h3><p>${escapeHTML(note.content)}</p><div class="note-card-bottom"><span>${formatDate(note.date)}</span><span><button class="mini-action" data-action="edit-note" data-id="${note.id}">✎</button> <button class="mini-action delete" data-action="delete-note" data-id="${note.id}">×</button></span></div></article>`).join("") : emptyState("▧", "No notes found. Create a note to save your ideas.");
  }
  function renderAnalytics() {
    const total = totalMinutes();
    const done = data.tasks.filter(task => task.completed).length;
    const taskRate = data.tasks.length ? Math.round(done / data.tasks.length * 100) : 0;
    const goalsDone = data.goals.filter(goal => goal.completed).length;
    const goalRate = data.goals.length ? Math.round(goalsDone / data.goals.length * 100) : 0;
    const focusCount = Object.values(data.focus.history).reduce((sum, day) => sum + Number(day.sessions || 0), 0);
    $("#analyticsHours").textContent = `${(total / 60).toFixed(1)}h`;
    $("#analyticsTaskRate").textContent = `${taskRate}%`;
    $("#analyticsSessions").textContent = focusCount;
    $("#analyticsGoalRate").textContent = `${goalRate}%`;
    renderWeeklyChart($("#analyticsWeeklyChart"));
    const subjects = {};
    Object.values(data.studyHistory).forEach(day => Object.entries(day.subjects || {}).forEach(([name, minutes]) => subjects[name] = (subjects[name] || 0) + Number(minutes)));
    const entries = Object.entries(subjects).sort((a, b) => b[1] - a[1]);
    const max = Math.max(1, ...entries.map(item => item[1]));
    $("#subjectBreakdown").innerHTML = entries.length ? entries.map(([name, minutes]) => `<div class="subject-row"><div class="subject-row-head"><strong>${escapeHTML(name)}</strong><span>${durationText(minutes)}</span></div><div class="subject-track"><span style="width:${minutes / max * 100}%"></span></div></div>`).join("") : emptyState("◷", "Record study time to see subject insights.");
    $("#analyticsSnapshot").innerHTML = `<div class="snapshot-grid"><div class="snapshot-box"><strong>${calculateStreak()}</strong><small>Current streak (days)</small></div><div class="snapshot-box"><strong>${done}/${data.tasks.length}</strong><small>Tasks completed</small></div><div class="snapshot-box"><strong>${focusCount}</strong><small>Focus sessions</small></div></div>`;
  }
  function renderSettings() {
    $("#profileName").value = data.profile.name || "";
    $("#dailyTarget").value = data.profile.dailyTarget || 3;
    $("#darkModeToggle").checked = data.theme === "dark";
  }

  function openModal(type, item = null) {
    activeModal = { type, id: item?.id || null };
    const configs = {
      task: { title: item ? "Edit task" : "Add new task", submit: item ? "Save changes" : "Create task", fields: [
        field("title", "Task title", "text", item?.title || "", true, "wide", "e.g. Complete database assignment"),
        field("description", "Description", "textarea", item?.description || "", false, "wide", "Add a few details..."),
        selectField("subject", "Subject", ["General", "Data Structures", "Cyber Security", "Android Programming", "Virtual Systems", "Mathematics", "English", "Other"], item?.subject || "General"),
        selectField("priority", "Priority", ["High", "Medium", "Low"], item?.priority || "Medium"),
        field("dueDate", "Due date", "date", item?.dueDate || "", false),
      ]},
      session: { title: item ? "Edit study session" : "Add study session", submit: item ? "Save changes" : "Add session", fields: [
        field("subject", "Subject / session title", "text", item?.subject || "", true, "wide", "e.g. Data Structures revision"),
        field("date", "Date", "date", item?.date || plannerDay, true),
        field("start", "Start time", "time", item?.start || "09:00", true),
        field("end", "End time", "time", item?.end || "10:00", true)
      ]},
      goal: { title: item ? "Edit learning goal" : "Create learning goal", submit: item ? "Save changes" : "Create goal", fields: [
        field("title", "Goal title", "text", item?.title || "", true, "wide", "e.g. Learn JavaScript fundamentals"),
        field("description", "Description", "textarea", item?.description || "", false, "wide", "What do you want to achieve?"),
        field("targetDate", "Target date", "date", item?.targetDate || "", false),
        field("progress", "Progress (%)", "number", item?.progress ?? 0, false, "", "", "0")
      ]},
      note: { title: item ? "Edit note" : "Create a note", submit: item ? "Save changes" : "Save note", fields: [
        field("title", "Note title", "text", item?.title || "", true, "wide", "Give your note a title"),
        selectField("category", "Category", ["Lecture", "Ideas", "Revision", "Personal"], item?.category || "Lecture"),
        field("content", "Your note", "textarea", item?.content || "", true, "wide", "Write your thoughts here...")
      ]}
    };
    const config = configs[type];
    $("#modalTitle").textContent = config.title;
    $("#modalSubmit").textContent = config.submit;
    $("#modalFields").innerHTML = config.fields.join("");
    $("#modalBackdrop").classList.add("open");
    $("#modalBackdrop").setAttribute("aria-hidden", "false");
    setTimeout(() => $("#modalFields input")?.focus(), 30);
  }
  function field(name, label, type, value, required = false, wide = "", placeholder = "", min = "") {
    if (type === "textarea") return `<label class="${wide}">${label}<textarea name="${name}" ${required ? "required" : ""} placeholder="${escapeHTML(placeholder)}">${escapeHTML(value)}</textarea></label>`;
    return `<label class="${wide}">${label}<input name="${name}" type="${type}" value="${escapeHTML(value)}" ${required ? "required" : ""} placeholder="${escapeHTML(placeholder)}" ${min ? `min="${min}" max="100"` : ""}></label>`;
  }
  function selectField(name, label, options, value) {
    return `<label>${label}<select name="${name}">${options.map(option => `<option ${option === value ? "selected" : ""}>${escapeHTML(option)}</option>`).join("")}</select></label>`;
  }
  function closeModal() {
    $("#modalBackdrop").classList.remove("open");
    $("#modalBackdrop").setAttribute("aria-hidden", "true");
    $("#modalForm").reset();
    activeModal = null;
  }
  function saveModal(event) {
    event.preventDefault();
    if (!activeModal) return;
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    const { type, id } = activeModal;
    if (type === "session") {
      if (values.end <= values.start) return toast("End time must be later than start time.", "error");
      const conflict = data.sessions.some(session => session.date === values.date && session.id !== id && values.start < session.end && values.end > session.start);
      if (conflict) return toast("This session overlaps another study session.", "error");
    }
    if (type === "goal") values.progress = Math.max(0, Math.min(100, Number(values.progress) || 0));
    const collection = { task: "tasks", session: "sessions", goal: "goals", note: "notes" }[type];
    const existingIndex = id ? data[collection].findIndex(item => item.id === id) : -1;
    if (existingIndex >= 0) {
      data[collection][existingIndex] = { ...data[collection][existingIndex], ...values };
      logActivity(`${type[0].toUpperCase() + type.slice(1)} updated`);
    } else {
      const item = { id: uid(), ...values, createdAt: new Date().toISOString() };
      if (type === "task") item.completed = false;
      if (type === "goal") item.completed = false;
      if (type === "note") { item.pinned = false; item.date = todayISO(); }
      data[collection].push(item);
      logActivity(`${type[0].toUpperCase() + type.slice(1)} added: ${values.title || values.subject}`);
    }
    save(); closeModal(); renderAll(); toast(`${type[0].toUpperCase() + type.slice(1)} saved successfully.`);
  }

  function toggleTask(id) {
    const task = data.tasks.find(item => item.id === id);
    if (!task) return;
    task.completed = !task.completed;
    task.completedDate = task.completed ? todayISO() : null;
    logActivity(`${task.completed ? "Completed" : "Reopened"} task: ${task.title}`);
    save(); renderAll(); toast(task.completed ? "Task completed. Great work!" : "Task moved back to pending.");
  }
  function deleteItem(collection, id, label) {
    if (!confirm(`Delete this ${label}? This action cannot be undone.`)) return;
    data[collection] = data[collection].filter(item => item.id !== id);
    logActivity(`${label[0].toUpperCase() + label.slice(1)} deleted`);
    save(); renderAll(); toast(`${label[0].toUpperCase() + label.slice(1)} deleted.`);
  }
  function handleAction(action, id, element) {
    const find = collection => data[collection].find(item => item.id === id);
    switch (action) {
      case "add-task": openModal("task"); break;
      case "add-session": openModal("session"); break;
      case "add-goal": openModal("goal"); break;
      case "add-note": openModal("note"); break;
      case "toggle-task": toggleTask(id); break;
      case "edit-task": openModal("task", find("tasks")); break;
      case "delete-task": deleteItem("tasks", id, "task"); break;
      case "edit-session": openModal("session", find("sessions")); break;
      case "delete-session": deleteItem("sessions", id, "session"); break;
      case "edit-goal": openModal("goal", find("goals")); break;
      case "delete-goal": deleteItem("goals", id, "goal"); break;
      case "complete-goal": {
        const goal = find("goals"); if (goal) { goal.completed = true; goal.progress = 100; goal.completedDate = todayISO(); logActivity(`Achieved goal: ${goal.title}`); save(); renderAll(); toast("Goal achieved. Congratulations!"); } break;
      }
      case "edit-note": openModal("note", find("notes")); break;
      case "delete-note": deleteItem("notes", id, "note"); break;
      case "pin-note": {
        const note = find("notes"); if (note) { note.pinned = !note.pinned; save(); renderNotes(); toast(note.pinned ? "Note pinned." : "Note unpinned."); } break;
      }
      case "select-day": plannerDay = element.dataset.date; data.selectedPlannerDay = plannerDay; save(); renderPlanner(); break;
    }
  }

  function modeDuration(mode) {
    return Number(data.focus[{ focus: "focusMinutes", short: "shortMinutes", long: "longMinutes" }[mode]] || 25) * 60;
  }
  function stopTimer() {
    if (timer.interval) clearInterval(timer.interval);
    timer.interval = null; timer.running = false; timer.endAt = null;
  }
  function updateTimerDisplay() {
    const minutes = Math.floor(timer.remaining / 60).toString().padStart(2, "0");
    const seconds = (timer.remaining % 60).toString().padStart(2, "0");
    const display = `${minutes}:${seconds}`;
    $("#timerDisplay").textContent = display;
    $("#focusOverlayTime").textContent = display;
    const total = modeDuration(timer.mode);
    const progress = total ? (total - timer.remaining) / total : 0;
    const angle = progress * 360;
    $("#timerCircle").style.background = `conic-gradient(var(--primary) ${angle}deg,#eeeff8 ${angle}deg)`;
    $("#timerModeLabel").textContent = timer.mode === "focus" ? "TIME TO FOCUS" : timer.mode === "short" ? "SHORT BREAK" : "LONG BREAK";
    $("#timerSessionLabel").textContent = `Session ${completedToday() + 1} · ${timer.running ? "Stay focused" : "Ready when you are"}`;
    $("#timerStart").textContent = timer.running ? "Ⅱ Pause" : timer.remaining === total ? "▶ Start focus" : "▶ Resume";
    $("#overlayTimerToggle").textContent = timer.running ? "Pause timer" : "Start / resume";
    $$(".timer-tab").forEach(tab => tab.classList.toggle("active", tab.dataset.mode === timer.mode));
  }
  function selectTimerMode(mode) {
    stopTimer(); timer.mode = mode; timer.remaining = modeDuration(mode); updateTimerDisplay();
  }
  function startTimer() {
    if (timer.running) { stopTimer(); updateTimerDisplay(); return; }
    timer.running = true;
    timer.endAt = Date.now() + timer.remaining * 1000;
    timer.interval = setInterval(() => {
      timer.remaining = Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000));
      updateTimerDisplay();
      if (timer.remaining <= 0) completeTimer();
    }, 250);
    updateTimerDisplay();
  }
  function completeTimer() {
    stopTimer();
    if (timer.mode === "focus") {
      const date = todayISO();
      data.focus.completed = (Number(data.focus.completed) || 0) + 1;
      data.focus.history[date] ||= { sessions: 0, minutes: 0 };
      data.focus.history[date].sessions++;
      data.focus.history[date].minutes += Number(data.focus.focusMinutes);
      recordMinutes(date, Number(data.focus.focusMinutes), "Pomodoro focus");
      logActivity("Completed a Pomodoro focus session");
      toast("Focus session complete! Time for a break.");
      timer.mode = data.focus.history[date].sessions % 4 === 0 ? "long" : "short";
    } else {
      toast("Break complete. Ready for another round?");
      timer.mode = "focus";
    }
    timer.remaining = modeDuration(timer.mode);
    save(); renderAll(); updateTimerDisplay();
    if ("Notification" in window && Notification.permission === "granted") new Notification("StudyFlow", { body: timer.mode === "focus" ? "Your break is over. Let's focus!" : "Focus session complete. Take a break." });
  }

  // Delegated click handling keeps dynamically rendered controls functional.
  document.addEventListener("click", event => {
    const pageLink = event.target.closest("[data-page]");
    if (pageLink) { event.preventDefault(); setPage(pageLink.dataset.page); return; }
    const actionElement = event.target.closest("[data-action]");
    if (actionElement) handleAction(actionElement.dataset.action, actionElement.dataset.id, actionElement);
  });
  $("#modalForm").addEventListener("submit", saveModal);
  $("#modalClose").addEventListener("click", closeModal);
  $("#modalCancel").addEventListener("click", closeModal);
  $("#modalBackdrop").addEventListener("click", event => { if (event.target === $("#modalBackdrop")) closeModal(); });
  $("#menuToggle").addEventListener("click", () => { $("#sidebar").classList.add("open"); $("#mobileOverlay").classList.add("show"); });
  $("#mobileOverlay").addEventListener("click", () => { $("#sidebar").classList.remove("open"); $("#mobileOverlay").classList.remove("show"); });
  ["taskSearch", "taskStatusFilter", "taskPriorityFilter", "taskSort"].forEach(id => $(`#${id}`).addEventListener("input", renderTasks));
  $("#clearTaskFilters").addEventListener("click", () => { $("#taskSearch").value = ""; $("#taskStatusFilter").value = "all"; $("#taskPriorityFilter").value = "all"; $("#taskSort").value = "date"; renderTasks(); });
  ["noteSearch", "noteCategoryFilter"].forEach(id => $(`#${id}`).addEventListener("input", renderNotes));
  $("#globalSearch").addEventListener("keydown", event => {
    if (event.key === "Enter") {
      const query = event.target.value.trim();
      setPage("tasks"); $("#taskSearch").value = query; renderTasks();
      if (!query) { setPage("notes"); $("#noteSearch").value = ""; }
    }
  });
  document.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); $("#globalSearch").focus(); }
    if (event.key === "Escape") { closeModal(); $("#focusOverlay").classList.remove("active"); }
  });
  $$(".timer-tab").forEach(tab => tab.addEventListener("click", () => selectTimerMode(tab.dataset.mode)));
  $("#timerStart").addEventListener("click", startTimer);
  $("#timerReset").addEventListener("click", () => { stopTimer(); timer.remaining = modeDuration(timer.mode); updateTimerDisplay(); });
  $("#saveTimerSettings").addEventListener("click", () => {
    const focus = Number($("#focusMinutes").value), short = Number($("#shortMinutes").value), long = Number($("#longMinutes").value);
    if (![focus, short, long].every(value => Number.isInteger(value) && value >= 1 && value <= 180)) return toast("Enter valid timer durations (1–180 minutes).", "error");
    data.focus.focusMinutes = focus; data.focus.shortMinutes = short; data.focus.longMinutes = long;
    stopTimer(); timer.remaining = modeDuration(timer.mode); save(); updateTimerDisplay(); toast("Timer durations saved.");
  });
  $("#focusModeToggle").addEventListener("click", () => $("#focusOverlay").classList.add("active"));
  $("#exitFocusMode").addEventListener("click", () => $("#focusOverlay").classList.remove("active"));
  $("#overlayTimerToggle").addEventListener("click", startTimer);
  $("#profileForm").addEventListener("submit", event => {
    event.preventDefault();
    const name = $("#profileName").value.trim(), target = Number($("#dailyTarget").value);
    if (!name || !Number.isInteger(target) || target < 1 || target > 16) return toast("Enter a name and a daily target from 1 to 16 hours.", "error");
    data.profile = { name, dailyTarget: target }; save(); renderAll(); toast("Preferences updated.");
  });
  $("#darkModeToggle").addEventListener("change", event => {
    data.theme = event.target.checked ? "dark" : "light";
    document.body.classList.toggle("dark", event.target.checked); save();
  });
  $("#resetData").addEventListener("click", () => {
    if (!confirm("Are you sure you want to reset ALL StudyFlow data? This cannot be undone.")) return;
    stopTimer(); data = defaultData(); plannerDay = todayISO(); save(); document.body.classList.remove("dark"); renderAll(); setPage("dashboard"); toast("Your StudyFlow data has been reset.");
  });
  $("#notificationButton").addEventListener("click", () => {
    const alerts = data.tasks.filter(task => !task.completed && task.dueDate && task.dueDate <= todayISO());
    if (!alerts.length) return toast("You're all clear. No urgent task deadlines!");
    toast(`${alerts.length} task${alerts.length === 1 ? "" : "s"} due today or overdue.`, "error");
    setPage("tasks"); $("#taskStatusFilter").value = "pending"; renderTasks();
  });

  document.body.classList.toggle("dark", data.theme === "dark");
  renderAll();
  setPage("dashboard");
  if ("Notification" in window && Notification.permission === "default") {
    // Notifications are optional; request permission only after an explicit timer completion.
  }
})();
