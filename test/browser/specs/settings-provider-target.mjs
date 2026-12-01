/**
 * Opening Settings from a provider page scrolls that provider's row into view,
 * highlights it, and focuses its first control. Opening Settings from the
 * Overview header does neither. Both paths run in light and dark; reduced
 * motion keeps a static highlight.
 */
export const page = "settings-provider-target";
export const viewport = { width: 420, height: 640 };

const TARGET = "Demo relay A";

async function returnToOverview(page) {
  for (let step = 0; step < 4; step += 1) {
    if (await page.getByRole("region", { name: "Overview" }).count()) return;
    await page.locator(".page-header__back").click();
  }
}

async function openFromOverview(page) {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("region", { name: "Provider settings" }).waitFor();
}

async function openFromProvider(page) {
  await page.getByRole("button", { name: `Open ${TARGET} details` }).click();
  await page.getByRole("button", { name: `Settings for ${TARGET}` }).click();
  await page.getByRole("region", { name: "Provider settings" }).waitFor();
}

function rowInView(box, viewport) {
  return box
    && box.y >= -1
    && box.y + box.height <= viewport.height + 1;
}

export async function run({ page, fail }) {
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme, reducedMotion: "no-preference" });
    await returnToOverview(page);
    await openFromOverview(page);

    const overviewTarget = await page.locator(".settings-provider-row--target").count();
    if (overviewTarget !== 0) {
      fail(`${colorScheme}: Overview Settings highlighted a provider row`);
    }
    const overviewScroll = await page.evaluate(() => window.scrollY);
    if (overviewScroll !== 0) {
      fail(`${colorScheme}: Overview Settings opened scrolled to ${overviewScroll}`);
    }
    const overviewFocus = await page.evaluate(() =>
      document.activeElement?.closest("[data-settings-instance]")?.getAttribute("data-settings-instance")
      ?? "",
    );
    if (overviewFocus) {
      fail(`${colorScheme}: Overview Settings focused ${overviewFocus}`);
    }

    await returnToOverview(page);
    await openFromProvider(page);
    try {
      await page.waitForFunction(() => {
        const row = document.querySelector("[data-settings-instance='newapi:default']");
        if (!row) return false;
        const box = row.getBoundingClientRect();
        return window.scrollY > 0 && box.top >= -1 && box.bottom <= window.innerHeight + 1;
      }, { timeout: 3000 });
    } catch {
      const box = await page.locator("[data-settings-instance='newapi:default']").boundingBox();
      fail(`${colorScheme}: provider row did not scroll into view ${JSON.stringify(box)}`);
    }

    const row = page.locator("[data-settings-instance='newapi:default']");
    const box = await row.boundingBox();
    const viewport = page.viewportSize();
    if (!rowInView(box, viewport)) {
      fail(`${colorScheme}: provider row is outside the viewport ${JSON.stringify(box)}`);
    }
    const focused = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
    if (focused !== `Rename ${TARGET}`) {
      fail(`${colorScheme}: focus is ${focused ?? "none"}`);
    }
    const paint = await page.evaluate(() => {
      const target = document.querySelector(".settings-provider-row--target");
      const other = document.querySelector(
        ".settings-provider-list li:not(.settings-provider-row--target)",
      );
      if (!target || !other) return null;
      const targetStyle = getComputedStyle(target);
      const otherStyle = getComputedStyle(other);
      return {
        targetBackground: targetStyle.backgroundColor,
        otherBackground: otherStyle.backgroundColor,
        animationName: targetStyle.animationName,
      };
    });
    if (!paint) {
      fail(`${colorScheme}: highlighted row is missing`);
    } else {
      if (paint.targetBackground === paint.otherBackground) {
        fail(`${colorScheme}: highlight matches the other rows (${paint.targetBackground})`);
      }
      if (paint.animationName !== "settings-provider-target") {
        fail(`${colorScheme}: animation is ${paint.animationName}`);
      }
    }

    await returnToOverview(page);
  }

  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await openFromProvider(page);
  const reduced = await page.evaluate(() => {
    const target = document.querySelector(".settings-provider-row--target");
    if (!target) return null;
    const style = getComputedStyle(target);
    const box = target.getBoundingClientRect();
    return {
      animationName: style.animationName,
      background: style.backgroundColor,
      top: box.top,
      bottom: box.bottom,
      scrollY: window.scrollY,
    };
  });
  if (!reduced) {
    fail("reduced motion: highlighted row is missing");
  } else {
    if (reduced.animationName !== "none") {
      fail(`reduced motion: animation is ${reduced.animationName}`);
    }
    if (reduced.background === "rgba(0, 0, 0, 0)" || reduced.background === "transparent") {
      fail("reduced motion: highlight has no background");
    }
    if (reduced.top < -1 || reduced.bottom > 641) {
      fail(`reduced motion: row is outside the viewport (${reduced.top}, ${reduced.bottom})`);
    }
    if (reduced.scrollY <= 0) {
      fail("reduced motion: provider Settings did not scroll the page");
    }
  }
  const focused = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
  if (focused !== `Rename ${TARGET}`) {
    fail(`reduced motion: focus is ${focused ?? "none"}`);
  }

  await page.waitForFunction(
    () => document.querySelector(".settings-provider-row--target") === null,
    { timeout: 4000 },
  );
}
