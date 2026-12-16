import { expect, test } from "@playwright/test";

test("首启选择空白后移除示例且刷新不再出现引导", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.getByRole("dialog", { name: "开始使用 Locado" })).toBeVisible();
  await page.getByRole("button", { name: "从空白开始", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "开始使用 Locado" })).toHaveCount(0);
  const result = await page.evaluate(() => ({
    snapshot: JSON.parse(localStorage.getItem("locado.snapshot.v1") ?? "null"),
    onboarding: localStorage.getItem("locado.onboarding.v1"),
  }));
  expect(result.snapshot.schemaVersion).toBe(3);
  expect(result.snapshot.tasks).toEqual([]);
  expect(result.snapshot.projects.map((project: { id: string }) => project.id)).toEqual(["inbox"]);
  expect(result.snapshot.habits).toEqual([]);
  expect(result.onboarding).toBe("blank");
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByRole("dialog", { name: "开始使用 Locado" })).toHaveCount(0);
  await expect(page.locator(".add-input")).toBeVisible();
});

test("首启可保留示例并进入我的和数据与备份", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "看看示例", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "开始使用 Locado" })).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("locado.snapshot.v1") ?? "null").tasks.length)).toBe(5);
  await page.locator("#sidebar button[title='我的']").click();
  await expect(page.getByRole("dialog", { name: "我的" })).toContainText("当前数据空间");
  await page.getByTitle("数据与备份").click();
  await expect(page.getByRole("dialog", { name: "数据与备份" })).toContainText("最近 5 份");
  await expect(page.locator(".external-backup")).toContainText("未加密 JSON");
});

test("首启导入入口直达数据与备份", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "导入已有备份", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "数据与备份" })).toBeVisible();
  await expect(page.locator("input[accept='.json']")).toBeVisible();
});
