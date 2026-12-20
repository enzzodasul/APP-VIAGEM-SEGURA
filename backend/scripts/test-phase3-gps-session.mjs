import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PASS = process.env.DEV_SEED_PASSWORD ?? "ViagemLocal#2026";
const SCREENSHOT_DIR = "C:\\Users\\enzzo\\.gemini\\antigravity\\brain\\5e410d3d-90de-4d30-ab25-aa6046f054fb\\scratch";

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

async function loginApp(page, url, email, expectedText) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', PASS);
  await page.click('button[type="submit"]');
  await page.waitForFunction(
    (text) => document.body.innerText.includes(text),
    expectedText,
    { timeout: 8000 },
  );
}

async function main() {
  const browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true });
  const context = await browser.newContext({ permissions: ["geolocation"] });
  const drvPage = await context.newPage();

  await loginApp(drvPage, "http://localhost:5174/", "driver.a@viagem.local", "DRIVER");

  await drvPage.click('button:has-text("Entrega")');
  await drvPage.waitForTimeout(500);
  await drvPage.screenshot({ path: path.join(SCREENSHOT_DIR, "gps-driver-before.png") });

  const entregaButtons = await drvPage.evaluate(() =>
    Array.from(document.querySelectorAll("button")).map((b) => ({
      text: b.innerText.trim(),
      disabled: b.disabled,
    })).filter((b) => b.text),
  );

  // Look for GPS/tracking button
  let startStatus = null;
  let startBody = null;
  const gpsBtn = await drvPage.$('button:has-text("GPS"), button:has-text("Rastreamento"), button:has-text("Compartilhar"), button:has-text("Localização")');
  if (gpsBtn) {
    const [res] = await Promise.all([
      drvPage.waitForResponse((r) => r.url().includes("/tracking/deliveries/") && r.url().includes("/start")).catch(() => null),
      gpsBtn.click(),
    ]);
    if (res) {
      startStatus = res.status();
      startBody = await res.json().catch(() => null);
    }
    await drvPage.waitForTimeout(800);
  }
  await drvPage.screenshot({ path: path.join(SCREENSHOT_DIR, "gps-driver-after.png") });

  await browser.close();

  console.log(
    JSON.stringify(
      {
        entregaButtons,
        foundGpsButton: Boolean(gpsBtn),
        startStatus,
        startBody,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
