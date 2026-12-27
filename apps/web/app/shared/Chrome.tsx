import { Balance } from "../video/Balance";
import { RetryButton } from "./RetryButton";
import shell from "./shell.module.css";
import { Button } from "../ui";
import { Coins, CircleHelp, X, Film } from "lucide-react";
import { useWorkspace } from "../model/workspace";

export function Brand() {
  return (
    <div className={shell.brand}>
      <svg width="35" height="32" viewBox="0 0 36 32" fill="currentColor">
        <path d="M1 29 11 3h24l-3 7H16L9 29zm12 0 6-15h12l-3 7h-5l-3 8z" />
      </svg>
      Frameflow
    </div>
  );
}
export function Account() {
  const {
    navigation: { open },
    data, legacy, session, videoConnection,
  } = useWorkspace();
  return (
    <div className={shell.right}>
      {!legacy && session.user && videoConnection.connection.data?.key && !videoConnection.connection.isError && <Balance id={session.user.id} limit={videoConnection.connection.data.key.limit_remaining}/>}
      {legacy&&<a href="/admin" className={shell.realVideo} aria-label="Реальные видео" title="Реальные видео"><Film size={16}/><span>Реальные видео</span></a>}
      {legacy&&<Button className={shell.demo} title="Справка о демо" aria-label="Справка о демо" onClick={() => open("help")}>
        <CircleHelp />
      </Button>}
      {legacy&&<Button
        title="Тестовый лимит"
        className={shell.balance}
        onClick={() => open("wallet")}
      >
        <Coins />
        {data.State.Available.toLocaleString("ru-RU")}
      </Button>}
      <Button
        className={shell.avatar}
        aria-label="Профиль"
        onClick={() => open("login")}
      >
        {(session.user?.username||data.User||"?")[0].toUpperCase()}
      </Button>
    </div>
  );
}
export function ErrorNotice() {
  const {
    refresh, legacy,
    commands: { error, clearError },
  } = useWorkspace();
  return (
    <>
      {refresh && (
        <div className={shell.refresh}>
          <span role="alert">
            Не удалось обновить студию.{legacy?" Статус и баланс могли измениться.":""}
          </span>
          <RetryButton retry={refresh} />
        </div>
      )}
      {error && (
        <div role="alert" className={shell.error}>
          {error}
          <Button aria-label="Закрыть ошибку" onClick={clearError}>
            <X />
          </Button>
        </div>
      )}
    </>
  );
}
