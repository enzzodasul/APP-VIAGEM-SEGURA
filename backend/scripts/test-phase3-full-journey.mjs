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

  // 2. WEB: navigate internally via React Router links (no page.goto!)
  let webDeliveriesUrl = null;
  let webDetailUrl = null;
  const navDeliveries = await webPage.$('a[href="/deliveries"]');
  if (navDeliveries) {
    await navDeliveries.click();
    await webPage.waitForTimeout(800);
    webDeliveriesUrl = webPage.url();
    await webPage.screenshot({ path: path.join(SCREENSHOT_DIR, "journey-web-deliveries.png") });

    const detailLink = await webPage.$('a[href^="/deliveries/"]');
    if (detailLink) {
      await detailLink.click();
      await webPage.waitForTimeout(800);
      webDetailUrl = webPage.url();
      await webPage.screenshot({ path: path.join(SCREENSHOT_DIR, "journey-web-detail.png") });
    }
  }

  // 3. CUSTOMER: open Solicitar tab and inspect form inputs
  const solBtn = await custPage.$('button:has-text("Solicitar")');
  if (solBtn) {
    await solBtn.click();
    await custPage.waitForTimeout(400);
  }
  const custInputs = await custPage.evaluate(() =>
    Array.from(document.querySelectorAll("input, select, textarea")).map((el) => ({
      tag: el.tagName.toLowerCase(),
      type: el.getAttribute("type"),
      placeholder: el.getAttribute("placeholder"),
    })),
  );
  await custPage.screenshot({ path: path.join(SCREENSHOT_DIR, "journey-customer-solicitar.png") });

  // 4. DRIVER: open ENTREGA tab and click Finalizar Entrega if active
  const entregaBtn = await drvPage.$('button:has-text("ENTREGA")');
  if (entregaBtn) {
    await entregaBtn.click();
    await drvPage.waitForTimeout(400);
  }
  const drvBody = await drvPage.evaluate(() => document.body.innerText.slice(0, 300));
  await drvPage.screenshot({ path: path.join(SCREENSHOT_DIR, "journey-driver-entrega.png") });

  await browser.close();

  console.log(
    JSON.stringify(
      {
        web: { url: webPage.url(), webDeliveriesUrl, webDetailUrl, errors: errors.web },
        customer: { url: custPage.url(), inputsCount: custInputs.length, errors: errors.customer },
        driver: { url: drvPage.url(), hasEntregaText: drvBody.length > 20, errors: errors.driver },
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
