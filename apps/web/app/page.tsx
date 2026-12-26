"use client";
import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { useStudioQuery } from "./model/api";
import { WorkspaceProvider, useWorkspace } from "./model/workspace";
import { Studio } from "./studio/Studio";
import { Home } from "./home/Home";
import { Dialogs } from "./dialogs/Dialogs";

export default function Page() {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <Session />
    </QueryClientProvider>
  );
}
function Session() {
  const q = useStudioQuery();
  if (!q.data)
    return (
      <div className="empty">
        {q.isError ? (
          <button onClick={() => q.refetch()}>Нет связи. Повторить</button>
        ) : (
          <LoaderCircle aria-label="Загрузка" className="spin" />
        )}
      </div>
    );

  return (
    <WorkspaceProvider key={q.data.User} data={q.data}>
      <Workspace />
    </WorkspaceProvider>
  );
}
function Workspace() {
  const {
    navigation: { inStudio, modal },
  } = useWorkspace();
  return (
    <div className={inStudio ? "workspace" : "home"}>
      {inStudio ? <Studio /> : <Home />}
      {modal && <Dialogs name={modal} />}
    </div>
  );
}
