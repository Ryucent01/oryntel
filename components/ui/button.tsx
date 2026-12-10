import { cva } from "class-variance-authority";

export const buttonVariants = cva("inline-flex min-h-11 items-center justify-center rounded-lg px-5 py-2.5 font-semibold transition-colors", {
  variants: {
    variant: {
      default: "bg-primary text-primary-foreground hover:bg-[#18534a]",
      outline: "border border-border bg-white text-primary hover:bg-accent",
    },
  },
  defaultVariants: { variant: "default" },
});
