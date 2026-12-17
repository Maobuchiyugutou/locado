import { afterEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createRecurrenceEditor, defaultRecurrence } from "../src/recurrence-editor.ts";

afterEach(() => mock.timers.reset());

function makeTask(id, overrides = {}) {
  return {
    id, projectId: "inbox", title: id, note: "", priority: 0,
    completed: false, completedAt: null, dueDate: new Date(2026, 10, 19, 9).getTime(),
    pinned: false, tags: [], subtasks: [], createdAt: 1, updatedAt: 1,
    ...overrides,
  };
}

function createHost(overrides = {}) {
  return {
    db: { updateTask: async () => {} },
    getTasks: () => [],
    persist: async (operation) => { await operation(); return true; },
    openDetail: () => {}, toast: () => {},
    el: () => { throw new Error("不应创建 DOM"); },
    selectControl: () => { throw new Error("不应创建下拉"); },
    toggleChip: () => { throw new Error("不应创建选项"); },
    dueLabel: String,
    fmtTime: String,
    ...overrides,
  };
}

test("默认重复规则覆盖五类及空日期", () => {
  const due = new Date(2026, 10, 19, 9).getTime();
  assert.deepEqual(defaultRecurrence("daily", due), { kind: "daily" });
  assert.deepEqual(defaultRecurrence("weekly", due), { kind: "weekly", weekdays: [4] });
  assert.deepEqual(defaultRecurrence("monthly", due), { kind: "monthly", day: 19 });
  assert.deepEqual(defaultRecurrence("yearly", due), { kind: "yearly", month: 11, day: 19 });
  assert.deepEqual(defaultRecurrence("afterCompletion", due), { kind: "afterCompletion", days: 3 });

  mock.timers.enable({ apis: ["Date"], now: new Date(2026, 0, 2, 12) });
  assert.deepEqual(defaultRecurrence("weekly", null), { kind: "weekly", weekdays: [5] });
});

test("非法规则和无日期只提示并刷新，不写数据库", async () => {
  for (const scenario of [
    { task: makeTask("invalid"), candidate: { kind: "weekly", weekdays: [] }, message: "请输入有效的重复规则" },
    { task: makeTask("nodate", { dueDate: null }), candidate: { kind: "daily" }, message: "请先设置日期" },
  ]) {
    const events = [];
    const transfer = createRecurrenceEditor(createHost({
      toast: (message) => events.push(`toast:${message}`),
      openDetail: (id) => events.push(`detail:${id}`),
      persist: async () => { events.push("persist"); return true; },
    }));
    await transfer.updateRecurrence(scenario.task, scenario.candidate, scenario.task.id);
    assert.deepEqual(events, [`toast:${scenario.message}`, `detail:${scenario.task.id}`]);
    assert.equal(scenario.task.updatedAt, 1);
  }
});

test("成功更新实时读取任务、同步脱链并按顺序写入和刷新", async () => {
  const events = [];
  let tasks = [];
  const original = makeTask("original", { recurrence: { kind: "daily" }, recurrenceNextId: "next" });
  const next = makeTask("next", {
    recurrence: { kind: "daily" }, recurrenceSourceId: "original", recurrenceNextId: "later",
  });
  const transfer = createRecurrenceEditor(createHost({
    getTasks: () => tasks,
    db: { updateTask: async (task) => events.push(`update:${task.id}`) },
    persist: async (operation) => { events.push("persist"); await operation(); events.push("saved"); return true; },
    openDetail: (id) => events.push(`detail:${id}`),
  }));
  tasks = [original, next];
  mock.timers.enable({ apis: ["Date"], now: new Date(2026, 10, 20, 12) });
  const expectedTime = Date.now();

  await transfer.updateRecurrence(original, { kind: "weekly", weekdays: [1, 4] }, "original");
  assert.deepEqual(original.recurrence, { kind: "weekly", weekdays: [1, 4] });
  assert.equal(original.recurrenceNextId, undefined);
  assert.equal(original.updatedAt, expectedTime);
  assert.equal(next.recurrence, undefined);
  assert.equal(next.recurrenceSourceId, undefined);
  assert.equal(next.recurrenceNextId, undefined);
  assert.equal(next.updatedAt, expectedTime);
  assert.deepEqual(events, ["persist", "update:original", "update:next", "saved", "detail:original"]);
});

test("来源不匹配的下一实例不会被清理或写入", async () => {
  const events = [];
  const original = makeTask("original", { recurrence: { kind: "daily" }, recurrenceNextId: "other" });
  const other = makeTask("other", { recurrence: { kind: "daily" }, recurrenceSourceId: "someone-else" });
  const transfer = createRecurrenceEditor(createHost({
    getTasks: () => [original, other],
    db: { updateTask: async (task) => events.push(task.id) },
    openDetail: (id) => events.push(`detail:${id}`),
  }));
  await transfer.updateRecurrence(original, null, "original");
  assert.equal(original.recurrenceNextId, undefined);
  assert.equal(other.recurrence.kind, "daily");
  assert.equal(other.recurrenceSourceId, "someone-else");
  assert.deepEqual(events, ["original", "detail:original"]);
});

test("持久化失败时不追加详情刷新", async () => {
  const events = [];
  const task = makeTask("task", { recurrence: { kind: "daily" } });
  const transfer = createRecurrenceEditor(createHost({
    persist: async () => { events.push("persist"); return false; },
    db: { updateTask: async () => events.push("update") },
    openDetail: () => events.push("detail"),
  }));
  await transfer.updateRecurrence(task, null, "task");
  assert.deepEqual(events, ["persist"]);
});

test("完成态只返回只读摘要，不创建编辑控件", () => {
  const task = makeTask("done", { completed: true, completedAt: 1, recurrence: { kind: "daily" } });
  const { recurrenceEditor } = createRecurrenceEditor(createHost({
    el: (tag, props, ...kids) => ({ tag, props, kids }),
  }));
  const result = recurrenceEditor(task, "done");
  assert.equal(result.tag, "div");
  assert.equal(result.props.class, "recurrence-preview");
  assert.deepEqual(result.kids, ["每天"]);
});
