import type { save as saveDialog } from "@tauri-apps/plugin-dialog";
import type { writeTextFile } from "@tauri-apps/plugin-fs";
import { assertSnapshotImport, normalizeSnapshot, type Database } from "./db.ts";
import type { ImportResult } from "./importers";
import { INBOX_ID } from "./seed.ts";
import type { Snapshot } from "./types";

export interface DataTransferHost {
  db: Pick<Database, "reload" | "replaceAll">;
  parseCsv(text: string): ImportResult;
  setSnapshot(snapshot: Snapshot): void;
  flushSaves(): Promise<boolean>;
  persist(operation: () => Promise<unknown>): Promise<boolean>;
  closeDetail(rerender?: boolean): void;
  render(): void;
  recordExport(): void;
  isTauri(): boolean;
  saveDialog: typeof saveDialog;
  writeTextFile: typeof writeTextFile;
}

export function createDataTransfer(host: DataTransferHost) {
  const {
    db, parseCsv, setSnapshot, flushSaves, persist, closeDetail, render,
    recordExport, isTauri, saveDialog, writeTextFile,
  } = host;

  async function download(name: string, text: string): Promise<void> {
    if (isTauri()) {
      const path = await saveDialog({
        defaultPath: name,
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (path) {
        await writeTextFile(path, text);
        recordExport();
      }
      return;
    }
    const blob = new Blob([text], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    recordExport();
  }

  async function importCsvText(text: string): Promise<{ tasks: number; projects: number; tags: number; warnings: string[] }> {
    const res = parseCsv(text);
    const warnings = [...res.warnings];
    if (!(await flushSaves())) throw new Error("当前修改未保存，已取消导入");
    const current = await db.reload();
    setSnapshot(current);

    // 同名清单/标签复用已有的,避免重复导入产生一堆副本。
    const projByName = new Map(current.projects.map((p) => [p.name, p.id] as [string, string]));
    const projectMap = new Map<string, string>();
    let newProjects = 0;
    for (const p of res.projects) {
      const hit = projByName.get(p.name);
      if (hit) projectMap.set(p.id, hit);
      else {
        current.projects.push(p); projByName.set(p.name, p.id); projectMap.set(p.id, p.id); newProjects++;
      }
    }

    const tagByName = new Map(current.tags.map((t) => [t.name, t.id] as [string, string]));
    const tagMap = new Map<string, string>();
    let newTags = 0;
    for (const t of res.tags) {
      const hit = tagByName.get(t.name);
      if (hit) tagMap.set(t.id, hit);
      else {
        current.tags.push(t); tagByName.set(t.name, t.id); tagMap.set(t.id, t.id); newTags++;
      }
    }

    let orphan = 0;
    for (const t of res.tasks) {
      const pid = projectMap.get(t.projectId);
      if (pid) t.projectId = pid; else { t.projectId = INBOX_ID; orphan++; }
      t.tags = t.tags.map((id) => tagMap.get(id)).filter((x): x is string => !!x);
      current.tasks.push(t);
    }
    if (orphan) warnings.push(`${orphan} 个任务未找到所属清单,已放入收集箱`);

    if (!(await persist(() => db.replaceAll(current)))) throw new Error("导入未保存，已恢复原数据");
    return { tasks: res.tasks.length, projects: newProjects, tags: newTags, warnings };
  }

  async function restoreWithProtection(data: Record<string, unknown>): Promise<{ snap: Snapshot; warnings: string[] }> {
    assertSnapshotImport(data);
    const { snap: restored, warnings } = normalizeSnapshot(data);
    if (!(await flushSaves())) throw new Error("当前修改未保存，已取消恢复");
    if (!(await persist(() => db.replaceAll(restored)))) throw new Error("恢复未保存，已保留原数据");
    closeDetail(false);
    setSnapshot(restored);
    render();
    return { snap: restored, warnings };
  }

  return { download, importCsvText, restoreWithProtection };
}
