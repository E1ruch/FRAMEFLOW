export type AccountUser = { id: string; username: string; email: string };
export type Session = { authenticated: boolean; user?: AccountUser; mode?: "account" | "legacy" };
export class APIError extends Error {
  constructor(public status:number, message:string) {super(message);}
}
export async function authRequest(path:"session"|"register"|"login"|"logout",body?:object):Promise<Session> {
  const res=await fetch("/api/auth/"+path,{
    credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(15000),
    ...(body!==undefined?{method:"POST",headers:{"Content-Type":"application/json","X-Frameflow":"account"},body:JSON.stringify(body)}:{})
  });
  const result=await res.json().catch(()=>null);
  if(!res.ok||!result)throw new APIError(res.status,result?.error||(res.status>=500?"Сервер недоступен. Повторите попытку.":"Не удалось выполнить запрос."));
  return result as Session;
}
