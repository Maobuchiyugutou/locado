import { expect, test } from "@playwright/test";

const SNAPSHOT_KEY = "locado.snapshot.v1";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem("locado.onboarding.v1", "example"); } catch { /* about:blank */ } });
});

test("Quick Add 清理自然语言残词并可查看不在当前视图的新任务", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const input = page.locator(".add-input");
  await input.fill("明天下午3点提醒我提交季度复盘 #工作 重要 每周一重复");
  await expect(page.locator(".quick-add-title")).toHaveText("标题：提交季度复盘");
  await input.press("Enter");
  await page.getByRole("button", { name: "查看", exact: true }).click();
  await expect(page.locator(".d-title")).toHaveValue("提交季度复盘");
  await expect(page.locator(".seg .on")).toHaveText("中");
  await expect(page.locator(".reminder-control")).toContainText("关闭应用后不会通知");
});

test("全局搜索能找到已完成任务并打开详情", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator(".add-input").fill("检索火星计划");
  await page.locator(".add-input").press("Enter");
  const row = page.locator(".task", { hasText: "检索火星计划" });
  await expect(row).toBeVisible();
  await row.locator(".check").click();
  await page.locator("#search-btn").click();
  await page.locator(".search-input").fill("火星");
  const result = page.locator(".search-result", { hasText: "检索火星计划" });
  await expect(result).toContainText("已完成");
  await result.click();
  await expect(page.locator(".d-title")).toHaveValue("检索火星计划");
});

test("清除示例保留自建任务并创建恢复前保护", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator("#sidebar .nav-select", { hasText: "工作" }).click();
  await page.locator(".add-input").fill("我的真实任务");
  await page.locator(".add-input").press("Enter");
  await expect(page.locator(".task-title", { hasText: "我的真实任务" })).toBeVisible();
  await page.locator("#sidebar button[title='我的']").click();
  await page.getByTitle("数据与备份").click();
  await page.getByRole("button", { name: "清除示例数据", exact: true }).click();
  await page.getByRole("button", { name: "确定", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "数据与备份" })).toHaveCount(0);

  const result = await page.evaluate((key) => {
    const snapshot = JSON.parse(localStorage.getItem(key) ?? "null");
    const backups: { tasks: { id: string }[] }[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const storageKey = localStorage.key(i);
      if (!storageKey?.startsWith(`${key}.backup.`)) continue;
      const record = JSON.parse(localStorage.getItem(storageKey) ?? "null");
      if (record.reason === "before-restore") backups.push(JSON.parse(record.raw));
    }
    return { snapshot, backups };
  }, SNAPSHOT_KEY);
  expect(result.snapshot.tasks.map((task: { title: string }) => task.title)).toEqual(["我的真实任务"]);
  expect(result.snapshot.tasks[0].projectId).toBe("inbox");
  expect(result.snapshot.projects.map((project: { id: string }) => project.id)).toEqual(["inbox"]);
  expect(result.snapshot.tags).toEqual([]);
  expect(result.snapshot.filters).toEqual([]);
  expect(result.snapshot.habits).toEqual([]);
  expect(result.backups.some((backup) => backup.tasks.some((task) => task.id === "sample-welcome"))).toBe(true);
});

test("首启示例不伪造打卡或引导完成状态", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator("#sidebar").getByRole("button", { name: "习惯", exact: true }).click();
  await expect(page.locator(".hb-check.done")).toHaveCount(0);
  await expect(page.locator(".hb-day")).toHaveCount(21);
  await expect(page.locator(".hb-day").first()).toContainText("周");
  await page.locator("#sidebar .nav-select", { hasText: "今天" }).click();
  await page.getByText("欢迎使用 Locado").first().click();
  await expect(page.locator(".d-note")).toHaveValue(/弹窗/);
  await expect(page.locator(".sub .mini[aria-pressed='true']")).toHaveCount(0);
});

test("安装入口支持浏览器一键安装事件", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await page.evaluate(() => {
    const host = window as unknown as { __installPrompted: boolean };
    host.__installPrompted = false;
    const event = Object.assign(new Event("beforeinstallprompt"), {
      prompt: async () => { host.__installPrompted = true; },
      userChoice: Promise.resolve({ outcome: "accepted" }),
    });
    window.dispatchEvent(event);
  });
  await page.locator("#install-btn").click();
  await expect(page.locator(".install-steps")).toBeVisible();
  await page.locator(".modal-foot").getByRole("button", { name: "安装 Locado", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __installPrompted: boolean }).__installPrompted)).toBe(true);
});

test("数据面板说明独立备份与文件夹自动备份", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator("#sidebar button[title='我的']").click();
  await page.getByTitle("数据与备份").click();
  await expect(page.getByText("文件夹自动备份", { exact: true })).toBeVisible();
  await expect(page.locator(".backup-local")).toContainText("不能替代独立 JSON");
  const choose = page.getByRole("button", { name: "选择备份文件夹", exact: true });
  if (await choose.isEnabled()) await expect(page.locator(".external-backup")).toContainText("选择文件夹后");
  else await expect(page.locator(".external-backup")).toContainText("当前浏览器不支持");
});

test.describe("移动端核心流程", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("单列布局、底部标签与抽屉导航可用且无横向溢出", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(page.locator("#sidebar")).toBeHidden();
    await page.locator(".mobile-tabs").getByRole("button", { name: "习惯", exact: true }).click();
    await expect(page.locator(".hb-card")).toHaveCount(3);
    await page.locator(".mobile-tabs").getByRole("button", { name: "今天", exact: true }).click();
    await page.locator(".add-input").fill("周五买牛奶");
    await expect(page.locator(".quick-add-title")).toHaveText("标题：买牛奶");
    await page.locator(".add-input").press("Enter");
    await page.locator("#menu-btn").click();
    await expect(page.locator("#sidebar")).toBeVisible();
    await page.locator("#sidebar .nav-select", { hasText: "全部" }).click();
    await expect(page.locator("#sidebar")).toBeHidden();
    await expect(page.locator(".task-title", { hasText: "买牛奶" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const titleBox = await page.locator("#view-title").boundingBox();
    expect(titleBox?.height).toBeLessThan(40);
  });
});
