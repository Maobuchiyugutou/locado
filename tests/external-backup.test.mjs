import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  chooseExternalBackupFolder,
  disableExternalBackup,
  getExternalBackupStatus,
  writeExternalBackup,
} from "../src/external-backup.ts";

const BACKUP_PATTERN = /^locado-backup-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z-[0-9a-f]{8}\.json$/;
const WRITE_ERROR = { message: "写入外部备份失败，请检查文件夹权限和可用空间" };

class MemoryStorage {
  constructor() { this.data = new Map(); }
  getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
  setItem(key, value) { this.data.set(key, String(value)); }
  removeItem(key) { this.data.delete(key); }
}

function createIndexedDBMock() {
  const stores = new Map();
  return {
    open() {
      const openRequest = { result: null, error: null };
      queueMicrotask(() => {
        const database = {
          objectStoreNames: { contains: (name) => stores.has(name) },
          createObjectStore(name) { stores.set(name, new Map()); },
          close() {},
          transaction(storeName) {
            const transaction = { error: null };
            transaction.objectStore = () => {
              const schedule = (operation) => {
                const request = { result: undefined, error: null };
                queueMicrotask(() => {
                  try {
                    request.result = operation(stores.get(storeName));
                    request.onsuccess?.();
                    transaction.oncomplete?.();
                  } catch (error) {
                    request.error = error;
                    transaction.error = error;
                    transaction.onerror?.();
                    transaction.onabort?.();
                  }
                });
                return request;
              };
              return {
                get: (key) => schedule((store) => store.get(key)),
                put: (value, key) => schedule((store) => { store.set(key, value); return key; }),
                delete: (key) => schedule((store) => { store.delete(key); }),
              };
            };
            return transaction;
          },
        };
        openRequest.result = database;
        if (!stores.has("handles")) openRequest.onupgradeneeded?.();
        openRequest.onsuccess?.();
      });
      return openRequest;
    },
  };
}

function createDirectoryHandle(name, permission = "granted") {
  const handle = {
    name,
    permission,
    requestCalls: 0,
    files: new Map(),
    directories: new Set(),
    removed: [],
    corruptNextRead: false,
    async queryPermission(descriptor) {
      assert.deepEqual(descriptor, { mode: "readwrite" });
      return this.permission;
    },
    async requestPermission(descriptor) {
      assert.deepEqual(descriptor, { mode: "readwrite" });
      this.requestCalls++;
      this.permission = "granted";
      return this.permission;
    },
    async getFileHandle(filename, options) {
      assert.deepEqual(options, { create: true });
      return {
        async createWritable() {
          return {
            async write(data) { handle.files.set(filename, data); },
            async close() {},
          };
        },
        async getFile() {
          return {
            async text() {
              if (!handle.files.has(filename)) throw new Error("文件不存在");
              if (handle.corruptNextRead) {
                handle.corruptNextRead = false;
                return "corrupted";
              }
              return handle.files.get(filename);
            },
          };
        },
      };
    },
    async *entries() {
      for (const filename of handle.files.keys()) yield [filename, { kind: "file" }];
      for (const directory of handle.directories) yield [directory, { kind: "directory" }];
    },
    async removeEntry(filename) {
      handle.removed.push(filename);
      if (!handle.files.delete(filename)) throw new Error("文件不存在");
    },
  };
  return handle;
}

