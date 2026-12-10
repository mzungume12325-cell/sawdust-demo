import Link from "next/link";

// Shared pieces of the redesign (matching the Figma "Components" page).

export type ButtonVariant = "primary" | "dark" | "outlineLight" | "outlineDark";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-blaze text-white hover:bg-blaze-deep",
  dark: "bg-ink text-paper hover:bg-char",
  outlineLight: "border-[1.5px] border-white/50 text-white hover:bg-white/10",
  outlineDark: "border-[1.5px] border-ink/40 text-ink hover:bg-ink/5",
};

export const buttonClass = (variant: ButtonVariant = "primary", extra = "") =>
  `inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blaze ${variants[variant]} ${extra}`;

export function ButtonLink({
  href,
  variant = "primary",
  className = "",
  children,
  external = false,
}: {
  href: string;
  variant?: ButtonVariant;
  className?: string;
  children: React.ReactNode;
  external?: boolean;
}) {
  const cls = buttonClass(variant, className);
  if (external || href.startsWith("tel:") || href.startsWith("mailto:") || href.startsWith("http"))
    return (
      <a href={href} className={cls} {...(href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
        {children}
      </a>
    );
  return (
    <Link prefetch={false} href={href} className={cls}>
      {children}
    </Link>
  );
}

export function Eyebrow({ children, tone = "blaze" }: { children: React.ReactNode; tone?: "blaze" | "grain" | "pine" }) {
  const color = tone === "grain" ? "text-grain" : tone === "pine" ? "text-pine" : "text-blaze-deep";
  return <p className={`text-xs font-bold uppercase tracking-[0.22em] ${color}`}>{children}</p>;
}

export function Chip({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] ${className}`}>
      {children}
    </span>
  );
}
