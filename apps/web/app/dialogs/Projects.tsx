import { Button, Input } from "../ui";
import { Clapperboard, Plus, Check } from "lucide-react";
import { useWorkspace } from "../model/workspace";

export function ProjectPicker() {
  const {
    navigation: { projects, project, selectProject, open },
  } = useWorkspace();
  return (
    <>
      {projects.map((x) => (
        <Button
          variant="option"
          aria-pressed={x === project}
          key={x.ID}
          onClick={() => selectProject(x)}
        >
          <Clapperboard />
          {x.Name}
          {x === project && <Check />}
        </Button>
      ))}
      <Button variant="primary" onClick={() => open("project")}>
        <Plus />
        Создать сериал
      </Button>
    </>
  );
}
export function CreateForm() {
  const {
    navigation: { modal, project, navigate },
    commands: { busy, send },
  } = useWorkspace();
  if (modal !== "project" && modal !== "episode") return null;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const Name = String(new FormData(event.currentTarget).get("name"));
        send({ Action: modal, Name, Parent: project?.ID || "" }, (id) =>
          navigate(modal === "project" ? [id] : [project.ID, id]),
        );
      }}
    >
      <Input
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
        Создать
      </Button>
    </form>
  );
}
