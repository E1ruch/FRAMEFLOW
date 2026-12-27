"use client";
import shell from "./shared/shell.module.css";
import homeStyles from "./home/home.module.css";
import { RetryButton } from "./shared/RetryButton";
import { Spinner, cx } from "./ui";

import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { useStudioQuery } from "./model/api";
import { WorkspaceProvider, useWorkspace } from "./model/workspace";
import { ImageStudio } from "./images/ImageStudio";
import { Studio } from "./studio/Studio";
import { Home } from "./home/Home";
import { HappyWanWorkspace } from "./happywan/HappyWanWorkspace";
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
  const retry = () => q.refetch({ cancelRefetch: false, throwOnError: true });
  if (!q.data)
    return (
      <div className={shell.empty}>
        {q.errorUpdateCount > 0 ? (
          <>
            <p role="alert">Не удалось загрузить студию.</p>
            <RetryButton retry={retry} />
          </>
        ) : (
          <Spinner />
        )}
      </div>
    );

  return (
    <WorkspaceProvider
      key={q.data.User}
      data={q.data}
      refresh={q.isRefetchError ? retry : null}
    >
      <Workspace />
    </WorkspaceProvider>
  );
}
function Workspace() {
  const {
    navigation: { inStudio, inImages, inHappyWan, modal, inlineForm },
  } = useWorkspace();
  return (
    <div
      className={
        inImages || inHappyWan
          ? undefined
          : inStudio
            ? shell.workspace
            : cx(shell.home, homeStyles.home)
      }
    >
      {inHappyWan ? <HappyWanWorkspace /> : inImages ? <ImageStudio /> : inStudio ? <Studio /> : <Home />}
      {modal && !inlineForm && <Dialogs name={modal} />}
    </div>
  );
}
