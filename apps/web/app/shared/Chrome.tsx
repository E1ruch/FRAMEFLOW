import { RetryButton } from "./RetryButton";
import shell from "./shell.module.css";
import { Button } from "../ui";
import { Plus, Coins, X } from "lucide-react";
import { useWorkspace } from "../model/workspace";

export function Brand() {
  const {
    navigation: { goHome },
  } = useWorkspace();
  return (
    <Button
      className={shell.brand}
      onClick={goHome}
      aria-label="Frameflow — главная"
    >
      <svg width="35" height="32" viewBox="0 0 36 32" fill="currentColor">
        <path d="M1 29 11 3h24l-3 7H16L9 29zm12 0 6-15h12l-3 7h-5l-3 8z" />
      </svg>
      Frameflow
    </Button>
  );
}
export function Account() {
  const {
    navigation: { open },
    data,
  } = useWorkspace();
  return (
    <div className={shell.right}>
      <Button className={shell.demo} onClick={() => open("help")}>
        Демо
      </Button>
      <Button
        title="Баланс токенов"
        className={shell.balance}
        onClick={() => open("wallet")}
      >
        <Coins />
        {data.State.Available.toLocaleString("ru-RU")}
        <Plus />
      </Button>
      <Button
        className={shell.avatar}
        aria-label="Профиль"
        onClick={() => open("login")}
      >
        {data.User[0].toUpperCase()}
      </Button>
    </div>
  );
}
export function ErrorNotice() {
  const {
    refresh,
    commands: { error, clearError },
  } = useWorkspace();
  return (
    <>
      {refresh && (
        <div className={shell.refresh}>
          <span role="alert">
            Не удалось обновить студию. Статус и баланс могли измениться.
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
