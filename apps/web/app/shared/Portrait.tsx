import { useEffect, useState } from "react";
import { UserRound } from "lucide-react";

export function Portrait({ photo, alt = "" }: { photo?: Blob; alt?: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  return photo && src ? <img src={src} alt={alt} /> : <UserRound size={20} />;
}
