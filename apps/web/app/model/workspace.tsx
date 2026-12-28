import { useState, createContext, useContext, type ReactNode } from "react";
import { type ResponseData } from "./types";
import { useCommand } from "./useCommand";
import { useNavigation } from "./useNavigation";
import { useDraft } from "./useDraft";
import { useVideoConnection } from "../video/api";
import type { Session } from "../auth/api";

type RefreshFailure = (() => Promise<unknown>) | null;

function useWorkspaceState(
  data: ResponseData,
  refresh: RefreshFailure,
  session: Session,
  logout: () => Promise<void>,
  unauthorized: () => void,
) {
  const [sendingShot, setSendingShot] = useState("");
  const legacy = session.mode === "legacy";
  const storageKey = "frameflow:" + (legacy ? data.User : session.user!.id);
  const videoConnection = useVideoConnection(session.user?.id || "", !legacy);
  const navigation = useNavigation(storageKey, data.State.Projects);
  const commands = useCommand(
    storageKey,
    () => navigation.open(""),
    legacy,
    unauthorized,
  );
  function close() {
    navigation.open(navigation.modal ? navigation.view : "");
    commands.clearError();
  }
  return {
    sendingShot,
    setSendingShot,
    navigation,
    commands,
    storageKey,
    data,
    refresh,
    close,
    session,
    legacy,
    logout,
    unauthorized,
    videoConnection,
  };
}

const WorkspaceContext = createContext<ReturnType<
  typeof useWorkspaceState
> | null>(null);

export function WorkspaceProvider({
  data,
  refresh,
  children,
  session,
  logout,
  unauthorized,
}: {
  data: ResponseData;
  refresh: RefreshFailure;
  children: ReactNode;
  session: Session;
  logout: () => Promise<void>;
  unauthorized: () => void;
}) {
  const value = useWorkspaceState(data, refresh, session, logout, unauthorized);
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
  const { navigation, storageKey, data, legacy } = useWorkspace();
  const editor = useDraft(
    storageKey,
    navigation.shot,
    navigation.take,
    data.Models,
    legacy,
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
