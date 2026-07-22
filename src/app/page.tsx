"use client";

import { Suspense, useEffect, useState, Component, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, Bounds, Center, useGLTF, Html } from "@react-three/drei";

/**
 * Minimal sanity-check homepage for the SimCity benchmark starter.
 * It reads catalog.json, loads ONE asset, and renders it in a small R3F canvas
 * with lighting + orbit controls. This is only a starter — replace it freely.
 */

type CatalogAsset = {
  id: string;
  name: string;
  path: string;
  scale?: number;
  rotationY?: number;
};

type Catalog = {
  buildings?: CatalogAsset[];
  roads?: CatalogAsset[];
  vehicles?: CatalogAsset[];
  environment?: CatalogAsset[];
};

function pickAsset(catalog: Catalog): CatalogAsset | null {
  return (
    catalog.buildings?.[0] ??
    catalog.vehicles?.[0] ??
    catalog.environment?.[0] ??
    catalog.roads?.[0] ??
    null
  );
}

function Model({ asset }: { asset: CatalogAsset }) {
  const { scene } = useGLTF(asset.path);
  return (
    <Center>
      <primitive
        object={scene}
        scale={asset.scale ?? 1}
        rotation={[0, asset.rotationY ?? 0, 0]}
      />
    </Center>
  );
}

class ModelErrorBoundary extends Component<
  { children: ReactNode; onError: () => void },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

export default function Home() {
  const [asset, setAsset] = useState<CatalogAsset | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/assets/city/catalog.json")
      .then((res) => {
        if (!res.ok) throw new Error(`catalog.json ${res.status}`);
        return res.json();
      })
      .then((catalog: Catalog) => {
        const chosen = pickAsset(catalog);
        if (!chosen) throw new Error("No assets found in catalog.json");
        setAsset(chosen);
      })
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : "Failed to load catalog"),
      );
  }, []);

  return (
    <main
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <header style={{ padding: "16px 20px", pointerEvents: "none" }}>
        <h1 style={{ fontSize: 20, fontWeight: 600 }}>
          AI SimCity Benchmark Starter
        </h1>
        {asset && (
          <p style={{ fontSize: 13, opacity: 0.6 }}>Loaded asset: {asset.name}</p>
        )}
      </header>

      <div style={{ flex: 1, minHeight: 0 }}>
        {error ? (
          <ErrorMessage message={error} />
        ) : (
          <Canvas camera={{ position: [4, 3, 5], fov: 50 }}>
            <ambientLight intensity={0.7} />
            <directionalLight position={[5, 8, 5]} intensity={1.2} />
            <directionalLight position={[-5, 3, -5]} intensity={0.3} />
            <gridHelper args={[20, 20, "#2a3140", "#1a1f28"]} />
            {asset && (
              <ModelErrorBoundary
                onError={() => setError(`Could not load model: ${asset.path}`)}
              >
                <Suspense fallback={<Loader />}>
                  <Bounds fit clip observe margin={1.2}>
                    <Model asset={asset} />
                  </Bounds>
                </Suspense>
              </ModelErrorBoundary>
            )}
            <OrbitControls makeDefault />
          </Canvas>
        )}
      </div>
    </main>
  );
}

function Loader() {
  return (
    <Html center>
      <div style={{ fontSize: 14, opacity: 0.7 }}>Loading model…</div>
    </Html>
  );
}

function ErrorMessage({ message }: { message: string }) {
  return (
    <div
      style={{
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        textAlign: "center",
      }}
    >
      <div>
        <p style={{ fontSize: 16, fontWeight: 600, color: "#ff6b6b" }}>
          Failed to load asset
        </p>
        <p style={{ fontSize: 13, opacity: 0.7, marginTop: 8 }}>{message}</p>
      </div>
    </div>
  );
}
