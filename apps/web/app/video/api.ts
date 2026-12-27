import { APIError } from "../auth/api";
import { useQuery } from "@tanstack/react-query";

export type Connection = {configured:boolean;available:boolean;reason?:string;key?:{label?:string;limit?:number|null;usage?:number;limit_remaining?:number|null}};
export type VideoModel = {reference_limit?:number;id:string;name:string;provider:string;durations:number[];resolutions:string[];ratios:string[];audio:boolean;frame_images:string[];pricing_available:boolean};
export const connectionKey=(id:string)=>["openrouter",id] as const;
export const catalogKey=(id:string)=>["video-models",id] as const;

export async function accountRequest<T>(path:string,method="GET",body?:object,signal?:AbortSignal):Promise<T>{
  const response=await fetch("/api/"+path,{
    credentials:"same-origin",cache:"no-store",signal:signal?AbortSignal.any([signal,AbortSignal.timeout(35000)]):AbortSignal.timeout(35000),method,
    ...(method!=="GET"?{headers:{"Content-Type":"application/json","X-Frameflow":"account"},body:JSON.stringify(body||{})}:{})
  });
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result)throw new APIError(response.status,"Не удалось выполнить запрос.");
  return result as T;
}
export function usableModels(models:VideoModel[]):VideoModel[]{
  return models.filter(m=>m.provider==="openrouter"&&m.pricing_available&&m.durations?.length&&m.resolutions?.length&&m.ratios?.length);
}
export function useVideoConnection(id:string,enabled:boolean){
  const connection=useQuery({queryKey:connectionKey(id),queryFn:({signal})=>accountRequest<Connection>("account/openrouter","GET",undefined,signal),enabled,retry:false});
  const catalog=useQuery({queryKey:catalogKey(id),queryFn:async({signal})=>usableModels((await accountRequest<{models:VideoModel[]}>("video/models?provider=openrouter","GET",undefined,signal)).models||[]),
    enabled:enabled&&connection.data?.available===true&&connection.data?.configured===true&&!!connection.data?.key&&!connection.isError,retry:false});
  return {connection,catalog,models:catalog.isError||connection.isError||!connection.data?.available||!connection.data?.configured||!connection.data?.key?[]:catalog.data||[]};
}

// Explicit handoff from the shot composer; the independent video journal is not a shot take.
export function handoffVideo(id:string,input:{prompt:string;model:string;ratio:string;resolution:string;duration:number;audio:boolean}){
  const {model,...rest}=input;
  localStorage.setItem("frameflow-account-video-draft:"+id,JSON.stringify({...rest,models:{openrouter:model}}));
}
