import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Download, RefreshCw, ShieldCheck, Film, Sparkles, LockKeyhole, AlertCircle } from "lucide-react";
import { Button, Input, Select, TextArea, Spinner, cx } from "../ui";
import { Brand } from "../shared/Chrome";
import styles from "./happywan.module.css";

type Config = { enabled: boolean; authenticated: boolean; region: string };
type JobStatus = "sending" | "pending" | "running" | "unknown" | "download_pending" | "succeeded" | "failed" | "canceled";
type Job = { id: string; status: JobStatus; task_id?: string; estimated_micro_usd: number; created: string; last_poll?: string; output?: unknown; usage_duration?: number; last_error?: string };
type Quote = { estimated_micro_usd: number; estimated_usd: string; region: string; model: string };
type Media = { type: "first_frame" | "reference_image"; url: string };
type JobInput = { prompt: string; ratio: string; resolution: string; duration: number; audio: boolean; media?: Media[] };

class ApiError extends Error {
  constructor(public status: number, message: string, public job?: Job, public serverRejected = false) { super(message); }
}
async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch("/api/happywan/" + path, {
    credentials: "same-origin", cache: "no-store",
    signal: AbortSignal.timeout(35000),
    ...(body !== undefined ? { method: "POST", headers: { "Content-Type": "application/json", "X-Frameflow-HappyWan": "1" }, body: JSON.stringify(body) } : {})
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new ApiError(response.status, result?.error || "Не удалось связаться с локальным API HappyWan.", result?.job, typeof result?.error === "string");
  }
  return result as T;
}
const isPollable = (job: Job) => ["pending", "running", "download_pending"].includes(job.status);
const statusText: Record<JobStatus,string> = {
  sending: "Отправляется", pending: "В очереди", running: "Генерация", unknown: "Требуется сверка", download_pending: "Скачивание", succeeded: "Готово", failed: "Ошибка", canceled: "Отменено"
};
const money = (micro: number) => "$" + (micro / 1e6).toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
const idKey = "frameflow-happywan-unresolved";
const fileUrl = (id: string) => "/api/happywan/jobs/" + encodeURIComponent(id) + "/file";
const errorText = (err: unknown) => err instanceof Error ? err.message : "Не удалось выполнить запрос.";

