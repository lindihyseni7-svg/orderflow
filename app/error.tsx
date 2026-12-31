"use client";

import { Button } from "@/components/ui";

export default function Problem({ reset }: { error: Error; reset: () => void }) { return <main className="grid min-h-dvh place-items-center p-6 text-center"><div className="grid justify-items-center gap-4"><h1 className="wide text-2xl">Something went wrong</h1><p className="text-soft">Nothing that was saved is lost.</p><Button look="main" onClick={reset}>Try again</Button></div></main>; }
