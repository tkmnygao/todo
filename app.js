"use strict";

const STORAGE_KEY = "todo-app";

// 絞り込みの条件と、1件もないときの文言
const FILTERS = {
  all: { matches: () => true, empty: "TODOはまだありません。上の欄から追加できます。" },
  active: { matches: (todo) => !todo.done, empty: "未完了のTODOはありません。" },
  done: { matches: (todo) => todo.done, empty: "完了したTODOはまだありません。" },
};

const $ = (id) => document.getElementById(id);
const list = $("list");
const newText = $("new-text");
const summary = $("summary");

// ---- アプリの状態 ----

let todos = load(); // [{ id, text, done }] 新しいものが先頭
let filter = "all";
let editingId = null;
let removed = []; // 直前に削除したもの [{ todo, index }]

// ---- 保存と読み込み(localStorage) ----

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!Array.isArray(data)) return [];
    return data
      .filter((t) => t && typeof t.id === "string" && typeof t.text === "string")
      .map((t) => ({ id: t.id, text: t.text, done: t.done === true }));
  } catch {
    return [];
  }
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(todos));
    $("save-error").hidden = true;
  } catch {
    $("save-error").hidden = false;
  }
}

// ---- 操作 ----

function addTodo(text) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2);
  todos.unshift({ id, text, done: false });
  removed = [];
  // 「完了」だけを表示中だと追加したものが見えないので、表示を戻す
  if (filter === "done") filter = "all";
  save();
  render();
}

function toggleTodo(todo, row) {
  todo.done = !todo.done;
  save();
  if (filter === "all") {
    row.classList.toggle("is-done", todo.done);
    renderStatus();
  } else {
    render(); // 絞り込みの対象から外れるので、一覧を作り直す
  }
}

function removeTodos(shouldRemove) {
  removed = todos
    .map((todo, index) => ({ todo, index }))
    .filter(({ todo }) => shouldRemove(todo));
  todos = todos.filter((todo) => !shouldRemove(todo));
  save();
  render();
}

function undoRemove() {
  // 前から順に戻すと、元の位置に収まる
  for (const { todo, index } of removed) todos.splice(index, 0, todo);
  removed = [];
  save();
  render();
  summary.focus();
}

function startEdit(todo) {
  editingId = todo.id;
  const input = replaceRow(todo).querySelector("input");
  input.focus();
  input.select();
}

// 空にして確定したときは、誤って消さないよう元の内容を残す
function finishEdit(todo, text) {
  if (editingId !== todo.id) return;
  editingId = null;
  if (text && text !== todo.text) {
    todo.text = text;
    save();
  }
  return replaceRow(todo);
}

// ---- 表示 ----

function createElement(tag, props = {}, ...children) {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

function createRow(todo) {
  const row = createElement("li", { className: todo.done ? "is-done" : "" });
  row.dataset.id = todo.id;
  row.append(...(todo.id === editingId ? editControls(todo) : viewControls(todo, row)));
  return row;
}

function viewControls(todo, row) {
  const checkbox = createElement("input", { type: "checkbox", checked: todo.done });
  checkbox.dataset.control = "check";
  checkbox.addEventListener("change", () => toggleTodo(todo, row));

  const edit = createElement("button", { type: "button", className: "row-button" }, "編集");
  edit.dataset.control = "edit";
  edit.setAttribute("aria-label", `「${todo.text}」を編集`);
  edit.addEventListener("click", () => startEdit(todo));

  const remove = createElement("button", { type: "button", className: "row-button" }, "削除");
  remove.dataset.control = "remove";
  remove.setAttribute("aria-label", `「${todo.text}」を削除`);
  remove.addEventListener("click", () => removeTodos((t) => t.id === todo.id));

  const text = createElement("span", { className: "text" }, todo.text);
  return [createElement("label", {}, checkbox, text), edit, remove];
}

function editControls(todo) {
  const input = createElement("input", { type: "text", value: todo.text, maxLength: 200 });
  input.setAttribute("aria-label", "TODOを編集");
  input.addEventListener("blur", () => finishEdit(todo, input.value.trim()));
  input.addEventListener("keydown", (event) => {
    // 日本語の変換を確定するEnterでは保存しない(229はSafari用)
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key !== "Enter" && event.key !== "Escape") return;
    // このあとフォーカスを移す「編集」ボタンまで、同じEnterで押されるのを防ぐ
    event.preventDefault();
    const text = event.key === "Enter" ? input.value.trim() : "";
    finishEdit(todo, text).querySelector('[data-control="edit"]').focus();
  });
  return [input, createElement("span", { className: "edit-hint" }, "Enterで保存")];
}

// 1行だけ作り直す。全体を作り直すと、編集中にほかのボタンを押したとき、
// そのボタンごと入れ替わってクリックが効かなくなる
function replaceRow(todo) {
  const row = createRow(todo);
  [...list.children].find((li) => li.dataset.id === todo.id).replaceWith(row);
  return row;
}

function render() {
  // 作り直しでキーボードの位置が失われないよう、覚えておいて戻す
  const active = document.activeElement;
  const activeRow = active.closest("#list li");
  const activeIndex = [...list.children].indexOf(activeRow);

  list.replaceChildren(...todos.filter(FILTERS[filter].matches).map(createRow));
  renderStatus();

  if (activeRow) {
    const rows = [...list.children];
    const row =
      rows.find((li) => li.dataset.id === activeRow.dataset.id) ??
      rows[Math.min(activeIndex, rows.length - 1)];
    const control = row?.querySelector(`[data-control="${active.dataset.control}"]`);
    (control ?? summary).focus();
  }
}

function renderStatus() {
  const rest = todos.filter((todo) => !todo.done).length;
  if (todos.length === 0) summary.textContent = "";
  else if (rest === 0) summary.textContent = "すべて完了しました";
  else summary.textContent = `残り${rest}件 / 全${todos.length}件`;

  for (const button of $("filters").children) {
    button.setAttribute("aria-pressed", String(button.dataset.filter === filter));
  }
  $("clear-done").hidden = rest === todos.length;

  $("empty").hidden = list.children.length > 0;
  $("empty").textContent = FILTERS[filter].empty;

  $("notice").hidden = removed.length === 0;
  if (removed.length === 1) {
    $("notice-text").textContent = `削除しました: ${removed[0].todo.text}`;
  } else if (removed.length > 1) {
    $("notice-text").textContent = `${removed.length}件を削除しました`;
  }
}

// ---- イベント ----

$("add-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const text = newText.value.trim();
  if (text) addTodo(text);
  newText.value = "";
  newText.focus();
});

$("filters").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  filter = button.dataset.filter;
  render();
});

$("clear-done").addEventListener("click", () => {
  removeTodos((todo) => todo.done);
  summary.focus();
});

$("undo").addEventListener("click", undoRemove);

// 別のタブで変更されたら、こちらの表示も合わせる
window.addEventListener("storage", (event) => {
  if (event.key !== STORAGE_KEY && event.key !== null) return;
  todos = load();
  editingId = null;
  removed = [];
  render();
});

render();
