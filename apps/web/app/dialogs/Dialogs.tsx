import { type ComponentType } from "react";
import { dialogTitles, type DialogName } from "../model/dialogs";
import { useWorkspace } from "../model/workspace";
import { Modal } from "../shared/Modal";
import { ErrorNotice } from "../shared/Chrome";
import { Navigation } from "../studio/Navigation";
import { ProjectPicker, CreateForm } from "./Projects";
import { ModelPicker, FormatPicker } from "./Settings";
import { Library } from "./Library";
import { Takes } from "./Takes";
import { Wallet, Login, Help } from "./AccountDialogs";

const panels = {
  menu: Navigation,
  projects: ProjectPicker,
  project: CreateForm,
  episode: CreateForm,
  models: ModelPicker,
  format: FormatPicker,
  library: Library,
  takes: Takes,
  wallet: Wallet,
  login: Login,
  help: Help,
} satisfies Record<DialogName, ComponentType>;
export function Dialogs({ name }: { name: DialogName }) {
  const { close } = useWorkspace();
  const Panel = panels[name];
  return (
    <Modal title={dialogTitles[name]} close={close}>
      <ErrorNotice />
      <Panel />
    </Modal>
  );
}
