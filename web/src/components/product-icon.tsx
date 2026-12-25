import { cn } from "@/lib/utils";

// Square windows (left, top, side) in the original 1254px artwork.
// The rows are uneven, so a uniform 3x3 grid would clip the lower icons.
const windows = {
  chai: [10, 4, 400],
  auto: [425, 4, 400],
  biryani: [844, 4, 400],
  piggyBank: [13, 407, 400],
  rupee: [420, 407, 400],
  plane: [831, 400, 400],
  bag: [0, 807, 447],
  mic: [378, 807, 447],
  house: [807, 807, 447],
} as const;

export type ProductIconName = keyof typeof windows;

export function ProductIcon({
  name,
  className,
}: {
  name: ProductIconName;
  className: string;
}) {
  const [x, y, size] = windows[name];
  const travel = 1254 - size;
  return (
    <span
      aria-hidden
      className={cn("inline-block shrink-0 bg-no-repeat", className)}
      style={{
        backgroundImage: "url(/icons/blipko.webp)",
        clipPath: name === "mic" ? "inset(0 12%)" : undefined,
        backgroundSize: `${(1254 / size) * 100}%`,
        backgroundPosition: `${(x / travel) * 100}% ${(y / travel) * 100}%`,
      }}
    />
  );
}
