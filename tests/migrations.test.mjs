import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  assertSnapshotImport,
  createLocalStore,
  normalizeSnapshot,
  onStorageError,
  SNAPSHOT_KEY,
} from "../src/db.ts";
import {
  CURRENT_SCHEMA_VERSION,
  migrateSnapshotRecord,
  UnsupportedSchemaVersionError,
} from "../src/migrations.ts";
import { BACKUP_PREFIX, flushAutoBackup, listBackups, readBackupSnapshot } from "../src/backups.ts";

class MemoryStorage {
  constructor() { this.data = new Map(); this.failPrefix = null; }
  getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
  setItem(key, value) {
    if (this.failPrefix && key.startsWith(this.failPrefix)) throw new Error("write failed");
    this.data.set(key, String(value));
  }
  removeItem(key) { this.data.delete(key); }
  key(index) { return [...this.data.keys()][index] ?? null; }
  get length() { return this.data.size; }
}

function legacySnapshot() {
  return {
    projects: [{ id: "inbox", name: "收集箱" }],
    tags: [],
    tasks: [{
      id: "history", projectId: "inbox", title: "历史任务", completed: true,
      completedAt: 123456, createdAt: 100000, updatedAt: 123456,
      tags: [], subtasks: [],
    }],
    filters: [],
    habits: [{ id: "habit", name: "阅读", checkins: ["2026-10-1"] }],
    focusRecords: [],
  };
}

onStorageError(() => {});

beforeEach(() => {
  flushAutoBackup();
  let chain = Promise.resolve();
  const locks = {
    request(_name, callback) {
      const result = chain.then(callback);
      chain = result.then(() => undefined, () => undefined);
      return result;
    },
  };
  Object.defineProperty(globalThis, "navigator", { value: { locks }, configurable: true });
});

