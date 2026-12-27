"use client";
import dynamic from "next/dynamic";
import { Spinner } from "../ui";
import { SessionGuard } from "../auth/SessionGuard";
const Dashboard=dynamic(()=>import("../happywan/HappyWanWorkspace").then(module=>module.HappyWanWorkspace),{ssr:false,loading:()=> <Spinner/>});
export default function VideoPage(){
  return <SessionGuard>{(session,unauthorized)=>session.user?<Dashboard key={session.user.id} account accountID={session.user.id} onUnauthorized={unauthorized}/>:<a href="/studio">Вернуться в Студию</a>}</SessionGuard>;
}
