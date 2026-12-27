"use client";
import shell from "./shared/shell.module.css";
import { RetryButton } from "./shared/RetryButton";
import { Spinner } from "./ui";

import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { useStudioQuery } from "./model/api";
import { WorkspaceProvider } from "./model/workspace";
import { Studio } from "./studio/Studio";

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
      <div className={shell.workspace}>
        <Studio />
      </div>
    </WorkspaceProvider>
  );
}
