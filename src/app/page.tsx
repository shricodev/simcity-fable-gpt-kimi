"use client";

import { Suspense } from "react";
import Game from "@/components/Game";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <Game />
    </Suspense>
  );
}
