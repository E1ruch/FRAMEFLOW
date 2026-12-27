import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, CheckCircle2 } from "lucide-react";
import { APIError } from "../auth/api";
import { accountRequest, balanceKey, catalogKey, connectionKey, type Connection, useVideoConnection } from "../video/api";
import { Button, Input } from "../ui";
import styles from "./settings.module.css";

export function OpenRouterSettings({id,unauthorized}:{id:string;unauthorized:()=>void}){
  const cache=useQueryClient();
  const {connection,catalog}=useVideoConnection(id,true);
  const [key,setKey]=useState("");
  const [editing,setEditing]=useState(false);
  const [removing,setRemoving]=useState(false);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const lock=useRef(false);
  const connected=connection.data?.configured===true;
  const available=connection.data?.available===true;
  const change=async(method:"POST"|"DELETE")=>{
    if(lock.current)return;
    lock.current=true;setPending(true);setError("");
    try{
      const data=await accountRequest<Connection>("account/openrouter",method,method==="POST"?{api_key:key.trim()}:{});
      await cache.cancelQueries({queryKey:catalogKey(id)});
      cache.setQueryData(catalogKey(id),[]);
      cache.removeQueries({queryKey:balanceKey(id)});
      cache.setQueryData(connectionKey(id),data);
      if(data.configured&&data.available&&data.key)void cache.invalidateQueries({queryKey:catalogKey(id)});
      setKey("");setEditing(false);setRemoving(false);
    }catch(err){
      // Never render text echoed from a credential validation request.
      setError(err instanceof APIError&&err.status===409?"Сначала завершите или сверьте активную задачу.":
        err instanceof APIError&&err.status===400?"Ключ не принят. Проверьте его и повторите.":
        err instanceof APIError&&err.status===503?"Подключение пока недоступно. Повторите позже.":
        "Не удалось изменить подключение. Проверьте ключ и повторите.");
      if(err instanceof APIError&&err.status===401){
        // A provider key may itself be invalid; don't mistake that for sign-out.
        void fetch("/api/auth/session",{cache:"no-store",credentials:"same-origin"}).then(r=>r.json()).then(s=>{if(!s.authenticated)unauthorized();}).catch(()=>{});
      }
    }finally{setPending(false);lock.current=false;}
  };
  return <section className={styles.settings}>
    <div className={styles.heading}><h3>OpenRouter</h3><span role="status" className={styles.status}>{connection.isPending?"Проверяем…":connected?(connection.data?.key?<><CheckCircle2 size={15}/> Подключено</>:"Требуется проверка"):"Не подключено"}</span></div>
    <p>{connected?"Генерация оплачивается с вашего аккаунта OpenRouter.":"Добавьте свой API-ключ, чтобы загрузить доступные модели."}</p>
    {connection.isError?<><p role="alert">Не удалось проверить подключение.</p><Button variant="secondary" onClick={()=>void connection.refetch()}>Повторить</Button></>:null}
    {connected&&available&&!connection.data?.key&&<p role="status">Не удалось проверить сохранённый ключ. Обновите проверку или замените ключ.</p>}
    {connected&&available&&!connection.data?.key&&<Button variant="secondary" onClick={()=>void connection.refetch()}>Проверить ключ</Button>}
    {connection.data&&!available&&<p role="status">{connected?"Генерация временно недоступна.":"Подключение API пока отключено."}</p>}
    {connected&&connection.data?.key?.limit_remaining!=null&&<p>Остаток лимита ключа: ${connection.data.key.limit_remaining.toFixed(2)}</p>}
    {error&&<p role="alert">{error}</p>}
    {connection.data&&(available||connected)&&(!connected||editing)&&!removing&&
      <form className={styles.form} onSubmit={e=>{e.preventDefault();void change("POST");}}>
        <label>API-ключ<Input aria-label="API-ключ" type="password" value={key} onChange={e=>setKey(e.target.value)} autoComplete="off" spellCheck={false} autoCapitalize="none" maxLength={512} required placeholder="sk-or-v1-…" disabled={pending}/></label>
        <p>Ключ передаётся только серверу Frameflow для проверки и хранения в зашифрованном виде.</p>
        <Button type="submit" variant="primary" disabled={!key.trim()||pending||!available}>{pending?"Проверяем…":connected?"Подтвердить замену":"Подключить"}</Button>
        {editing&&<Button variant="secondary" disabled={pending} onClick={()=>{setEditing(false);setKey("");setError("");}}>Отмена</Button>}
        <a href="https://openrouter.ai/keys" target="_blank" rel="noopener noreferrer">Получить ключ <ArrowUpRight size={14}/></a>
      </form>}
    {connected&&!editing&&!removing&&<div className={styles.buttons}><Button variant="secondary" disabled={pending||!available} onClick={()=>{setEditing(true);setError("");}}>Заменить ключ</Button><Button variant="secondary" disabled={pending} onClick={()=>{setRemoving(true);setError("");}}>Удалить</Button></div>}
    {removing&&<><p>Удалить ключ из Frameflow? Новая генерация станет недоступна. История сохранится.</p><Button variant="primary" disabled={pending} onClick={()=>void change("DELETE")}>{pending?"Удаляем…":"Удалить ключ"}</Button><Button variant="secondary" disabled={pending} onClick={()=>{setRemoving(false);setError("");}}>Отмена</Button></>}
    {connected&&available&&<p role="status">{catalog.isFetching?"Загружаем модели…":catalog.isError?"Не удалось загрузить каталог.":`Доступно моделей видео: ${catalog.data?.length||0}`}</p>}
    {connected&&available&&catalog.isError&&<Button variant="secondary" onClick={()=>void catalog.refetch()}>Обновить модели</Button>}
    <a className={styles.link} href="/video">Видео и история <ArrowUpRight size={15}/></a>
  </section>;
}
