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
  const offline = (route) => route.fulfill({ status: 503 });
  await page.route("**/api/state", offline);
  await page.goto(base);
  const retry = page.getByRole("button", { name: "Повторить", exact: true });
  await retry.waitFor();
  await page.unroute("**/api/state", offline);
  await retry.press("Enter");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.getByRole("heading", { name: "Неоновый след" }).waitFor();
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
  const rail = page.getByRole("navigation", { name: "Разделы" });
  const checkRail = async () => {
    const home = rail.getByRole("button", { name: "Главная" });
    assert.equal(await home.getAttribute("aria-current"), "page");
    await home.press("Tab");
    assert.ok(
      await rail
        .getByRole("button", { name: "Картинка" })
        .evaluate((el) => el.matches(":focus-visible")),
    );
    assert.ok(
      await rail.getByText("Мои сериалы", { exact: true }).evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return (
          range.getClientRects().length === 1 &&
          el.scrollWidth <= el.clientWidth
        );
      }),
    );
  };
  await fit(1280);
  await checkRail();
  assert.equal(await rail.getByText("Хит", { exact: true }).count(), 0);
  assert.equal(await rail.getByRole("link", { name: "Контакты" }).count(), 0);
  assert.equal(await rail.getByRole("button", { name: "Тарифы" }).count(), 0);
  await page.goto(base + "/contacts");
  await page.getByRole("heading", { name: "Неоновый след" }).waitFor();
  assert.equal(page.url(), base + "/");
  await click("Картинка");
  const imagePrompt = page.getByRole("textbox", { name: "Описание картинки" });
  await imagePrompt.waitFor();
  assert.equal(page.url(), base + "/?image");
  await rail
    .getByRole("button", { name: "Картинка", current: "page" })
    .waitFor();
  await capture("image");
  await page.getByRole("button", { name: /Создать 12/ }).waitFor();
  await click("Формат 1:1");
  const quantities = page.getByRole("radiogroup", {
    name: "Количество картинок",
  });
  for (const n of [2, 3, 4]) {
    await quantities.getByRole("radio", { name: "×" + n }).click();
    await page
      .getByRole("button", { name: new RegExp("Создать " + 12 * n) })
      .waitFor();
  }
  await page.getByRole("radio", { name: "3:4" }).click();
  await page.keyboard.press("Escape");
  await click("Библиотека материалов");
  await click("Готово");
  await page.getByRole("combobox", { name: "Модель" }).click();
  await page.getByRole("listbox").waitFor();
  assert.equal(
    await page
      .getByRole("listbox")
      .evaluate(
        (list) =>
          getComputedStyle(list.closest("[data-glass-popup]")).borderTopWidth,
      ),
    "0px",
  );
  await page.getByRole("option", { name: "Sketch Fast" }).click();
  await page.getByRole("combobox", { name: "Стиль" }).click();
  await page.getByRole("option", { name: "Аниме" }).click();
  await imagePrompt.fill("Ночной");
  await imagePrompt.press("Enter");
  await imagePrompt.pressSequentially("парк");
  await page.reload();
  await imagePrompt.waitFor();
  assert.equal(await imagePrompt.inputValue(), "Ночной\nпарк");
  await page.route("**/api/command", offline, { times: 1 });
  await imagePrompt.press("Control+Enter");
  await page
    .getByRole("alert")
    .filter({ hasText: "Сервер недоступен" })
    .waitFor();
  assert.equal(await imagePrompt.inputValue(), "Ночной\nпарк");
  const request = page.waitForRequest("**/api/command");
  const release = Promise.withResolvers();
  await page.route(
    "**/api/command",
    async (route) => {
      await release.promise;
      await route.continue();
    },
    { times: 1 },
  );
  await page.getByRole("button", { name: /Повторить 24/ }).click();
  const waiting = page.locator('article[aria-busy="true"]');
  assert.equal(await waiting.count(), 4);
  await fit(320);
  await fit(1280);
  release.resolve();
  const input = (await request).postDataJSON().Input;
  assert.equal(input.Model, "light");
  assert.equal(input.Prompt, "Ночной\nпарк · Аниме");
  await click("Просмотр выбранного кадра");
  await page.getByRole("img", { name: "Изображение кадра" }).waitFor();
  await page.keyboard.press("Escape");
  assert.ok(
    await page
      .getByRole("img", { name: "Изображение кадра" })
      .evaluate(async (img) => {
        await img.decode();
        return img.naturalWidth * 4 === img.naturalHeight * 3;
      }),
  );
  await page.getByRole("button", { name: "Открыть изображение 4" }).waitFor();
  await waiting.first().waitFor({ state: "detached" });
  const jpg = page.waitForEvent("download");
  await page.getByRole("link", { name: "Скачать JPG", exact: true }).click();
  const imageFile = await jpg;
  assert.equal(await imageFile.failure(), null);
  assert.match(imageFile.suggestedFilename(), /\.jpg$/i);
  await fit(320);
  await capture("image-result");
  const viewer = page.getByRole("dialog", { name: "Просмотр изображения" });
  const card = page
    .getByRole("article")
    .filter({ has: page.getByRole("img", { name: "Изображение кадра" }) });
  for (const label of ["Скачать", "Улучшить", "Изменить", "Удалить"]) {
    const tool = card.locator('[data-tip="' + label + '"]');
    await tool.hover();
    assert.equal(
      await tool.evaluate((el) => getComputedStyle(el, "::after").content),
      '"' + label + '"',
    );
  }
  await card.getByRole("button", { name: "Улучшить" }).click();
  await viewer.getByRole("button", { name: "Вернуть оригинал" }).waitFor();
  await page.keyboard.press("Escape");
  await viewer.waitFor({ state: "hidden" });
  await card.getByRole("button", { name: "Изменить" }).click();
  assert.equal(await imagePrompt.inputValue(), input.Prompt);
  await click("Открыть изображение 4");
  await viewer.waitFor();
  await fit(320);
  await viewer.getByRole("button", { name: "Улучшить" }).click();
  await viewer.getByRole("button", { name: "Вернуть оригинал" }).waitFor();
  const enhancedDownload = page.waitForEvent("download");
  await viewer.getByRole("link", { name: "Скачать JPG", exact: true }).click();
  assert.equal(await (await enhancedDownload).failure(), null);
  await viewer.getByRole("button", { name: "Изменить" }).click();
  await viewer.waitFor({ state: "hidden" });
  assert.equal(await imagePrompt.inputValue(), input.Prompt);
  await card.getByRole("button", { name: "Удалить" }).click();
  await click("Удалить из галереи");
  await click("Вернуть удалённое");
  await click("Открыть изображение 4");
  await page.keyboard.press("Escape");
  await viewer.waitFor({ state: "hidden" });
  await fit(1280);
  await page.goBack();
  await rail.getByRole("button", { name: "Видео", exact: true }).click();
  await page.getByRole("button", { name: "Видео", pressed: true }).waitFor();
  await click("История дублей");
  await page
    .locator("dialog")
    .getByText("Смотреть", { exact: true })
    .last()
    .click();
  await page.locator("video").waitFor();
  await page.keyboard.press("Escape");
  await click("Frameflow — главная");
  for (const width of [1280, 768, 320, 360, 390]) await fit(width);
  await capture("home");
  const picker = page.getByRole("button", { name: "Меню", exact: true });
  await picker.focus();
  await page.keyboard.press("Enter");
  await fit(320);
  await checkRail();
  await capture("menu");
  await click("Мои сериалы");
  await page.getByRole("dialog", { name: "Мои сериалы" }).waitFor();
  await fit(390);
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" });
  assert.ok(await picker.evaluate((el) => document.activeElement === el));
  for (const name of ["Диалоги", "Изображение", "Видео"]) {
    await page
      .getByRole("region", { name: "Открыть в студии" })
      .getByText(name, { exact: true })
      .click();
    await page
      .getByRole("button", { name, exact: true, pressed: true })
      .waitFor();
    await page.goBack();
    await page.getByRole("region", { name: "Открыть в студии" }).waitFor();
  }
  await click("Следующий кадр");
  await click("Предыдущий кадр");
  await click("Продолжить");
  await page.getByRole("group", { name: "Кадры серии" }).waitFor();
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
  await click("Меню");
  await page.keyboard.press("Escape");
  await click("Меню");
  await click("На главную");
  await click("Продолжить");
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
  await page.locator("select").selectOption({ index: 1 });
  await page.locator("dialog input").fill(process.env.DEMO_CODE);
  await click("Войти");
  await page.getByText("Ваш первый сериал").waitFor();
  await fit(360);
  await click("Меню");
  await click("Картинка");
  await imagePrompt.fill("Первый кадр");
  await fit(320);
  await capture("image-mobile");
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
    .getByRole("dialog")
    .getByRole("button", { name: "Создать", exact: true })
    .click();
  await page.getByRole("alert").waitFor();
  assert.equal(await page.getByLabel("Название").inputValue(), title);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Создать", exact: true })
    .click();
  await page.getByRole("button", { name: "В студию" }).waitFor();
  assert.equal(await imagePrompt.inputValue(), "Первый кадр");
  await click("В студию");
  await click("Меню");
  assert.equal(projectKeys.length, 2);
  assert.ok(projectKeys[0]);
  assert.equal(projectKeys[0], projectKeys[1]);
  await fit(360);
  await click("Новая серия");
  await page
    .getByRole("dialog")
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
  await click("Токио");
  await page.getByRole("button", { name: "Токио", pressed: true }).waitFor();
  await click("Токио");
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
  await click("Изображение");
  await page
    .getByRole("region", { name: "Создание кадра" })
    .getByRole("button", { name: /^Создать/ })
    .click();
  await page.getByRole("img", { name: "Изображение кадра" }).waitFor();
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
