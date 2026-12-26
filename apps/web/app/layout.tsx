import "./shared/base.css";
import "./shared/shell.css";
import "./studio/player.css";
import "./studio/composer.css";
import "./dialogs/dialogs.css";
import "./shared/motion.css";
import "./home/episodes.css";
import "./home/home.css";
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
