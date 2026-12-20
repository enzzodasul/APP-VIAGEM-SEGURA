import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PASS = process.env.DEV_SEED_PASSWORD ?? "ViagemLocal#2026";
const SCREENSHOT_DIR = "C:\\Users\\enzzo\\.gemini\\antigravity\\brain\\5e410d3d-90de-4d30-ab25-aa6046f054fb\\scratch";
const DELIVERY_ID = "90128dd4-c5f2-4299-8409-4d01b3ddfe18";
const TRACKING_CODE = "1F202169EF6D";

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
  const custPage = await browser.newPage();
  const drvPage = await browser.newPage();

  await Promise.all([
    loginApp(webPage, "http://localhost:5173/login", "owner.a@viagem.local", "OWNER"),
    loginApp(custPage, "http://localhost:5175/", "customer.a@viagem.local", "CUSTOMER"),
    loginApp(drvPage, "http://localhost:5174/", "driver.a@viagem.local", "DRIVER"),
  ]);

  // 1. WEB: navigate to /deliveries and open detail for 90128dd4-c5f2-4299-8409-4d01b3ddfe18
  await webPage.click('a[href="/deliveries"]');
  await webPage.waitForTimeout(800);
  const webListText = await webPage.evaluate(() => document.body.innerText);
  const webShowsTrackingCode = webListText.includes(TRACKING_CODE) || webListText.includes(DELIVERY_ID);

  const detailLink = await webPage.$(`a[href="/deliveries/${DELIVERY_ID}"]`);
  let webDetailUrl = null;
  let webDetailShowsDelivery = false;
  if (detailLink) {
    await detailLink.click();
    await webPage.waitForTimeout(800);
    webDetailUrl = webPage.url();
    const detailText = await webPage.evaluate(() => document.body.innerText);
    webDetailShowsDelivery = detailText.includes(TRACKING_CODE) || detailText.includes("Av. Paulista");
  }
  await webPage.screenshot({ path: path.join(SCREENSHOT_DIR, "principal-web-detail.png") });

  // 2. CUSTOMER: check Acompanhar tab
  await custPage.click('button:has-text("Acompanhar")');
  await custPage.waitForTimeout(800);
  const custText = await custPage.evaluate(() => document.body.innerText);
  const custShowsDelivery = custText.includes(TRACKING_CODE) || custText.includes("Av. Paulista");
  await custPage.screenshot({ path: path.join(SCREENSHOT_DIR, "principal-customer-track.png") });

  // 3. DRIVER: open Entrega tab and inspect controls
  await drvPage.click('button:has-text("Entrega")');
  await drvPage.waitForTimeout(800);
  const drvText = await drvPage.evaluate(() => document.body.innerText);
  const drvShowsDelivery = drvText.includes(TRACKING_CODE) || drvText.includes("Av. Paulista");
  await drvPage.screenshot({ path: path.join(SCREENSHOT_DIR, "principal-driver-entrega.png") });

  await browser.close();

  console.log(
    JSON.stringify(
      {
        webShowsTrackingCode,
        webDetailUrl,
        webDetailShowsDelivery,
        custShowsDelivery,
        drvShowsDelivery,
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
