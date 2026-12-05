/**
 * Measures the two layout findings Chromium caught at a 360px panel.
 * A hidden Arrange row uses the muted identity color at full opacity, and an
 * 83-character label keeps the Hidden mark inside the panel. A long plan
 * ellipsizes before the account name loses any text.
 */
export const page = "layout-360";
export const viewport = { width: 360, height: 900 };

function box(node) {
  const rect = node.getBoundingClientRect();
  return { left: rect.left, right: rect.right, width: rect.width };
}

export async function run({ page, fail }) {
  await page.getByRole("button", { name: "Open arrange" }).click();
  await page.getByRole("button", { name: "Arrange providers" }).click();

  const measured = await page.evaluate(() => {
    const hidden = document
      .querySelector(".arrange-row--hidden")
      ?.querySelector(".arrange-row__name");
    const visible = [...document.querySelectorAll(".arrange-row:not(.arrange-row--hidden)")]
      .find((row) => row.querySelector(".arrange-row__name"))
      ?.querySelector(".arrange-row__name");
    const mark = document.querySelector(".arrange-row__hidden");
    const row = document.querySelector(".arrange-row--hidden");
    const toggle = row?.querySelector(".arrange-row__toggle");
    const panel = document.querySelector(".cockpit");
    if (!hidden || !visible || !mark || !toggle || !panel) return null;
    const style = getComputedStyle(hidden);
    const panelRight = panel.getBoundingClientRect().right;
    return {
      hiddenColor: style.color,
      hiddenOpacity: style.opacity,
      visibleColor: getComputedStyle(visible).color,
      markRight: mark.getBoundingClientRect().right,
      toggleRight: toggle.getBoundingClientRect().right,
      panelRight,
    };
  });
  if (!measured) {
    fail("hidden arrange row did not render");
    return;
  }
  if (measured.hiddenOpacity !== "1") {
    fail(`hidden identity opacity is ${measured.hiddenOpacity}, expected 1`);
  }
  if (measured.hiddenColor !== "rgb(107, 107, 107)") {
    fail(`hidden identity color is ${measured.hiddenColor}, expected muted rgb(107, 107, 107)`);
  }
  if (measured.hiddenColor === measured.visibleColor) {
    fail("hidden identity uses the same color as a visible identity");
  }
  if (measured.panelRight > 361) {
    fail(`cockpit is ${measured.panelRight}px wide in a 360px viewport`);
  }
  if (measured.markRight > measured.panelRight + 0.5) {
    fail(`Hidden mark ends at ${measured.markRight}, past the panel at ${measured.panelRight}`);
  }
  if (measured.toggleRight > measured.panelRight + 0.5) {
    fail(`switch ends at ${measured.toggleRight}, past the panel at ${measured.panelRight}`);
  }

  const shortPlan = await page.evaluate(() => {
    const row = document.querySelector('[aria-label="Cursor Work"]');
    const plan = row?.querySelector(".compact-row__plan");
    if (!(plan instanceof HTMLElement)) return null;
    const probe = plan.cloneNode(true);
    probe.style.cssText = "position:absolute;visibility:hidden;width:auto;min-width:max-content;flex:0 0 auto";
    plan.parentElement.append(probe);
    const full = probe.getBoundingClientRect().width;
    probe.remove();
    const box = plan.getBoundingClientRect();
    return { width: box.width, full, text: plan.textContent };
  });
  if (!shortPlan) {
    fail("short plan row did not render");
  } else if (shortPlan.width < shortPlan.full - 1) {
    fail(
      `plan "${shortPlan.text}" is ${shortPlan.width.toFixed(1)}px of its ${shortPlan.full.toFixed(1)}px at a normal width`,
    );
  }

  const yieldOrder = await page.evaluate(() => {
    const row = document.querySelector('[aria-label="ChatGPT Personal account nickname"]');
    const name = row?.querySelector(".compact-row__name");
    const plan = row?.querySelector(".compact-row__plan");
    if (!(name instanceof HTMLElement) || !(plan instanceof HTMLElement)) return null;
    const full = (node) => {
      const probe = node.cloneNode(true);
      probe.style.position = "absolute";
      probe.style.visibility = "hidden";
      probe.style.minWidth = "max-content";
      probe.style.width = "auto";
      probe.style.flex = "0 0 auto";
      node.parentElement.append(probe);
      const width = probe.getBoundingClientRect().width;
      probe.remove();
      return width;
    };
    return {
      nameWidth: name.getBoundingClientRect().width,
      nameFull: full(name),
      planWidth: plan.getBoundingClientRect().width,
      planFull: full(plan),
    };
  });
  if (!yieldOrder) {
    fail("compact row did not render a name and a plan");
    return;
  }
  const nameLost = yieldOrder.nameFull - yieldOrder.nameWidth;
  const planLost = yieldOrder.planFull - yieldOrder.planWidth;
  console.log(
    `measured short plan ${shortPlan.width.toFixed(1)}/${shortPlan.full.toFixed(1)} ` +
      `name ${yieldOrder.nameWidth.toFixed(1)}/${yieldOrder.nameFull.toFixed(1)} ` +
      `plan ${yieldOrder.planWidth.toFixed(1)}/${yieldOrder.planFull.toFixed(1)}`,
  );
  if (nameLost > 1 && planLost < yieldOrder.planFull - 1) {
    fail(
      `name lost ${nameLost.toFixed(1)}px of ${yieldOrder.nameFull.toFixed(1)}px while the plan kept ${yieldOrder.planWidth.toFixed(1)}px of ${yieldOrder.planFull.toFixed(1)}px`,
    );
  }
}
