import { INBOX_ID, SAMPLE_IDS } from "./seed.ts";
import type { Snapshot, Task } from "./types.ts";

// 示例清理是纯数据操作：保留用户内容，避免 UI 与持久化层各自维护删除规则。
export function removeSampleData(snapshot: Snapshot): Snapshot {
  const projectIds = new Set(SAMPLE_IDS.projects);
  const tagIds = new Set(SAMPLE_IDS.tags);
  return {
    ...snapshot,
    projects: snapshot.projects.filter((project) => !projectIds.has(project.id)),
    tags: snapshot.tags.filter((tag) => !tagIds.has(tag.id)),
    filters: snapshot.filters.filter((filter) => !SAMPLE_IDS.filters.includes(filter.id)),
    habits: snapshot.habits.filter((habit) => !SAMPLE_IDS.habits.includes(habit.id)),
    tasks: snapshot.tasks.filter((task) => !SAMPLE_IDS.tasks.includes(task.id)).map((task) => ({
      ...task,
      projectId: projectIds.has(task.projectId) ? INBOX_ID : task.projectId,
      tags: task.tags.filter((id) => !tagIds.has(id)),
    })),
  };
}

// 仅比较 Quick Add 可识别的字段；备注、子任务、完成状态变化不算解析纠错。
export function quickAddSignature(task: Task): string {
  return JSON.stringify({
    title: task.title,
    projectId: task.projectId,
    dueDate: task.dueDate,
    hasTime: task.hasTime,
    priority: task.priority,
    reminderMinutesBefore: task.reminderMinutesBefore,
    recurrence: task.recurrence ?? null,
    tags: [...task.tags].sort(),
  });
}
