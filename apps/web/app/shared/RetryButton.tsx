"use client";

import { GlassActionButton } from "@/components/liquid-glass/glass-action-button";

export function RetryButton({ retry }: { retry: () => Promise<unknown> }) {
  return (
    <GlassActionButton
      type="button"
      size="md"
      material="tinted"
      className="border-0 bg-[#24262b] text-white"
      aria-label="Повторить"
      pendingLabel="Загрузка…"
      successLabel="Готово"
      onAction={retry}
    >
      Повторить
    </GlassActionButton>
  );
}
