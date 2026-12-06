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

  // The full action bank is Refresh, Open and Pin. Value and Stale stay whole,
  // and nothing overlaps the chevron or the buttons, at both panel widths.
  const expectText = {
    "en-US": { value: "97% used", stale: "Stale" },
    "zh-CN": { value: "已用 97%", stale: "已过期" },
  };
  for (const width of [360, 420]) {
    for (const [locale, copy] of Object.entries(expectText)) {
      await page.evaluate((language) => {
        const catalogs = window.__aiLimitsCatalogs;
        window.browser.i18n.getMessage = (key) => catalogs[language]?.[key]?.message ?? catalogs.en[key]?.message ?? "";
        document.documentElement.lang = language;
        window.dispatchEvent(new CustomEvent("ai-limits-locale", { detail: language }));
      }, locale);
      await page.locator(`.stale-probe[data-locale="${locale}"]`).waitFor();
      await page.evaluate((panelWidth) => {
        document.querySelector(".stale-probe").style.width = `${panelWidth}px`;
      }, width);
      const stale = await page.evaluate((expected) => {
        const row = document.querySelector(".stale-probe .compact-row");
        const nodes = {
          value: row?.querySelector(".compact-row__value"),
          stale: row?.querySelector(".compact-row__stale"),
          reset: row?.querySelector(".compact-row__reset"),
          chevron: row?.querySelector(".compact-row__chevron"),
          name: row?.querySelector(".compact-row__name"),
          plan: row?.querySelector(".compact-row__plan"),
        };
        const actions = [...(row?.querySelectorAll(".compact-row__actions button") ?? [])];
        if (!nodes.value || !nodes.stale || !nodes.reset || !nodes.chevron || !nodes.name || !nodes.plan || actions.length < 3) return null;
        const rect = (node) => {
          const box = node.getBoundingClientRect();
          return { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
        };
        const overlaps = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
        const value = rect(nodes.value);
        const staleBox = rect(nodes.stale);
        const reset = rect(nodes.reset);
        const chevron = rect(nodes.chevron);
        const name = rect(nodes.name);
        const plan = rect(nodes.plan);
        const actionBoxes = actions.map(rect);
        const reading = [value, staleBox, reset];
        return {
          texts: { value: nodes.value.textContent, stale: nodes.stale.textContent, reset: nodes.reset.textContent, plan: nodes.plan.textContent },
          value, stale: staleBox, reset, chevron, name, plan,
          actions: actionBoxes,
          hitsChevron: reading.some((box) => overlaps(box, chevron)),
          hitsAction: reading.some((box) => actionBoxes.some((action) => overlaps(box, action))),
          planHitsName: overlaps(plan, name),
          planHitsChevron: overlaps(plan, chevron),
          valueCut: nodes.value.scrollWidth > nodes.value.clientWidth + 1,
          staleCut: nodes.stale.scrollWidth > nodes.stale.clientWidth + 1,
          planCut: nodes.plan.scrollWidth > nodes.plan.clientWidth + 1,
          expected,
        };
      }, copy);
      if (!stale) {
        fail(`${width}px ${locale} stale probe did not render the reading and three actions`);
        continue;
      }
      console.log(
        `${width} ${locale} value ${stale.texts.value} ${stale.value.left.toFixed(1)}-${stale.value.right.toFixed(1)} ` +
          `stale ${stale.texts.stale} reset ${stale.reset.left.toFixed(1)}-${stale.reset.right.toFixed(1)} ` +
          `chevron ${stale.chevron.left.toFixed(1)}-${stale.chevron.right.toFixed(1)}`,
      );
      if (stale.texts.value !== copy.value) fail(`${width}px ${locale} value is "${stale.texts.value}", expected "${copy.value}"`);
      if (stale.texts.stale !== copy.stale) fail(`${width}px ${locale} stale cue is "${stale.texts.stale}", expected "${copy.stale}"`);
      if (stale.valueCut) fail(`${width}px ${locale} value is truncated`);
      if (stale.staleCut) fail(`${width}px ${locale} stale cue is truncated`);
      if (stale.hitsChevron) fail(`${width}px ${locale} reading overlaps the chevron`);
      if (stale.hitsAction) fail(`${width}px ${locale} reading overlaps an action`);
      if (stale.planHitsName) fail(`${width}px ${locale} plan overlaps the name`);
      if (stale.planHitsChevron) fail(`${width}px ${locale} plan overlaps the chevron`);
      if (stale.planCut) fail(`${width}px ${locale} plan "${stale.texts.plan}" is truncated`);
    }
  }

  const stale = await page.evaluate(() => {
    const row = document.querySelector(".stale-probe .compact-row");
    const disclosure = row?.querySelector(".compact-row__disclosure");
    const reset = row?.querySelector(".compact-row__reset");
    const staleText = row?.querySelector(".compact-row__stale");
    const chevron = row?.querySelector(".compact-row__chevron");
    const refresh = row?.querySelector(".compact-row__action");
    if (!disclosure || !reset || !staleText || !chevron || !refresh) return null;
    const rect = (node) => {
      const box = node.getBoundingClientRect();
      return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height };
    };
    const overlaps = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    const disclosureBox = rect(disclosure);
    const resetBox = rect(reset);
    const chevronBox = rect(chevron);
    const refreshBox = rect(refresh);
    return {
      disclosure: disclosureBox,
      reset: resetBox,
      stale: rect(staleText),
      chevron: chevronBox,
      refresh: refreshBox,
      resetHitsChevron: overlaps(resetBox, chevronBox),
      resetHitsRefresh: overlaps(resetBox, refreshBox),
      staleHitsChevron: overlaps(rect(staleText), chevronBox),
    };
  });
  if (!stale) {
    fail("stale probe did not render a reset, chevron, and refresh");
  } else {
    console.log(
      `stale reset ${stale.reset.left.toFixed(1)}-${stale.reset.right.toFixed(1)} ` +
        `chevron ${stale.chevron.left.toFixed(1)}-${stale.chevron.right.toFixed(1)} ` +
        `refresh ${stale.refresh.left.toFixed(1)} disclosure ${stale.disclosure.width.toFixed(1)}x${stale.disclosure.height.toFixed(1)}`,
    );
    if (stale.disclosure.width < 1 || stale.disclosure.height < 1) {
      fail(`expanded disclosure box is ${stale.disclosure.width}x${stale.disclosure.height}`);
    }
    if (stale.resetHitsChevron) {
      fail(`reset ${stale.reset.left.toFixed(1)}-${stale.reset.right.toFixed(1)} overlaps chevron ${stale.chevron.left.toFixed(1)}-${stale.chevron.right.toFixed(1)}`);
    }
    if (stale.resetHitsRefresh) {
      fail(`reset ${stale.reset.left.toFixed(1)}-${stale.reset.right.toFixed(1)} overlaps refresh ${stale.refresh.left.toFixed(1)}-${stale.refresh.right.toFixed(1)}`);
    }
    if (stale.staleHitsChevron) {
      fail("stale label overlaps the chevron");
    }
    const sameLine = stale.reset.top < stale.chevron.bottom - 0.5 && stale.chevron.top < stale.reset.bottom - 0.5;
    if (sameLine && stale.reset.right > stale.chevron.left + 0.5) {
      fail(`reset ends at ${stale.reset.right.toFixed(1)}, past the chevron at ${stale.chevron.left.toFixed(1)}`);
    }
  }

  // Tab reaches the disclosure before the actions, and Enter collapses it.
  // The page stand-in keeps the "{label}" token, so match the control itself.
  const probe = page.locator(".stale-probe");
  const disclosure = probe.locator(".compact-row__disclosure");
  const refresh = probe.locator(".compact-row__action");
  await disclosure.focus();
  const focused = await page.evaluate(() => document.activeElement?.className ?? "");
  if (!focused.includes("compact-row__disclosure")) {
    fail(`disclosure did not take focus (active: ${focused})`);
  }
  await page.keyboard.press("Tab");
  const afterTab = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
  if (afterTab !== "Refresh Personal") {
    fail(`Tab from the disclosure landed on ${afterTab}, expected Refresh Personal`);
  }
  await page.keyboard.press("Shift+Tab");
  const afterShift = await page.evaluate(() => document.activeElement?.className ?? "");
  if (!afterShift.includes("compact-row__disclosure")) {
    fail(`Shift+Tab from Refresh skipped the disclosure (active: ${afterShift})`);
  }
  await page.keyboard.press("Enter");
  const expanded = await disclosure.getAttribute("aria-expanded");
  if (expanded !== "false") {
    fail(`Enter left the disclosure aria-expanded=${expanded}`);
  }
  if (await refresh.count()) {
    fail("Enter did not remove the expanded actions");
  }
}
