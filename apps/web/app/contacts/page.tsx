import { redirect } from "next/navigation";

// Старые ссылки из демо открывают личную студию без коммерческой страницы.
export default function Contacts() {
  redirect("/");
}
