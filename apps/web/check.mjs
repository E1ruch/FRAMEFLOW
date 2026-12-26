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
  await page.getByRole("heading", { name: "Неоновый след" }).waitFor();
  const fit = async (width) => {
    await page.setViewportSize({ width, height: 800 });
    for (const selector of ["html", "main", ".composer", "dialog[open]"]) {
      for (const element of await page.locator(selector).all()) {
        assert.ok(
          await element.evaluate((el) => el.scrollWidth <= el.clientWidth),
          selector + " overflows at " + width,
        );
      }
    }
  };
  const capture = async (name) => {
    if (!process.env.FF_PREVIEW) return;
    await page.evaluate(() =>
      Promise.all(Array.from(document.images, (img) => img.decode())),
    );
    await page.screenshot({
      animations: "disabled",
      path: process.env.FF_PREVIEW + "/" + name + ".png",
      fullPage: true,
    });
  };
  await capture("desktop");
  await page.getByRole("button", { name: "Материалы", exact: true }).click();
  await click("Готово");
  await click("Frameflow — главная");
  await click("Дубли");
  await page.locator("dialog").getByText("Смотреть", { exact: true }).click();
  await page.locator("video").waitFor();
  await click("Frameflow — главная");
  for (const width of [1280, 768, 320, 360, 390]) await fit(width);
  await capture("home");
  await click("Мои сериалы");
  await page.keyboard.press("Escape");
  for (const name of ["Диалоги", "Изображение", "Видео"]) {
    await page.locator(".quick").getByText(name, { exact: true }).click();
    await page
      .getByRole("button", { name, exact: true, pressed: true })
      .waitFor();
    await page.goBack();
    await page.locator(".quick").waitFor();
  }
  await click("Следующий кадр");
  await click("Предыдущий кадр");
  await click("Продолжить");
  await page.locator(".hero").waitFor();
  await capture("studio");
  await click("Меню");
  await page.keyboard.press("Escape");
  await click("Меню");
  await click("На главную");
  await click("Продолжить");
  await fit(1440);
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
  await page.getByText("Ваш первый сериал").waitFor();
  await fit(360);
  await click("Создать сериал");
  const title = "Новая история " + "А".repeat(80);
  await page.getByLabel("Название").fill(title);
  const projectKeys = [];
  page.on("request", (request) => {
    if (
      request.url() === base + "/api/command" &&
      request.postDataJSON().Action === "project"
    ) {
      projectKeys.push(request.headers()["idempotency-key"]);
    }
  });
  await page.route(
    "**/api/command",
    (route) => route.fulfill({ status: 503 }),
    { times: 1 },
  );
  await page.locator("dialog .primary").click();
  await page.getByRole("alert").waitFor();
  assert.equal(await page.getByLabel("Название").inputValue(), title);
  await page.locator("dialog .primary").click();
  await click("Меню");
  assert.equal(projectKeys.length, 2);
  assert.ok(projectKeys[0]);
  assert.equal(projectKeys[0], projectKeys[1]);
  await fit(360);
  await click("Новая серия");
  await page.locator("dialog .primary").click();
  await click("Добавить кадр");
  await page.getByLabel("Кадр 2", { exact: true }).waitFor();
  const prompt = page.getByLabel("Описание кадра");
  await prompt.fill("Ночной город");
  await click("Кадр 1");
  assert.equal(await prompt.inputValue(), "");
  await prompt.fill("Рассвет");
  await click("Кадр 2");
  assert.equal(await prompt.inputValue(), "Ночной город");
  for (const width of [1280, 768, 320, 360]) await fit(width);
  await click("Материалы");
  await fit(360);
  await click("Готово");
  await click("Cinema Pro");
  await page.getByText("Motion Fast").click();
  await page.locator(".actions .primary").click();
  await page.getByRole("status").filter({ hasText: "Создаём" }).waitFor();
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
