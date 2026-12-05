/**
 * Removing the last connection from Settings -> Manage lands on the First Run
 * heading, the same place the Overview path lands.
 */
export const page = "last-disconnect";
export const viewport = { width: 420, height: 900 };

export async function run({ page, fail }) {
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Open Claude" }).click();
  await page.getByRole("button", { name: "Disconnect Claude" }).click();
  await page.getByRole("button", { name: "Confirm disconnect Claude" }).click();

  const heading = page.getByRole("heading", { name: "Connect your providers" });
  if ((await heading.count()) !== 1) {
    fail("final disconnect did not show the First Run heading");
    return;
  }
  const focused = await heading.evaluate((node) => node === document.activeElement);
  if (!focused) fail("First Run heading is not focused after the final disconnect");
  if ((await page.getByRole("heading", { name: "Settings" }).count()) !== 0) {
    fail("Settings stayed open after the last connection was removed");
  }
}
