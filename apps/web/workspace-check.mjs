import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const base = process.env.FF_DEV_URL || "http://127.0.0.1:3000";
const state = {
  User: "mock@example.test", Users:["mock@example.test"], ID:"",
  Models:[{ID:"cinema",Name:"Cinema Pro",Kind:"video",Price:30},{ID:"image",Name:"Frame Pro",Kind:"image",Price:12},{ID:"voice",Name:"Милена",Kind:"voice",Price:5}],
  State:{ Revision:1,Available:1200,Reserved:0,Ledger:[],Projects:[{ID:"p1",Name:"Тестовый сериал",Episodes:[{ID:"e1",Name:"Серия 1",Shots:[{ID:"h1",Selected:"",Takes:[]},{ID:"h2",Selected:"",Takes:[]}]}]}] }
};
let enabled=false, authenticated=false, jobs=[], submitted=0;
const browser=await chromium.launch({channel:"chrome",headless:true});
try {
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/api/**",async route=>{
  const request=route.request(), url=new URL(request.url()), path=url.pathname;
  const fulfill=(json,status=200)=>route.fulfill({status,json});
  if(path==="/api/state")return fulfill(state);
  if(/^\/api\/sample\/[1-8]$/.test(path))return route.fulfill({status:200,body:await readFile(new URL("../../fixtures/"+path.at(-1)+".jpg",import.meta.url)),contentType:"image/jpeg"});
  if(!path.startsWith("/api/happywan/")) return route.abort();
  const endpoint=path.slice("/api/happywan/".length);
  if(endpoint==="config")return fulfill({enabled,authenticated,region:"eu-central-1"});
  assert.equal(request.headers()["x-frameflow-happywan"],request.method()==="POST"?"1":undefined);
  if(endpoint==="login"){assert.equal(request.postDataJSON().password,"mock-owner-password");authenticated=true;return fulfill({enabled,authenticated,region:"eu-central-1"});}
  if(endpoint==="logout"){authenticated=false;return fulfill({enabled,authenticated,region:"eu-central-1"});}
  assert.ok(authenticated,"owner login required");
  if(endpoint==="quote"){return fulfill({estimated_micro_usd:412565,estimated_usd:"0.412565",region:"eu-central-1",model:"happywan"});}
  if(endpoint==="jobs"&&request.method()==="GET")return fulfill({jobs});
  if(endpoint==="jobs"){
   submitted++;
   const data=request.postDataJSON(); assert.equal(data.confirmed_micro_usd,412565);
   jobs=[{id:data.id,status:"pending",estimated_micro_usd:data.confirmed_micro_usd,created:new Date().toISOString(),task_id:"mock-only"}];
   return route.abort("connectionreset");
  }
  if(endpoint===`jobs/${jobs[0]?.id}`)return fulfill(jobs[0]);
  if(endpoint===`jobs/${jobs[0]?.id}/poll`){jobs[0].status="succeeded";return fulfill(jobs[0]);}
  if(endpoint.endsWith("/file"))return route.fulfill({status:200,body:"",contentType:"video/mp4"});
  return fulfill({error:"mock not found"},404);
 });
 await page.goto(base);
 const click=(name)=>page.getByRole("button",{name,exact:true}).click();
 await page.getByRole("heading",{name:"Тестовый сериал"}).waitFor();
 await click("Продолжить");
 await page.getByRole("region",{name:"Просмотр кадра"}).waitFor();
 await page.getByLabel("Инспектор кадра").waitFor();
 await page.getByText("Последние дубли",{exact:true}).waitFor();
 const fit=async(width)=>{
  await page.setViewportSize({width,height:900});
  assert.ok(await page.locator("html").evaluate(el=>el.scrollWidth<=el.clientWidth),`horizontal overflow at ${width}`);
 };
 for(const width of [1440,1280,768,390]) await fit(width);
 await fit(1440);
 if(process.env.FF_WORKSPACE_SCREENSHOT)await page.screenshot({path:process.env.FF_WORKSPACE_SCREENSHOT+"/editor.png"});
 await click("Сетка кадров");
 await page.getByRole("group",{name:"Кадры серии"}).waitFor();
 await click("Кадр 2");
 await page.getByRole("region",{name:"Просмотр кадра"}).waitFor();
 await page.getByLabel("Инспектор кадра").getByRole("button",{name:"HappyWan API",exact:true}).click();
 await page.getByRole("heading",{name:"Реальная генерация отключена"}).waitFor();
 assert.equal(submitted,0);
 enabled=true;
 await click("Проверить настройки");
 await page.getByRole("heading",{name:"Вход владельца"}).waitFor();
 await page.getByLabel("Пароль владельца").fill("mock-owner-password");
 await click("Войти");
 await page.getByLabel("Описание сцены HappyWan").fill("Mock scene");
 await click("Рассчитать");
 await page.getByText("$0.412565",{exact:true}).waitFor();
 assert.equal(await page.getByRole("button",{name:"Создать видео"}).isDisabled(),true);
 await page.getByLabel("Длительность HappyWan").fill("6");
 assert.equal(await page.getByRole("button",{name:"Создать видео"}).isDisabled(),true);
 await page.getByLabel("Длительность HappyWan").fill("5");
 await click("Рассчитать");
 await page.getByRole("checkbox",{name:/Подтверждаю платный запрос/}).check();
 if(process.env.FF_WORKSPACE_SCREENSHOT)await page.screenshot({path:process.env.FF_WORKSPACE_SCREENSHOT+"/happywan.png"});
 await click("Создать видео");
 await page.getByRole("button",{name:"Сверить запрос"}).waitFor();
 assert.equal(submitted,1);
 await click("Сверить запрос");
 await page.getByRole("button",{name:"Проверить статус"}).waitFor();
 await click("Проверить статус");
 await page.getByRole("link",{name:"Скачать MP4"}).waitFor();
 assert.equal(submitted,1);
 await fit(390);
 await click("Выйти");
 await page.getByRole("heading",{name:"Вход владельца"}).waitFor();
 assert.deepEqual(errors,[]);
 console.log("Workspace mock check OK: editor, widths, disabled/owner gate, quote invalidation, confirmed submit once, recovery, status, download, logout.");
} finally { await browser.close(); }