test("无版本号的旧快照升级到当前版本并保留历史字段", () => {
  const legacy = legacySnapshot();
  const result = normalizeSnapshot(legacy);
  assert.equal(result.sourceVersion, 1);
  assert.equal(result.migrated, true);
  assert.equal(result.snap.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(result.snap.tasks[0].id, "history");
  assert.equal(result.snap.tasks[0].completedAt, 123456);
  assert.equal(result.snap.tasks[0].createdAt, 100000);
  assert.deepEqual(result.snap.habits[0].checkins, ["2026-10-1"]);
  assert.doesNotThrow(() => assertSnapshotImport(legacy));
});

test("v2 迁移按旧回退语义折算 priority 并删除四象限字段", () => {
  const result = migrateSnapshotRecord({
    schemaVersion: 2,
    tasks: [
      { id: "both", priority: 0, important: true, urgent: true },
      { id: "neither", priority: 5, important: false, urgent: false },
      { id: "important-only", priority: 5, important: false },
      { id: "urgent-only", priority: 1, urgent: false },
      { id: "fallback", priority: 3 },
      { id: "nonboolean", priority: 5, important: "yes", urgent: null },
    ],
  });
  assert.equal(CURRENT_SCHEMA_VERSION, 3);
  assert.equal(result.sourceVersion, 2);
  assert.equal(result.migrated, true);
  assert.equal(result.data.schemaVersion, 3);
  assert.deepEqual(result.data.tasks.map((task) => task.priority), [5, 0, 1, 0, 3, 5]);
  for (const task of result.data.tasks) {
    assert.equal(Object.hasOwn(task, "important"), false);
    assert.equal(Object.hasOwn(task, "urgent"), false);
  }
});

test("v3 手工导入同样规整冲突字段且不误报迁移", () => {
  const result = normalizeSnapshot({
    schemaVersion: 3,
    projects: [{ id: "inbox" }],
    tags: [],
    tasks: [
      { id: "conflict", priority: 5, important: false, urgent: false },
      { id: "partial", priority: 1, important: true },
      { id: "fallback", priority: 3 },
    ],
  });
  assert.equal(result.sourceVersion, 3);
  assert.equal(result.migrated, false);
  assert.deepEqual(result.snap.tasks.map((task) => task.priority), [0, 5, 3]);
  for (const task of result.snap.tasks) {
    assert.equal(Object.hasOwn(task, "important"), false);
    assert.equal(Object.hasOwn(task, "urgent"), false);
  }
});

test("当前版本不会重复迁移，未来版本明确拒绝", () => {
  const current = { ...legacySnapshot(), schemaVersion: CURRENT_SCHEMA_VERSION };
  const result = migrateSnapshotRecord(current);
  assert.equal(result.migrated, false);
  assert.deepEqual(result.data, current);
  assert.throws(
    () => normalizeSnapshot({ ...current, schemaVersion: CURRENT_SCHEMA_VERSION + 1 }),
    UnsupportedSchemaVersionError,
  );
});

test("本地旧数据先保留迁移前原文再写入新版本", async () => {
  globalThis.localStorage = new MemoryStorage();
  const legacy = legacySnapshot();
  const original = JSON.stringify(legacy);
  localStorage.setItem(SNAPSHOT_KEY, original);
  const db = createLocalStore();
  const snap = await db.load();
  assert.equal(snap.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(snap.tasks[0].id, "history");
  assert.equal(JSON.parse(localStorage.getItem(SNAPSHOT_KEY)).schemaVersion, CURRENT_SCHEMA_VERSION);

  const backups = listBackups();
  const protection = backups.find((backup) => backup.reason === "before-migration");
  assert.ok(protection);
  assert.equal(readBackupSnapshot(protection.key).data.schemaVersion, undefined);
  assert.equal(readBackupSnapshot(protection.key).data.tasks[0].id, "history");
});

test("迁移前备份失败时保留原始主键且不启动应用", async () => {
  globalThis.localStorage = new MemoryStorage();
  const original = JSON.stringify(legacySnapshot());
  localStorage.setItem(SNAPSHOT_KEY, original);
  localStorage.failPrefix = BACKUP_PREFIX;
  const db = createLocalStore();
  await assert.rejects(() => db.load());
  assert.equal(localStorage.getItem(SNAPSHOT_KEY), original);
});

test("非对象存储不会误进迁移备份流程", async () => {
  globalThis.localStorage = new MemoryStorage();
  localStorage.setItem(SNAPSHOT_KEY, "null");
  const db = createLocalStore();
  const snap = await db.load();
  assert.equal(snap.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(listBackups().some((backup) => backup.reason === "before-migration"), false);
});

test("空对象按结构损坏保留原文副本后写入规整快照", async () => {
  globalThis.localStorage = new MemoryStorage();
  localStorage.setItem(SNAPSHOT_KEY, "{}");
  const db = createLocalStore();
  const snap = await db.load();
  assert.equal(snap.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.ok(Array.isArray(snap.tasks));
  const corruptKey = [...localStorage.data.keys()].find((key) => key.startsWith(SNAPSHOT_KEY + ".corrupt."));
  assert.ok(corruptKey);
  assert.equal(localStorage.getItem(corruptKey), "{}");
  assert.equal(JSON.parse(localStorage.getItem(SNAPSHOT_KEY)).schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(listBackups().some((backup) => backup.reason === "before-migration"), false);
});

test("当前版本结构损坏同样先保留原文再写回修复结果", async () => {
  globalThis.localStorage = new MemoryStorage();
  const damaged = { ...legacySnapshot(), schemaVersion: CURRENT_SCHEMA_VERSION, tasks: [null] };
  const original = JSON.stringify(damaged);
  localStorage.setItem(SNAPSHOT_KEY, original);
  const db = createLocalStore();
  const snap = await db.load();
  assert.equal(snap.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.deepEqual(snap.tasks, []);
  const corruptKey = [...localStorage.data.keys()].find((key) => key.startsWith(SNAPSHOT_KEY + ".corrupt."));
  assert.ok(corruptKey);
  assert.equal(localStorage.getItem(corruptKey), original);
  assert.deepEqual(JSON.parse(localStorage.getItem(SNAPSHOT_KEY)).tasks, []);
  assert.equal(listBackups().some((backup) => backup.reason === "before-migration"), false);
});

test("结构损坏原文副本失败时不改写主键", async () => {
  globalThis.localStorage = new MemoryStorage();
  localStorage.setItem(SNAPSHOT_KEY, "{}");
  localStorage.failPrefix = SNAPSHOT_KEY + ".corrupt.";
  const db = createLocalStore();
  await assert.rejects(() => db.load());
  assert.equal(localStorage.getItem(SNAPSHOT_KEY), "{}");
});

test("正常当前版本读取不创建额外保护备份也不改写原文", async () => {
  globalThis.localStorage = new MemoryStorage();
  const current = { ...legacySnapshot(), schemaVersion: CURRENT_SCHEMA_VERSION };
  const original = JSON.stringify(current);
  localStorage.setItem(SNAPSHOT_KEY, original);
  const db = createLocalStore();
  const snap = await db.load();
  assert.equal(snap.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(localStorage.getItem(SNAPSHOT_KEY), original);
  assert.deepEqual(listBackups(), []);
});

test("未来版本数据在读取和后续写入中都保持原文不变", async () => {
  globalThis.localStorage = new MemoryStorage();
  const future = JSON.stringify({ ...legacySnapshot(), schemaVersion: CURRENT_SCHEMA_VERSION + 1 });
  localStorage.setItem(SNAPSHOT_KEY, future);
  const db = createLocalStore();
  await assert.rejects(() => db.load(), UnsupportedSchemaVersionError);
  await assert.rejects(() => db.saveTask({ id: "new-task" }), UnsupportedSchemaVersionError);
  assert.equal(localStorage.getItem(SNAPSHOT_KEY), future);
});
