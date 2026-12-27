import { chromium } from "playwright";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 840 },
  });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const url = new URL(
    "/studio",
    process.env.FF_DEV_URL || "http://127.0.0.1:3000",
  ).href;
  let user = "first",
    legacy = false,
    run;
  const state = {
    User: "demo@example.test",
    Users: ["demo@example.test"],
    ID: "",
    Models: [],
    State: {
      Revision: 1,
      Available: 300,
      Reserved: 0,
      Ledger: [],
      Projects: [
        {
          ID: "p1",
          Name: "Проект",
          Episodes: [
            {
              ID: "e1",
              Name: "Серия 1",
              Shots: ["one", "two"].map((ID) => ({
                ID,
                Takes: [],
                Selected: "",
              })),
            },
          ],
        },
      ],
    },
  };
  let quote,
    submission,
    rejectQuote = true;
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/session")
      return route.fulfill({
        json: {
          authenticated: true,
          mode: legacy ? "legacy" : "account",
          user: { id: user, email: user + "@example.test", username: user },
        },
      });
    if (path === "/api/account/openrouter")
      return route.fulfill({
        json: { configured: true, available: true, key: { label: "test" } },
      });
    if (path.startsWith(legacy ? "/api/happywan/" : "/api/video/")) {
      const provider = legacy ? "happywan" : "openrouter";
      const model = {
        provider,
        id: legacy ? "happywan" : "alibaba/happywan",
        name: "HappyWan",
        durations: [5],
        ratios: ["16:9", "9:16"],
        resolutions: ["720p"],
        pricing_available: true,
        reference_limit: 50,
      };
      if (path.endsWith("/config"))
        return route.fulfill({
          json: {
            enabled: true,
            authenticated: true,
            default_provider: provider,
            providers: [{ id: provider, enabled: true, configured: true }],
          },
        });
      if (path.endsWith("/models"))
        return route.fulfill({
          json: {
            models: [
              {
                ...model,
                id: "frame-only",
                name: "Frames",
                reference_limit: 0,
              },
              model,
            ],
          },
        });
      if (path.endsWith("/quote")) {
        quote = route.request().postDataJSON();
        if (rejectQuote) {
          rejectQuote = false;
          return route.fulfill({
            status: 503,
            json: { error: "Расчёт недоступен" },
          });
        }
        return route.fulfill({ json: { estimated_micro_usd: 120000 } });
      }
      if (path.endsWith("/jobs")) {
        if (route.request().method() === "GET")
          return route.fulfill({ json: { jobs: [] } });
        submission = route.request().postDataJSON();
        return route.fulfill({
          json: {
            id: submission.id,
            status: "failed",
            created: new Date().toISOString(),
            estimated_micro_usd: 120000,
          },
        });
      }
    }
    if (path === "/api/state") return route.fulfill({ json: state });
    if (path === "/api/command") {
      run = route.request().postDataJSON();
      return route.fulfill({ json: state });
    }
    return route.abort();
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const library = async () => {
    await click("Библиотека материалов");
    await click("Персонажи");
  };
  const dialog = page.getByRole("dialog");
  const file = page.locator("input[type=file]");
  const name = page.getByLabel("Имя персонажа", { exact: true });
  const description = page.getByLabel("Описание персонажа", { exact: true });
  const photo = (id) =>
    fileURLToPath(
      new URL("./public/graphics/" + id + ".webp", import.meta.url),
    );
  const capture = async (id) => {
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
    if (process.env.FF_WORKSPACE_SCREENSHOT)
      await dialog.screenshot({
        path: process.env.FF_WORKSPACE_SCREENSHOT + "/ff" + id + ".png",
      });
  };
  for (const demo of [false, true]) {
    legacy = demo;
    user = "first";
    if (demo)
      state.Models = [
        { ID: "cinema", Name: "Cinema Pro", Kind: "video", Price: 30 },
        { ID: "voice", Name: "Голос", Kind: "voice", Price: 5 },
      ];
    await page.goto(url);
    await library();
    await page.getByText("Персонажей пока нет").waitFor();
    await click("Создать персонажа");
    await name.fill("Мира");
    await description.fill("Красная куртка");
    await file.setInputFiles({
      name: "broken.png",
      mimeType: "image/png",
      buffer: Buffer.from("broken"),
    });
    await dialog.getByRole("alert").waitFor();
    assert.equal(await name.inputValue(), "Мира");
    await file.setInputFiles([photo("realism"), photo("anime")]);
    await button("Убрать фото 2").waitFor();
    await capture("form");
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name !== "characters") return put.apply(this, args);
        IDBObjectStore.prototype.put = put;
        const request = put.apply(this, args);
        this.transaction.abort();
        return request;
      };
    });
    await click("Сохранить");
    await dialog
      .getByRole("alert")
      .filter({ hasText: "Не удалось записать" })
      .waitFor();
    assert.equal(await description.inputValue(), "Красная куртка");
    assert.equal(await dialog.locator("img").count(), 2);
    await click("Сохранить");
    await button("Мира").press("Space");
    await capture("people");
    await click("Готово");
    const chip = button("Убрать персонажа Мира");
    await chip.locator("img").evaluate((el) => el.decode());
    await click("Кадр 2");
    assert.equal(await chip.count(), 0);
    await click("Кадр 1");
    await page.reload();
    await chip.locator("img").evaluate((el) => el.decode());
    await page.setViewportSize({ width: 320, height: 680 });
    await library();
    assert.equal(await button("Мира").getAttribute("aria-pressed"), "true");
    await capture("narrow");
    await click("Изменить персонажа Мира");
    await click("Убрать фото 2");
    await description.fill("Синяя куртка");
    await capture("edit");
    await click("Сохранить");
    await click("Создать персонажа");
    await name.fill("Лев");
    await click("Сохранить");
    await click("Лев");
    await click("Локации");
    await click("Создать локацию");
    await page.getByLabel("Название локации").fill("Крыша");
    await page.getByLabel("Описание локации").fill("Неон и дождь");
    await file.setInputFiles(
      ["01", "03"].map((n) =>
        fileURLToPath(
          new URL("./public/landing/scene-" + n + ".jpg", import.meta.url),
        ),
      ),
    );
    await button("Убрать фото 2").waitFor();
    await capture("placeForm");
    await click("Сохранить");
    await button("Крыша").press("Space");
    await capture("placeList");
    await click("Готово");
    const place = button("Убрать локацию Крыша");
    await place.locator("img").evaluate((el) => el.decode());
    await click("Кадр 2");
    assert.equal(await place.count(), 0);
    const field = page.getByLabel("Описание кадра");
    const options = page.getByRole("listbox", { name: "Упомянуть материал" });
    await field.fill("test@example");
    assert.equal(await options.count(), 0);
    await field.fill("@");
    await options.waitFor();
    await options.getByRole("option", { name: /Мира.*Персонаж/ }).waitFor();
    await options.getByRole("option", { name: /Крыша.*Локация/ }).waitFor();
    assert.ok(await options.evaluate((el) => el.scrollWidth <= el.clientWidth));
    if (process.env.FF_WORKSPACE_SCREENSHOT && !demo)
      await page.screenshot({
        path: process.env.FF_WORKSPACE_SCREENSHOT + "/ffmentions.png",
      });
    await field.press("ArrowDown");
    await field.press("Escape");
    assert.equal(await options.count(), 0);
    assert.equal(await place.count(), 0);
    await field.fill("В кадре , рядом море.");
    await field.evaluate((el) => el.setSelectionRange(8, 8));
    await page.keyboard.insertText("@Ми");
    await field.press("Enter");
    assert.equal(await field.inputValue(), "В кадре @Мира, рядом море.");
    await chip.click();
    await field.fill("В кадре @ми");
    await field.press("Enter");
    assert.equal(await field.inputValue(), "В кадре @Мира ");
    await chip.waitFor();
    await field.fill("В кадре @Мира и @мИ");
    await options.getByRole("option", { name: /Мира/ }).click();
    assert.equal(await chip.count(), 1);
    assert.equal(await field.inputValue(), "В кадре @Мира и @Мира ");
    await field.fill("В кадре @Мира на @кры");
    await options.getByRole("option", { name: /Крыша.*Локация/ }).click();
    assert.equal(await field.inputValue(), "В кадре @Мира на @Крыша ");
    await place.waitFor();
    await page.reload();
    await place.waitFor();
    await chip.waitFor();
    await click("Диалоги");
    await field.fill("@");
    assert.equal(await options.count(), 0);
    await click("Видео");
    await click("Кадр 1");
    await page.reload();
    await place.locator("img").evaluate((el) => el.decode());
    await click("Библиотека материалов");
    await click("Локации");
    await click("Изменить локацию Крыша");
    await click("Убрать фото 2");
    await page.getByLabel("Описание локации").fill("Вечерний город");
    await click("Сохранить");
    await button("Крыша").waitFor();
    assert.equal(await button("Крыша").getAttribute("aria-pressed"), "true");
    await click("Готово");
    await button("Убрать персонажа Лев").waitFor();
    await click("Диалоги");
    assert.equal(await chip.count(), 0);
    await click("Видео");
    await chip.waitFor();
    quote = submission = undefined;
    await field.fill("Вечер");
    if (demo) await click("Видео с фото · 2");
    else {
      await button("Видео с фото · 2").waitFor();
      await field.press("Control+Enter");
    }
    await page.getByText("2. Локация · Крыша").waitFor();
    assert.equal(
      await page.getByLabel("Модель видео").locator("option").count(),
      1,
    );
    assert.ok(
      await page
        .locator("main")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    assert.equal(quote, undefined);
    if (!demo) {
      await click("Рассчитать");
      await page.getByText("Расчёт недоступен").waitFor();
    }
    await click("Рассчитать");
    const consent = page.getByRole("checkbox", { name: /Подтверждаю платный/ });
    await consent.waitFor();
    assert.equal(submission, undefined);
    assert.ok(await button("Создать видео").isDisabled());
    assert.match(
      quote.prompt,
      /Image 1 — Персонаж · Мира\nImage 2 — Локация · Крыша/,
    );
    assert.equal(quote.media.length, 2);
    assert.notEqual(quote.media[0].url, quote.media[1].url);
    for (const ref of quote.media) {
      assert.equal(ref.type, "reference_image");
      assert.ok(ref.url.startsWith("data:image/jpeg;base64,"));
    }
    await consent.check();
    await click("Создать видео");
    await button("Вернуться в студию").click();
    assert.deepEqual(submission.media, quote.media);
    assert.equal(submission.confirmed_micro_usd, 120000);
    assert.ok(
      await page.evaluate(
        () => !JSON.stringify(localStorage).includes("data:image"),
      ),
    );
    assert.equal(await field.inputValue(), "Вечер");
    await page.setViewportSize({ width: 1280, height: 840 });
    if (demo) {
      const prompt = page.getByLabel("Описание кадра");
      await prompt.fill("Вечер");
      const request = page.waitForRequest((req) =>
        req.url().endsWith("/api/command"),
      );
      await prompt.press("Control+Enter");
      await request;
      assert.equal(
        run.Input.Prompt,
        "Вечер\n\nПерсонаж: Мира. Синяя куртка\n\nПерсонаж: Лев\n\nЛокация: Крыша. Вечерний город",
      );
      assert.deepEqual(run.Input.Refs, []);
      assert.ok(!JSON.stringify(run).includes("blob:"));
    } else {
      user = "second";
      await page.reload();
      await library();
      await page.getByText("Персонажей пока нет").waitFor();
      await click("Локации");
      await page.getByText("Локаций пока нет").waitFor();
      user = "first";
      await page.reload();
    }
    await chip.click();
    await library();
    assert.equal(await button("Мира").getAttribute("aria-pressed"), "false");
    await click("Изменить персонажа Мира");
    await click("Удалить персонажа");
    await click("Удалить");
    await button("Лев").waitFor();
    assert.equal(await button("Мира").count(), 0);
    if (demo) {
      for (let i = 1; i <= 50; i++) {
        await click("Создать персонажа");
        await name.fill("Герой " + i);
        await description.fill("Длинное описание ".repeat(6));
        await click("Сохранить");
      }
      await click("Выбрать все");
      await page.getByText("В кадре · 51").waitFor();
      const search = page.getByLabel("Поиск по библиотеке");
      await search.fill("Герой 50");
      await click("Снять выбор");
      await page.getByText("В кадре · 50").waitFor();
      await click("Выбрать все");
      await search.fill("");
      await capture("crowd");
      await click("Готово");
      await page.getByText(/Сократите описание/).waitFor();
      await page.getByRole("checkbox", { name: /Только имена/ }).check();
      await page.reload();
      await button("Убрать персонажа Герой 50").waitFor();
      await field.fill("Вечер, @герой 50");
      await options.getByRole("option", { name: /Герой 50/ }).waitFor();
      await field.press("Enter");
      assert.equal(await field.inputValue(), "Вечер, @Герой 50 ");
      const sent = page.waitForRequest((req) =>
        req.url().endsWith("/api/command"),
      );
      await page.getByLabel("Описание кадра").press("Control+Enter");
      const data = (await sent).postDataJSON().Input;
      assert.equal(data.Prompt.match(/Персонаж: /g).length, 51);
      assert.ok(
        data.Prompt.includes("Локация: Крыша") &&
          !data.Prompt.includes("Длинное описание"),
      );
      await library();
    }
    await click("Локации");
    await click("Изменить локацию Крыша");
    await click("Удалить локацию");
    await click("Удалить");
    await page.getByText("Локаций пока нет").waitFor();
    await click("Готово");
    assert.equal(await place.count(), 0);
  }
  assert.deepEqual(errors, []);
  console.log(
    "Characters and locations OK: 51 selected, search, account, legacy, isolation, photos, invalid file, editing, multiple selection, reload, prompt, removal",
  );
} finally {
  await browser.close();
}
