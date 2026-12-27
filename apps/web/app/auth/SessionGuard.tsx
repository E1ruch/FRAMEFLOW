"use client";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { authRequest, APIError, type Session } from "./api";
import { RetryButton } from "../shared/RetryButton";
import { Spinner } from "../ui";
import shell from "../shared/shell.module.css";

export function SessionGuard({children}:{children:(session:Session,onUnauthorized:()=>void)=>ReactNode}) {
  const router=useRouter();
  const [session,setSession]=useState<Session>();
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  const unauthorized=useCallback(()=>{
    setSession(undefined);setLoading(true);router.replace("/login");
  },[router]);
  const check=useCallback(async()=>{
    setLoading(true);setError("");
    try {
      const result=await authRequest("session");
      if(!result.authenticated||(result.mode!=="legacy"&&!result.user)){unauthorized();return;}
      setSession(result);
    }catch(err){
      if(err instanceof APIError&&err.status===401){unauthorized();return;}
      setSession(undefined);setError(err instanceof Error?err.message:"Не удалось проверить сессию.");
    }finally{setLoading(false);}
  },[unauthorized]);
  useEffect(()=>{void check();},[check]);
  if(!session)return <div className={shell.empty}>{error&&!loading?<><p role="alert">{error}</p><RetryButton retry={check}/></>:<Spinner/>}</div>;
  return <>{children(session,unauthorized)}</>;
}
