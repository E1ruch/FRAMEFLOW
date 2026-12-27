import { Button, Input } from "../ui";
import { useWorkspace } from "../model/workspace";

export function CreateForm() {
  const {
    navigation: { panel, project, navigate },
    close,
    commands: { busy, send },
  } = useWorkspace();
  if (panel !== "project" && panel !== "episode") return null;
  const action = panel === "episode" ? "episode" : "project";
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const Name = String(new FormData(event.currentTarget).get("name"));
        send({ Action: action, Name, Parent: project?.ID || "" }, (id) => {
          navigate(action === "project" ? [id] : [project.ID, id]);
        });
      }}
    >
      <Input
        disabled={busy}
        autoFocus
        name="name"
        aria-label="Название"
        required
        maxLength={100}
        placeholder="Введите название"
        defaultValue={
          panel === "episode" ? "Серия " + (project.Episodes.length + 1) : ""
        }
      />
      <Button disabled={busy} type="submit" variant="primary">
        {busy ? "Создаём…" : "Создать"}
      </Button>
      <Button disabled={busy} onClick={close}>
        Отмена
      </Button>
    </form>
  );
}
