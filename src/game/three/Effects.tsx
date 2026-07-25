"use client";

import {
  Bloom,
  EffectComposer,
  N8AO,
  SMAA,
  ToneMapping,
  Vignette,
} from "@react-three/postprocessing";
import { BlendFunction, ToneMappingMode } from "postprocessing";

/**
 * Restrained stack: contact darkening from N8AO, a high-threshold bloom that only
 * catches window and lamp emissives, then tone mapping and a whisper of vignette.
 *
 * Two constraints shaped this:
 *  - Every effect takes plain-value props only. @react-three/postprocessing uses
 *    `JSON.stringify(props)` as a memo key, so handing an effect a ref — or any
 *    object R3F has tagged — throws on the circular instance graph.
 *  - The composer owns tone mapping, so the renderer is set to NoToneMapping and
 *    overall exposure rides the light rig instead. Doing both flattens the palette.
 */
export function Effects({ quality }: { quality: "high" | "low" }) {
  if (quality === "low") {
    return (
      <EffectComposer enableNormalPass={false} multisampling={0}>
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
        <SMAA />
      </EffectComposer>
    );
  }

  return (
    <EffectComposer enableNormalPass multisampling={0}>
      <N8AO
        aoRadius={1.1}
        distanceFalloff={1.4}
        intensity={1.6}
        quality="medium"
        halfRes
      />
      <Bloom
        intensity={0.42}
        luminanceThreshold={0.68}
        luminanceSmoothing={0.3}
        mipmapBlur
        radius={0.66}
      />
      {/* Khronos PBR Neutral: keeps the palette's saturation, unlike AgX. */}
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <Vignette offset={0.52} darkness={0.2} blendFunction={BlendFunction.NORMAL} />
      <SMAA />
    </EffectComposer>
  );
}
