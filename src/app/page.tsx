import { CityGame } from "@/game/CityGame";

export default async function Home({ searchParams }: { searchParams: Promise<{ seed?: string | string[] }> }) {
  const params = await searchParams;
  const rawSeed = Array.isArray(params.seed) ? params.seed[0] : params.seed;
  const parsed = Number.parseInt(rawSeed ?? "42", 10);
  const seed = Number.isFinite(parsed) ? Math.abs(parsed) % 1_000_000 : 42;
  return <CityGame seed={seed} />;
}
