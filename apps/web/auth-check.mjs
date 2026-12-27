import { chromium } from "playwright";
import assert from "node:assert/strict";
const base=process.env.FF_DEV_URL||"http://127.0.0.1:3000";
const browser=await chromium.launch({channel:"chrome",headless:true});
let signed=false,user={id:"account-123",username:"Автор",email:"author@example.test"},stateReads=0,commands=0,runCalls=0,expiredState=false,registered=false,projects=[];
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 page.setDefaultTimeout(15000);
 const errors=[];page.on("pageerror",err=>errors.push(err.message));
 const session=()=>({authenticated:signed,mode:"account",...(signed?{user}:{})});
 const state=()=>({User:user.username,Users:[],ID:"",Models:[],State:{Revision:commands,Projects:projects,Available:0,Reserved:0,Ledger:[]}});
 await page.route("**/api/**",async route=>{
  const req=route.request(),path=new URL(req.url()).pathname;
  const give=(json,status=200)=>route.fulfill({status,json});
  if(path==="/api/auth/session")return give(session());
  if(path.startsWith("/api/auth/")){
    assert.equal(req.method(),"POST");assert.equal(req.headers()["x-frameflow"],"account");
    const body=req.postDataJSON();
    if(path.endsWith("/register")){
      assert.equal(body.username,"Автор");assert.equal(body.password,"my-password-1234");
      if(body.email==="used@example.test")return give({error:"Эта почта уже зарегистрирована"},409);
      registered=true;signed=true;return give(session());
    }
    if(path.endsWith("/login")){
      if(body.password!=="my-password-1234")return give({error:"Неверная почта или пароль"},401);
      signed=true;return give(session());
    }
    if(path.endsWith("/logout")){signed=false;return give(session());}
  }
  if(path==="/api/account/openrouter")return give({configured:false,available:true});
  if(path==="/api/state"){
    stateReads++;
    if(!signed||expiredState){signed=false;return give({error:"Сессия истекла"},401);}
    return give(state());
  }
  if(path==="/api/command"){
    assert.ok(signed,"command before account auth");assert.equal(req.headers()["x-frameflow"],"account");commands++;
    const body=req.postDataJSON();
    if(body.Action==="run")runCalls++;
    assert.equal(body.Action,"project");
    projects=[{ID:"project-account",Name:body.Name,Episodes:[{ID:"episode-account",Name:"Серия 1",Shots:[{ID:"shot-account",Selected:"",Takes:[]}]}]}];
    return give({...state(),ID:"project-account"});
  }
  throw Error("Unexpected API "+path);
 });
 const fit=async(width,height=900)=>{
  await page.setViewportSize({width,height});
  assert.ok(await page.locator("html").evaluate(el=>el.scrollWidth<=el.clientWidth),`horizontal overflow at ${width}`);
 };
 const capture=async(name)=>{if(process.env.FF_AUTH_SCREENSHOT)await page.screenshot({path:process.env.FF_AUTH_SCREENSHOT+"/"+name+".png",fullPage:true,animations:"disabled"});};
 await page.goto(base);
 await page.getByRole("heading",{level:1,name:/От идеи/}).waitFor();
 assert.equal(stateReads,0);
 await page.locator("img").first().evaluate(img=>img.decode());
 await capture("landing-1440");
 await fit(390,844);await capture("landing-mobile");
 await fit(320,740);
 await page.getByRole("link",{name:"Регистрация",exact:false}).first().click();
 await page.waitForURL("**/register");
 await page.getByRole("heading",{name:"Создать аккаунт"}).waitFor();
 await capture("register-mobile");
 await page.getByLabel("Имя пользователя").fill("Автор");
 await page.getByLabel("Электронная почта").fill("used@example.test");
 await page.getByLabel("Пароль",{exact:true}).fill("my-password-1234");
 await page.getByRole("button",{name:"Зарегистрироваться"}).click();
 await page.getByRole("alert").filter({hasText:"Эта почта уже зарегистрирована"}).waitFor();
 assert.equal(await page.getByLabel("Имя пользователя").inputValue(),"Автор");
 assert.equal(await page.getByLabel("Электронная почта").inputValue(),"used@example.test");
 assert.equal(stateReads,0);
 await page.getByLabel("Электронная почта").fill(user.email);
 await page.getByRole("button",{name:"Зарегистрироваться"}).click();
 await page.waitForURL("**/studio");
 await page.getByRole("heading",{name:"Ваш первый сериал"}).waitFor();
 assert.equal(registered,true);assert.ok(stateReads>0);
 await page.getByRole("button",{name:"Создать сериал"}).click();
 await page.getByLabel("Название",{exact:true}).fill("Первая история");
 await page.getByRole("dialog").getByRole("button",{name:"Создать",exact:true}).click();
 await page.getByRole("group",{name:"Кадры серии"}).waitFor();
 const prompt=page.getByLabel("Описание кадра");
 await prompt.fill("Ночной город");
 await prompt.press("Control+Enter");
 assert.equal(runCalls,0);
 assert.equal(await page.getByRole("button",{name:"Создать",exact:true}).isDisabled(),true);
 assert.equal(await page.getByText(/Cinema Pro|Motion Fast|Тестовый лимит|Реальные видео/).count(),0);
 assert.equal(await page.getByRole("link",{name:"Реальные видео"}).count(),0);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("frameflow:account-123:shot-account")||"{}").Prompt),"Ночной город");
 await fit(1440);await capture("studio-account");
 await page.getByRole("button",{name:"Профиль",exact:true}).click();
 await page.getByRole("dialog",{name:"Профиль",exact:true}).waitFor();
 await page.getByText(user.email,{exact:true}).waitFor();
 await page.getByRole("button",{name:"Выйти",exact:true}).click();
 await page.waitForURL(base+"/");
 await page.getByRole("heading",{name:/От идеи/}).waitFor();
 assert.equal(signed,false);
 const reads=stateReads;
 await page.goto(base+"/studio");await page.waitForURL("**/login");
 await page.getByRole("heading",{name:"Войти в Frameflow"}).waitFor();
 assert.equal(stateReads,reads);
 await page.goto(base+"/admin");await page.waitForURL("**/login");
 await page.getByRole("heading",{name:"Войти в Frameflow"}).waitFor();
 assert.equal(stateReads,reads);
 await page.getByLabel("Электронная почта").fill(user.email);
 await page.getByLabel("Пароль",{exact:true}).fill("wrong-password");
 await page.getByRole("button",{name:"Войти",exact:true}).click();
 await page.getByRole("alert").filter({hasText:"Неверная почта или пароль"}).waitFor();
 assert.equal(stateReads,reads);
 await page.getByLabel("Пароль",{exact:true}).fill("my-password-1234");
 await page.getByRole("button",{name:"Войти",exact:true}).click();
 await page.waitForURL("**/studio");
 await page.getByRole("group",{name:"Кадры серии"}).waitFor();
 assert.equal(await prompt.inputValue(),"Ночной город");
 expiredState=true;await page.reload();await page.waitForURL("**/login");
 await page.getByRole("heading",{name:"Войти в Frameflow"}).waitFor();
 assert.equal(await page.getByRole("group",{name:"Кадры серии"}).count(),0);
 assert.equal(runCalls,0);
 assert.deepEqual(errors,[]);
 console.log("Auth mock OK: landing desktop/mobile, registration/error, empty-account Studio, no demo or paid calls, scoped draft, logout, login/error, protected routes, 401.");
}finally{await browser.close();}
