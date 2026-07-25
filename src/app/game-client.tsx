"use client";

import dynamic from "next/dynamic";
import { Suspense } from "react";
import { BootScreen } from "@/game/ui/BootScreen";

const App = dynamic(() => import("@/game/App"), {
  ssr: false,
  loading: () => <BootScreen />,
});

export default function GameClient() {
  return (
    <Suspense fallback={<BootScreen />}>
      <App />
    </Suspense>
  );
}
