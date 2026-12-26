import { Plus, Coins, X } from "lucide-react";
import { useWorkspace } from "../model/workspace";

export function Brand() {
  const {
    navigation: { goHome },
  } = useWorkspace();
  return (
    <button className="brand" onClick={goHome} aria-label="Frameflow — главная">
      <svg width="35" height="32" viewBox="0 0 36 32" fill="currentColor">
        <path d="M1 29 11 3h24l-3 7H16L9 29zm12 0 6-15h12l-3 7h-5l-3 8z" />
      </svg>
      Frameflow
    </button>
  );
}
export function Account() {
  const {
    navigation: { open },
    data,
  } = useWorkspace();
  return (
    <div className="right">
      <button className="demo" onClick={() => open("help")}>
        Демо
      </button>
      <button
        title="Баланс токенов"
        className="balance"
        onClick={() => open("wallet")}
      >
        <Coins />
        {data.State.Available.toLocaleString("ru-RU")}
        <Plus />
      </button>
      <button
        className="avatar"
        aria-label="Профиль"
        onClick={() => open("login")}
      >
        {data.User[0].toUpperCase()}
      </button>
    </div>
  );
}
export function ErrorNotice() {
  const {
    commands: { error, clearError },
  } = useWorkspace();
  if (!error) return null;
  return (
    <div role="alert" className="error">
      {error}
      <button aria-label="Закрыть ошибку" onClick={clearError}>
        <X />
      </button>
    </div>
  );
}
