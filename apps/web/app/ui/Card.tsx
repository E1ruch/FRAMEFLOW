import type { ComponentProps } from "react";
import { Button } from "./Button";
import { cx } from "./cx";
import styles from "./Card.module.css";

export function Card({
  className,
  variant = "default",
  ...props
}: ComponentProps<"div"> & { variant?: "default" | "panel" | "row" }) {
  return (
    <div
      className={cx(
        styles.card,
        variant !== "default" && styles[variant],
        className,
      )}
      {...props}
    />
  );
}
export function CardButton({
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, "variant">) {
  return <Button className={cx(styles.interactive, className)} {...props} />;
}
