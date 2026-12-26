import type { ComponentProps } from "react";
import styles from "./Button.module.css";
import { cx } from "./cx";

type ButtonProps = ComponentProps<"button"> & {
  variant?: "ghost" | "primary" | "secondary" | "option";
};

export function Button({
  variant = "ghost",
  type = "button",
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        styles.button,
        variant !== "ghost" && styles[variant],
        className,
      )}
      {...props}
    />
  );
}

export function DownloadLink({
  className,
  variant = "ghost",
  ...props
}: ComponentProps<"a"> & { variant?: "ghost" | "secondary" }) {
  return (
    <a
      download
      className={cx(
        styles.button,
        variant === "secondary" && styles.secondary,
        className,
      )}
      {...props}
    />
  );
}
