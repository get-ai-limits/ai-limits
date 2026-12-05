/**
 * The provider page's gear scrolls that account's Manage row into view and
 * focuses Rename. It does not open Settings. Settings opened from the
 * Overview header still highlights nothing. Reduced motion scrolls without
 * a smooth animation.
 */
export const page = "settings-provider-target";
export const viewport = { width: 420, height: 640 };

const TARGET = "Demo relay A";
const ROW = "#manage-account-newapi-default";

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

async function openManageFromProvider(page) {
  const expand = page.getByRole("button", { name: `Expand New API ${TARGET}` });
  if (await expand.count()) await expand.click();
  await page.getByRole("button", { name: `Open ${TARGET} details` }).click();
  await page.evaluate(() => {
    const calls = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function scrollIntoView(arg) {
      calls.push(arg);
      return original.call(this, arg);
    };
    window.__manageScrolls = calls;
  });
  await page.getByRole("button", { name: `Manage ${TARGET}` }).click();
  await page.getByRole("region", { name: "Manage" }).waitFor();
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
    await openManageFromProvider(page);
    if (await page.getByRole("region", { name: "Provider settings" }).count()) {
      fail(`${colorScheme}: the gear opened Settings`);
    }
    try {
      await page.waitForFunction((selector) => {
        const row = document.querySelector(selector);
        if (!row) return false;
        const box = row.getBoundingClientRect();
        return box.top >= -1 && box.bottom <= window.innerHeight + 1;
      }, ROW, { timeout: 3000 });
    } catch {
      const box = await page.locator(ROW).boundingBox();
      fail(`${colorScheme}: Manage row did not scroll into view ${JSON.stringify(box)}`);
    }

    const box = await page.locator(ROW).boundingBox();
    const viewport = page.viewportSize();
    if (!rowInView(box, viewport)) {
      fail(`${colorScheme}: Manage row is outside the viewport ${JSON.stringify(box)}`);
    }
    const focused = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
    if (focused !== `Rename ${TARGET}`) {
      fail(`${colorScheme}: focus is ${focused ?? "none"}`);
    }
    const scrolled = await page.evaluate(() => window.__manageScrolls?.at(-1)?.behavior);
    if (scrolled !== "smooth") {
      fail(`${colorScheme}: scroll behavior is ${scrolled ?? "missing"}`);
    }
    if (await page.locator(".settings-provider-row--target").count()) {
      fail(`${colorScheme}: the gear highlighted a Settings row`);
    }

    await returnToOverview(page);
  }

  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await openManageFromProvider(page);
  const reduced = await page.evaluate((selector) => {
    const row = document.querySelector(selector);
    if (!row) return null;
    const box = row.getBoundingClientRect();
    return {
      top: box.top,
      bottom: box.bottom,
      behavior: window.__manageScrolls?.at(-1)?.behavior ?? "",
      focused: document.activeElement?.getAttribute("aria-label") ?? "",
      settings: document.querySelector(".settings-provider-row--target") !== null,
    };
  }, ROW);
  if (!reduced) {
    fail("reduced motion: Manage row is missing");
  } else {
    if (reduced.behavior !== "auto") {
      fail(`reduced motion: scroll behavior is ${reduced.behavior}`);
    }
    if (reduced.top < -1 || reduced.bottom > 641) {
      fail(`reduced motion: row is outside the viewport (${reduced.top}, ${reduced.bottom})`);
    }
    if (reduced.focused !== `Rename ${TARGET}`) {
      fail(`reduced motion: focus is ${reduced.focused || "none"}`);
    }
    if (reduced.settings) {
      fail("reduced motion: the gear highlighted a Settings row");
    }
  }
}
