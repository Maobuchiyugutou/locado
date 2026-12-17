import { afterEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createDataTransfer } from "../src/data-transfer.ts";
import { INBOX_ID } from "../src/seed.ts";

const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

afterEach(() => {
  if (originalDocument) Object.defineProperty(globalThis, "document", originalDocument);
  else delete globalThis.document;
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
  mock.timers.reset();
});

function makeSnapshot() {
  return {
    schemaVersion: 3,
    projects: [
      { id: INBOX_ID, name: "收集箱", color: "#3e63dd", sortOrder: 0, createdAt: 1 },
      { id: "work", name: "工作", color: "#0091ff", sortOrder: 1, createdAt: 2 },
    ],
    tags: [{ id: "tag-work", name: "工作", color: "#0091ff" }],
    tasks: [], filters: [], habits: [], focusRecords: [],
  };
}

function makeTask(id, projectId, tags = []) {
  return {
    id, projectId, title: id, note: "", priority: 0, completed: false, completedAt: null,
    dueDate: null, pinned: false, tags, subtasks: [], createdAt: 1, updatedAt: 1,
  };
}

function validBackup() {
  return {
    schemaVersion: 3,
    projects: [{ id: INBOX_ID, name: "收集箱", color: "#3e63dd", sortOrder: 0, createdAt: 1 }],
    tags: [], tasks: [makeTask("restored", INBOX_ID)], filters: [], habits: [], focusRecords: [],
  };
}

function createHost(overrides = {}) {
  const snapshot = makeSnapshot();
  return {
    db: { reload: async () => snapshot, replaceAll: async () => {} },
    parseCsv: () => ({ projects: [], tags: [], tasks: [], warnings: [] }),
    setSnapshot: () => {},
    flushSaves: async () => true,
    persist: async (operation) => { await operation(); return true; },
    closeDetail: () => {}, render: () => {}, recordExport: () => {},
    isTauri: () => false,
    saveDialog: async () => null,
    writeTextFile: async () => {},
    ...overrides,
  };
}

test("Web 导出点击并移除链接，延迟释放 URL 且只计量一次", async () => {
  const events = [];
  const anchor = {
    href: "", download: "",
    click: () => events.push("click"),
    remove: () => events.push("remove"),
  };
  globalThis.document = {
    createElement: (tag) => { assert.equal(tag, "a"); return anchor; },
    body: { append: (node) => { assert.equal(node, anchor); events.push("append"); } },
  };
  URL.createObjectURL = () => { events.push("create"); return "blob:backup"; };
  URL.revokeObjectURL = (url) => events.push(`revoke:${url}`);
  mock.timers.enable({ apis: ["setTimeout"] });
  const { download } = createDataTransfer(createHost({ recordExport: () => events.push("export") }));

  await download("backup.json", "{}");
  assert.equal(anchor.href, "blob:backup");
  assert.equal(anchor.download, "backup.json");
  assert.deepEqual(events, ["create", "append", "click", "remove", "export"]);
  mock.timers.tick(999);
  assert.equal(events.some((event) => event.startsWith("revoke")), false);
  mock.timers.tick(1);
  assert.equal(events.at(-1), "revoke:blob:backup");
});

test("Tauri 取消导出时不写文件也不计量", async () => {
  const events = [];
  const { download } = createDataTransfer(createHost({
    isTauri: () => true,
    saveDialog: async (options) => { events.push(options); return null; },
    writeTextFile: async () => { events.push("write"); },
    recordExport: () => events.push("export"),
  }));
  await download("backup.json", "content");
  assert.deepEqual(events, [{ defaultPath: "backup.json", filters: [{ name: "JSON", extensions: ["json"] }] }]);
});

test("Tauri 成功写入后计量，写入失败不计量", async () => {
  const events = [];
  const host = createHost({
    isTauri: () => true,
    saveDialog: async () => "/tmp/backup.json",
    writeTextFile: async (path, text) => events.push([path, text]),
    recordExport: () => events.push("export"),
  });
  await createDataTransfer(host).download("backup.json", "content");
  assert.deepEqual(events, [["/tmp/backup.json", "content"], "export"]);

  let exports = 0;
  const failing = createDataTransfer(createHost({
    isTauri: () => true,
    saveDialog: async () => "/tmp/fail.json",
    writeTextFile: async () => { throw new Error("disk full"); },
    recordExport: () => { exports++; },
  }));
  await assert.rejects(failing.download("backup.json", "content"), /disk full/);
  assert.equal(exports, 0);
});

test("CSV 复用同名清单和标签、重映射任务并保留持久化顺序", async () => {
  const events = [];
  const current = makeSnapshot();
  let saved = null;
  let assigned = null;
  const parsed = {
    projects: [
      { id: "import-work", name: "工作", color: "#0091ff", sortOrder: 0, createdAt: 3 },
      { id: "import-life", name: "生活", color: "#30a46c", sortOrder: 1, createdAt: 4 },
    ],
    tags: [
      { id: "import-tag-work", name: "工作", color: "#0091ff" },
      { id: "import-tag-new", name: "新标签", color: "#8e4ec6" },
    ],
    tasks: [
      makeTask("one", "import-work", ["import-tag-work", "import-tag-new"]),
      makeTask("two", "import-life"),
      makeTask("orphan", "missing", ["unknown"]),
    ],
    warnings: ["解析警告"],
  };
  const transfer = createDataTransfer(createHost({
    parseCsv: () => { events.push("parse"); return parsed; },
    flushSaves: async () => { events.push("flush"); return true; },
    db: {
      reload: async () => { events.push("reload"); return current; },
      replaceAll: async (snapshot) => { events.push("replaceAll"); saved = snapshot; },
    },
    setSnapshot: (snapshot) => { events.push("setSnapshot"); assigned = snapshot; },
    persist: async (operation) => { events.push("persist"); await operation(); return true; },
    render: () => events.push("render"),
  }));

  const result = await transfer.importCsvText("csv");
  assert.equal(assigned, current);
  assert.equal(saved, current);
  assert.deepEqual(events, ["parse", "flush", "reload", "setSnapshot", "persist", "replaceAll"]);
  assert.deepEqual(current.tasks.map((task) => task.projectId), ["work", "import-life", INBOX_ID]);
  assert.deepEqual(current.tasks[0].tags, ["tag-work", "import-tag-new"]);
  assert.deepEqual(current.tasks[2].tags, []);
  assert.equal(result.tasks, 3);
  assert.equal(result.projects, 1);
  assert.equal(result.tags, 1);
  assert.deepEqual(result.warnings, ["解析警告", "1 个任务未找到所属清单,已放入收集箱"]);
});

