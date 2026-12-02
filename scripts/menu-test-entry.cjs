/** Gameplay harnesses enter from the real main menu; no autoplay flag. */
exports.enterJourney = async function (page) {
  await page.waitForFunction(
    () => {
      const a = window.__AR0XIA_RUNTIME__?.app;
      return (
        a &&
        (a.menu?.state === "Playing" ||
          (!a.menu && a.state === "running") ||
          document.querySelector(".menu-title"))
      );
    },
    {},
    { timeout: 90000 },
  );
  if (await page.locator(".menu-title").count()) {
    await page
      .locator(".menu-title .menu-main-nav button:not(:disabled)")
      .first()
      .focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(
      () => window.__AR0XIA_RUNTIME__?.app.menu?.state === "Playing",
      {},
      { timeout: 90000 },
    );
  }
};
exports.settings = async function (page) {
  const state = await page.evaluate(
    () => window.__AR0XIA_RUNTIME__?.app.menu?.state,
  );
  if (state === "Settings") return;
  if (state === "Playing") await page.keyboard.press("Escape");
  await page.getByRole("menuitem", { name: /Settings/ }).click();
  await page.waitForSelector(".menu-settings");
};
exports.cycleQuality = async function (page) {
  const select = page.getByLabel("Quality preset");
  const current = await select.inputValue(),
    order = ["low", "medium", "high", "ultra"];
  await select.selectOption(order[(order.indexOf(current) + 1) % order.length]);
  await page.locator(".menu-dialog .primary").click();
};
exports.setScale = async function (page, value) {
  const input = page.getByRole("slider", {
    name: "Internal resolution",
    exact: true,
  });
  await input.fill(String(value));
  await page.locator(".menu-dialog .primary").click();
};
exports.mute = async function (page) {
  await page.getByRole("tab", { name: "Audio", exact: true }).click();
  await page
    .getByRole("switch", { name: "Mute all audio", exact: true })
    .check();
};
exports.leaveSettings = async function (page) {
  await page.keyboard.press("Escape");
  if (
    await page.evaluate(
      () => window.__AR0XIA_RUNTIME__?.app.menu?.state === "Paused",
    )
  )
    await page.keyboard.press("Escape");
};
