import { useReferences, type Scene } from "./scene";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, Download, RefreshCw, Film, LockKeyhole, AlertCircle, X } from "lucide-react";
import { Button, Input, Select, TextArea, Spinner, cx } from "../ui";
import { Brand } from "../shared/Chrome";
import { authRequest } from "../auth/api";
import styles from "./happywan.module.css";

type ProviderID = "openrouter" | "happywan";
type Provider = { id: ProviderID; name: string; enabled: boolean; configured?: boolean; reason?: string; region?: string };
type Config = { enabled: boolean; authenticated: boolean; region?: string; providers?: Provider[]; default_provider?: ProviderID };
type Model = { reference_limit?: number; id: string; name: string; provider: ProviderID; durations: number[]; resolutions: string[]; ratios: string[]; audio: boolean; frame_images: string[]; pricing_available: boolean };
type JobStatus = "sending" | "pending" | "running" | "unknown" | "download_pending" | "succeeded" | "failed" | "canceled";
type Job = { id: string; provider?: ProviderID; model?: string; status: JobStatus; task_id?: string; estimated_micro_usd: number; actual_cost_usd?: number | string; generation_id?: string; created: string; last_poll?: string; output?: unknown; usage_duration?: number; last_error?: string };
type Quote = { estimated_micro_usd: number; estimated_usd: string; region?: string; model: string };
type Media = { type: string; url: string };
type JobInput = { provider: ProviderID; model: string; prompt: string; ratio: string; resolution: string; duration: number; audio: boolean; media?: Media[] };
type Draft = { prompt: string; models: Partial<Record<ProviderID,string>>; ratio: string; resolution: string; duration: number; audio: boolean; mediaType: string };

const defaultDraft: Draft = {prompt:"",models:{},ratio:"9:16",resolution:"720P",duration:5,audio:true,mediaType:"first_frame"};
const baseDraftKey = "frameflow-real-video-draft";
const baseIDKey = "frameflow-happywan-unresolved"; // Keep compatibility with existing direct-provider jobs.
function readDraft(draftKey:string): Draft {
  try {
    const saved = JSON.parse(localStorage.getItem(draftKey) || "null");
    if (saved && typeof saved.prompt==="string")
      return {...defaultDraft,prompt:saved.prompt,
        models:saved.models && typeof saved.models==="object" ? saved.models : {},
        ratio:typeof saved.ratio==="string"?saved.ratio:defaultDraft.ratio,
        resolution:typeof saved.resolution==="string"?saved.resolution:defaultDraft.resolution,
        duration:Number.isInteger(saved.duration)?saved.duration:defaultDraft.duration,
        audio:typeof saved.audio==="boolean"?saved.audio:defaultDraft.audio,
        mediaType:typeof saved.mediaType==="string"?saved.mediaType:defaultDraft.mediaType};
  } catch {}
  return defaultDraft;
}
const names: Record<ProviderID,string> = {openrouter:"OpenRouter",happywan:"HappyWan (напрямую)"};
const materialNames: Record<string,string> = {
  first_frame:"Первый кадр",last_frame:"Последний кадр",reference_image:"Референс персонажа",
  first:"Первый кадр",last:"Последний кадр",reference:"Референс"
};
function normalizeProviders(config?: Config): Provider[] {
  return (["openrouter","happywan"] as const).map(id => {
    const real = config?.providers?.find(x=>x.id===id);
    if(real) return real;
    const legacy = !config?.providers && id==="happywan" && !!config?.enabled;
    return {id,name:names[id],enabled:legacy,configured:legacy,region:legacy?config?.region:undefined,
      reason:"Нет активной конфигурации провайдера."};
  });
}
const ready = (provider?: Provider) => !!provider?.enabled && provider.configured!==false;

