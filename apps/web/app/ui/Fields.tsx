import type { ComponentProps } from "react";
import styles from "./Fields.module.css";
import { cx } from "./cx";

type FieldProps<T extends "input" | "textarea" | "select"> =
  ComponentProps<T> & { "aria-label": string };

export function Input({ className, ...props }: FieldProps<"input">) {
  return <input className={cx(styles.field, className)} {...props} />;
}
export function Select({ className, ...props }: FieldProps<"select">) {
  return <select className={cx(styles.field, className)} {...props} />;
}
export function TextArea({ className, ...props }: FieldProps<"textarea">) {
  return <textarea className={cx(styles.area, className)} {...props} />;
}
