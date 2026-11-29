import { readFileSync } from "node:fs";
/** Route the real, texture-free imported kit in existing environment regressions. */
export function importedSceneryResponse(url: string): Response | null {
  return url.includes("scenery-kit.glb")
    ? new Response(
        new Uint8Array(readFileSync("public/assets/models/scenery-kit.glb")),
      )
    : null;
}
