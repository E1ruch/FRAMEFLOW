import { Button, Input } from "../ui";
import { useEditor, useWorkspace } from "../model/workspace";

export function CreateForm() {
  const {
    navigation: { modal, project, navigate, inlineForm },
    close,
    commands: { busy, send },
  } = useWorkspace();
  const { startImage } = useEditor();
  if (modal !== "project" && modal !== "imageProject" && modal !== "episode")
    return null;
  const action = modal === "episode" ? "episode" : "project";
  return (
    <form
      onKeyDown={(event) => {
        if (inlineForm && event.key === "Escape" && !busy) close();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        const Name = String(new FormData(event.currentTarget).get("name"));
        send(
          { Action: action, Name, Parent: project?.ID || "" },
          (id, result) => {
            if (modal === "imageProject") {
              const created = result.State.Projects.find((x) => x.ID === id);
              if (created) startImage(created.Episodes[0].Shots[0].ID);
              navigate([id], "image");
              return;
            }
            navigate(action === "project" ? [id] : [project.ID, id]);
          },
        );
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
          modal === "episode" ? "Серия " + (project.Episodes.length + 1) : ""
        }
      />
      <Button disabled={busy} type="submit" variant="primary">
        {busy ? "Создаём…" : "Создать"}
      </Button>
      {inlineForm && (
        <Button disabled={busy} onClick={close}>
          Отмена
        </Button>
      )}
    </form>
  );
}