export function HappyWanWorkspace() {
  const [config, setConfig] = useState<Config>();
  const [error,setError] = useState("");
  const [password,setPassword] = useState("");
  const [input,setInput] = useState<JobInput>({ prompt:"", ratio:"9:16", resolution:"720P", duration:5, audio:true });
  const [mediaUrl, setMediaUrl] = useState("");
  const [mediaType,setMediaType] = useState<Media["type"]>("first_frame");
  const [quote,setQuote] = useState<{value: Quote; signature: string}>();
  const [confirmed,setConfirmed] = useState(false);
  const [jobs,setJobs] = useState<Job[]>([]);
  const [selected,setSelected] = useState("");
  const [busy,setBusy] = useState("");
  const [unresolved,setUnresolved] = useState(() => localStorage.getItem(idKey) || "");
  const lock = useRef(false);
  const polling = useRef(false);
  const generation = useRef(0);
  const form: JobInput = { ...input, ...(mediaUrl.trim() ? { media: [{ type:mediaType, url:mediaUrl.trim() }] } : {}) };
  const signature = JSON.stringify(form);
  const signatureRef = useRef(signature);
  signatureRef.current = signature;
  const validQuote = quote?.signature === signature ? quote.value : undefined;
  const current = jobs.find(j => j.id === selected) || jobs[0];
  const auth = config?.enabled && config.authenticated;
  const activeJob = jobs.some(job => !["succeeded","failed","canceled"].includes(job.status));

  const setFailure = useCallback((err: unknown) => {
    setError(errorText(err));
    if (err instanceof ApiError && err.status === 401) {
      generation.current++;
      setConfig(c => c ? {...c,authenticated:false} : c);
      setJobs([]);
      setQuote(undefined);
      setConfirmed(false);
    }
  }, []);
  const fetchConfig = useCallback(async () => {
    try { setError(""); setConfig(await request<Config>("config")); }
    catch (err) { setFailure(err); }
  }, [setFailure]);
  useEffect(() => { void fetchConfig(); }, [fetchConfig]);

  const addJob = useCallback((job: Job) => setJobs(previous => {
    const found = previous.some(j => j.id === job.id);
    return found ? previous.map(j => j.id === job.id ? job : j) : [job,...previous];
  }), []);
  const clearUnresolved = useCallback((id: string) => {
    if (localStorage.getItem(idKey) === id) { localStorage.removeItem(idKey); setUnresolved(""); }
  }, []);
  const loadJobs = useCallback(async () => {
    const epoch = generation.current;
    try {
      const result = await request<{jobs:Job[]}>("jobs");
      if (epoch !== generation.current) return;
      setJobs(result.jobs || []);
      const id = localStorage.getItem(idKey);
      if (id && result.jobs.some(j => j.id === id)) clearUnresolved(id);
    } catch (err) { if (epoch === generation.current) setFailure(err); }
  }, [clearUnresolved,setFailure]);
  useEffect(() => { if (auth) void loadJobs(); }, [auth,loadJobs]);
  // The local worker advances tasks even if the browser closes. Poll read-only history.
  useEffect(() => {
    if (!auth || !activeJob) return;
    const timer = setInterval(async () => {
      if (polling.current || lock.current) return;
      polling.current = true;
      try { await loadJobs(); } finally { polling.current = false; }
    },15000);
    return () => clearInterval(timer);
  },[auth,activeJob,loadJobs]);

  const update = (patch: Partial<JobInput>) => { setInput(x => ({...x,...patch})); setQuote(undefined); setConfirmed(false); };
  const invalidateQuote = () => { setQuote(undefined); setConfirmed(false); };
  const action = async (label: string, fn: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true; setBusy(label); setError("");
    try { await fn(); } catch(err) { setFailure(err); }
    finally { lock.current = false; setBusy(""); }
  };
  const login = () => action("Вход",async () => {
    const c = await request<Config>("login",{password});
    setConfig(c); setPassword(""); setJobs([]); setQuote(undefined);
  });
  const logout = () => action("Выход",async () => {
    generation.current++;
    const c = await request<Config>("logout",{});
    setConfig(c); setJobs([]); setSelected(""); setQuote(undefined); setConfirmed(false);
  });
  const getQuote = () => action("Расчёт",async () => {
    const value = await request<Quote>("quote",form);
    if(signatureRef.current === signature) {setQuote({value,signature}); setConfirmed(false);}
  });
  const submit = () => action("Отправка",async () => {
    if (!validQuote || !confirmed || activeJob || localStorage.getItem(idKey)) return;
    const id = crypto.randomUUID();
    // Store only the UUID before sending. Never automatically retry a paid POST.
    localStorage.setItem(idKey,id); setUnresolved(id); setQuote(undefined); setConfirmed(false);
    try {
      const job = await request<Job>("jobs",{id,confirmed_micro_usd:validQuote.estimated_micro_usd,...form});
      addJob(job); setSelected(job.id); clearUnresolved(id);
    } catch(err) {
      if (err instanceof ApiError && err.job) {addJob(err.job);setSelected(err.job.id);clearUnresolved(id);}
      else if (err instanceof ApiError && err.serverRejected && [400,401,403,409,503].includes(err.status)) {
        // These explicit handler responses without a Job mean no provider request was started.
        clearUnresolved(id);
        if(err.status === 409) void loadJobs();
      }
      // An uncertain POST is resolved through GET or server reconciliation, not resubmission.
      throw err;
    }
  });
  const recover = () => action("Сверка", async () => {
    if (!unresolved) return;
    try {
      const job = await request<Job>("jobs/"+encodeURIComponent(unresolved));
      addJob(job); setSelected(job.id); clearUnresolved(unresolved);
    } catch(err) {
      if (err instanceof ApiError && err.status === 404) throw new Error("Задача пока не найдена. Повторный запуск заблокирован до ручной сверки.");
      throw err;
    }
  });
  const poll = (job: Job) => action("Проверка",async () => {
    try {addJob(await request<Job>("jobs/"+encodeURIComponent(job.id)+"/poll",{}));
      addJob(await request<Job>("jobs/"+encodeURIComponent(job.id)));}
    catch(err) {if (err instanceof ApiError && err.job) addJob(err.job);throw err;}
  });
  return (
    <div className={styles.workspace}>
      <header className={styles.header}>
        <Brand />
        <span className={styles.divider}/>
        <a href="/" className={styles.back}><ArrowLeft size={16}/>В редактор</a>
        <span className={styles.mode}><span/> {auth ? "Владелец" : config?.enabled ? "Требуется вход" : config ? "API отключён" : "Проверка API"}</span>
        {auth && <Button variant="secondary" disabled={!!busy} onClick={logout}>Выйти</Button>}
      </header>
      <main className={styles.main}>
        <div className={styles.title}>
          <div><h1>Панель администратора</h1><h2>HappyWan</h2><span>Alibaba Cloud · Генерация видео</span></div>
          <ShieldCheck size={30}/>
        </div>
        {auth && <div className={styles.summary}>
          <div>Регион <b>{config.region}</b></div>
          <div>В работе <b>{jobs.filter(j => !["succeeded","failed","canceled"].includes(j.status)).length}</b></div>
          <div>Готово <b>{jobs.filter(j => j.status==="succeeded").length}</b></div>
        </div>}
        {error && <div role="alert" className={styles.error}><AlertCircle size={16}/> {error}</div>}
        {!config ? <div className={styles.gate}>{error ? <Button variant="secondary" onClick={fetchConfig}>Повторить подключение</Button> : <Spinner/>}</div> :
          !config.enabled ? <section className={styles.gate}><LockKeyhole size={32}/><h2>Реальная генерация отключена</h2><p>Настройте локальный API и лимит расходов по документации проекта. Демо-студия работает отдельно. Никаких запросов к Alibaba не отправляется.</p><Button variant="secondary" onClick={fetchConfig}><RefreshCw size={16}/> Проверить настройки</Button></section> :
          !auth ? <form className={styles.gate} onSubmit={e=>{e.preventDefault();void login();}}>
            <LockKeyhole size={32}/><h2>Вход владельца</h2><p>Отдельный локальный пароль доступа к платным операциям. Не вводите API-ключ Alibaba.</p>
            <Input aria-label="Пароль владельца" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/>
            <Button type="submit" variant="primary" disabled={!password || !!busy}>Войти</Button>
          </form> : <div className={styles.columns}>
          <section className={styles.form}>
            <div className={styles.sectionHead}><h2>Параметры запроса</h2><small>{config.region}</small></div>
            <p className={styles.muted}>Модель HappyWan · Платный запрос</p>
            <label>Описание сцены<TextArea aria-label="Описание сцены HappyWan" rows={6} maxLength={4000} value={input.prompt} onChange={e=>update({prompt:e.target.value})} placeholder="Опишите движение персонажей, камеру, свет и звук..."/></label>
            <div className={styles.fields}>
              <label>Формат<Select aria-label="Формат HappyWan" value={input.ratio} onChange={e=>update({ratio:e.target.value})}>{["9:16","16:9","1:1","4:3","3:4","21:9"].map(x=><option key={x}>{x}</option>)}</Select></label>
              <label>Разрешение<Select aria-label="Разрешение HappyWan" value={input.resolution} onChange={e=>update({resolution:e.target.value})}>{["480P","720P","1080P"].map(x=><option key={x}>{x}</option>)}</Select></label>
              <label>Длительность, с<Input aria-label="Длительность HappyWan" type="number" min={2} max={45} value={input.duration || ""} onChange={e=>update({duration:Number(e.target.value)})}/></label>
            </div>
            <label className={styles.checkbox}><input type="checkbox" checked={input.audio} onChange={e=>update({audio:e.target.checked})}/> Звук</label>
            <div className={styles.reference}>
              <label>Материал (необязательно)<Select aria-label="Тип материала" value={mediaType} onChange={e=>{setMediaType(e.target.value as Media["type"]);invalidateQuote();}}><option value="first_frame">Первый кадр</option><option value="reference_image">Референс персонажа</option></Select></label>
              <Input aria-label="HTTPS-ссылка на изображение" placeholder="https://... (ссылка передаётся провайдеру)" value={mediaUrl} onChange={e=>{setMediaUrl(e.target.value);invalidateQuote();}}/>
            </div>
            <div className={styles.quote}>
              <div><span>Стоимость по расчёту API</span><strong>{validQuote ? money(validQuote.estimated_micro_usd) : "—"}</strong></div>
              <Button variant="secondary" disabled={!!busy || !input.prompt.trim() || !Number.isInteger(input.duration) || input.duration<2 || input.duration>45} onClick={getQuote}>{busy==="Расчёт"?"Расчёт…":"Рассчитать"}</Button>
            </div>
            {validQuote && <label className={styles.checkbox}><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Подтверждаю платный запрос на {money(validQuote.estimated_micro_usd)}</label>}
            {unresolved ? <div className={styles.warning}><p>Предыдущий запрос не подтверждён: {unresolved}. Не запускайте его заново.</p><Button variant="secondary" disabled={!!busy} onClick={recover}>Сверить запрос</Button></div> :
              <Button variant="primary" disabled={!!busy || !validQuote || !confirmed || activeJob} onClick={submit}><Sparkles size={16}/> {busy==="Отправка" ? "Отправка…" : "Создать видео"}</Button>}
            {activeJob && <p className={styles.muted}>Сначала завершите или сверьте текущую задачу.</p>}
            <p className={styles.muted}>Расчёт предварительный. Реальная стоимость зависит от результата; автоматической повторной отправки нет.</p>
          </section>
          <section className={styles.results}>
            <div className={styles.sectionHead}><h2>Результат</h2>{current && <small>{statusText[current.status]}</small>}</div>
            <div className={styles.preview}>
              {current?.status === "succeeded" ? <video key={current.id} controls playsInline src={fileUrl(current.id)}/> :
                <div className={styles.placeholder}>{current && isPollable(current) ? <Spinner/> : <Film size={40}/>}<b>{current ? statusText[current.status] : "Здесь появится видео"}</b><span>{current?.status === "unknown" ? "Не повторяйте создание. Требуется сверка." : "Результаты сохраняются локально."}</span></div>}
            </div>
            {current?.last_error && <p className={styles.warning}>{current.last_error}</p>}
            {current?.status==="succeeded" && <a className={styles.download} href={fileUrl(current.id)+"?download=1"}><Download size={16}/> Скачать MP4</a>}
            {current && (isPollable(current) || (current.status==="unknown" && current.task_id)) && <Button variant="secondary" disabled={!!busy} onClick={()=>poll(current)}><RefreshCw size={16}/> Проверить статус</Button>}
            <div className={styles.sectionHead}><h2>История запросов</h2><Button aria-label="Обновить историю HappyWan" onClick={loadJobs}><RefreshCw size={16}/></Button></div>
            {!jobs.length && <p className={styles.muted}>Пока нет реальных задач HappyWan.</p>}
            {jobs.map(j=><Button className={cx(styles.job,current?.id===j.id && styles.selected)} key={j.id} onClick={()=>setSelected(j.id)} aria-pressed={current?.id===j.id}>
              <Film size={18}/><span><b>{statusText[j.status]}</b><small>{j.id.slice(0,8)} · {j.created ? new Date(j.created).toLocaleString("ru-RU") : ""}</small></span><strong>{money(j.estimated_micro_usd)}</strong>
            </Button>)}
          </section>
        </div>}
      </main>
    </div>
  );
}
