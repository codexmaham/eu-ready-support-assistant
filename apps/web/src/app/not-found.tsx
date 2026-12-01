import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="max-w-lg space-y-4">
      <p className="text-sm font-medium tracking-wide text-progress uppercase">In progress</p>
      <h1 className="font-display text-4xl tracking-tight">This page is not part of slice 1</h1>
      <p className="text-muted-foreground">
        The overview and the chat shell are the only screens. Nothing here is hiding a finished
        assistant.
      </p>
      <Link href="/" className={buttonVariants()}>
        Back to the overview
      </Link>
    </div>
  );
}
