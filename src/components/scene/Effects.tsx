"use client";

import { Bloom, EffectComposer, SMAA, Vignette } from "@react-three/postprocessing";

export default function Effects() {
  return (
    <EffectComposer multisampling={0}>
      <Bloom intensity={0.5} luminanceThreshold={0.82} luminanceSmoothing={0.25} mipmapBlur />
      <Vignette eskil={false} offset={0.14} darkness={0.42} />
      <SMAA />
    </EffectComposer>
  );
}
