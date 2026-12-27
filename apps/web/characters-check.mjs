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
    await dialog.getByRole("alert").filter({hasText:"Не удалось записать"}).waitFor();
    assert.equal(await description.inputValue(),"Красная куртка");
    assert.equal(await dialog.locator("img").count(),2);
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
    await click("Готово");
    await button("Убрать персонажа Лев").waitFor();
    await click("Диалоги");
    assert.equal(await chip.count(), 0);
    await click("Видео");
    await chip.waitFor();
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
        "Вечер\n\nПерсонаж: Мира. Синяя куртка\n\nПерсонаж: Лев",
      );
      assert.deepEqual(run.Input.Refs, []);
      assert.ok(!JSON.stringify(run).includes("blob:"));
    } else {
      user = "second";
      await page.reload();
      await library();
      await page.getByText("Персонажей пока нет").waitFor();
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
  }
  assert.deepEqual(errors, []);
  console.log(
    "Characters OK: account, legacy, isolation, photos, invalid file, editing, multiple selection, reload, prompt, removal",
  );
} finally {
  await browser.close();
}
