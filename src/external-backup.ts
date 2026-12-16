import { isTauri } from "@tauri-apps/api/core";
import { join } from "@tauri-apps/api/path";
import { open } from "@tauri-apps/plugin-dialog";
import { readDir, readTextFile, remove, rename, writeTextFile } from "@tauri-apps/plugin-fs";

export type ExternalBackupState = "disabled" | "ready" | "needs-permission" | "unsupported";

export interface ExternalBackupStatus {
  state: ExternalBackupState;
  location: string | null;
  lastSuccessAt: number | null;
  lastFile: string | null;
}

interface DirectoryPermissionDescriptor {
  mode: "readwrite";
}

interface WritableFile {
  write(data: string): Promise<void>;
  close(): Promise<void>;
}

interface BackupFileHandle {
  createWritable(): Promise<WritableFile>;
  getFile(): Promise<{ text(): Promise<string> }>;
}

interface DirectoryHandle {
  name: string;
  queryPermission(descriptor: DirectoryPermissionDescriptor): Promise<PermissionState>;
  requestPermission(descriptor: DirectoryPermissionDescriptor): Promise<PermissionState>;
  getFileHandle(name: string, options: { create: true }): Promise<BackupFileHandle>;
  entries(): AsyncIterableIterator<[string, { kind: "file" | "directory" }]>;
  removeEntry(name: string): Promise<void>;
}

interface DirectoryPickerHost {
  showDirectoryPicker?(options: { mode: "readwrite" }): Promise<DirectoryHandle>;
}

const BACKUP_PREFIX = "locado-backup-";
const BACKUP_SUFFIX = ".json";
const BACKUP_LIMIT = 5;
const TAURI_FOLDER_KEY = "locado.external-backup.folder";
const BROWSER_FOLDER_KEY = "locado.external-backup.browser-folder";
const LAST_SUCCESS_AT_KEY = "locado.external-backup.last-success-at";
const LAST_FILE_KEY = "locado.external-backup.last-file";
const HANDLE_DB_NAME = "locado.external-backup";
const HANDLE_STORE_NAME = "handles";
const HANDLE_KEY = "directory";
const PERMISSION: DirectoryPermissionDescriptor = { mode: "readwrite" };

function directoryPickerHost(): DirectoryPickerHost | null {
  if (typeof window === "undefined") return null;
  return window as unknown as DirectoryPickerHost;
}

function openHandleDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(HANDLE_DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(HANDLE_STORE_NAME)) {
        request.result.createObjectStore(HANDLE_STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("无法打开外部备份配置"));
  });
}

async function useHandleStore<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openHandleDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(HANDLE_STORE_NAME, mode);
      const request = operation(transaction.objectStore(HANDLE_STORE_NAME));
      let result: T;
      request.onsuccess = () => { result = request.result; };
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error ?? request.error ?? new Error("外部备份配置操作失败"));
      transaction.onabort = () => reject(transaction.error ?? request.error ?? new Error("外部备份配置操作已中止"));
    });
  } finally {
    database.close();
  }
}

async function getDirectoryHandle(): Promise<DirectoryHandle | null> {
  const handle = await useHandleStore("readonly", (store) => (
    store.get(HANDLE_KEY) as IDBRequest<DirectoryHandle | undefined>
  ));
  return handle ?? null;
}

async function saveDirectoryHandle(handle: DirectoryHandle): Promise<void> {
  await useHandleStore("readwrite", (store) => store.put(handle, HANDLE_KEY));
}