const money = (micro: number) => Number.isSafeInteger(micro) && micro>=0 ? "$" + (micro / 1e6).toFixed(6).replace(/0+$/, "").replace(/\.$/, "") : "—";
const actualMoney = (value: string | number | undefined) => {
  if(value===undefined||value===null||value==="")return "";
  const number=Number(value);
  return Number.isFinite(number)&&number>=0 ? "$"+number.toFixed(8).replace(/0+$/,"").replace(/\.$/,"") : "";
};
const choose = <T,>(values: T[], value: T, fallback?: T): T | undefined =>
  values.includes(value) ? value : fallback!==undefined && values.includes(fallback) ? fallback : values[0];
const isPollable = (job: Job) => ["pending", "running", "download_pending"].includes(job.status);
const statusText: Record<JobStatus,string> = {
  sending:"Отправляется",pending:"В очереди",running:"Генерация",unknown:"Требуется сверка",download_pending:"Скачивание",succeeded:"Готово",failed:"Ошибка",canceled:"Отменено"
};
class ApiError extends Error {
  constructor(public status:number,message:string,public job?:Job,public serverRejected=false) {super(message);}
}
async function videoRequest<T>(account:boolean,path:string,body?:unknown):Promise<T> {
  const response=await fetch((account?"/api/video/":"/api/happywan/")+path,{
    credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(35000),
    ...(body!==undefined?{method:"POST",headers:{"Content-Type":"application/json",...(account?{"X-Frameflow":"account"}:{"X-Frameflow-HappyWan":"1"})},body:JSON.stringify(body)}:{})
  });
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result)throw new ApiError(response.status,result?.error||"Не удалось связаться с локальным API генерации.",result?.job,typeof result?.error==="string");
  return result as T;
}
const errorText=(err:unknown)=>err instanceof Error?err.message:"Не удалось выполнить запрос.";

