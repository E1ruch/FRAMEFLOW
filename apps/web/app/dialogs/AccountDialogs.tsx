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
      <p>Тестовые токены. Реальные платежи отключены.</p>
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
    commands: { send },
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
      <Button type="submit" variant="primary">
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
        На главной нажмите «Создать сериал». Добавьте кадр, выберите материалы и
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

export function Plans() {
  const {
    data: { Models },
    navigation: { open },
  } = useWorkspace();
  return (
    <>
      <p>
        Стоимость одного запуска в тестовых токенах. Покупки в демо отключены.
      </p>
      {Models.map(({ ID, Name, Price }) => (
        <Card key={ID} variant="row">
          <b>{Name}</b> {Price.toLocaleString("ru-RU")} ток.
        </Card>
      ))}
      <Button variant="secondary" onClick={() => open("wallet")}>
        Посмотреть баланс
      </Button>
    </>
  );
}