function backupFilename(): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const random = Array.from(crypto.getRandomValues(new Uint8Array(4)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${BACKUP_PREFIX}${timestamp}-${random}${BACKUP_SUFFIX}`;
}

function expiredBackupNames(names: string[]): string[] {
  return names
    .filter((name) => name.startsWith(BACKUP_PREFIX) && name.endsWith(BACKUP_SUFFIX))
    .sort()
    .reverse()
    .slice(BACKUP_LIMIT);
}

function lastSuccess(): Pick<ExternalBackupStatus, "lastSuccessAt" | "lastFile"> {
  if (typeof localStorage === "undefined") return { lastSuccessAt: null, lastFile: null };
  const storedAt = localStorage.getItem(LAST_SUCCESS_AT_KEY);
  const parsedAt = storedAt === null ? null : Number(storedAt);
  return {
    lastSuccessAt: parsedAt !== null && Number.isFinite(parsedAt) ? parsedAt : null,
    lastFile: localStorage.getItem(LAST_FILE_KEY),
  };
}

function backupStatus(state: ExternalBackupState, location: string | null): ExternalBackupStatus {
  return { state, location, ...lastSuccess() };
}

function recordSuccess(filename: string): void {
  localStorage.setItem(LAST_SUCCESS_AT_KEY, String(Date.now()));
  localStorage.setItem(LAST_FILE_KEY, filename);
}

async function writeBrowserBackup(handle: DirectoryHandle, raw: string, filename: string): Promise<void> {
  try {
    const file = await handle.getFileHandle(filename, { create: true });
    const writable = await file.createWritable();
    await writable.write(raw);
    await writable.close();
    const written = await file.getFile();
    if (await written.text() !== raw) throw new Error("外部备份读回校验失败");
  } catch (error) {
    try { await handle.removeEntry(filename); } catch { /* 保留原始写入错误 */ }
    throw error;
  }

  const names: string[] = [];
  for await (const [name, entry] of handle.entries()) {
    if (entry.kind === "file") names.push(name);
  }
  for (const old of expiredBackupNames(names)) await handle.removeEntry(old);
}

async function writeTauriBackup(folder: string, raw: string, filename: string): Promise<void> {
  const finalPath = await join(folder, filename);
  const temporaryPath = await join(folder, `.${filename}.tmp`);
  try {
    await writeTextFile(temporaryPath, raw);
    if (await readTextFile(temporaryPath) !== raw) throw new Error("外部备份读回校验失败");
    await rename(temporaryPath, finalPath);
  } catch (error) {
    try { await remove(temporaryPath); } catch { /* 保留原始写入错误 */ }
    throw error;
  }

  const entries = await readDir(folder);
  const names = entries.filter((entry) => entry.isFile).map((entry) => entry.name);
  for (const old of expiredBackupNames(names)) await remove(await join(folder, old));
}

export function isExternalBackupSupported(): boolean {
  return isTauri() || typeof directoryPickerHost()?.showDirectoryPicker === "function";
}

export async function getExternalBackupStatus(): Promise<ExternalBackupStatus> {
  if (!isExternalBackupSupported()) return backupStatus("unsupported", null);
  if (isTauri()) {
    const location = localStorage.getItem(TAURI_FOLDER_KEY);
    return location ? backupStatus("ready", location) : backupStatus("disabled", null);
  }
  if (!localStorage.getItem(BROWSER_FOLDER_KEY)) return backupStatus("disabled", null);
  const handle = await getDirectoryHandle();
  if (!handle) return backupStatus("disabled", null);
  const permission = await handle.queryPermission(PERMISSION);
  return backupStatus(permission === "granted" ? "ready" : "needs-permission", handle.name);
}

export async function chooseExternalBackupFolder(): Promise<string | null> {
  if (isTauri()) {
    const selected = await open({ directory: true, multiple: false, recursive: true, title: "选择自动备份文件夹" });
    const folder = Array.isArray(selected) ? selected[0] : selected;
    if (!folder) return null;
    localStorage.setItem(TAURI_FOLDER_KEY, folder);
    return folder;
  }

  const host = directoryPickerHost();
  if (!host?.showDirectoryPicker) return null;
  let handle: DirectoryHandle;
  try {
    handle = await host.showDirectoryPicker({ mode: "readwrite" });
  } catch (error) {
    if (typeof error === "object" && error !== null && "name" in error && error.name === "AbortError") return null;
    throw error;
  }
  await saveDirectoryHandle(handle);
  localStorage.setItem(BROWSER_FOLDER_KEY, handle.name);
  return handle.name;
}

export async function writeExternalBackup(
  raw: string,
  requestPermission = false,
): Promise<"disabled" | "written" | "needs-permission"> {
  if (!isExternalBackupSupported()) return "disabled";
  try {
    const filename = backupFilename();
    if (isTauri()) {
      const folder = localStorage.getItem(TAURI_FOLDER_KEY);
      if (!folder) return "disabled";
      await writeTauriBackup(folder, raw, filename);
      recordSuccess(filename);
      return "written";
    }

    if (!localStorage.getItem(BROWSER_FOLDER_KEY)) return "disabled";
    const handle = await getDirectoryHandle();
    if (!handle) return "disabled";
    let permission = await handle.queryPermission(PERMISSION);
    if (permission !== "granted" && requestPermission) {
      permission = await handle.requestPermission(PERMISSION);
    }
    if (permission !== "granted") return "needs-permission";
    await writeBrowserBackup(handle, raw, filename);
    recordSuccess(filename);
    return "written";
  } catch {
    throw new Error("写入外部备份失败，请检查文件夹权限和可用空间");
  }
}

export async function disableExternalBackup(): Promise<void> {
  localStorage.removeItem(TAURI_FOLDER_KEY);
  localStorage.removeItem(BROWSER_FOLDER_KEY);
  if (typeof indexedDB !== "undefined") {
    await useHandleStore("readwrite", (store) => store.delete(HANDLE_KEY));
  }
}