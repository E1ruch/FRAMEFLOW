import { useEffect, useState } from "react";
import { MapPin, UserRound } from "lucide-react";

export function Portrait({
  photo,
  location,
  alt = "",
}: {
  photo?: Blob;
  location?: boolean;
  alt?: string;
}) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  return photo && src ? (
    <img src={src} alt={alt} />
  ) : location ? (
    <MapPin size={20} />
  ) : (
    <UserRound size={20} />
  );
}
