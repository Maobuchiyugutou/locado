import type { Database } from "./db.ts";
import { nextRecurringDue, normalizeRecurrence, recurrenceSummary } from "./recurrence.ts";
import type { RecurrenceRule, Task } from "./types";

interface SelectOption { value: string; label: string }
interface SelectControl { el: HTMLElement }

export interface RecurrenceEditorHost {
  db: Pick<Database, "updateTask">;
  getTasks(): Task[];
  persist(operation: () => Promise<unknown>): Promise<boolean>;
  openDetail(id: string): void;
  toast(message: string): void;
  el(tag: string, props?: Record<string, unknown>, ...kids: (Node | string)[]): HTMLElement;
  selectControl(options: SelectOption[], initial: string, onChange: (value: string) => void): SelectControl;
  toggleChip(label: string, on: boolean, cb: (value: boolean) => void): HTMLElement;
  dueLabel(ts: number): string;
  fmtTime(ts: number): string;
}

export function defaultRecurrence(kind: RecurrenceRule["kind"], dueDate: number | null): RecurrenceRule {
  const date = new Date(dueDate ?? Date.now());
  if (kind === "daily") return { kind: "daily" };
  if (kind === "weekly") return { kind: "weekly", weekdays: [date.getDay()] };
  if (kind === "monthly") return { kind: "monthly", day: date.getDate() };
  if (kind === "yearly") return { kind: "yearly", month: date.getMonth() + 1, day: date.getDate() };
  return { kind: "afterCompletion", days: 3 };
}

export function createRecurrenceEditor(host: RecurrenceEditorHost) {
  const { db, getTasks, persist, openDetail, toast, el, selectControl, toggleChip, dueLabel, fmtTime } = host;

  async function updateRecurrence(t: Task, candidate: RecurrenceRule | null, id: string): Promise<void> {
    const rule = candidate ? normalizeRecurrence(candidate) : null;
    if (candidate && !rule) { toast("请输入有效的重复规则"); openDetail(id); return; }
    if (rule && t.dueDate == null) { toast("请先设置日期"); openDetail(id); return; }

    const now = Date.now();
    const upserts: Task[] = [t];
    t.recurrence = rule ?? undefined;
    t.updatedAt = now;
    if (t.recurrenceNextId) {
      const next = getTasks().find((item) => item.id === t.recurrenceNextId && item.recurrenceSourceId === t.id);
      t.recurrenceNextId = undefined;
      if (next) {
        next.recurrence = undefined;
        next.recurrenceSourceId = undefined;
        next.recurrenceNextId = undefined;
        next.updatedAt = now;
        upserts.push(next);
      }
    }
    if (!(await persist(async () => {
      for (const task of upserts) await db.updateTask(task);
    }))) return;
    openDetail(id);
  }

  function recurrenceEditor(t: Task, id: string): HTMLElement {
    if (t.completed) return el("div", { class: "recurrence-preview" }, t.recurrence ? recurrenceSummary(t.recurrence) : "不重复");

    const wrap = el("div", { class: "recurrence-editor" });
    const kind = t.recurrence?.kind ?? "";
    const type = selectControl([
      { value: "", label: "不重复" },
      { value: "daily", label: "每天" },
      { value: "weekly", label: "每周" },
      { value: "monthly", label: "每月" },
      { value: "yearly", label: "每年" },
      { value: "afterCompletion", label: "完成后 N 天" },
    ], kind, (value) => {
      void updateRecurrence(t, value ? defaultRecurrence(value as RecurrenceRule["kind"], t.dueDate) : null, id);
    });
    wrap.append(type.el);

    const rule = t.recurrence;
    if (rule?.kind === "weekly") {
      const row = el("div", { class: "chk-row" });
      ["日", "一", "二", "三", "四", "五", "六"].forEach((label, day) => {
        row.append(toggleChip(label, rule.weekdays.includes(day), (on) => {
          const weekdays = new Set(rule.weekdays);
          if (on) weekdays.add(day); else weekdays.delete(day);
          if (!weekdays.size) { toast("每周至少选择一天"); openDetail(id); return; }
          void updateRecurrence(t, { kind: "weekly", weekdays: [...weekdays] }, id);
        }));
      });
      wrap.append(row);
    } else if (rule?.kind === "monthly") {
      const options = [{ value: "last", label: "最后一天" }, ...Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: `${i + 1} 日` }))];
      wrap.append(selectControl(options, String(rule.day), (value) => {
        void updateRecurrence(t, { kind: "monthly", day: value === "last" ? "last" : Number(value) }, id);
      }).el);
    } else if (rule?.kind === "yearly") {
      const month = el("input", { class: "date-input", type: "number", min: "1", max: "12", value: String(rule.month), "aria-label": "月份" }) as HTMLInputElement;
      const day = el("input", { class: "date-input", type: "number", min: "1", max: "31", value: String(rule.day), "aria-label": "日期" }) as HTMLInputElement;
      const commit = () => { void updateRecurrence(t, { kind: "yearly", month: Number(month.value), day: Number(day.value) }, id); };
      month.addEventListener("change", commit); day.addEventListener("change", commit);
      wrap.append(el("div", { class: "dt-row" }, month, day));
    } else if (rule?.kind === "afterCompletion") {
      const days = el("input", { class: "date-input", type: "number", min: "1", step: "1", value: String(rule.days), "aria-label": "完成后的天数" }) as HTMLInputElement;
      days.addEventListener("change", () => { void updateRecurrence(t, { kind: "afterCompletion", days: Number(days.value) }, id); });
      wrap.append(days);
    }

    if (rule) {
      const linked = t.recurrenceNextId ? getTasks().find((item) => item.id === t.recurrenceNextId) : undefined;
      const nextDue = linked?.dueDate ?? (t.dueDate != null ? nextRecurringDue(rule, t.dueDate, Date.now()) : null);
      const text = t.dueDate == null ? "请先设置日期" : nextDue != null ? `若现在完成，下一次：${dueLabel(nextDue)}${rule && t.hasTime ? " " + fmtTime(nextDue) : ""}` : "暂无下一次日期";
      wrap.append(el("div", { class: "recurrence-preview" }, text));
    }
    return wrap;
  }

  return { recurrenceEditor, updateRecurrence };
}
