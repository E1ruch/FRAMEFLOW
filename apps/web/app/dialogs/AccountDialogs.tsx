import { OpenRouterSettings } from "./OpenRouterSettings";
import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Button, Card, Input, Select } from "../ui";
import { useWorkspace } from "../model/workspace";

export function Wallet() {
  const {
    data: { State: state },
  } = useWorkspace();
  return (
    <>
      <h2>
        {state.Available} доступно · {state.Reserved} в резерве
      </h2>
      <p>
        Внутренний лимит демонстрации. Покупки и реальные списания отсутствуют.
      </p>
      {state.Ledger.slice()
        .reverse()
        .map((x, i) => (
          <Card variant="row" key={i}>
            {x.Reason}
            <small>
              {x.Available} доступно · {x.Reserved} резерв
            </small>
          </Card>
        ))}
    </>
  );
}
export function Login() {
  const {
    data, session, legacy, logout, unauthorized,
    commands: { busy, send },
  } = useWorkspace();
  const [leaving,setLeaving]=useState(false);
  const [settings,setSettings]=useState(false);
  const [logoutError,setLogoutError]=useState("");
  if(!legacy)return <>
    <div><h2>{session.user?.username}</h2><p>{session.user?.email}</p></div>
    <Button variant="secondary" aria-expanded={settings} onClick={()=>setSettings(v=>!v)}>Настройки</Button>
    {settings&&session.user&&<OpenRouterSettings id={session.user.id} unauthorized={unauthorized}/>}
    {logoutError&&<p role="alert">{logoutError}</p>}
    <Button variant="secondary" disabled={leaving} onClick={async()=>{
      if(leaving)return;
      setLeaving(true);setLogoutError("");
      try{await logout();}catch(err){setLogoutError(err instanceof Error?err.message:"Не удалось завершить сеанс.");setLeaving(false);}
    }}>{leaving?"Выходим…":"Выйти"}</Button>
  </>;
  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        const fields = new FormData(ev.currentTarget);
        send({
          Action: "login",
          Email: String(fields.get("Email")),
          Code: String(fields.get("Code")),
        });
      }}
    >
      <label>
        Профиль
        <Select aria-label="Профиль" name="Email" defaultValue={data.User}>
          {data.Users.map((u) => (
            <option key={u}>{u}</option>
          ))}
        </Select>
      </label>
      <label>
        Код входа
        <Input
          aria-label="Код входа"
          name="Code"
          required
          placeholder="DEMO_CODE из .env"
        />
      </label>
      <Button type="submit" disabled={busy} variant="primary">
        {busy ? "Входим…" : "Войти"}
      </Button>
      <a href="/admin">
        Панель администратора <ArrowUpRight size={16} />
      </a>
    </form>
  );
}
export function Help() {
  const { close } = useWorkspace();
  return (
    <>
      <p>
        Выберите сериал или создайте новый. Добавьте кадр, выберите материалы и
        опишите сцену. В истории дублей можно скачать любой вариант для монтажа
        в CapCut.
      </p>
      <p>
        Локальное демо сохраняет текст и показывает готовые образцы. Видео —
        статичный кадр на 5 секунд, голос — одна тестовая реплика. Внешние
        модели и оплата отключены.
      </p>
      <Button variant="primary" onClick={close}>
        Понятно
      </Button>
    </>
  );
}
