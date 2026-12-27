import { Camera } from "./Camera";
import { Modal } from "../ui";
import { type ComponentType } from "react";
import { dialogTitles, type DialogName } from "../model/dialogs";
import { useWorkspace } from "../model/workspace";

import { ErrorNotice } from "../shared/Chrome";
import { Player } from "../studio/Player";
import { Navigation } from "../studio/Navigation";
import { ProjectPicker, CreateForm } from "./Projects";
import { ModelPicker, FormatPicker } from "./Settings";
import { Library } from "./Library";
import { Takes } from "./Takes";
import { ProjectRail } from "../home/ProjectRail";
import { Wallet, Login, Help } from "./AccountDialogs";

const panels = {
  sections: ProjectRail,
  imageProject: CreateForm,
  menu: Navigation,
  projects: ProjectPicker,
  project: CreateForm,
  episode: CreateForm,
  models: ModelPicker,
  camera: Camera,
  format: FormatPicker,
  library: Library,
  preview: Player,
  takes: Takes,
  wallet: Wallet,
  login: Login,
  help: Help,
} satisfies Record<DialogName, ComponentType>;
export function Dialogs({ name }: { name: DialogName }) {
  const { close } = useWorkspace();
  const Panel = panels[name];
  return (
    <Modal title={dialogTitles[name]} close={close} wide={name === "preview"}>
      <ErrorNotice />
      <Panel />
    </Modal>
  );
}
