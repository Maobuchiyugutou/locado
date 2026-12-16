import test from "node:test";
import assert from "node:assert/strict";
import { defaultSnapshot } from "../src/seed.ts";
import { quickAddSignature, removeSampleData } from "../src/task-rules.ts";

test("示例清理保留自建任务并迁移原示例清单和标签", () => {
  const snapshot = defaultSnapshot();
  const custom = { ...snapshot.tasks[0], id: "custom", title: "真实任务", projectId: "work", tags: ["urgent", "custom-tag"] };
  snapshot.tasks.push(custom);
  snapshot.tags.push({ id: "custom-tag", name: "自建", color: "#123456" });
  const cleaned = removeSampleData(snapshot);
  assert.deepEqual(cleaned.tasks.map((task) => task.id), ["custom"]);
  assert.equal(cleaned.tasks[0].projectId, "inbox");
  assert.deepEqual(cleaned.tasks[0].tags, ["custom-tag"]);
  assert.deepEqual(cleaned.projects.map((project) => project.id), ["inbox"]);
  assert.deepEqual(cleaned.tags.map((tag) => tag.id), ["custom-tag"]);
  assert.equal(cleaned.habits.length, 0);
  assert.equal(cleaned.filters.length, 0);
});

test("Quick Add 签名只跟踪可识别字段", () => {
  const task = defaultSnapshot().tasks[0];
  const baseline = quickAddSignature(task);
  assert.equal(quickAddSignature({ ...task, note: "新备注" }), baseline);
  assert.equal(quickAddSignature({ ...task, subtasks: [] }), baseline);
  assert.notEqual(quickAddSignature({ ...task, title: "修正标题" }), baseline);
  assert.notEqual(quickAddSignature({ ...task, priority: 5 }), baseline);
});
