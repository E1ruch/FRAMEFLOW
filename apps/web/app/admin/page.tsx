"use client";
import dynamic from "next/dynamic";
import { Spinner } from "../ui";
import { SessionGuard } from "../auth/SessionGuard";
const Dashboard=dynamic(()=>import("../happywan/HappyWanWorkspace").then(module=>module.HappyWanWorkspace),{ssr:false,loading:()=> <Spinner/>});
export default function AdminPage() {
  return <SessionGuard>{(session,unauthorized)=> <Dashboard key={session.user?.id||"legacy"} accountID={session.user?.id} onUnauthorized={unauthorized}/>}</SessionGuard>;
}
