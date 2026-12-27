import { useQuery } from "@tanstack/react-query";
import { Wallet } from "lucide-react";
import { accountRequest, balanceKey } from "./api";
import { dollars } from "./useGeneration";
import shell from "../shared/shell.module.css";

export function Balance({ id, limit }: { id: string; limit?: number | null }) {
  const query = useQuery({
    queryKey: balanceKey(id),
    queryFn: ({ signal }) =>
      accountRequest<{ balance_usd: number | null }>(
        "account/openrouter?balance=1",
        "GET",
        undefined,
        signal,
      ),
    retry: false,
    refetchInterval: 60000,
  });
  const balance = query.isError ? null : query.data?.balance_usd;
  const value = balance ?? limit;
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const label = balance == null ? "Лимит ключа" : "Баланс";
  return (
    <span
      className={shell.credit}
      title={label + " OpenRouter · " + dollars(value)}
      aria-label={label + " OpenRouter " + dollars(value)}
    >
      <Wallet size={15} />
      {balance == null ? "Лимит " : ""}
      {dollars(value)}
    </span>
  );
}