export function HappyWanWorkspace({accountID,onUnauthorized,account=false,scene,onBack}:{accountID?:string;onUnauthorized?:()=>void;account?:boolean;scene?:Scene;onBack?:()=>void}) {
  const request=useCallback(<T,>(path:string,body?:unknown)=>videoRequest<T>(account,path,body),[account]);
  const fileUrl=(id:string)=>(account?"/api/video/jobs/":"/api/happywan/jobs/")+encodeURIComponent(id)+"/file";
  const draftKey=account?"frameflow-account-video-draft:"+accountID:baseDraftKey+(accountID?":"+accountID:"");
  const idKey=account?"frameflow-account-video-unresolved:"+accountID:baseIDKey+(accountID?":"+accountID:"");
  const [config,setConfig]=useState<Config>();
  const [providerID,setProviderID]=useState<ProviderID>("openrouter");
  const explicitProvider=useRef(false);
  const [draft,setDraft]=useState<Draft>(()=>({...readDraft(draftKey), ...(scene && {prompt:scene.prompt,ratio:scene.ratio,...scene.settings})}));
  const refs=useReferences(scene);
  const [mediaUrl,setMediaUrl]=useState("");
  const [catalog,setCatalog]=useState<{provider:ProviderID;models:Model[]}>();
  const [catalogError,setCatalogError]=useState("");
  const [catalogLoading,setCatalogLoading]=useState(false);
  const catalogSequence=useRef(0);
  const [error,setError]=useState("");
  const [password,setPassword]=useState("");
  const [quote,setQuote]=useState<{value:Quote;signature:string}>();
  const [confirmed,setConfirmed]=useState(false);
  const [jobs,setJobs]=useState<Job[]>([]);
  const [selected,setSelected]=useState("");
  const [busy,setBusy]=useState("");
  const [unresolved,setUnresolved]=useState(()=>localStorage.getItem(idKey)||"");
  const lock=useRef(false), polling=useRef(false), generation=useRef(0);
  const providers=normalizeProviders(config).filter(p=>!account||p.id==="openrouter");
  const provider=providers.find(x=>x.id===providerID)!;
  const auth=!!config&&(account||!!config.authenticated);
  const available=(catalog?.provider===providerID?catalog.models:[]).filter(model=>
    (!scene || (model.reference_limit||0)>=scene.photos.length) && model.provider===providerID && model.pricing_available && model.durations?.length && model.resolutions?.length && model.ratios?.length);
  const model=available.find(x=>x.id===draft.models[providerID])||available[0];
  const duration=model?choose(model.durations,draft.duration,5):undefined;
  const resolution=model?choose(model.resolutions,model.resolutions.find(x=>x.toLowerCase()===draft.resolution.toLowerCase())||draft.resolution):undefined;
  const ratio=model?choose(model.ratios,draft.ratio,"9:16"):undefined;
  const mediaType=model?choose(model.frame_images||[],draft.mediaType):undefined;
  const audio=!!model?.audio&&draft.audio;
  let mediaValid=true;
  if(mediaUrl.trim()) {
    try {const url=new URL(mediaUrl.trim());mediaValid=!!mediaType&&url.protocol==="https:"&&!url.username&&!url.password;}
    catch {mediaValid=false;}
  }
  const prompt=draft.prompt+(scene?.suffix||"");
  const excess=Array.from(prompt).length-4000;
  const form: JobInput | undefined = model&&duration!==undefined&&resolution&&ratio&&mediaValid&&excess<=0&&(!scene||refs.media?.length)
    ? {provider:providerID,model:model.id,prompt,ratio,resolution,duration,audio,
        ...(scene?{media:refs.media}:mediaUrl.trim()&&mediaType?{media:[{type:mediaType,url:mediaUrl.trim()}]}:{})}
    : undefined;
  const signature=JSON.stringify(scene&&form?{...form,media:scene.photos.length}:form), signatureRef=useRef(signature);
  signatureRef.current=signature;
  const validQuote=quote&&quote.signature===signature&&Number.isSafeInteger(quote.value.estimated_micro_usd)?quote.value:undefined;
  const current=jobs.find(j=>j.id===selected)||jobs[0];
  const activeJob=jobs.some(job=>!["succeeded","failed","canceled"].includes(job.status));

  const invalidateQuote=()=>{setQuote(undefined);setConfirmed(false);};
  const update=(patch:Partial<Draft>)=>{setDraft(previous=>({...previous,...patch}));invalidateQuote();};
  useEffect(()=>{if(scene)return;try{localStorage.setItem(draftKey,JSON.stringify(draft));}catch{}},[draft,draftKey,scene]);
  useEffect(()=>{
    const sync=(event:StorageEvent)=>{if(event.key===idKey)setUnresolved(event.newValue||"");};
    window.addEventListener("storage",sync);return()=>window.removeEventListener("storage",sync);
  },[idKey]);
  const setFailure=useCallback((err:unknown)=>{
    setError(errorText(err));
    if(err instanceof ApiError&&err.status===401){
      generation.current++;catalogSequence.current++;
      setConfig(c=>account?undefined:c?{...c,authenticated:false}:c);setJobs([]);setCatalog(undefined);setQuote(undefined);setConfirmed(false);
      void authRequest("session").then(s=>{if(!s.authenticated)onUnauthorized?.();}).catch(()=>{});
    }
  },[onUnauthorized,account]);
  const fetchConfig=useCallback(async()=>{
    try {
      setError("");
      const result=await request<Config>("config");
      setConfig(result);
      if(!account&&!explicitProvider.current)setProviderID(result.default_provider==="happywan"&&result.providers?.some(p=>p.id==="happywan")?"happywan":"openrouter");
    } catch(err){setFailure(err);}
  },[setFailure,request,account]);
  useEffect(()=>{void fetchConfig();},[fetchConfig]);
  const loadCatalog=useCallback(async()=>{
    const sequence=++catalogSequence.current;
    setCatalog(undefined);setCatalogError("");setCatalogLoading(true);setQuote(undefined);setConfirmed(false);
    try {
      const result=await request<{models:Model[]}>("models?provider="+encodeURIComponent(providerID));
      if(sequence!==catalogSequence.current)return;
      setCatalog({provider:providerID,models:Array.isArray(result.models)?result.models:[]});
    } catch(err) {
      if(sequence!==catalogSequence.current)return;
      setCatalogError(errorText(err));if(err instanceof ApiError&&err.status===401)setFailure(err);
    } finally {if(sequence===catalogSequence.current)setCatalogLoading(false);}
  },[providerID,setFailure,request]);
  const providerReady=ready(provider);
  useEffect(()=>{
    if(auth&&providerReady)void loadCatalog();
    else {catalogSequence.current++;setCatalog(undefined);setCatalogLoading(false);setCatalogError("");}
  },[auth,providerReady,loadCatalog]);
  const switchProvider=(id:ProviderID)=>{
    if(id===providerID||busy)return;
    explicitProvider.current=true;catalogSequence.current++;
    setProviderID(id);setCatalog(undefined);setCatalogError("");invalidateQuote();
  };
  const addJob=useCallback((job:Job)=>setJobs(previous=>{
    const found=previous.some(j=>j.id===job.id);
    return found?previous.map(j=>j.id===job.id?job:j):[job,...previous];
  }),[]);
  const clearUnresolved=useCallback((id:string)=>{
    if(localStorage.getItem(idKey)===id){localStorage.removeItem(idKey);setUnresolved("");}
  },[idKey]);
  const loadJobs=useCallback(async()=>{
    const epoch=generation.current;
    try {
      const result=await request<{jobs:Job[]}>("jobs");
      if(epoch!==generation.current)return;
      const list=result.jobs||[];setJobs(list);
      const id=localStorage.getItem(idKey);if(id&&list.some(j=>j.id===id))clearUnresolved(id);
    }catch(err){if(epoch===generation.current)setFailure(err);}
  },[clearUnresolved,setFailure,idKey,request]);
  useEffect(()=>{if(auth)void loadJobs();},[auth,loadJobs]);
  useEffect(()=>{
    if(!auth||!activeJob)return;
    const timer=setInterval(async()=>{
      if(polling.current||lock.current)return;
      polling.current=true;try{await loadJobs();}finally{polling.current=false;}
    },15000);
    return()=>clearInterval(timer);
  },[auth,activeJob,loadJobs]);
  const action=async(label:string,fn:()=>Promise<void>)=>{
    if(lock.current)return;
    lock.current=true;setBusy(label);setError("");
    try{await fn();}catch(err){setFailure(err);}finally{lock.current=false;setBusy("");}
  };
  const login=()=>action("Вход",async()=>{
    const result=await request<Config>("login",{password});
    setConfig(result);setPassword("");setJobs([]);invalidateQuote();
  });
  const logout=()=>action("Выход",async()=>{
    generation.current++;catalogSequence.current++;
    const result=await request<Config>("logout",{});
    setConfig(result);setJobs([]);setSelected("");invalidateQuote();setPassword("");
  });
  const getQuote=()=>action("Расчёт",async()=>{
    if(!form||!providerReady)return;
    const value=await request<Quote>("quote",form);
    if(signatureRef.current===signature&&Number.isSafeInteger(value.estimated_micro_usd)&&value.estimated_micro_usd>=0){
      setQuote({value,signature});setConfirmed(false);
    }
  });
  const submit=()=>action("Отправка",async()=>{
    if(!form||!validQuote||!confirmed||activeJob||!providerReady||localStorage.getItem(idKey))return;
    const id=crypto.randomUUID();
    // Persist the UUID before any paid POST; an uncertain result is reconciled, never resubmitted.
    localStorage.setItem(idKey,id);setUnresolved(id);invalidateQuote();
    try {
      const job=await request<Job>("jobs",{id,confirmed_micro_usd:validQuote.estimated_micro_usd,...form});
      addJob(job);setSelected(job.id);clearUnresolved(id);
    }catch(err){
      if(err instanceof ApiError&&err.job){addJob(err.job);setSelected(err.job.id);clearUnresolved(id);}
      else if(err instanceof ApiError&&err.serverRejected&&[400,401,403,409,503].includes(err.status)){
        // The local handler returns these explicit rejections without a Job before submission.
        clearUnresolved(id);if(err.status===409)void loadJobs();
      }
      throw err;
    }
  });
  const recover=()=>action("Сверка",async()=>{
    if(!unresolved)return;
    try {
      const job=await request<Job>("jobs/"+encodeURIComponent(unresolved));
      addJob(job);setSelected(job.id);clearUnresolved(unresolved);
    }catch(err){
      if(err instanceof ApiError&&err.status===404)throw new Error("Задача пока не найдена. Повторный запуск заблокирован до ручной сверки.");
      throw err;
    }
  });
  const poll=(job:Job)=>action("Проверка",async()=>{
    try{addJob(await request<Job>("jobs/"+encodeURIComponent(job.id)+"/poll",{}));addJob(await request<Job>("jobs/"+encodeURIComponent(job.id)));}
    catch(err){if(err instanceof ApiError&&err.job)addJob(err.job);throw err;}
  });
  const status=providerReady?(auth?(account?"Подключено":"Владелец"):"Требуется вход"):provider.configured===false?"Не настроен":"Отключён";
  return (
    <div className={styles.workspace}>
      <header className={styles.header}>
        <Brand/><span className={styles.divider}/>
        {onBack?<Button disabled={!!busy} onClick={onBack} aria-label="Вернуться в студию"><ArrowLeft size={16}/> Студия</Button>:<a href="/studio" className={styles.back}><ArrowLeft size={16}/> Студия</a>}
        <span className={styles.mode}>{config?status:"Проверка API"}</span>
        {auth&&!account&&<Button variant="secondary" disabled={!!busy} onClick={logout}>Выйти</Button>}
      </header>
      <main className={styles.main}>
        <div className={styles.title}>
          <div><h1>Генерация видео</h1><p>{account?"Результаты сохраняются в вашей истории видео, отдельно от кадров сериала.":"Подключение провайдера и стоимость запросов"}</p></div>
          {!account&&<div className={styles.providers} role="group" aria-label="Провайдер видео">
            {providers.map(p=><Button key={p.id} aria-pressed={p.id===providerID} disabled={!!busy} onClick={()=>switchProvider(p.id)}>{names[p.id]}</Button>)}
          </div>}
        </div>
        {error&&<div role="alert" className={styles.error}><AlertCircle size={16}/>{error}</div>}
        {!config?<div className={styles.gate}>{error?<Button variant="secondary" onClick={fetchConfig}>Повторить подключение</Button>:<Spinner/>}</div>:
          !providerReady?<section className={styles.gate}><LockKeyhole size={27}/><h2>{provider.configured===false?`${names[providerID]} не настроен`:"Генерация отключена"}</h2><p>{account?"Подключите OpenRouter в настройках профиля.":provider.reason||"Настройте провайдера и лимит расходов в окружении сервера. Платные вызовы выключены."}</p><p>Редактор доступен независимо от подключения генерации.</p>{account&&(onBack?<Button disabled={!!busy} onClick={onBack}>Вернуться в студию</Button>:<a href="/studio">Вернуться в Студию</a>)}<Button variant="secondary" onClick={fetchConfig}><RefreshCw size={16}/> Проверить настройки</Button></section>:
          !auth?<form className={styles.gate} onSubmit={event=>{event.preventDefault();void login();}}>
            <LockKeyhole size={27}/><h2>Вход владельца</h2><p>Отдельный локальный пароль. Ключ провайдера хранится только на сервере.</p>
            <Input aria-label="Пароль владельца" type="password" autoComplete="current-password" value={password} onChange={event=>setPassword(event.target.value)} required/>
            <Button type="submit" variant="primary" disabled={!password||!!busy}>Войти</Button>
          </form>:null}
        {auth&&<div className={styles.columns}>
          {providerReady&&<section className={styles.form}>
            <div className={styles.sectionHead}><h2>{names[providerID]}</h2><Button aria-label="Обновить модели" title="Обновить каталог" disabled={catalogLoading||!!busy} onClick={loadCatalog}><RefreshCw size={16}/></Button></div>
            {catalogLoading?<p className={styles.muted} role="status">Загружаем доступные модели…</p>:catalogError?<div role="alert" className={styles.warning}>{catalogError}<Button variant="secondary" onClick={loadCatalog}>Повторить</Button></div>:!model?<p className={styles.warning}>{scene?"Нет модели с подтверждённой ценой для всех фото. Уменьшите число фото в студии или выберите поддерживаемую модель.":"Нет доступных моделей с подтверждённой стоимостью. Платная генерация заблокирована."}</p>:null}
            <label>Модель<Select aria-label="Модель видео" value={model?.id||""} disabled={!model||catalogLoading||!!busy} onChange={event=>update({models:{...draft.models,[providerID]:event.target.value}})}>
              {!model&&<option value="">Не выбрана</option>}
              {available.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
            </Select></label>
            <label>Описание сцены<TextArea aria-label="Описание сцены" rows={6} maxLength={4000} value={draft.prompt} onChange={event=>update({prompt:event.target.value})} placeholder="Опишите движение персонажей, камеру, свет и звук…"/></label>
            {excess>0&&<p role="alert" className={styles.warning}>С учётом подписей к фото сократите описание на {excess} симв.</p>}
            {scene&&<>
              <h3>Референсы · {scene.photos.length}</h3>
              {refs.error?<div role="alert" className={styles.warning}>{refs.error} <Button onClick={refs.retry}>Повторить</Button></div>:
                !refs.media?<p role="status">Готовим фотографии…</p>:
                <ol className={styles.photos}>{refs.media.map(({url},i)=>
                  <li key={i}><img alt={scene.photos[i].label} src={url}/><span>{i+1}. {scene.photos[i].label}</span></li>)}</ol>}
              {!!scene.textOnly.length&&<p className={styles.muted}>Только текст — {scene.textOnly.join(", ")}</p>}
              <p className={styles.muted}>При расчёте фото получит локальный сервер. После подтверждения отправим их вместе с подписями и описанием в {names[providerID]}.</p>
            </>}
            {model&&<>
              <div className={styles.fields}>
                <label>Формат<Select aria-label="Формат видео" value={ratio||""} onChange={event=>update({ratio:event.target.value})}>{model.ratios.map(x=><option key={x}>{x}</option>)}</Select></label>
                <label>Разрешение<Select aria-label="Разрешение видео" value={resolution||""} onChange={event=>update({resolution:event.target.value})}>{model.resolutions.map(x=><option key={x} value={x}>{x.toUpperCase()}</option>)}</Select></label>
                <label>Длительность<Select aria-label="Длительность видео" value={duration||""} onChange={event=>update({duration:Number(event.target.value)})}>{model.durations.map(x=><option key={x} value={x}>{x} с</option>)}</Select></label>
              </div>
              {model.audio&&<label className={styles.checkbox}><input type="checkbox" checked={audio} onChange={event=>update({audio:event.target.checked})}/> Звук</label>}
              {!scene&&!!model.frame_images?.length&&<div className={styles.reference}>
                <label>Материал (необязательно)<Select aria-label="Тип материала" value={mediaType||""} onChange={event=>update({mediaType:event.target.value})}>{model.frame_images.map(x=><option key={x} value={x}>{materialNames[x]||x}</option>)}</Select></label>
                <Input aria-label="HTTPS-ссылка на изображение" placeholder="https://... (передаётся провайдеру)" value={mediaUrl} onChange={event=>{setMediaUrl(event.target.value);invalidateQuote();}}/>
              </div>}
              {mediaUrl.trim()&&!mediaValid&&<div className={styles.warning}>Референс требует поддерживаемый тип и HTTPS-ссылку. <Button variant="secondary" onClick={()=>{setMediaUrl("");invalidateQuote();}}><X size={15}/> Убрать ссылку</Button></div>}
            </>}
            <div className={styles.quote}>
              <div><span>Оценка стоимости · USD</span><strong>{validQuote?money(validQuote.estimated_micro_usd):"—"}</strong></div>
              <Button variant="secondary" disabled={!!busy||catalogLoading||!form||!draft.prompt.trim()} onClick={getQuote}>{busy==="Расчёт"?"Расчёт…":"Рассчитать"}</Button>
            </div>
            {validQuote&&<label className={styles.checkbox}><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)}/> Подтверждаю платный запрос на {money(validQuote.estimated_micro_usd)}{scene&&` и передачу фото (${scene.photos.length}) в ${names[providerID]}`}</label>}
            {unresolved?<div className={styles.warning}><p>Предыдущий запрос не подтверждён: {unresolved}. Не запускайте его заново.</p><Button variant="secondary" disabled={!!busy} onClick={recover}>Сверить запрос</Button></div>:
              <Button variant="primary" disabled={!!busy||!form||!validQuote||!confirmed||activeJob||catalogLoading} onClick={submit}><ArrowUpRight size={16}/>{busy==="Отправка"?"Отправка…":"Создать видео"}</Button>}
            {activeJob&&<p className={styles.muted}>Сначала завершите или сверьте текущую задачу.</p>}
            <p className={styles.muted}>Расчёт предварительный. Автоматической повторной отправки нет.</p>
          </section>}
          <section className={styles.results}>
            <div className={styles.sectionHead}><h2>Результат</h2>{current&&<small>{statusText[current.status]||current.status}</small>}</div>
            <div className={styles.preview}>{current?.status==="succeeded"?<video key={current.id} controls playsInline src={fileUrl(current.id)}/>:<div className={styles.placeholder}>{current&&isPollable(current)?<Spinner/>:<Film size={34}/>}<b>{current?(statusText[current.status]||current.status):"Здесь появится видео"}</b><span>{current?.status==="unknown"?"Не повторяйте создание. Требуется сверка.":"Готовые файлы сохраняются локально."}</span></div>}</div>
            {current?.last_error&&<p className={styles.warning}>{current.last_error}</p>}
            {current?.status==="succeeded"&&<a href={fileUrl(current.id)+"?download=1"} className={styles.download}><Download size={16}/> Скачать MP4</a>}
            {current&&(isPollable(current)||(current.status==="unknown"&&current.task_id))&&<Button variant="secondary" disabled={!!busy} onClick={()=>poll(current)}><RefreshCw size={16}/> Проверить статус</Button>}
            {!providerReady&&unresolved&&<Button variant="secondary" disabled={!!busy} onClick={recover}>Сверить запрос</Button>}
            <div className={styles.sectionHead}><h2>История запросов</h2><Button aria-label="Обновить историю" onClick={loadJobs}><RefreshCw size={16}/></Button></div>
            {!jobs.length&&<p className={styles.muted}>Пока нет видео.</p>}
            {jobs.map(j=><Button className={cx(styles.job,current?.id===j.id&&styles.selected)} key={j.id} onClick={()=>setSelected(j.id)} aria-pressed={current?.id===j.id}>
              <Film size={18}/><span><b>{statusText[j.status]||j.status}</b><small>{names[j.provider||"happywan"]} · {j.model||"HappyWan"}</small><small>{j.id.slice(0,8)} · {j.created?new Date(j.created).toLocaleString("ru-RU"):""}</small></span><strong>{actualMoney(j.actual_cost_usd)||money(j.estimated_micro_usd)}<small>{actualMoney(j.actual_cost_usd)?"Факт":"Оценка"}</small></strong>
            </Button>)}
          </section>
        </div>}
      </main>
    </div>
  );
}