function createTauriFs(folder = "/selected/backups") {
  const fs = {
    folder,
    files: new Map(),
    directories: new Set(),
    operations: [],
    corruptNextRead: false,
    assertFilePath(path) {
      assert.equal(typeof path, "string");
      assert.ok(path.startsWith(`${folder}/`), `越权访问：${path}`);
      assert.equal(path.slice(folder.length + 1).includes("/"), false, `访问了子目录：${path}`);
    },
    async invoke(command, args = {}, options) {
      if (command === "plugin:path|join") {
        assert.equal(args.paths[0], folder);
        assert.equal(args.paths.length, 2);
        return args.paths.join("/");
      }
      if (command === "plugin:fs|write_text_file") {
        const path = decodeURIComponent(options.headers.path);
        fs.assertFilePath(path);
        assert.equal(args instanceof Uint8Array, true);
        fs.operations.push(["write", path]);
        fs.files.set(path, new TextDecoder().decode(args));
        return undefined;
      }
      if (command === "plugin:fs|read_text_file") {
        fs.assertFilePath(args.path);
        assert.equal(args.options, undefined);
        fs.operations.push(["read", args.path]);
        if (!fs.files.has(args.path)) throw new Error("文件不存在");
        const raw = fs.corruptNextRead ? "corrupted" : fs.files.get(args.path);
        fs.corruptNextRead = false;
        return Array.from(new TextEncoder().encode(raw));
      }
      if (command === "plugin:fs|rename") {
        fs.assertFilePath(args.oldPath);
        fs.assertFilePath(args.newPath);
        assert.equal(args.options, undefined);
        fs.operations.push(["rename", args.oldPath, args.newPath]);
        if (!fs.files.has(args.oldPath)) throw new Error("临时文件不存在");
        fs.files.set(args.newPath, fs.files.get(args.oldPath));
        fs.files.delete(args.oldPath);
        return undefined;
      }
      if (command === "plugin:fs|read_dir") {
        assert.equal(args.path, folder);
        assert.equal(args.options, undefined);
        fs.operations.push(["readDir", folder]);
        return [
          ...[...fs.files.keys()].map((path) => ({ name: path.slice(folder.length + 1), isFile: true, isDirectory: false, isSymlink: false })),
          ...[...fs.directories].map((name) => ({ name, isFile: false, isDirectory: true, isSymlink: false })),
        ];
      }
      if (command === "plugin:fs|remove") {
        fs.assertFilePath(args.path);
        assert.equal(args.options, undefined);
        fs.operations.push(["remove", args.path]);
        if (!fs.files.delete(args.path)) throw new Error("文件不存在");
        return undefined;
      }
      throw new Error(`未模拟的命令：${command}`);
    },
  };
  return fs;
}

function configureTauri(fs) {
  globalThis.isTauri = true;
  localStorage.setItem("locado.external-backup.folder", fs.folder);
  globalThis.window.__TAURI_INTERNALS__ = {
    invoke: (command, args, options) => fs.invoke(command, args, options),
  };
}

function selectDirectory(handle) {
  globalThis.window.showDirectoryPicker = async (options) => {
    assert.deepEqual(options, { mode: "readwrite" });
    return handle;
  };
}

function backupFiles(files) {
  return [...files.keys()]
    .map((name) => name.slice(name.lastIndexOf("/") + 1))
    .filter((name) => name.startsWith("locado-backup-") && name.endsWith(".json"))
    .sort();
}

const globalNames = ["window", "localStorage", "indexedDB", "isTauri"];
const globalDescriptors = new Map(globalNames.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));

beforeEach(() => {
  const values = {
    window: {},
    localStorage: new MemoryStorage(),
    indexedDB: createIndexedDBMock(),
    isTauri: false,
  };
  for (const name of globalNames) {
    Object.defineProperty(globalThis, name, { value: values[name], configurable: true, writable: true });
  }
});

afterEach(() => {
  for (const name of globalNames) {
    const descriptor = globalDescriptors.get(name);
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete globalThis[name];
  }
});

test("不支持与未配置时状态字段完整，写入为 disabled", async () => {
  assert.deepEqual(await getExternalBackupStatus(), {
    state: "unsupported", location: null, lastSuccessAt: null, lastFile: null,
  });
  assert.equal(await writeExternalBackup("{}"), "disabled");

  selectDirectory(createDirectoryHandle("备份"));
  assert.deepEqual(await getExternalBackupStatus(), {
    state: "disabled", location: null, lastSuccessAt: null, lastFile: null,
  });
  assert.equal(await writeExternalBackup("{}"), "disabled");
});

