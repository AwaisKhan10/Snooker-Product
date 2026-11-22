import Image from "next/image";
import { cn } from "@/lib/format";

type ClubLogoProps = {
  className?: string;
  /** Visual size preset */
  size?: "sm" | "md" | "lg" | "hero";
  priority?: boolean;
};

const sizeMap = {
  sm: { box: "h-9 w-9", img: 36 },
  md: { box: "h-11 w-11", img: 44 },
  lg: { box: "h-14 w-14", img: 56 },
  hero: { box: "h-28 w-40 sm:h-36 sm:w-52", img: 208 },
} as const;

export function ClubLogo({ className, size = "md", priority }: ClubLogoProps) {
  const s = sizeMap[size];
  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-black",
        s.box,
        className,
      )}
    >
      <Image
        src="/psl-logo.png"
        alt="Peshawar Snooker Lounge"
        width={s.img}
        height={s.img}
        className="h-full w-full object-contain"
        priority={priority}
      />
    </span>
  );
}
