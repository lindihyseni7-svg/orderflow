import { expect, test } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bars } from "../core/barcode";

// A small film with a barcode in it takes the place of the camera: the label of a desk lamp, a little gray and tilted.
const width = 640, height = 480, bits = bars("2000000001012"), frame = Buffer.alloc((width * height * 3) / 2, 128);
for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const at = Math.floor((x - 130 - (y - 240) * 0.08) / 4), isBar = y > 150 && y < 330 && bits[at] === "1"; frame[y * width + x] = isBar ? 45 : 205; }
const folder = join(tmpdir(), "orderflow-e2e"), film = join(folder, `label-${process.pid}.y4m`); mkdirSync(folder, { recursive: true });
writeFileSync(film, Buffer.concat([Buffer.from(`YUV4MPEG2 W${width} H${height} F10:1 Ip A1:1 C420mpeg2\n`), ...Array.from({ length: 10 }, () => [Buffer.from("FRAME\n"), frame]).flat()]));
test.use({ launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${film}`] }, permissions: ["camera"] });

test("the camera reads a label", async ({ page }) => {
  await page.goto("/"); await page.getByRole("button", { name: "Open the demo" }).first().click(); await expect(page.getByRole("heading", { name: /orders to send/ })).toBeVisible({ timeout: 20_000 });
  await page.goto("/app/scan"); await page.getByRole("button", { name: "Use the camera" }).click();
  await expect(page.getByText(/^Desk lamp, black: \d+ free$/)).toBeVisible({ timeout: 20_000 }); await expect(page.getByRole("link", { name: /Desk lamp, black/ })).toBeVisible();
});
