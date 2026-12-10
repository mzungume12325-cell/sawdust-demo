import { site } from "@/lib/site";

const sizes = {
  sm: "h-11 w-11",
  md: "h-16 w-16 sm:h-[4.5rem] sm:w-[4.5rem]",
  lg: "h-24 w-24 sm:h-28 sm:w-28",
  xl: "h-32 w-32 sm:h-36 sm:w-36",
} as const;

export function Logo({
  size = "md",
  className = "",
  alt = `${site.name} logo`,
}: {
  size?: keyof typeof sizes;
  className?: string;
  alt?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/logo-320.webp"
      alt={alt}
      width={800}
      height={800}
      className={`${sizes[size]} rounded-full bg-white object-contain shadow-[0_0_0_1px_rgba(0,0,0,0.06)] ${className}`}
    />
  );
}
