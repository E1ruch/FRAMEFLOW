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
    data,
    commands: { busy, send },
  } = useWorkspace();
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
      <a href="/admin">Панель администратора</a>
      <Select aria-label="Профиль" name="Email" defaultValue={data.User}>
        {data.Users.map((u) => (
          <option key={u}>{u}</option>
        ))}
      </Select>
      <Input
        aria-label="Код входа"
        name="Code"
        required
        placeholder="Код из .env · DEMO_CODE"
      />
      <Button type="submit" disabled={busy} variant="primary">
        Войти
      </Button>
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
