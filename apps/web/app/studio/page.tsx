"use client";
import shell from "../shared/shell.module.css";
import { RetryButton } from "../shared/RetryButton";
import { Spinner } from "../ui";
import { useEffect, useRef, useState } from "react";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useStudioQuery } from "../model/api";
import { WorkspaceProvider } from "../model/workspace";
import { Studio } from "./Studio";
import { SessionGuard } from "../auth/SessionGuard";
import { authRequest, APIError, type Session } from "../auth/api";

export default function StudioPage() {
  const [client]=useState(()=>new QueryClient());
  return <QueryClientProvider client={client}><SessionGuard>{(session,unauthorized)=>
    <VerifiedStudio key={session.user?.id||"legacy"} session={session} unauthorized={unauthorized}/>
  }</SessionGuard></QueryClientProvider>;
}
function VerifiedStudio({session,unauthorized}:{session:Session;unauthorized:()=>void}) {
  const cache=useQueryClient();
  const router=useRouter();
  const [blocked,setBlocked]=useState(false);
  const leaving=useRef(false);
  const legacy=session.mode==="legacy";
  const q=useStudioQuery(legacy);
  const denied=q.error instanceof APIError&&q.error.status===401;
  function expire() {
    if(leaving.current)return;
    setBlocked(true);cache.clear();unauthorized();
  }
  useEffect(()=>{if(denied)expire();},[denied]);
  async function logout() {
    if(leaving.current)return;
    leaving.current=true;
    try {
      const result=await authRequest("logout",{});
      if(result.authenticated)throw new Error("Сессия ещё активна. Повторите выход.");
      setBlocked(true);await cache.cancelQueries();cache.clear();router.replace("/");
    }catch(err){leaving.current=false;throw err;}
  }
  if(blocked||denied)return <div className={shell.empty}><Spinner/></div>;
  const retry=()=>q.refetch({cancelRefetch:false,throwOnError:true});
  if(!q.data)return <div className={shell.empty}>
    {q.errorUpdateCount>0?<><p role="alert">Не удалось загрузить студию.</p><RetryButton retry={retry}/></>:<Spinner/>}
  </div>;
  return <WorkspaceProvider key={legacy?q.data.User:session.user!.id} data={q.data} session={session} logout={logout} unauthorized={expire} refresh={q.isRefetchError?retry:null}>
    <div className={shell.workspace}><Studio/></div>
  </WorkspaceProvider>;
}
