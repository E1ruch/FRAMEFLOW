import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const base = process.env.FF_DEV_URL || "http://127.0.0.1:3000";
const shots = Array.from({length:8},(_,i)=>({
 ID:"h"+(i+1),Selected:"t"+(i+1),
 Takes:[{ID:"t"+(i+1),File:(i+1)+"-wide.mp4",Input:{Model:"cinema",Prompt:"Тестовый кадр "+(i+1),Format:"wide",Refs:[]},Cost:30,Due:0,Failed:false}]
}));
shots.push({ID:"h9",Selected:"",Takes:[]});
const state = {
  User: "mock@example.test", Users:["mock@example.test"], ID:"",
  Models:[{ID:"cinema",Name:"Cinema Pro",Kind:"video",Price:30},{ID:"fast",Name:"Motion Fast",Kind:"video",Price:15},{ID:"image",Name:"Frame Pro",Kind:"image",Price:12},{ID:"voice",Name:"Милена",Kind:"voice",Price:5}],
  State:{ Revision:1,Available:1200,Reserved:0,Ledger:[],Projects:[{ID:"p1",Name:"Тестовый сериал",Episodes:[{ID:"e1",Name:"Серия 1",Shots:shots}]}] }
};
let enabled=false, authenticated=false, jobs=[], submitted=0;
const browser=await chromium.launch({channel:"chrome",headless:true});
try {
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/api/**",async route=>{
  const request=route.request(), url=new URL(request.url()), path=url.pathname;
  const fulfill=(json,status=200)=>route.fulfill({status,json});
  if(path==="/api/auth/session")return fulfill({authenticated:true,mode:"legacy"});
  if(path==="/api/state")return fulfill(state);
  if(/^\/api\/sample\/[1-8]$/.test(path))return route.fulfill({status:200,body:await readFile(new URL("../../fixtures/"+path.at(-1)+".jpg",import.meta.url)),contentType:"image/jpeg"});
  if(path.startsWith("/api/file/"))return route.fulfill({status:200,body:await readFile(new URL("../../fixtures/1-wide.mp4",import.meta.url)),contentType:"video/mp4"});
  if(path==="/api/command"&&request.method()==="POST"){
    const cmd=request.postDataJSON();
    if(cmd.Action==="shot"){shots.push({ID:"new-shot",Selected:"",Takes:[]});state.ID="new-shot";}
    else if(cmd.Action==="run") {
      const shot=shots.find(x=>x.ID===cmd.Parent);
      const take={ID:"new-take-"+shot.Takes.length,File:"1-wide.mp4",Input:cmd.Input,Cost:30,Due:0,Failed:false};
      shot.Takes.push(take); shot.Selected=take.ID; state.ID=take.ID;
    } else throw Error("Unexpected synthetic command "+cmd.Action);
    state.State.Revision++;
    return fulfill(state);
  }
  if(!path.startsWith("/api/happywan/")) return route.abort();
  const endpoint=path.slice("/api/happywan/".length);
  const config=()=>({enabled,authenticated,region:"eu-central-1",default_provider:"openrouter",providers:[
    {id:"openrouter",name:"OpenRouter",enabled,configured:enabled,reason:enabled?"":"Серверный ключ не настроен"},
    {id:"happywan",name:"HappyWan",enabled,configured:enabled,region:"eu-central-1"}
  ]});
  if(endpoint==="config")return fulfill(config());
  assert.equal(request.headers()["x-frameflow-happywan"],request.method()==="POST"?"1":undefined);
  if(endpoint==="login"){assert.equal(request.postDataJSON().password,"mock-owner-password");authenticated=true;return fulfill(config());}
  if(endpoint==="logout"){authenticated=false;return fulfill(config());}
  assert.ok(authenticated,"owner login required");
  if(endpoint==="models"){
    const provider=url.searchParams.get("provider");
    if(provider==="happywan")return fulfill({models:[{id:"happywan",name:"HappyWan",provider,durations:[5,10],resolutions:["720P"],ratios:["9:16","16:9"],audio:true,frame_images:["first_frame"],pricing_available:true}]});
    assert.equal(provider,"openrouter");
    return fulfill({models:[
      {id:"mock/grok-lite",name:"Grok Imagine 1.5 Lite",provider,durations:[5,10],resolutions:["720p","1080p"],ratios:["9:16","16:9"],audio:true,frame_images:["first_frame"],pricing_available:true},
      {id:"mock/happywan",name:"HappyWan",provider,durations:[6],resolutions:["480p"],ratios:["16:9"],audio:false,frame_images:[],pricing_available:true},
      {id:"mock/unpriced",name:"Seedance 2.5",provider,durations:[5],resolutions:["720p"],ratios:["9:16"],audio:true,frame_images:[],pricing_available:false}
    ]});
  }
  if(endpoint==="quote"){
    const data=request.postDataJSON();
    assert.equal(data.provider,"openrouter");
    assert.ok(["mock/grok-lite","mock/happywan"].includes(data.model));
    if(data.model==="mock/happywan"){assert.equal(data.duration,6);assert.equal(data.resolution,"480p");assert.equal(data.ratio,"16:9");assert.equal(data.audio,false);}
    return fulfill({estimated_micro_usd:412565,estimated_usd:"0.412565",model:data.model});
  }
  if(endpoint==="jobs"&&request.method()==="GET")return fulfill({jobs});
  if(endpoint==="jobs"){
   submitted++;
   const data=request.postDataJSON(); assert.equal(data.confirmed_micro_usd,412565);assert.equal(data.provider,"openrouter");assert.equal(data.model,"mock/grok-lite");
   jobs=[{id:data.id,provider:data.provider,model:data.model,status:"pending",estimated_micro_usd:data.confirmed_micro_usd,created:new Date().toISOString(),task_id:"mock-only"}];
   return route.abort("connectionreset");
  }
  if(endpoint===`jobs/${jobs[0]?.id}`)return fulfill(jobs[0]);
  if(endpoint===`jobs/${jobs[0]?.id}/poll`){jobs[0].status="succeeded";jobs[0].actual_cost_usd="0.4";return fulfill(jobs[0]);}
  if(endpoint.endsWith("/file"))return route.fulfill({status:200,body:"",contentType:"video/mp4"});
  return fulfill({error:"mock not found"},404);
 });
 await page.goto(base+"/studio");
 const click=(name)=>page.getByRole("button",{name,exact:true}).click();
 page.setDefaultTimeout(7500);
 await page.getByRole("group",{name:"Кадры серии"}).waitFor();
 assert.equal(await page.getByText(/HappyWan|Главная|Картинка|Изображение/).count(),0);
 await page.setViewportSize({width:320,height:820});
 await click("Создать сериал");
 const modal=page.getByRole("dialog");
 await page.getByRole("dialog",{name:"Новый сериал"}).waitFor();
 assert.ok(await modal.evaluate(el=>el.matches(":modal") && el.scrollWidth<=el.clientWidth));
 const title=page.getByLabel("Название",{exact:true});
 await title.fill("Новый проект");
 const keys=[];
 await page.route("**/api/command",route=>{
   keys.push(route.request().headers()["idempotency-key"]);
   return route.abort("connectionreset");
 },{times:2});
 for(let i=0;i<2;i++){
   await click("Создать");
   await page.getByRole("alert").filter({hasText:"Нет связи"}).waitFor();
   assert.ok(await title.isEnabled());
   assert.equal(await title.inputValue(),"Новый проект");
 }
 assert.ok(keys[0] && keys[0]===keys[1]);
 await title.press("Escape");
 await modal.waitFor({state:"detached"});
 assert.ok(await page.getByRole("button",{name:"Создать сериал"}).evaluate(el=>el===document.activeElement));
 await click("Новая серия");
 assert.equal(await title.inputValue(),"Серия 2");
 await click("Отмена");
 await page.setViewportSize({width:1440,height:900});

 const grid=page.getByRole("group",{name:"Кадры серии"});
 await grid.waitFor();
 const dock=page.getByRole("region",{name:"Создание кадра"});
 await dock.waitFor();
 assert.equal(await page.locator("main").evaluate(el=>getComputedStyle(el).backgroundColor),"rgb(255, 255, 255)");
 assert.equal(await page.getByRole("heading",{name:"Серия 1"}).count(),1);
 const selectedMode=page.getByRole("group",{name:"Тип результата"}).locator('[aria-pressed="true"]');
 assert.deepEqual(await selectedMode.evaluate(el=>{
   const style=getComputedStyle(el);
   return [style.backgroundColor,style.color];
 }),["rgb(36, 38, 43)","rgb(255, 255, 255)"]);
 assert.equal(await page.getByLabel("Инспектор кадра").count(),0);
 const fit=async(width)=>{
  await page.setViewportSize({width,height:900});
  assert.ok(await page.locator("html").evaluate(el=>el.scrollWidth<=el.clientWidth),`horizontal overflow at ${width}`);
 };
 for(const width of [1440,1280,768,390,320]) {
  await fit(width);
  const card=await grid.getByRole("button",{name:"Кадр 1",exact:true}).boundingBox();
  assert.ok(card.width>card.height,"wide preview at "+width);
  assert.ok(await page.locator("header").evaluate(el=>el.scrollWidth<=el.clientWidth),"header overflow at "+width);
  await grid.getByRole("button",{name:"Добавить кадр",exact:true}).scrollIntoViewIfNeeded();
  const last=await grid.getByRole("button",{name:"Добавить кадр",exact:true}).boundingBox();
  const bottom=await dock.boundingBox();
  assert.ok(last.y+last.height <= bottom.y+1,`last card under dock at ${width}`);
 }
 for(const width of [320,390,1440,1280]) {
  await fit(width);
  await grid.getByRole("button",{name:"Кадр 1",exact:true}).scrollIntoViewIfNeeded();
  if(process.env.FF_WORKSPACE_SCREENSHOT)await page.screenshot({path:process.env.FF_WORKSPACE_SCREENSHOT+"/studio-"+width+".png"});
 }
 await page.evaluate(()=>localStorage.setItem("frameflow:mock@example.test:h1",
   JSON.stringify({Model:"image",Prompt:"Прежнее описание",Refs:[1],Format:"1:1"})));
 await click("Кадр 1");
 assert.equal(await page.getByLabel("Описание кадра").inputValue(),"Прежнее описание");
 await page.getByRole("button",{name:"Видео",pressed:true}).waitFor();
 await page.getByRole("button",{name:"Убрать материал Аки"}).waitFor();
 await click("Кадр 2");
 assert.equal(await page.getByLabel("Описание кадра").inputValue(),"Тестовый кадр 2");
 await click("Смотреть кадр 2");
 await page.getByRole("region",{name:"Просмотр кадра"}).waitFor();
 await page.locator("video").waitFor();
 await click("Профиль");
 await page.getByRole("dialog",{name:"Тестовый профиль"}).waitFor();
 await page.keyboard.press("Escape");
 await modal.waitFor({state:"detached"});
 await page.getByRole("region",{name:"Просмотр кадра"}).waitFor();
 await click("Справка о демо");
 await page.getByRole("dialog",{name:"Как работает демо"}).waitFor();
 await page.mouse.click(5,5);
 await modal.waitFor({state:"detached"});
 await page.getByTitle("Тестовый лимит").click();
 await page.getByRole("dialog",{name:"Тестовый лимит"}).waitFor();
 await click("Закрыть");
 assert.equal(await page.locator("dialog").count(),0);
 assert.ok(await dock.isVisible());
 await page.keyboard.press("Escape");
 await grid.waitFor();
 assert.equal(await page.getByRole("dialog").count(),0);
 await click("История дублей");
 await page.getByRole("button",{name:"Смотреть",exact:true}).click();
 await page.getByRole("region",{name:"Просмотр кадра"}).waitFor();
 await page.keyboard.press("Escape");
 await click("Добавить кадр");
 await grid.getByRole("button",{name:"Кадр 10",exact:true}).waitFor();
 const prompt=page.getByLabel("Описание кадра");
 await prompt.fill("В кадре @Ак");
 await prompt.press("Enter");
 await page.getByRole("button",{name:"Убрать материал Аки"}).waitFor();
 await click("Убрать материал Аки");
 assert.equal(await page.getByRole("button",{name:"Убрать материал Аки"}).count(),0);
 const checkMenu=async(trigger,name,width)=>{
  const menu=page.getByRole("menu",{name,exact:true});
  await menu.waitFor();
  assert.equal(await page.getByRole("menu").count(),1);
  assert.equal(await page.getByRole("dialog").count(),0);
  assert.equal(await trigger.getAttribute("aria-expanded"),"true");
  const a=await trigger.boundingBox(),b=await menu.boundingBox();
  assert.ok(b.y+b.height<=a.y-3,`menu not above trigger at ${width}: ${name}`);
  assert.ok(b.x>=0&&b.x+b.width<=width&&b.y>=0,`clipped menu ${name} at ${width}`);
  assert.ok(a.x<b.x+b.width&&b.x<a.x+a.width,`menu not horizontally anchored at ${width}: ${name}`);
  return menu;
 };
 for(const width of [1440,1280,390,320]) {
  await fit(width);
  await prompt.fill("Сцена");
  assert.ok(await dock.evaluate(el=>el.scrollWidth<=el.clientWidth));
  const compactHeight=(await prompt.boundingBox()).height;
  await click("Развернуть поле");
  assert.ok((await prompt.boundingBox()).height>compactHeight);
  assert.ok(await prompt.evaluate(el=>el===document.activeElement));
  await prompt.press("Escape");
  assert.equal((await prompt.boundingBox()).height,compactHeight);
  assert.equal(await prompt.inputValue(),"Сцена");
  const camera=dock.getByRole("button",{name:"Камера",exact:true});
  await camera.click();
  let popup=await checkMenu(camera,"Движение камеры",width);
  if(process.env.FF_WORKSPACE_SCREENSHOT&&width===1440)await page.screenshot({path:process.env.FF_WORKSPACE_SCREENSHOT+"/camera-1440.png"});
  await page.keyboard.press("Escape");
  await popup.waitFor({state:"detached"});
  await camera.evaluate(el=>new Promise(resolve=>requestAnimationFrame(resolve)));
  assert.equal(await camera.evaluate(el=>document.activeElement===el),true);
  await camera.press("ArrowDown");
  popup=await checkMenu(camera,"Движение камеры",width);
  await page.keyboard.press("ArrowDown");
  assert.equal(await popup.getByRole("menuitem",{name:"Отъезд",exact:true}).evaluate(el=>el===document.activeElement),true);
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  await popup.waitFor({state:"detached"});
  assert.match(await prompt.inputValue(),/Сцена\nКамера медленно приближается/);
  const format=dock.getByRole("button",{name:/^\d+:\d+ · 5 с$/});
  const oldFormat=await format.innerText();
  await format.click();
  popup=await checkMenu(format,"Формат видео",width);
  if(process.env.FF_WORKSPACE_SCREENSHOT&&width===1280)await page.screenshot({path:process.env.FF_WORKSPACE_SCREENSHOT+"/format-1280.png"});
  await popup.getByRole("menuitemradio",{checked:false}).click();
  await popup.waitFor({state:"detached"});
  assert.notEqual(await format.innerText(),oldFormat);
  await format.click();
  await checkMenu(format,"Формат видео",width);
  const model=dock.getByRole("button",{name:/^(Cinema Pro|Motion Fast)$/});
  const oldModel=await model.innerText();
  await model.click();
  popup=await checkMenu(model,"Модель",width);
  const prices=popup.locator("small");
  assert.deepEqual(await prices.allTextContents(),["30","15"]);
  assert.equal(await prices.locator("svg.lucide-coins").count(),2);
  const edges=await prices.evaluateAll(items=>items.map(el=>el.getBoundingClientRect().right));
  assert.equal(edges[0],edges[1]);
  if(process.env.FF_WORKSPACE_SCREENSHOT&&width===390)await page.screenshot({path:process.env.FF_WORKSPACE_SCREENSHOT+"/model-390.png"});
  await popup.getByRole("menuitemradio",{checked:false}).click();
  await popup.waitFor({state:"detached"});
  assert.notEqual(await model.innerText(),oldModel);
  await model.click();
  popup=await checkMenu(model,"Модель",width);
  await page.keyboard.press("Shift+Tab");
  await popup.waitFor({state:"detached"});
  assert.equal(await format.evaluate(el=>document.activeElement===el),true);
  await model.click();
  popup=await checkMenu(model,"Модель",width);
  if (width <= 820) {
    // На телефоне меню модели перекрывает левую часть поля.
    await page.locator("header").click({position:{x:3,y:3}});
  } else {
    await page.mouse.click(2,2);
  }
  await popup.waitFor({state:"detached"});
  assert.equal(await page.getByRole("menu").count(),0);
 }
 await fit(1440);
 await prompt.fill("Новый кадр");
 await prompt.press("Control+Enter");
 await grid.getByRole("button",{name:"Смотреть кадр 10",exact:true}).waitFor();
 assert.equal(await prompt.inputValue(),"Новый кадр");
 await click("Библиотека материалов");
 await page.getByRole("dialog",{name:"Материалы"}).waitFor();
 await fit(320);
 assert.ok(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth));
 const presets=modal.getByRole("group",{name:"Стиль графики"});
 assert.equal(await presets.getByRole("button").count(),4);
 await presets.locator("img").evaluateAll(images=>Promise.all(images.map(img=>img.decode())));
 assert.equal(await presets.locator("img").count(),4);
 await click("Комикс");
 await click("Реализм");
 assert.equal(await presets.getByRole("button",{pressed:true}).count(),1);
 await presets.getByRole("button",{name:"Реализм",pressed:true}).waitFor();
 for(const [name,empty] of [["Персонажи","Персонажей пока нет"],["Локации","Локаций пока нет"]]){
   await click(name);
   assert.equal(await modal.getByRole("status").innerText(),empty);
   assert.equal(await modal.locator("img").count(),0);
 }
 await click("Готово");
 await modal.waitFor({state:"detached"});
 assert.ok(await page.getByRole("button",{name:"Библиотека материалов"}).evaluate(el=>el===document.activeElement));
 assert.equal(await prompt.inputValue(),"Новый кадр");
 await fit(1280);
 const removeStyle=page.getByRole("button",{name:"Убрать стиль Реализм"});
 await removeStyle.waitFor();
 await click("Кадр 2");
 assert.equal(await removeStyle.count(),0);
 await click("Кадр 10");
 await page.reload();
 await removeStyle.waitFor();
 await click("Диалоги");
 assert.equal(await removeStyle.count(),0);
 await click("Видео");
 await removeStyle.waitFor();
 await prompt.fill("а".repeat(4000));
 await page.getByRole("alert").filter({hasText:"Сократите описание"}).waitFor();
 assert.equal((await prompt.inputValue()).length,4000);
 await prompt.fill("Новый кадр");
 const sent=page.waitForRequest(req=>req.url().endsWith("/api/command") && req.method()==="POST");
 await prompt.press("Control+Enter");
 const input=(await sent).postDataJSON().Input;
 assert.match(input.Prompt,/^Новый кадр\n\nГрафика: Реализм/);
 assert.equal(input.graphic,undefined);
 await removeStyle.click();
 assert.equal(await prompt.inputValue(),"Новый кадр");
 await click("История дублей");
 await page.getByText(/Графика: Реализм/).waitFor();
 await page.getByRole("button",{name:"В черновик"}).first().click();
 await removeStyle.waitFor();
 assert.equal(await prompt.inputValue(),"Новый кадр");
 await page.getByRole("link",{name:"Реальные видео"}).click();
 await page.waitForURL("**/admin");
 await page.getByRole("heading",{name:"Генерация видео"}).waitFor();
 await page.getByRole("heading",{name:"OpenRouter не настроен"}).waitFor();
 assert.equal(submitted,0);
 enabled=true;
 await click("Проверить настройки");
 await page.getByRole("heading",{name:"Вход владельца"}).waitFor();
 await page.getByLabel("Пароль владельца").fill("mock-owner-password");
 await click("Войти");
 const modelPick=page.getByLabel("Модель видео");
 await modelPick.locator("option").filter({hasText:"Grok Imagine 1.5 Lite"}).waitFor({state:"attached"});
 assert.equal(await modelPick.locator("option").count(),2);
 assert.equal(await modelPick.locator("option").filter({hasText:"Seedance 2.5"}).count(),0);
 assert.equal(await modelPick.inputValue(),"mock/grok-lite");
 const realPrompt=page.getByLabel("Описание сцены",{exact:true});
 await realPrompt.fill("Mock scene");
 await click("Рассчитать");
 await page.getByText("$0.412565",{exact:true}).waitFor();
 assert.equal(await page.getByRole("button",{name:"Создать видео"}).isDisabled(),true);
 await page.getByRole("checkbox",{name:/Подтверждаю платный запрос/}).check();
 await page.getByLabel("Длительность видео").selectOption("10");
 assert.equal(await page.getByRole("button",{name:"Создать видео"}).isDisabled(),true);
 await modelPick.selectOption("mock/happywan");
 assert.equal(await page.getByLabel("Длительность видео").inputValue(),"6");
 assert.equal(await page.getByLabel("Разрешение видео").inputValue(),"480p");
 assert.equal(await page.getByLabel("Формат видео").inputValue(),"16:9");
 assert.equal(await page.getByRole("checkbox",{name:"Звук",exact:true}).count(),0);
 assert.equal(await page.getByLabel("HTTPS-ссылка на изображение").count(),0);
 await click("Рассчитать");
 await page.getByText("$0.412565",{exact:true}).waitFor();
 await click("HappyWan (напрямую)");
 await modelPick.locator("option").filter({hasText:"HappyWan"}).waitFor({state:"attached"});
 assert.equal(await modelPick.inputValue(),"happywan");
 assert.equal(await realPrompt.inputValue(),"Mock scene");
 assert.equal(await page.getByRole("button",{name:"Создать видео"}).isDisabled(),true);
 await click("OpenRouter");
 await modelPick.locator("option").filter({hasText:"Grok Imagine 1.5 Lite"}).waitFor({state:"attached"});
 await modelPick.selectOption("mock/grok-lite");
 await page.getByLabel("Длительность видео").selectOption("5");
 await page.reload();
 await modelPick.locator("option").filter({hasText:"Grok Imagine 1.5 Lite"}).waitFor({state:"attached"});
 assert.equal(await modelPick.inputValue(),"mock/grok-lite");
 assert.equal(await realPrompt.inputValue(),"Mock scene");
 assert.equal(await page.getByRole("button",{name:"Создать видео"}).isDisabled(),true);
 await click("Рассчитать");
 await page.getByRole("checkbox",{name:/Подтверждаю платный запрос/}).check();
 if(process.env.FF_WORKSPACE_SCREENSHOT)await page.screenshot({path:process.env.FF_WORKSPACE_SCREENSHOT+"/openrouter.png"});
 await click("Создать видео");
 await page.getByRole("button",{name:"Сверить запрос"}).waitFor();
 assert.equal(submitted,1);
 await click("Сверить запрос");
 await page.getByRole("button",{name:"Проверить статус"}).waitFor();
 await click("Проверить статус");
 await page.getByRole("link",{name:"Скачать MP4"}).waitFor();
 await page.getByRole("button",{name:/\$0\.4.*Факт/}).waitFor();
 assert.equal(submitted,1);
 for(const width of [1280,768,390,320])await fit(width);
 await click("Выйти");
 await page.getByRole("heading",{name:"Вход владельца"}).waitFor();
 const original=state.State.Projects.pop();
 await fit(320);
 await page.goto(base+"/studio");
 await page.getByRole("heading",{name:"Ваш первый сериал"}).waitFor();
 await click("Создать сериал");
 assert.ok(await title.evaluate(el=>document.activeElement===el));
 await title.fill("Первый проект");
 let finish;
 const ready=new Promise(resolve=>{finish=resolve;});
 await page.route("**/api/command",async route=>{
   const cmd=route.request().postDataJSON();
   assert.equal(cmd.Action,"project");
   await ready;
   state.State.Projects.push({ID:"p2",Name:cmd.Name,Episodes:[{ID:"e2",Name:"Серия 1",Shots:[{ID:"new",Selected:"",Takes:[]}]}]},original);
   state.ID="p2";
   await route.fulfill({json:state});
 },{times:1});
 await title.press("Enter");
 await page.getByRole("button",{name:"Создаём…",disabled:true}).waitFor();
 finish();
 await page.getByRole("group",{name:"Кадры серии"}).waitFor();
 const projects=page.getByRole("combobox",{name:"Мои сериалы"});
 await projects.selectOption("p1");
 await grid.getByRole("button",{name:"Кадр 2",exact:true}).waitFor();
 await projects.selectOption("p2");
 await page.reload();
 await grid.waitFor();
 assert.equal(await projects.inputValue(),"p2");
 assert.equal(await page.locator("dialog").count(),0);
 await fit(320);
 const current=state.State.Projects[0];
 await page.route("**/api/command",async route=>{
   const cmd=route.request().postDataJSON();
   if(cmd.Action==="deleteTake"){
     const shot=shots.find(h=>h.ID===cmd.Parent);
     assert.equal(shot.Selected,cmd.Take);
     shot.Selected="";
     shot.Takes=[];
   }else{
     assert.equal(cmd.Parent,current.ID);
     if(cmd.Action==="renameProject")current.Name=cmd.Name;
     else if(cmd.Action==="deleteProject")state.State.Projects.shift();
     else {
       assert.equal(cmd.Episode,"e2");
       if(cmd.Action==="renameEpisode")current.Episodes[0].Name=cmd.Name;
       else if(cmd.Action==="deleteEpisode")current.Episodes=[];
       else throw Error(cmd.Action);
     }
   }
   state.State.Revision++;
   return route.fulfill({json:state});
 });
 await click("Изменить сериал");
 await title.fill("Новый сезон");
 await page.route("**/api/command",r=>r.abort(),{times:1});
 await title.press("Enter");
 await modal.getByRole("alert").waitFor();
 assert.equal(await title.inputValue(),"Новый сезон");
 await title.press("Enter");
 await modal.waitFor({state:"detached"});
 assert.equal(await projects.locator("option:checked").textContent(),"Новый сезон");
 await click("Изменить серию");
 await title.fill("Финал");
 await click("Сохранить");
 await modal.waitFor({state:"detached"});
 assert.equal(await page.getByRole("combobox",{name:"Серия",exact:true}).locator("option:checked").textContent(),"Финал");
 await click("Изменить серию");
 await click("Удалить серию");
 await click("Отмена");
 assert.equal(await title.inputValue(),"Финал");
 await click("Удалить серию");
 await click("Удалить");
 await page.getByText("В сериале пока нет серий").waitFor();
 await page.reload();
 await page.getByText("В сериале пока нет серий").waitFor();
 await click("Изменить сериал");
 await click("Удалить сериал");
 await click("Удалить");
 await grid.waitFor();
 assert.equal(await projects.inputValue(),"p1");
 await click("История дублей");
 page.once("dialog",dialog=>dialog.accept());
 await page.getByRole("button",{name:"Удалить дубль 01"}).click();
 await page.getByText("У кадра пока нет дублей.").waitFor();
 await fit(320);
 await page.setViewportSize({width:1440,height:900});
 await page.route("**/api/command",async route=>{
   assert.deepEqual(route.request().postDataJSON(),{Action:"deleteProject",Parent:"p1"});
   state.State.Projects=[];
   await route.fulfill({json:state});
 },{times:1});
 await click("Изменить сериал");
 await click("Удалить сериал");
 await click("Удалить");
 await page.getByRole("heading",{name:"Ваш первый сериал"}).waitFor();
 assert.deepEqual(errors,[]);
 console.log("Workspace mock check OK: editor entry, create, retry, project switch, editor, widths, provider disabled/owner gate, catalog caps, provider switching, local draft, quote invalidation, confirmed submit once, recovery, status, download, logout.");
} finally { await browser.close(); }
