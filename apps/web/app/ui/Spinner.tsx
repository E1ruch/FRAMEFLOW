import { LoaderCircle } from "lucide-react";
import { cx } from "./cx";
import styles from "./Spinner.module.css";
export function Spinner({
  className,
  label = "Загрузка",
}: {
  className?: string;
  label?: string | null;
}) {
  return (
    <LoaderCircle
      role={label ? "status" : undefined}
      aria-hidden={!label}
      aria-label={label ?? undefined}
      className={cx(styles.spin, className)}
    />
  );
}
