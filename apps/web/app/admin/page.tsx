"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { Spinner } from "../ui";
import { SessionGuard } from "../auth/SessionGuard";
const Dashboard=dynamic(()=>import("../happywan/HappyWanWorkspace").then(module=>module.HappyWanWorkspace),{ssr:false,loading:()=> <Spinner/>});
function AccountRedirect(){const router=useRouter();useEffect(()=>{router.replace("/video");},[router]);return <Spinner/>;}
export default function AdminPage() {
  return <SessionGuard>{(session,unauthorized)=> session.mode!=="legacy"?<AccountRedirect/>:<Dashboard key={session.user?.id||"legacy"} accountID={session.user?.id} onUnauthorized={unauthorized}/>}</SessionGuard>;
}