test("浏览器写入带排序时间戳和随机后缀的 JSON，并记录最近成功", async () => {
  const handle = createDirectoryHandle("备份");
  selectDirectory(handle);
  assert.equal(await chooseExternalBackupFolder(), "备份");
  assert.deepEqual(await getExternalBackupStatus(), {
    state: "ready", location: "备份", lastSuccessAt: null, lastFile: null,
  });
  assert.equal(await writeExternalBackup('{"tasks":[]}'), "written");
  const files = backupFiles(handle.files);
  assert.equal(files.length, 1);
  assert.match(files[0], BACKUP_PATTERN);
  assert.equal(handle.files.get(files[0]), '{"tasks":[]}');
  const status = await getExternalBackupStatus();
  assert.equal(status.state, "ready");
  assert.equal(status.location, "备份");
  assert.equal(typeof status.lastSuccessAt, "number");
  assert.ok(status.lastSuccessAt > 0);
  assert.equal(status.lastFile, files[0]);
});

test("浏览器每个目录仅保留最新五份且不误删其他文件或目录", async () => {
  const handle = createDirectoryHandle("备份");
  selectDirectory(handle);
  await chooseExternalBackupFolder();
  const oldNames = Array.from({ length: 6 }, (_, index) => (
    `locado-backup-202${index}-01-01T00-00-00-000Z-old${index}.json`
  ));
  for (const name of oldNames) handle.files.set(name, name);
  handle.files.set("notes.txt", "keep");
  handle.files.set("locado-auto-backup.json", "legacy");
  handle.directories.add("locado-backup-1999-01-01T00-00-00-000Z-directory.json");

  assert.equal(await writeExternalBackup("new"), "written");
  const status = await getExternalBackupStatus();
  assert.deepEqual(backupFiles(handle.files), [...oldNames.slice(2), status.lastFile].sort());
  assert.equal(handle.files.get(status.lastFile), "new");
  assert.deepEqual([...handle.removed].sort(), oldNames.slice(0, 2));
  assert.equal(handle.files.get("notes.txt"), "keep");
  assert.equal(handle.files.get("locado-auto-backup.json"), "legacy");
  assert.equal(handle.directories.has("locado-backup-1999-01-01T00-00-00-000Z-directory.json"), true);
});

test("权限非 granted 且未请求授权时返回 needs-permission", async () => {
  const handle = createDirectoryHandle("备份", "prompt");
  selectDirectory(handle);
  await chooseExternalBackupFolder();
  assert.deepEqual(await getExternalBackupStatus(), {
    state: "needs-permission", location: "备份", lastSuccessAt: null, lastFile: null,
  });
  assert.equal(await writeExternalBackup("{}", false), "needs-permission");
  assert.equal(handle.requestCalls, 0);
  assert.equal(handle.files.size, 0);
});

test("显式请求授权后可写入外部备份", async () => {
  const handle = createDirectoryHandle("备份", "prompt");
  selectDirectory(handle);
  await chooseExternalBackupFolder();
  assert.equal(await writeExternalBackup("authorized", true), "written");
  assert.equal(handle.requestCalls, 1);
  const files = backupFiles(handle.files);
  assert.equal(files.length, 1);
  assert.equal(handle.files.get(files[0]), "authorized");
});

test("浏览器读回校验失败会删除新文件且不轮转或更新成功状态", async () => {
  const handle = createDirectoryHandle("备份");
  selectDirectory(handle);
  await chooseExternalBackupFolder();
  await writeExternalBackup("saved");
  const previous = await getExternalBackupStatus();
  const oldNames = Array.from({ length: 5 }, (_, index) => (
    `locado-backup-201${index}-01-01T00-00-00-000Z-old${index}.json`
  ));
  for (const name of oldNames) handle.files.set(name, name);
  handle.corruptNextRead = true;

  await assert.rejects(writeExternalBackup("broken"), WRITE_ERROR);
  assert.deepEqual(await getExternalBackupStatus(), previous);
  assert.equal(handle.files.get(previous.lastFile), "saved");
  for (const name of oldNames) assert.equal(handle.files.get(name), name);
  assert.equal(backupFiles(handle.files).length, 6);
  assert.equal(handle.removed.length, 1);
  assert.match(handle.removed[0], BACKUP_PATTERN);
});

