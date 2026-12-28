import {fileURLToPath} from "node:url";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const base=process.env.FF_DEV_URL||"http://127.0.0.1:3000";
const browser=await chromium.launch({channel:"chrome",headless:true});
const syntheticKey="sk-or-v1-mock-only-no-provider-requests";
const users=[{id:"byok-a",username:"Автор A",email:"a@example.test"},{id:"byok-b",username:"Автор B",email:"b@example.test"}];
const connected=[false,false], jobs=[[],[]];
let signed=false,current=0,quoteCalls=0,submitCalls=0,modelLoads=0;
const errors=[];
let failQuote=true,loseResponse=false;
const models=[
 {id:"x-ai/grok-imagine-video-1.5-lite",name:"SpaceXSI: Grok Imagine Video 1.5 Lite",provider:"openrouter",durations:[5,8],resolutions:["720p","1080p"],ratios:["9:16","16:9"],audio:true,frame_images:[],reference_limit:0,pricing_available:true},
 {id:"bytedance/seedance-2.6-flash",name:"ByteDance: Seedance 2.6 Flash",provider:"openrouter",durations:[6,10],resolutions:["480p","720p"],ratios:["16:9","9:16"],audio:false,frame_images:[],reference_limit:0,pricing_available:true},
 {id:"mock/unpriced",name:"Непроверенная модель",provider:"openrouter",durations:[5],resolutions:["720p"],ratios:["16:9"],audio:false,frame_images:[],pricing_available:false},
];
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 page.setDefaultTimeout(20000);
 page.on("pageerror",err=>errors.push(err.message));
 await page.route("**/api/**",async route=>{
  const req=route.request(),path=new URL(req.url()).pathname,method=req.method();
  const respond=(json,status=200)=>route.fulfill({status,json});
  const session=()=>({authenticated:signed,mode:"account",...(signed?{user:users[current]}:{})});
  if(path==="/api/auth/session")return respond(session());
  if(path==="/api/auth/login"){
   current=req.postDataJSON().email===users[1].email?1:0;signed=true;return respond(session());
  }
  if(path==="/api/auth/logout"){signed=false;return respond(session());}
  if(!signed)return respond({error:"Войдите в аккаунт"},401);
  if(method!=="GET")assert.equal(req.headers()["x-frameflow"],"account");
  if(path==="/api/state")return respond({User:users[current].username,Users:[],ID:"",Models:[],State:{Revision:0,Projects:[{ID:"byok-project-"+current,Name:"Сериал",Episodes:[{ID:"episode",Name:"Серия",Shots:[{ID:"shot",Selected:jobs[current].findLast(j=>j.status==="succeeded")?.id||"",Takes:jobs[current].map(j=>({ID:j.id,File:"video-"+j.id+".mp4",VideoStatus:j.status,Due:j.status==="succeeded"?0:1,Input:{Prompt:"Ночной город",Format:"wide",Refs:[],Model:j.model}}))},{ID:"second",Selected:"",Takes:[]}]}]}],Available:0,Reserved:0,Ledger:[]}});
  const settings=()=>({configured:connected[current],available:true,...(connected[current]?{key:{usage:0,limit_remaining:4.5}}:{})});
  if(path==="/api/account/openrouter"){
   if(method==="POST"){
    if(req.postDataJSON().api_key!==syntheticKey)return respond({error:"Ключ не принят: "+req.postDataJSON().api_key},400);
    connected[current]=true;
   } else if(method==="DELETE")connected[current]=false;
   if(req.url().includes("balance=1"))return respond({balance_usd:loseResponse?null:9.75});
   return respond(settings());
  }
  if(path==="/api/video/config")return respond({enabled:connected[current],authenticated:true,default_provider:"openrouter",providers:[{id:"openrouter",name:"OpenRouter",enabled:connected[current],configured:connected[current]}]});
  if(path==="/api/video/models"){if(!connected[current])return respond({error:"Ключ не подключён"},503);modelLoads++;return respond({models});}
  if(path==="/api/video/quote"){
   assert.ok(connected[current]);quoteCalls++;
   const data=req.postDataJSON();
   assert.equal(data.prompt,undefined);assert.equal(data.reference_count,0);
   if(failQuote){failQuote=false;return respond({error:"Недоступно"},503);}
   if(data.duration!==10)return respond({estimated_micro_usd:100000,model:data.model});
   assert.ok(!JSON.stringify(data).includes(syntheticKey));
   return respond({estimated_micro_usd:250000,estimated_usd:"0.25",model:data.model});
  }
  if(path==="/api/video/jobs"){
   if(method==="POST"){
    assert.ok(connected[current]);submitCalls++;
    const data=req.postDataJSON();assert.match(data.id,/^[a-f0-9-]{36}$/);assert.equal(data.confirmed_micro_usd,250000);assert.ok(!JSON.stringify(data).includes(syntheticKey));
   assert.equal(data.prompt,"Ночной город");assert.equal(data.model,"bytedance/seedance-2.6-flash");assert.equal(data.ratio,"16:9");assert.equal(data.resolution,"720p");assert.equal(data.duration,10);assert.equal(data.audio,false);
    assert.equal(data.shot_id,"shot");
    const job={id:data.id,status:"running",provider:"openrouter",model:data.model,estimated_micro_usd:250000,created:"2026-12-27T00:00:00Z"};
    jobs[current].push(job);if(loseResponse)return route.abort();return respond(job);
   }
   return respond({jobs:jobs[current]});
  }
  if(path.startsWith("/api/video/jobs/")){
   const id=path.split("/")[4],job=jobs[current].find(j=>j.id===id);
   if(!job)return respond({error:"Не найдено"},404);
   if(path.endsWith("/poll")){job.status="succeeded";job.actual_cost_usd=0.24;}
   if(path.endsWith("/file"))return route.fulfill({path:fileURLToPath(new URL("../../fixtures/1-wide.mp4",import.meta.url)),contentType:"video/mp4"});
   return respond(job);
  }
  throw Error("Unexpected API: "+path);
 });
 const button=name=>page.getByRole("button",{name,exact:true});
 const login=async email=>{
  await page.goto(base+"/login");
  await page.getByLabel("Электронная почта").fill(email);
  await page.getByLabel("Пароль",{exact:true}).fill("only-synthetic-password");
  await button("Войти").click();
  await page.waitForURL("**/studio");
  await page.getByRole("group",{name:"Кадры серии"}).waitFor();
 };
 const openSettings=async()=>{
  await button("Профиль").click();await button("Настройки").click();
  await page.getByRole("heading",{name:"OpenRouter"}).waitFor();
 };
 const noCredentialStorage=async()=>{
  const storage=await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}));
  assert.ok(!storage.includes(syntheticKey));assert.ok(!storage.includes("bad-key-test"));
  assert.ok(!(await page.locator("body").innerText()).includes(syntheticKey));
 };
 await login(users[0].email);await openSettings();
 await page.getByLabel("API-ключ").fill("bad-key-test");await button("Подключить").click();
 await page.getByRole("alert").filter({hasText:"Ключ не принят."}).waitFor();
 assert.ok(!(await page.locator("body").innerText()).includes("bad-key-test"));
 assert.equal(await page.getByLabel("API-ключ").getAttribute("type"),"password");
 await page.getByLabel("API-ключ").fill(syntheticKey);await button("Подключить").click();
 await page.getByText("Подключено",{exact:true}).waitFor();
 await page.getByText("Доступно моделей видео: 2").waitFor();
 assert.ok(modelLoads>0);
 await noCredentialStorage();
 assert.equal(await page.getByLabel("API-ключ").count(),0);
 if(process.env.FF_BYOK_SCREENSHOT)await page.screenshot({path:process.env.FF_BYOK_SCREENSHOT+"/settings.png",animations:"disabled"});
 await button("Закрыть").click();
 await page.getByText("$9.75",{exact:true}).waitFor();
 await button("Повторить").click();
 await button("Создать $0.10").waitFor();
 assert.equal(await button("Grok 1.5 Lite").locator("svg[width='22']").count(),1);
 await button("Grok 1.5 Lite").click();
 await page.getByRole("menuitemradio",{name:"Seedance 2.6 Flash"}).click();
 assert.equal(await page.getByText("Непроверенная модель").count(),0);
 await button("Разрешение видео").click();await page.getByRole("menuitemradio",{name:"720P"}).click();
 await button("Длительность видео").click();await page.getByRole("menuitemradio",{name:"10 с"}).click();
 await page.getByLabel("Описание кадра").fill("Ночной город");
 await button("Создать $0.25").waitFor();
 for(const width of [1280,390,320,1440]){
   await page.setViewportSize({width,height:900});
   assert.ok(await page.locator("html").evaluate(el=>el.scrollWidth<=el.clientWidth),"Studio overflow "+width);
   await button("Длительность видео").click();
   const menu=page.getByRole("menu");await menu.waitFor();
   const rect=await menu.boundingBox();assert.ok(rect.x>=0&&rect.x+rect.width<=width);
   await page.keyboard.press("Escape");
   if(process.env.FF_BYOK_SCREENSHOT&&width===320)await page.screenshot({path:process.env.FF_BYOK_SCREENSHOT+"/mobile.png",animations:"disabled"});
 }
 if(process.env.FF_BYOK_SCREENSHOT)await page.screenshot({path:process.env.FF_BYOK_SCREENSHOT+"/studio.png",animations:"disabled"});
 await button("Создать $0.25").waitFor();
 assert.ok(quoteCalls>=2);assert.equal(submitCalls,0);
 await button("Создать $0.25").click();
 const card=button("Кадр 1");
 await card.getByText("Генерация").waitFor();
 await button("Кадр 2").click();
 await page.reload();
 await card.getByText("Генерация").waitFor();
 if(process.env.FF_BYOK_SCREENSHOT)await page.screenshot({path:process.env.FF_BYOK_SCREENSHOT+"/running.png",animations:"disabled"});
 jobs[0][0].status="download_pending";
 await card.getByText("Сохраняем…").waitFor();
 jobs[0][0].status="succeeded";
 await card.locator("video").waitFor();
 assert.equal(await button("Кадр 2").getAttribute("aria-pressed"),"true");
 assert.equal(await button("Кадр 2").locator("video").count(),0);
 await button("Смотреть кадр 1").click();
 await button("Воспроизвести").click();
 await button("Пауза").waitFor();
 await button("Пауза").click();
 await button("Кадры").click();
 await page.reload();
 await card.locator("video").waitFor();
 await button("История дублей").click();
 await page.getByText("Дубль 01 · Основной").waitFor();
 assert.equal(await page.getByRole("link",{name:"Скачать",exact:true}).getAttribute("href"),"/api/video/jobs/"+jobs[0][0].id+"/file?download=1");
 await page.goto(base+"/video");
 await page.getByRole("link",{name:"Скачать MP4"}).waitFor();
 assert.equal(submitCalls,1);assert.ok((await page.getByRole("link",{name:"Скачать MP4"}).getAttribute("href")).startsWith("/api/video/jobs/"));
 await noCredentialStorage();
 await page.goto(base+"/studio");
 await button("Grok 1.5 Lite").click();
 await page.getByRole("menuitemradio",{name:"Seedance 2.6 Flash"}).click();
 await button("Разрешение видео").click();await page.getByRole("menuitemradio",{name:"720P"}).click();
 await button("Длительность видео").click();await page.getByRole("menuitemradio",{name:"10 с"}).click();
 loseResponse=true;
 await button("Создать $0.25").click();
 await page.getByText(/Сверьте предыдущий запрос/).waitFor();
 assert.equal(await button("Создать $0.25").isDisabled(),true);
 assert.equal(submitCalls,2);
 await page.getByRole("link",{name:"Видео и история"}).click();
 await page.getByRole("link",{name:"Скачать MP4"}).waitFor();
 await page.goto(base+"/studio");await openSettings();
 await page.getByText("Лимит $4.50",{exact:true}).waitFor({state:"attached"});
 await button("Заменить ключ").click();await button("Отмена").click();
 await button("Удалить").click();await button("Отмена").click();
 await button("Заменить ключ").click();await page.getByLabel("API-ключ").fill(syntheticKey);await button("Подтвердить замену").click();
 await page.getByText("Подключено",{exact:true}).waitFor();await page.getByText("Доступно моделей видео: 2").waitFor();
 await button("Удалить").click();await button("Удалить ключ").click();
 await page.getByText("Не подключено",{exact:true}).waitFor();
 assert.equal(connected[0],false);
 await page.getByRole("link",{name:"Видео и история"}).click();
 await page.getByRole("link",{name:"Скачать MP4"}).waitFor();
 assert.equal(await button("Создать видео").count(),0);
 await page.goto(base+"/studio");await openSettings();
 await button("Выйти").click();await page.waitForURL(base+"/");
 await login(users[1].email);await openSettings();
 await page.getByText("Не подключено",{exact:true}).waitFor();
 await page.getByRole("link",{name:"Видео и история"}).click();
 await page.getByText("Пока нет видео.",{exact:true}).waitFor();
 assert.equal(await page.getByRole("link",{name:"Скачать MP4"}).count(),0);
 assert.equal(await page.getByRole("button",{name:"Создать видео"}).count(),0);
 await noCredentialStorage();
 await page.setViewportSize({width:390,height:844});
 assert.ok(await page.locator("html").evaluate(el=>el.scrollWidth<=el.clientWidth));
 await page.goto(base+"/studio");await openSettings();
 assert.ok(await page.locator("html").evaluate(el=>el.scrollWidth<=el.clientWidth));
 assert.deepEqual(errors,[]);
 console.log("BYOK mock OK: invalid key, verified catalog, dropdowns, quote/confirmation, status/file, account isolation, no credential storage, mobile.");
}finally{await browser.close();}
