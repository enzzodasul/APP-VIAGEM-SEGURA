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

  const webPage = await browser.newPage();
  const drvPage = await browser.newPage();
  const custPage = await browser.newPage();

  const errors = { web: [], driver: [], customer: [] };
  webPage.on("response", (r) => { if (r.status() >= 500) errors.web.push(`${r.status()} ${r.url()}`); });
  drvPage.on("response", (r) => { if (r.status() >= 500) errors.driver.push(`${r.status()} ${r.url()}`); });
  custPage.on("response", (r) => { if (r.status() >= 500) errors.customer.push(`${r.status()} ${r.url()}`); });

  // 1. Login all 3 apps in parallel
  await Promise.all([
    loginApp(webPage, "http://localhost:5173/login", "owner.a@viagem.local", "OWNER"),
    loginApp(drvPage, "http://localhost:5174/", "driver.a@viagem.local", "DRIVER"),
    loginApp(custPage, "http://localhost:5175/", "customer.a@viagem.local", "CUSTOMER"),
  ]);

  await webPage.screenshot({ path: path.join(SCREENSHOT_DIR, "journey-web-dashboard.png") });
  await drvPage.screenshot({ path: path.join(SCREENSHOT_DIR, "journey-driver-home.png") });
  await custPage.screenshot({ path: path.join(SCREENSHOT_DIR, "journey-customer-home.png") });

  // 2. WEB: navigate to /deliveries and open first delivery detail
  await webPage.goto("http://localhost:5173/deliveries", { waitUntil: "networkidle" });
  const detailLink = await webPage.$('a[href^="/deliveries/"]');
  let webDetailUrl = null;
  if (detailLink) {
    await detailLink.click();
    await webPage.waitForTimeout(800);
    webDetailUrl = webPage.url();
    await webPage.screenshot({ path: path.join(SCREENSHOT_DIR, "journey-web-detail.png") });
  }

  // 3. DRIVER: open ENTREGA and MAPA tabs
  const entregaBtn = await drvPage.$('button:has-text("ENTREGA")');
  if (entregaBtn) {
    await entregaBtn.click();
    await drvPage.waitForTimeout(400);
  }
  await drvPage.screenshot({ path: path.join(SCREENSHOT_DIR, "journey-driver-entrega.png") });

  // 4. CUSTOMER: open Acompanhar tab
  const trackBtn = await custPage.$('button:has-text("Acompanhar")');
  if (trackBtn) {
    await trackBtn.click();
    await custPage.waitForTimeout(500);
  }
  const custText = await custPage.evaluate(() => document.body.innerText.slice(0, 400));
  await custPage.screenshot({ path: path.join(SCREENSHOT_DIR, "journey-customer-track.png") });

  await browser.close();

  console.log(
    JSON.stringify(
      {
        web: { url: webPage.url(), webDetailUrl, errors: errors.web },
        driver: { url: drvPage.url(), errors: errors.driver },
        customer: { url: custPage.url(), hasTrackingText: custText.length > 20, errors: errors.customer },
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