test("CSV 解析失败时不会刷新待保存修改", async () => {
  const events = [];
  const transfer = createDataTransfer(createHost({
    parseCsv: () => { events.push("parse"); throw new Error("bad csv"); },
    flushSaves: async () => { events.push("flush"); return true; },
  }));
  await assert.rejects(transfer.importCsvText("bad"), /bad csv/);
  assert.deepEqual(events, ["parse"]);
});

test("CSV 待保存修改失败时不会重新读取快照", async () => {
  const events = [];
  const transfer = createDataTransfer(createHost({
    parseCsv: () => { events.push("parse"); return { projects: [], tags: [], tasks: [], warnings: [] }; },
    flushSaves: async () => { events.push("flush"); return false; },
    db: { reload: async () => { events.push("reload"); return makeSnapshot(); }, replaceAll: async () => {} },
  }));
  await assert.rejects(transfer.importCsvText("csv"), /当前修改未保存，已取消导入/);
  assert.deepEqual(events, ["parse", "flush"]);
});

test("CSV 重新读取失败时不会进入持久化", async () => {
  const events = [];
  const transfer = createDataTransfer(createHost({
    parseCsv: () => { events.push("parse"); return { projects: [], tags: [], tasks: [], warnings: [] }; },
    flushSaves: async () => { events.push("flush"); return true; },
    db: {
      reload: async () => { events.push("reload"); throw new Error("read failed"); },
      replaceAll: async () => { events.push("replaceAll"); },
    },
    persist: async () => { events.push("persist"); return true; },
  }));
  await assert.rejects(transfer.importCsvText("csv"), /read failed/);
  assert.deepEqual(events, ["parse", "flush", "reload"]);
});

test("CSV 持久化失败时保留原错误且不触发界面渲染", async () => {
  const events = [];
  const transfer = createDataTransfer(createHost({
    parseCsv: () => { events.push("parse"); return { projects: [], tags: [], tasks: [], warnings: [] }; },
    flushSaves: async () => { events.push("flush"); return true; },
    db: { reload: async () => { events.push("reload"); return makeSnapshot(); }, replaceAll: async () => {} },
    setSnapshot: () => events.push("setSnapshot"),
    persist: async () => { events.push("persist"); return false; },
    render: () => events.push("render"),
  }));
  await assert.rejects(transfer.importCsvText("csv"), /导入未保存，已恢复原数据/);
  assert.deepEqual(events, ["parse", "flush", "reload", "setSnapshot", "persist"]);
});

test("恢复非法输入时不会刷新或替换数据", async () => {
  const events = [];
  const transfer = createDataTransfer(createHost({
    flushSaves: async () => { events.push("flush"); return true; },
    persist: async () => { events.push("persist"); return true; },
  }));
  await assert.rejects(transfer.restoreWithProtection(null), /备份必须是 JSON 对象/);
  assert.deepEqual(events, []);
});

test("恢复在待保存或持久化失败时不执行成功副作用", async () => {
  for (const stage of ["flush", "persist"]) {
    const events = [];
    const transfer = createDataTransfer(createHost({
      flushSaves: async () => { events.push("flush"); return stage !== "flush"; },
      persist: async () => { events.push("persist"); return false; },
      closeDetail: () => events.push("close"),
      setSnapshot: () => events.push("setSnapshot"),
      render: () => events.push("render"),
    }));
    const message = stage === "flush" ? /当前修改未保存，已取消恢复/ : /恢复未保存，已保留原数据/;
    await assert.rejects(transfer.restoreWithProtection(validBackup()), message);
    assert.deepEqual(events, stage === "flush" ? ["flush"] : ["flush", "persist"]);
  }
});

test("恢复成功后按顺序替换快照、关闭详情并渲染", async () => {
  const events = [];
  let saved = null;
  let assigned = null;
  const transfer = createDataTransfer(createHost({
    flushSaves: async () => { events.push("flush"); return true; },
    db: {
      reload: async () => makeSnapshot(),
      replaceAll: async (snapshot) => { events.push("replaceAll"); saved = snapshot; },
    },
    persist: async (operation) => { events.push("persist"); await operation(); return true; },
    closeDetail: (rerender) => events.push(`close:${rerender}`),
    setSnapshot: (snapshot) => { events.push("setSnapshot"); assigned = snapshot; },
    render: () => events.push("render"),
  }));

  const result = await transfer.restoreWithProtection(validBackup());
  assert.equal(result.snap.schemaVersion, 3);
  assert.deepEqual(result.warnings, []);
  assert.equal(saved, result.snap);
  assert.equal(assigned, result.snap);
  assert.deepEqual(events, ["flush", "persist", "replaceAll", "close:false", "setSnapshot", "render"]);
});
