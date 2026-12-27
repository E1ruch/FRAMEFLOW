"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowUpRight, AlertCircle } from "lucide-react";
import { PublicBrand } from "./PublicBrand";
import { Input, Button, Spinner } from "../ui";
import { authRequest } from "./api";
import styles from "./auth.module.css";

export function AuthForm({ mode }: {mode:"login"|"register"}) {
  const register=mode==="register";
  const router=useRouter();
  const [username,setUsername]=useState("");
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [busy,setBusy]=useState(false);
  const [checking,setChecking]=useState(true);
  const [error,setError]=useState("");
  const lock=useRef(false);
  useEffect(()=>{
    let live=true;
    authRequest("session").then(session=>{
      if(!live)return;
      if(session.authenticated)router.replace("/studio");
      else setChecking(false);
    }).catch(()=>{if(live)setChecking(false);});
    return()=>{live=false;};
  },[router]);
  const submit=async()=>{
    if(lock.current)return;
    lock.current=true;setBusy(true);setError("");
    try{
      const data=await authRequest(mode,register?{username:username.trim(),email:email.trim(),password}:{email:email.trim(),password});
      if(!data.authenticated)throw new Error("Не удалось открыть сессию. Попробуйте ещё раз.");
      setPassword("");router.replace("/studio");
    }catch(err){setError(err instanceof TypeError?"Не удалось связаться с сервером. Повторите попытку.":err instanceof Error?err.message:"Не удалось выполнить запрос.");}
    finally{lock.current=false;setBusy(false);}
  };
  return <main className={styles.auth}>
    <header className={styles.header}><PublicBrand/><Link href="/" className={styles.back}><ArrowLeft size={16}/> На главную</Link></header>
    <div className={styles.content}>
      {checking?<Spinner/>:<section className={styles.formPanel}>
        <h1>{register?"Создать аккаунт":"Войти в Frameflow"}</h1>
        <p>{register?"Начните свою первую историю.":"Ваши проекты ждут вас."}</p>
        <form onSubmit={event=>{event.preventDefault();void submit();}}>
          {register&&<label>Имя пользователя<Input aria-label="Имя пользователя" value={username} onChange={event=>setUsername(event.target.value)} autoComplete="username" required minLength={3} maxLength={40}/></label>}
          <label>Электронная почта<Input aria-label="Электронная почта" type="email" autoComplete="email" required value={email} onChange={event=>setEmail(event.target.value)}/></label>
          <label>Пароль<Input aria-label="Пароль" type="password" autoComplete={register?"new-password":"current-password"} required minLength={register?12:undefined} maxLength={128} value={password} onChange={event=>setPassword(event.target.value)}/></label>
          {register&&<small>Не менее 12 символов.</small>}
          {error&&<div className={styles.error} role="alert"><AlertCircle size={16}/>{error}</div>}
          <Button type="submit" variant="primary" disabled={busy}>{busy?"Подождите…":register?"Зарегистрироваться":"Войти"}<ArrowUpRight size={17}/></Button>
        </form>
        <p className={styles.switch}>{register?"Уже есть аккаунт?":"Нет аккаунта?"} <Link href={register?"/login":"/register"}>{register?"Войти":"Регистрация"}</Link></p>
      </section>}
    </div>
  </main>;
}
