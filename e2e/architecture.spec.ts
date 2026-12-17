import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem("locado.onboarding.v1", "example"); } catch { /* about:blank */ } });
});

test("四象限编辑与重要任务筛选共用 priority", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator(".add-input").fill("语义校验任务 重要且紧急");
  await page.locator(".add-input").press("Enter");
  await page.locator(".task-title", { hasText: "语义校验任务" }).click();
  await page.locator(".modal .chk-row").getByRole("button", { name: "重要", exact: true }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("locado.snapshot.v1") ?? "null").tasks.find((task: { title: string }) => task.title === "语义校验任务")?.priority)).toBe(1);
  const task = await page.evaluate(() => JSON.parse(localStorage.getItem("locado.snapshot.v1") ?? "null").tasks.find((item: { title: string }) => item.title === "语义校验任务"));
  expect(task.important).toBeUndefined();
  expect(task.urgent).toBeUndefined();
  await page.getByRole("button", { name: "关闭弹窗" }).click();
  await page.getByRole("button", { name: "四象限", exact: true }).click();
  await expect(page.locator(".mx-cell", { hasText: "紧急不重要" })).toContainText("语义校验任务");
});

test("保存后修正识别字段会降低 Quick Add 干净识别率", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator(".add-input").fill("指标校验任务 重要");
  await page.locator(".add-input").press("Enter");
  await page.locator(".task-title", { hasText: "指标校验任务" }).click();
  await page.locator(".d-title").fill("指标校验任务 已修正");
  await expect.poll(() => page.evaluate(() => {
    const usage = JSON.parse(localStorage.getItem("locado.usage.v1") ?? "null");
    return Object.values(usage.days as Record<string, { quickAddPostEdited: number }>).reduce((sum, day) => sum + day.quickAddPostEdited, 0);
  })).toBe(1);
  await page.getByRole("button", { name: "关闭弹窗" }).click();
  await page.locator("#sidebar button[title='我的']").click();
  await page.getByRole("button", { name: "使用统计", exact: true }).click();
  await expect(page.locator(".usage-panel", { hasText: "Quick Add 使用次数" })).toContainText("0%");
  await expect(page.locator(".usage-panel", { hasText: "Quick Add 使用次数" })).toContainText("保存后修正识别字段");
});

test("v2 冲突四象限字段迁移为 v3 priority 并保留原文", async ({ page }) => {
  await page.addInitScript(() => {
    const now = Date.now();
    localStorage.setItem("locado.snapshot.v1", JSON.stringify({
      schemaVersion: 2,
      projects: [{ id: "inbox", name: "收集箱", color: "#3e63dd", sortOrder: 0, createdAt: now }],
      tags: [], filters: [], habits: [], focusRecords: [],
      tasks: [{ id: "legacy", projectId: "inbox", title: "旧冲突", priority: 5, important: false, urgent: false,
        completed: false, completedAt: null, dueDate: null, pinned: false, tags: [], subtasks: [], createdAt: now, updatedAt: now }],
    }));
  });
  await page.goto("/", { waitUntil: "networkidle" });
  const result = await page.evaluate(() => {
    const snapshot = JSON.parse(localStorage.getItem("locado.snapshot.v1") ?? "null");
    const migrations = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key?.startsWith("locado.snapshot.v1.backup.")) continue;
      const record = JSON.parse(localStorage.getItem(key) ?? "null");
      if (record.reason === "before-migration") migrations.push(JSON.parse(record.raw));
    }
    return { snapshot, migrations };
  });
  expect(result.snapshot.schemaVersion).toBe(3);
  expect(result.snapshot.tasks[0].priority).toBe(0);
  expect(result.snapshot.tasks[0].important).toBeUndefined();
  expect(result.snapshot.tasks[0].urgent).toBeUndefined();
  expect(result.migrations[0].schemaVersion).toBe(2);
  expect(result.migrations[0].tasks[0].priority).toBe(5);
});

test("周规则编辑持久化且拒绝清空全部星期", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator(".add-input").fill("周规则任务 今天");
  await page.locator(".add-input").press("Enter");
  await page.locator(".task-title", { hasText: "周规则任务" }).click();
  await page.getByRole("button", { name: "重复", exact: true }).click();
  await page.getByRole("option", { name: "每周", exact: true }).click();

  const readRule = () => page.evaluate(() => JSON.parse(localStorage.getItem("locado.snapshot.v1") ?? "null")
    .tasks.find((task: { title: string }) => task.title === "周规则任务")?.recurrence);
  await expect.poll(async () => (await readRule())?.kind).toBe("weekly");
  await expect(page.locator(".recurrence-editor .chk-row button")).toHaveCount(7);
  await expect(page.locator(".recurrence-editor .chk-row button[aria-pressed='true']")).toHaveCount(1);
  const before = await readRule();

  await page.getByRole("button", { name: "关闭弹窗" }).click();
  await page.locator(".task-title", { hasText: "周规则任务" }).click();
  await expect(page.locator(".recurrence-editor .chk-row button")).toHaveCount(7);
  await expect(page.locator(".recurrence-editor .chk-row button[aria-pressed='true']")).toHaveCount(1);

  await page.locator(".recurrence-editor .chk-row button[aria-pressed='true']").click();
  await expect(page.locator(".toast-box")).toContainText("每周至少选择一天");
  await expect(page.locator(".recurrence-editor .chk-row button[aria-pressed='true']")).toHaveCount(1);
  expect(await readRule()).toEqual(before);
});
