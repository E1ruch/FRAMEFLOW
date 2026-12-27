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
    WEB_PORT: "18984",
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
  const offline = (route) => route.fulfill({ status: 503 });
  await page.route("**/api/state", offline);
  await page.goto(base+"/studio");
  const retry = page.getByRole("button", { name: "Повторить", exact: true });
  await retry.waitFor();
  await page.unroute("**/api/state", offline);
  await retry.press("Enter");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.getByRole("group", { name: "Кадры серии" }).waitFor();
  const fit = async (width) => {
    await page.setViewportSize({ width, height: 800 });
    for (const selector of [
      "html",
      "main",
      '[aria-label="Создание кадра"]',
      "dialog[open]",
    ]) {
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
    await page.mouse.move(1, 1);
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await page.screenshot({
      animations: "disabled",
      path: process.env.FF_PREVIEW + "/" + name + ".png",
      fullPage: ["home", "desktop"].includes(name),
    });
  };
  await capture("desktop");
  assert.equal(await page.getByText(/Главная|Картинка|HappyWan/).count(),0);
  await click("История дублей");
  await page.getByRole("button",{name:"Смотреть",exact:true}).first().click();
  await page.locator("video").waitFor();
  await page.keyboard.press("Escape");
  await fit(390);
  for (const name of ["Диалоги", "Видео"]) {
    await click(name);
    await page.getByRole("button", { name, exact: true, pressed: true }).waitFor();
  }
  await capture("studio");
  for (const width of [320, 360, 768, 1280, 1440, 360]) {
    await fit(width);
    const boxes = await page
      .getByRole("group", { name: "Кадры серии" })
      .getByRole("button", { name: /^(Кадр \d+|Добавить кадр)$/ })
      .evaluateAll((items) =>
        items.map((item) => item.getBoundingClientRect().toJSON()),
      );
    for (const [i, a] of boxes.entries())
      for (const b of boxes.slice(i + 1)) {
        assert.ok(
          a.right <= b.left ||
            b.right <= a.left ||
            a.bottom <= b.top ||
            b.bottom <= a.top,
          "Пересечение кадров при ширине " + width,
        );
      }
  }
  await capture("mobile-grid");
  await fit(1440);
  await capture("grid");
  await click("Кадр 3");
  await click("Просмотр выбранного кадра");
  await page.locator("video").waitFor();
  await capture("editor");
  await page.keyboard.press("Escape");
  await fit(390);
  await page.getByRole("combobox",{name:"Серия",exact:true}).waitFor();
  await fit(1440);
  await click("Просмотр выбранного кадра");
  assert.equal(
    await page
      .getByRole("region", { name: "Просмотр кадра" })
      .evaluate((el) => getComputedStyle(el).borderRadius),
    "8px",
  );
  assert.notEqual(
    await page
      .locator("video")
      .evaluate((el) => getComputedStyle(el).animationName),
    "none",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(
    await page
      .locator("video")
      .evaluate((el) => getComputedStyle(el).animationName),
    "none",
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await click("Воспроизвести");
  await click("Пауза");
  const old = await page.locator("video").getAttribute("src");
  await page.keyboard.press("Escape");
  await click("Профиль");
  await page.getByRole("combobox",{name:"Профиль"}).selectOption({ index: 1 });
  await page.getByLabel("Код входа").fill(process.env.DEMO_CODE);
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
  await page
    .getByRole("button", { name: "Создать", exact: true })
    .click();
  await page.getByRole("alert").waitFor();
  assert.equal(await page.getByLabel("Название").inputValue(), title);
  await page
    .getByRole("button", { name: "Создать", exact: true })
    .click();
  await page.getByRole("group",{name:"Кадры серии"}).waitFor();
  assert.equal(projectKeys.length, 2);
  assert.ok(projectKeys[0]);
  assert.equal(projectKeys[0], projectKeys[1]);
  await fit(360);
  await click("Новая серия");
  await page
    .getByRole("button", { name: "Создать", exact: true })
    .click();
  await click("Добавить кадр");
  await page.getByLabel("Кадр 2", { exact: true }).waitFor();
  const prompt = page.getByLabel("Описание кадра");
  const generate = page
    .getByRole("region", { name: "Создание кадра" })
    .getByRole("button", { name: /^Создать/ });
  assert.ok(await generate.isDisabled());
  await fit(1440);
  await capture("empty");
  await fit(360);
  await capture("empty-mobile");
  await click("Просмотр выбранного кадра");
  await click("Подставить пример");
  await page.keyboard.press("Escape");
  assert.ok((await prompt.inputValue()).length > 0);
  await prompt.fill("В кадре @");
  await prompt.press("ArrowDown");
  await prompt.press("Escape");
  assert.equal(await page.getByRole("listbox").count(), 0);
  await prompt.fill("В кадре @Ак");
  await prompt.press("Enter");
  assert.equal(await prompt.inputValue(), "В кадре @Аки ");
  await prompt.fill("В кадре @Ак");
  await page.getByRole("option", { name: /Аки/ }).click();
  assert.equal(
    await page.getByRole("button", { name: "Убрать материал Аки" }).count(),
    1,
  );
  await click("Камера");
  await page.getByRole("menuitem", { name: "Наезд", exact: true }).click();
  assert.match(await prompt.inputValue(), /^В кадре @Аки \nКамера/);
  await click("Убрать материал Аки");
  await prompt.fill("Ночной город");
  await click("Кадр 1");
  assert.equal(await prompt.inputValue(), "");
  await prompt.fill("Рассвет");
  await click("Кадр 2");
  assert.equal(await prompt.inputValue(), "Ночной город");
  for (const width of [1280, 768, 320, 360]) await fit(width);
  await click("Библиотека материалов");
  await click("Локации");
  const library = page.getByRole("dialog", { name: "Материалы" });
  await library.getByText("Локаций пока нет").waitFor();
  assert.equal(await library.locator("img").count(), 0);
  await fit(360);
  await click("Готово");
  await click("Cinema Pro");
  await page.getByRole("menuitemradio", { name: /Motion Fast/ }).click();
  await page.route("**/api/state", offline);
  await page
    .getByRole("region", { name: "Создание кадра" })
    .getByRole("button", { name: /^Создать/ })
    .click();
  await page.getByRole("status").filter({ hasText: "Создаём" }).waitFor();
  await retry.waitFor();
  await fit(320);
  assert.equal(await prompt.inputValue(), "Ночной город");
  await retry.press("Enter");
  await retry.getByRole("status").filter({ hasText: "Загрузка…" }).waitFor();
  await page.unroute("**/api/state", offline);
  await retry.waitFor({ state: "hidden" });
  await fit(360);
  await click("Просмотр выбранного кадра");
  await page.locator("video").waitFor();
  const download = page.waitForEvent("download");
  await page.getByText("Скачать", { exact: true }).click();
  const item = await download;
  assert.match(item.suggestedFilename(), /^E02-K002-V01-.*mp4$/);
  assert.equal(await item.failure(), null);
  await page.reload();
  await click("Просмотр выбранного кадра");
  await page.locator("video").waitFor();
  await page.keyboard.press("Escape");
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
  await page
    .getByRole("region", { name: "Создание кадра" })
    .getByRole("button", { name: /^Создать/ })
    .click();
  await click("Просмотр выбранного кадра");
  await page.locator("audio").waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("dialog").count(),0);
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    360,
  );
  assert.deepEqual(errors, []);
  console.log(
    "OK: profiles, project, episode, shot, model, MP4 download, reload, access, audio, mobile",
  );
} finally {
  await browser?.close();
  web.kill();
  worker.kill();
  api.kill();
}
