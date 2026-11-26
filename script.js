/* ==========================================================
   مهامي | منطق قائمة المهام
   - إضافة، إنجاز، تعديل، حذف
   - مهام عاجلة تظهر أولًا
   - تصفية (الكل / المتبقية / المنجزة)
   - حلقة تقدم تتحدث تلقائيًا
   - الحفظ في المتصفح (localStorage)
   ========================================================== */

(() => {
  "use strict";

  const STORAGE_KEY = "mohamy.tasks.v1";
  const RING_LENGTH = 2 * Math.PI * 26; // محيط الدائرة (نصف القطر 26)

  const SAMPLE_TASKS = [
    { text: "راجع ملاحظات اجتماع الأسبوع", done: false, urgent: true },
    { text: "أرسل عرض السعر للعميل", done: false, urgent: false },
    { text: "احجز موعد صيانة السيارة", done: true, urgent: false },
  ];

  // ---------- دوال مساعدة ----------

  const $ = (id) => document.getElementById(id);

  const toArabicDigits = (value) =>
    String(value).replace(/\d/g, (digit) => "٠١٢٣٤٥٦٧٨٩"[digit]);

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  // ---------- التخزين ----------

  function isValidTask(task) {
    return (
      task &&
      typeof task.id === "string" &&
      typeof task.text === "string" &&
      typeof task.done === "boolean"
    );
  }

  function seedTasks() {
    const now = Date.now();
    return SAMPLE_TASKS.map((task, index) => ({
      id: uid(),
      createdAt: now - index * 1000,
      ...task,
    }));
  }

  function loadTasks() {
    let raw = null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch (_) {
      /* التخزين غير متاح: نعرض أمثلة فقط */
    }

    // أول زيارة: نعرض ثلاث مهام تجريبية. بعد ذلك يُحفظ ما يكتبه المستخدم.
    if (raw === null) return seedTasks();

    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter(isValidTask)
          .map((task) => ({ ...task, urgent: Boolean(task.urgent) }));
      }
    } catch (_) {
      /* بيانات تالفة: نبدأ بقائمة فارغة */
    }
    return [];
  }

  function saveTasks(tasks) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    } catch (_) {
      /* تجاهل: قد يكون المتصفح في وضع خاص */
    }
  }

  // ---------- الحالة ----------

  const state = {
    tasks: loadTasks(),
    filter: "all",
    editingId: null,
    urgent: false,
  };

  let pendingFocus = null;

  const refs = {
    list: $("task-list"),
    empty: $("empty"),
    summary: $("summary"),
    progress: $("progress"),
    pct: $("progress-pct"),
    ring: $("ring"),
    form: $("add-form"),
    input: $("new-task"),
    urgentToggle: $("urgent-toggle"),
    hint: $("hint"),
    filters: $("filters"),
    clearDone: $("clear-done"),
    date: $("today-date"),
    countAll: $("count-all"),
    countActive: $("count-active"),
    countDone: $("count-done"),
  };

  if (Object.values(refs).some((ref) => !ref)) return;

  // المنجز يذهب للأسفل، والعاجل أولًا. وداخل كل مجموعة يبقى ترتيب الإضافة
  // (المهام الجديدة تُضاف في بداية المصفوفة، والفرز في جافاسكربت ثابت).
  function sortedTasks() {
    return [...state.tasks].sort(
      (a, b) => Number(a.done) - Number(b.done) || Number(b.urgent) - Number(a.urgent)
    );
  }

  function visibleTasks() {
    return sortedTasks().filter((task) => {
      if (state.filter === "active") return !task.done;
      if (state.filter === "done") return task.done;
      return true;
    });
  }

  function commit() {
    saveTasks(state.tasks);
    render();
  }

  // ---------- العرض ----------

  function renderTask(task) {
    const item = el(
      "li",
      "task" + (task.done ? " is-done" : "") + (task.urgent ? " is-urgent" : "")
    );

    if (state.editingId === task.id) {
      item.append(renderEditForm(task));
      return item;
    }

    const label = el("label", "task-main");
    const checkbox = el("input", "task-check");
    checkbox.type = "checkbox";
    checkbox.checked = task.done;
    checkbox.dataset.focus = `toggle:${task.id}`;
    checkbox.addEventListener("change", () => {
      task.done = checkbox.checked;
      commit();
    });

    const mark = el("span", "task-mark");
    mark.setAttribute("aria-hidden", "true");
    label.append(checkbox, mark, el("span", "task-text", task.text));
    if (task.urgent) label.append(el("span", "task-flag", "عاجلة"));

    const editButton = el("button", "btn-text", "تعديل");
    editButton.type = "button";
    editButton.dataset.focus = `editbtn:${task.id}`;
    editButton.setAttribute("aria-label", `تعديل المهمة: ${task.text}`);
    editButton.addEventListener("click", () => {
      state.editingId = task.id;
      pendingFocus = `edit:${task.id}`;
      render();
    });

    const deleteButton = el("button", "btn-text btn-danger", "حذف");
    deleteButton.type = "button";
    deleteButton.setAttribute("aria-label", `حذف المهمة: ${task.text}`);
    deleteButton.addEventListener("click", () => {
      state.tasks = state.tasks.filter((other) => other.id !== task.id);
      pendingFocus = "new-task";
      commit();
    });

    const actions = el("div", "task-actions");
    actions.append(editButton, deleteButton);
    item.append(label, actions);
    return item;
  }

  function renderEditForm(task) {
    const form = el("form", "edit-form");

    const input = el("input");
    input.type = "text";
    input.value = task.text;
    input.maxLength = 120;
    input.dataset.focus = `edit:${task.id}`;
    input.setAttribute("aria-label", "تعديل نص المهمة");

    const save = el("button", "save", "حفظ");
    save.type = "submit";

    const cancel = el("button", "cancel", "إلغاء");
    cancel.type = "button";

    const finish = () => {
      state.editingId = null;
      pendingFocus = `editbtn:${task.id}`;
    };

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const text = input.value.trim();
      if (text) task.text = text;
      finish();
      commit();
    });

    cancel.addEventListener("click", () => {
      finish();
      render();
    });

    input.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        finish();
        render();
      }
    });

    form.append(input, save, cancel);
    return form;
  }

  function renderProgress() {
    const total = state.tasks.length;
    const done = state.tasks.filter((task) => task.done).length;
    const pct = total ? Math.round((done / total) * 100) : 0;

    refs.ring.style.strokeDasharray = `${(pct / 100) * RING_LENGTH} ${RING_LENGTH}`;
    refs.ring.style.opacity = pct === 0 ? "0" : "1";
    refs.pct.textContent = `${toArabicDigits(pct)}٪`;
    refs.progress.setAttribute("aria-label", `نسبة الإنجاز ${toArabicDigits(pct)} بالمئة`);

    if (total === 0) {
      refs.summary.textContent = "ابدأ بإضافة أول مهمة.";
    } else if (done === total) {
      refs.summary.textContent = "أنجزت كل المهام. أحسنت!";
    } else {
      refs.summary.textContent = `أنجزت ${toArabicDigits(done)} من ${toArabicDigits(total)}.`;
    }

    refs.countAll.textContent = toArabicDigits(total);
    refs.countDone.textContent = toArabicDigits(done);
    refs.countActive.textContent = toArabicDigits(total - done);
    refs.clearDone.disabled = done === 0;
  }

  function renderEmpty(visibleCount) {
    const total = state.tasks.length;
    let message = "";

    if (visibleCount === 0) {
      if (total === 0 || state.filter === "all") {
        message = "لا توجد مهام بعد. اكتب أول مهمة في الأعلى.";
      } else if (state.filter === "active") {
        message = "لا توجد مهام متبقية. أحسنت!";
      } else {
        message = "لا توجد مهام منجزة بعد.";
      }
    }

    refs.empty.textContent = message;
    refs.empty.hidden = visibleCount !== 0;
  }

  function render() {
    // نتذكر العنصر الذي عليه التركيز لنعيده بعد إعادة الرسم (مهم للوحة المفاتيح)
    const active = document.activeElement;
    const previousKey = active && active.dataset ? active.dataset.focus : undefined;

    const visible = visibleTasks();
    refs.list.replaceChildren(...visible.map(renderTask));
    renderEmpty(visible.length);
    renderProgress();

    const key = pendingFocus || previousKey;
    pendingFocus = null;
    if (!key) return;

    const target = document.querySelector(`[data-focus="${key}"]`) || refs.input;
    target.focus();
    if (key.startsWith("edit:") && typeof target.select === "function") target.select();
  }

  // ---------- الأحداث ----------

  refs.form.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = refs.input.value.trim();

    if (!text) {
      refs.hint.textContent = "اكتب نص المهمة أولًا.";
      refs.input.focus();
      return;
    }

    state.tasks.unshift({
      id: uid(),
      text,
      done: false,
      urgent: state.urgent,
      createdAt: Date.now(),
    });

    refs.input.value = "";
    refs.hint.textContent = "";
    state.urgent = false;
    refs.urgentToggle.setAttribute("aria-pressed", "false");

    // لو كانت التصفية على "المنجزة" لن تظهر المهمة الجديدة، فنرجع إلى "الكل"
    if (state.filter === "done") setFilter("all");

    pendingFocus = "new-task";
    commit();
  });

  refs.input.addEventListener("input", () => {
    refs.hint.textContent = "";
  });

  refs.urgentToggle.addEventListener("click", () => {
    state.urgent = !state.urgent;
    refs.urgentToggle.setAttribute("aria-pressed", String(state.urgent));
  });

  function setFilter(filter) {
    state.filter = filter;
    refs.filters.querySelectorAll("button").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.filter === filter));
    });
  }

  refs.filters.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-filter]");
    if (!button) return;
    setFilter(button.dataset.filter);
    render();
  });

  refs.clearDone.addEventListener("click", () => {
    state.tasks = state.tasks.filter((task) => !task.done);
    pendingFocus = "new-task";
    commit();
  });

  // ---------- التشغيل ----------

  try {
    refs.date.textContent = new Date().toLocaleDateString("ar-EG", {
      weekday: "long",
      day: "numeric",
      month: "long",
    });
  } catch (_) {
    refs.date.textContent = "";
  }

  render();
})();
