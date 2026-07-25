import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // The react-three-fiber render loop sits deliberately outside React's rendering
    // model: `useFrame` runs every frame and mutates long-lived GPU resources
    // (materials, geometries, instance buffers) in place. The React Compiler's
    // immutability/ref rules assume React-managed state and flag that pattern
    // wholesale — obeying them here would mean reallocating GPU objects every frame.
    // They stay enabled everywhere else, including all UI and simulation code.
    files: ["src/game/three/**"],
    rules: {
      "react-hooks/immutability": "off",
      "react-hooks/refs": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
