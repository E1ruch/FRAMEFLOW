"use client";
import dynamic from "next/dynamic";
import { Spinner } from "../ui";

const Dashboard = dynamic(
  () =>
    import("../happywan/HappyWanWorkspace").then(
      (module) => module.HappyWanWorkspace,
    ),
  { ssr: false, loading: () => <Spinner /> },
);

export default function AdminPage() {
  return <Dashboard />;
}
