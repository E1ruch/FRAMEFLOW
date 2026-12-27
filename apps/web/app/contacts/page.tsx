import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import shell from "../shared/shell.module.css";

export const metadata = { title: "Контакты — Frameflow" };

export default function Contacts() {
  return (
    <main className={shell.empty}>
      <h1>Контакты</h1>
      <p>Здесь появятся контакты Frameflow.</p>
      <Link href="/" className="inline-flex items-center gap-2">
        <ArrowLeft aria-hidden="true" /> На главную
      </Link>
    </main>
  );
}
