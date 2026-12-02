import { vi } from "vitest";
import { readFileSync } from "node:fs";
/** Route the real, texture-free imported kit in existing environment regressions. */
export function importedSceneryResponse(url: string): Response | null {
  // Node structure tests do not decode pixels; real decode is verified in Chromium.
  vi.stubGlobal("self", globalThis);
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => ({ width: 192, height: 64, close() {} })),
  );
  if (url.startsWith("blob:")) return new Response(new Uint8Array());
  return url.includes("scenery-kit.glb")
    ? new Response(
        new Uint8Array(readFileSync("public/assets/models/scenery-kit.glb")),
      )
    : null;
}
