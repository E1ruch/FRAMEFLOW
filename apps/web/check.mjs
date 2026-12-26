import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const dir = await mkdtemp(join(tmpdir(), "ff-smoke-"));
const options = {
  stdio: "inherit",
  env: {
    ...process.env,
    DATA_DIR: dir,
    FRAMEFLOW_SMOKE: "1",
    SMOKE_ID: crypto.randomUUID(),
    API_PORT: "18983",
    DEMO_DELAY_MS: "500",
  },
};
const api = spawn("./.local/api", [], options);
const worker = spawn("./.local/api", ["worker"], options);
const web = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "-H",
    "127.0.0.1",
    "-p",
    "18984",
  ],
  {
    cwd: "apps/web",
    stdio: "inherit",
    env: { ...process.env, API_PORT: "18983" },
  },
);
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const base = "http://127.0.0.1:18984";
  for (let i = 0; i < 30; i++) {
    try {
      if ((await fetch(base + "/api/health")).ok) break;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  assert.equal(api.exitCode, null);
  assert.equal(web.exitCode, null);
  await page.goto(base);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  assert.equal(
    await page
      .locator(".hero")
      .evaluate((el) => getComputedStyle(el).borderRadius),
    "25px",
  );
  assert.equal(
    await page
      .locator(".media")
      .evaluate((el) => getComputedStyle(el).animationName),
    "reveal",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(
    await page
      .locator(".media")
      .evaluate((el) => getComputedStyle(el).animationName),
    "none",
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await click("Воспроизвести");
  await click("Пауза");
  const old = await page.locator("video").getAttribute("src");
  await click("Профиль");
  await page.locator("select").selectOption({ index: 1 });
  await page.locator("dialog input").fill(process.env.DEMO_CODE);
  await click("Войти");
  await click("Создать сериал");
  await page.getByLabel("Название").fill("Новая история");
  await page.locator("dialog .primary").click();
  await click("Новая серия");
  await page.locator("dialog .primary").click();
  await click("Добавить кадр");
  await page.getByLabel("Кадр 2", { exact: true }).waitFor();
  await page.getByLabel("Описание кадра").fill("Ночной город");
  await click("Cinema Pro");
  await page.getByText("Motion Fast").click();
  await page.locator(".actions .primary").click();
  await page.locator("video").waitFor();
  const download = page.waitForEvent("download");
  await page.getByText("Скачать", { exact: true }).click();
  const item = await download;
  assert.match(item.suggestedFilename(), /^E02-K002-V01-.*mp4$/);
  assert.equal(await item.failure(), null);
  await page.reload();
  await page.locator("video").waitFor();
  assert.equal(
    await page.getByLabel("Описание кадра").inputValue(),
    "Ночной город",
  );
  assert.equal(
    await page.evaluate(async (path) => (await fetch(path)).status, old),
    404,
  );
  await page.setViewportSize({ width: 360, height: 800 });
  await click("Диалоги");
  await page.locator(".actions .primary").click();
  await page.locator("audio").waitFor();
  await click("Изображение");
  await page.locator(".actions .primary").click();
  await page.locator(".hero img").waitFor();
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    360,
  );
  assert.deepEqual(errors, []);
  console.log(
    "OK: profiles, project, episode, shot, model, MP4 download, reload, access, audio, image, mobile",
  );
} finally {
  await browser?.close();
  web.kill();
  worker.kill();
  api.kill();
}
