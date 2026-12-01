import { PageHeader, PageFooter } from "../components/PageChrome";
import { Button, node } from "../components/Button";
import { Slider } from "../components/Slider";
import { Toggle } from "../components/Toggle";
import { Dropdown } from "../components/Dropdown";
import { Tabs } from "../components/Tabs";
import { Modal } from "../components/Modal";
import { KeybindRow } from "../components/KeybindRow";
import { DEFAULT_KEY_BINDINGS } from "../../../core/input/InputActions";
import type { BindingAction } from "../Keybindings";
import type { MenuSettings } from "../SettingsStore";
import type { Screen, ScreenContext } from "../MenuTypes";
import { downloadSave, importSave } from "./SavesScreen";
export function SettingsScreen(c: ScreenContext): Screen {
  const root = node("section", "menu-page menu-settings menu-glass"),
    content = node("div", "menu-settings-content");
  content.id = "menu-settings-panel";
  content.tabIndex = 0;
  content.setAttribute("role", "tabpanel");
  const pct = (n: number) => `${Math.round(n * 100)}%`,
    set = (patch: Partial<MenuSettings>) => c.settings.set(patch);
  let disposed = false;
  const off = c.settings.subscribe((s) => {
    for (const row of content.querySelectorAll<HTMLElement>(".menu-keybind")) {
      const action = row.dataset.action as BindingAction;
      row
        .querySelector(".menu-button-label")
        ?.replaceChildren(s.bindings[action].join(" / "));
    }
  });
  const render = (tab: string) => {
    const s = c.settings.value;
    content.replaceChildren();
    content.setAttribute("aria-labelledby", `menu-tab-${tab}`);
    const descriptions: Record<string, string> = {
      Graphics: "Balance clarity and performance for your display.",
      Audio: "Set the sound of your journey.",
      Controls: "Camera feel, movement and custom bindings.",
      Gameplay: "World pacing and in-game feedback.",
      Accessibility: "Readability, motion and visual comfort.",
      Data: "Manage local storage and portable backups.",
    };
    const heading = node("header", "menu-settings-heading");
    heading.append(node("h2", "", tab), node("p", "", descriptions[tab] ?? ""));
    content.append(heading);

    const toggle = (
      label: string,
      key: {
        [K in keyof MenuSettings]: MenuSettings[K] extends boolean ? K : never;
      }[keyof MenuSettings],
    ) => Toggle(label, s[key], (v) => set({ [key]: v }));
    if (tab === "Graphics")
      content.append(
        node(
          "p",
          "menu-section-note",
          `LIVE RENDERER · ${c.ports.backend().toUpperCase()} · changes preview behind this panel`,
        ),
        Dropdown(
          "Quality preset",
          s.preset,
          ["low", "medium", "high", "ultra"],
          (v) => c.risky({ preset: v as MenuSettings["preset"] }),
        ),
        Slider(
          "Internal resolution",
          s.resolutionScale,
          0.5,
          1.25,
          0.05,
          (v) => c.risky({ resolutionScale: v }),
          pct,
        ),
        Slider(
          "Field of view",
          s.fov,
          38,
          85,
          1,
          (v) => set({ fov: v }),
          (v) => `${v}°`,
        ),
        Dropdown(
          "Frame limit",
          String(s.fpsCap),
          ["0", "30", "60", "120", "144"],
          (v) => set({ fpsCap: Number(v) }),
        ),
        toggle("Diagnostics overlay · F3", "diagnostics"),
        Toggle("Force WebGL2 · applies next launch", s.forceWebGL2, (v) => {
          set({ forceWebGL2: v });
          c.announce("Backend saved. Relaunch the page to change renderer.");
        }),
        node(
          "p",
          "menu-muted",
          "0 = browser refresh rate. Low disables menu blur and motes. Reduce motion stops the scenic camera. Risky changes revert after ten seconds unless kept.",
        ),
      );
    if (tab === "Audio")
      content.append(
        toggle("Mute all audio", "muted"),
        Slider(
          "Master volume",
          s.master,
          0,
          1,
          0.05,
          (v) => set({ master: v }),
          pct,
        ),
        Slider(
          "Music · Prototype, no soundtrack shipped",
          s.music,
          0,
          1,
          0.05,
          (v) => set({ music: v }),
          pct,
        ),
        Slider("Combat SFX", s.sfx, 0, 1, 0.05, (v) => set({ sfx: v }), pct),
        Slider(
          "World ambience",
          s.ambience,
          0,
          1,
          0.05,
          (v) => set({ ambience: v }),
          pct,
        ),
        Slider(
          "Interface chimes",
          s.ui,
          0,
          1,
          0.05,
          (v) => set({ ui: v }),
          pct,
        ),
        node(
          "p",
          "menu-muted",
          "Procedural synthesis only. World ambience contains wind, forest, water, settlement and day/night wildlife layers. Music preference is reserved; it does not generate a fake soundtrack.",
        ),
      );
    if (tab === "Controls") {
      content.append(
        Slider(
          "Mouse sensitivity",
          s.sensitivity,
          0.2,
          3,
          0.1,
          (v) => set({ sensitivity: v }),
          (v) => `${v.toFixed(1)}×`,
        ),
        toggle("Invert camera Y", "invertY"),
        toggle("Hold lock-on instead of toggle", "lockHold"),
        toggle("Hold walk-toggle key (CapsLock by default)", "walkHold"),
        node(
          "p",
          "menu-muted",
          "Choose an action, then press a key or mouse button. Conflicts offer swap or cancel. Menu keys remain reserved.",
        ),
      );
      for (const action of Object.keys(DEFAULT_KEY_BINDINGS) as BindingAction[])
        content.append(
          KeybindRow(
            action,
            () => c.settings.value.bindings,
            (v) => set({ bindings: v }),
            c.host,
          ),
        );
      content.append(
        Button("Reset all bindings", () => {
          set({ bindings: structuredClone(DEFAULT_KEY_BINDINGS) });
          render("Controls");
        }),
      );
    }
    if (tab === "Gameplay")
      content.append(
        toggle("Floating damage numbers", "damageNumbers"),
        Slider(
          "Day length · real minutes",
          s.dayMinutes,
          1,
          120,
          1,
          (v) => set({ dayMinutes: v }),
          (v) => `${v} min`,
        ),
        toggle("Tutorial & navigation hints", "hints"),
        node(
          "p",
          "menu-muted",
          "Camera shake: not present in the current camera. Automatic target acquisition: Prototype, manual lock-on remains unchanged. These are not inert toggles.",
        ),
      );
    if (tab === "Accessibility")
      content.append(
        Slider(
          "Interface scale",
          s.uiScale,
          0.8,
          1.5,
          0.05,
          (v) => set({ uiScale: v }),
          pct,
        ),
        toggle("Reduce motion", "reduceMotion"),
        toggle("High contrast panels", "highContrast"),
        toggle("Colorblind-safe accent", "safeAccent"),
        Slider(
          "Subtitle size",
          s.subtitleSize,
          0.8,
          1.5,
          0.05,
          (v) => set({ subtitleSize: v }),
          pct,
        ),
        toggle("Readable system font", "readableFont"),
        node(
          "p",
          "menu-muted",
          "OS reduced-motion preference is always respected. Readable mode uses Verdana/system sans; it is not a claim of clinical dyslexia support.",
        ),
      );
    if (tab === "Data") {
      content.append(
        node(
          "p",
          "",
          "Saves stay on this device. Export a copy before clearing browser data.",
        ),
        Button("Export current journey", () => {
          void c.saves
            .exportJSON("current")
            .then(downloadSave)
            .catch((e) => c.announce(String(e)));
        }),
        importSave(c),
      );
      const usage = node("p", "menu-muted", "Storage estimate unavailable"),
        meter = node("meter");
      meter.min = 0;
      meter.max = 1;
      meter.value = 0;
      meter.setAttribute("aria-label", "Origin storage usage");
      void navigator.storage
        ?.estimate()
        .then((e) => {
          if (disposed) return;
          usage.textContent = `Origin storage: ${((e.usage ?? 0) / 1048576).toFixed(2)} MiB / ${((e.quota ?? 0) / 1048576).toFixed(0)} MiB estimated quota`;
          meter.max = e.quota || 1;
          meter.value = e.usage ?? 0;
        })
        .catch(() => {});
      content.append(
        usage,
        meter,
        Button(
          "Wipe journey data",
          () => {
            const d = Modal(
              c.host,
              "Erase local journeys?",
              "Type AR0XIA to confirm. Current and backup gameplay checkpoints are removed; preferences are retained.",
              () => {
                if (input.value !== "AR0XIA") {
                  c.announce("Nothing erased: confirmation text did not match");
                  return;
                }
                void c.ports
                  .newJourney(false)
                  .catch((e) => c.announce(String(e)));
              },
              "Erase & restart",
            );
            const input = node("input");
            input.type = "text";
            input.placeholder = "Type AR0XIA";
            input.setAttribute("aria-label", "Type AR0XIA to confirm wipe");
            d.root.querySelector(".menu-dialog-actions")?.before(input);
          },
          "danger",
        ),
      );
    }
  };
  const layout = node("div", "menu-settings-layout");
  layout.append(
    Tabs(
      ["Graphics", "Audio", "Controls", "Gameplay", "Accessibility", "Data"],
      render,
    ),
    content,
  );
  root.append(
    PageHeader(
      "settings-2",
      "SYSTEM PREFERENCES",
      "Settings",
      "Display, audio and controls. Preferences save automatically.",
    ),
    layout,
    PageFooter(c.back, "Changes saved on this device"),
  );
  render("Graphics");
  return {
    root,
    dispose: () => {
      disposed = true;
      off();
    },
  };
}
