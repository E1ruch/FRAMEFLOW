import "./ui/glass.css";
import "./ui/tokens.css";
import "./ui/globals.css";
import type { ReactNode } from "react";
export const metadata = {
  title: "Frameflow — Студия",
  description: "Студия ИИ-сериалов",
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
