import {
  ArrowDownLeft,
  ArrowUpRight,
  MoveRight,
  Focus,
  Camera as CameraIcon,
} from "lucide-react";

export const moves = [
  {
    label: "Наезд",
    text: "Камера медленно приближается к герою.",
    icon: ArrowDownLeft,
  },
  {
    label: "Отъезд",
    text: "Камера плавно отдаляется, открывая общий план.",
    icon: ArrowUpRight,
  },
  {
    label: "Панорама",
    text: "Камера плавно поворачивается слева направо.",
    icon: MoveRight,
  },
  { label: "Слежение", text: "Камера следует за героем.", icon: Focus },
  { label: "Статичный план", text: "Камера неподвижна.", icon: CameraIcon },
];