test("禁用后不再写入，保留已有文件与最近成功信息", async () => {
  const handle = createDirectoryHandle("备份");
  selectDirectory(handle);
  await chooseExternalBackupFolder();
  await writeExternalBackup("saved");
  const previous = await getExternalBackupStatus();
  const filename = previous.lastFile;
  await disableExternalBackup();
  assert.deepEqual(await getExternalBackupStatus(), {
    state: "disabled",
    location: null,
    lastSuccessAt: previous.lastSuccessAt,
    lastFile: filename,
  });
  assert.equal(await writeExternalBackup("new"), "disabled");
  assert.equal(handle.files.get(filename), "saved");
  assert.equal(backupFiles(handle.files).length, 1);
});

test("Tauri 临时文件读回后原子重命名，仅在所选目录操作并轮转五份", async () => {
  const fs = createTauriFs();
  configureTauri(fs);
  const oldNames = Array.from({ length: 6 }, (_, index) => (
    `locado-backup-202${index}-01-01T00-00-00-000Z-old${index}.json`
  ));
  for (const name of oldNames) fs.files.set(`${fs.folder}/${name}`, name);
  fs.files.set(`${fs.folder}/notes.txt`, "keep");
  fs.directories.add("locado-backup-1999-01-01T00-00-00-000Z-directory.json");

  assert.equal(await writeExternalBackup("tauri raw"), "written");
  const write = fs.operations[0];
  const read = fs.operations[1];
  const rename = fs.operations[2];
  assert.equal(write[0], "write");
  assert.match(write[1], /^\/selected\/backups\/\.locado-backup-.*\.json\.tmp$/);
  assert.deepEqual(read, ["read", write[1]]);
  assert.equal(rename[0], "rename");
  assert.equal(rename[1], write[1]);
  assert.match(rename[2], /^\/selected\/backups\/locado-backup-.*\.json$/);
  assert.equal(fs.files.has(write[1]), false);
  assert.equal(fs.files.get(rename[2]), "tauri raw");
  assert.deepEqual(fs.operations[3], ["readDir", fs.folder]);

  const finalName = rename[2].slice(fs.folder.length + 1);
  assert.deepEqual(backupFiles(fs.files), [...oldNames.slice(2), finalName].sort());
  assert.equal(fs.files.get(`${fs.folder}/notes.txt`), "keep");
  const status = await getExternalBackupStatus();
  assert.equal(status.state, "ready");
  assert.equal(status.location, fs.folder);
  assert.equal(typeof status.lastSuccessAt, "number");
  assert.equal(status.lastFile, finalName);
});

test("Tauri 读回校验失败会清理临时文件，不产生最终备份", async () => {
  const fs = createTauriFs();
  configureTauri(fs);
  fs.files.set(`${fs.folder}/locado-backup-2020-01-01T00-00-00-000Z-old.json`, "old");
  fs.corruptNextRead = true;

  await assert.rejects(writeExternalBackup("broken"), WRITE_ERROR);
  assert.deepEqual(backupFiles(fs.files), ["locado-backup-2020-01-01T00-00-00-000Z-old.json"]);
  assert.equal([...fs.files.keys()].some((path) => path.endsWith(".tmp")), false);
  assert.equal(fs.operations.some(([operation]) => operation === "rename"), false);
  assert.equal(fs.operations.some(([operation]) => operation === "readDir"), false);
  assert.deepEqual(await getExternalBackupStatus(), {
    state: "ready", location: fs.folder, lastSuccessAt: null, lastFile: null,
  });
});