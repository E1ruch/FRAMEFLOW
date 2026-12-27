import { createContext, useContext, type ReactNode } from "react";
import { type ResponseData } from "./types";
import { useCommand } from "./useCommand";
import { useNavigation } from "./useNavigation";
import { useDraft } from "./useDraft";

type RefreshFailure = (() => Promise<unknown>) | null;

function useWorkspaceState(data: ResponseData, refresh: RefreshFailure) {
  const storageKey = "frameflow:" + data.User;
  const navigation = useNavigation(storageKey, data.State.Projects);
  const commands = useCommand(storageKey, () => navigation.open(""));
  function close() {
    navigation.open("");
    commands.clearError();
  }
  return { navigation, commands, storageKey, data, refresh, close };
}

const WorkspaceContext = createContext<ReturnType<
  typeof useWorkspaceState
> | null>(null);

export function WorkspaceProvider({
  data,
  refresh,
  children,
}: {
  data: ResponseData;
  refresh: RefreshFailure;
  children: ReactNode;
}) {
  const value = useWorkspaceState(data, refresh);
  return (
    <WorkspaceContext.Provider value={value}>
      <EditorProvider>{children}</EditorProvider>
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("Компонент вне WorkspaceProvider");
  return value;
}

// Ввод текста обновляет потребителей черновика отдельно от ленты кадров и плеера.
const EditorContext = createContext<ReturnType<typeof useDraft> | null>(null);
function EditorProvider({ children }: { children: ReactNode }) {
  const { navigation, storageKey, data } = useWorkspace();
  const editor = useDraft(
    storageKey,
    navigation.shot,
    navigation.take,
    data.Models,
    navigation.inImages,
  );

  return (
    <EditorContext.Provider value={editor}>{children}</EditorContext.Provider>
  );
}
export function useEditor() {
  const editor = useContext(EditorContext);
  if (!editor) throw new Error("Компонент вне EditorProvider");
  return editor;
}
