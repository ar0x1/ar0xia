import { SettingsStore } from "./ui/menu/SettingsStore";
import { browserSettingsStore } from "./persistence/ClientSettings";
import "./styles/main.css";
import { resolveEngineConfig } from "./config/EngineConfig";
import { EngineApp } from "./core/EngineApp";

declare global {
  interface Window {
    __AR0XIA_RUNTIME__?: {
      readonly app: EngineApp;
      getSnapshot: () => Record<string, unknown>;
    };
  }
}

async function bootstrap(): Promise<void> {
  const canvasHost = document.getElementById("ar0xia-canvas-host");
  const uiHost = document.getElementById("ar0xia-ui-layer");

  if (!canvasHost || !uiHost) {
    throw new Error(
      "AR0XIA bootstrap failed: missing #ar0xia-canvas-host or #ar0xia-ui-layer mount elements.",
    );
  }

  const isCoarsePointer =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;

  const menuSettings = new SettingsStore();
  await menuSettings.load(browserSettingsStore().load());
  const search = new URLSearchParams(window.location.search);
  if (menuSettings.value.forceWebGL2 && !search.has("backend"))
    search.set("backend", "webgl2");
  const config = resolveEngineConfig(
    `?${search}`,
    isCoarsePointer,
    menuSettings.value.preset,
  );
  if (search.has("preset")) menuSettings.value.preset = config.initialPreset;
  if (search.has("fov"))
    menuSettings.value.fov = config.runtime.initialCameraFovDeg;
  if (search.has("debug"))
    menuSettings.value.diagnostics = config.development.debugOverlayVisible;
  const app = new EngineApp(config, { canvasHost, uiHost, menuSettings });

  window.__AR0XIA_RUNTIME__ = {
    app,
    getSnapshot: () => app.getRuntimeInspectionSnapshot(),
  };

  const cleanup = (): void => {
    app.shutdown();
    if (window.__AR0XIA_RUNTIME__?.app === app) {
      delete window.__AR0XIA_RUNTIME__;
    }
  };

  window.addEventListener("beforeunload", cleanup, { once: true });
  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      window.removeEventListener("beforeunload", cleanup);
      cleanup();
    });
  }

  await app.bootAndStart();
}

void bootstrap().catch((err: unknown) => {
  console.error("[AR0XIA] Fatal startup failure:", err);
});
