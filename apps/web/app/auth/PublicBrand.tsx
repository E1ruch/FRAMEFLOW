import Link from "next/link";
import styles from "../landing.module.css";
export function PublicBrand() {
  return <Link href="/" className={styles.brand} aria-label="Frameflow — главная"><svg width="35" height="32" viewBox="0 0 36 32" fill="currentColor" aria-hidden="true"><path d="M1 29 11 3h24l-3 7H16L9 29zm12 0 6-15h12l-3 7h-5l-3 8z"/></svg>Frameflow</Link>;
}
