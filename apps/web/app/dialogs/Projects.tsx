import { Clapperboard, Plus, Check } from "lucide-react";
import { useWorkspace } from "../model/workspace";

export function ProjectPicker() {
  const {
    navigation: { projects, project, selectProject, open },
  } = useWorkspace();
  return (
    <>
      {projects.map((x) => (
        <button className="option" key={x.ID} onClick={() => selectProject(x)}>
          <Clapperboard />
          {x.Name}
          {x === project && <Check />}
        </button>
      ))}
      <button className="primary" onClick={() => open("project")}>
        <Plus />
        Создать сериал
      </button>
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
      <input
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
      <button disabled={busy} className="primary">
        Создать
      </button>
    </form>
  );
}
