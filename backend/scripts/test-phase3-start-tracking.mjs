import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PASS = process.env.DEV_SEED_PASSWORD ?? "ViagemLocal#2026";
const SCREENSHOT_DIR = "C:\\Users\\enzzo\\.gemini\\antigravity\\brain\\5e410d3d-90de-4d30-ab25-aa6046f054fb\\scratch";
const DELIVERY_ID = "90128dd4-c5f2-4299-8409-4d01b3ddfe18";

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
  const custPage = await context.newPage();
  const webPage = await context.newPage();

  await Promise.all([
    loginApp(drvPage, "http://localhost:5174/", "driver.a@viagem.local", "DRIVER"),
    loginApp(custPage, "http://localhost:5175/", "customer.a@viagem.local", "CUSTOMER"),
    loginApp(webPage, "http://localhost:5173/login", "owner.a@viagem.local", "OWNER"),
  ]);

  // Open WEB detail & CUSTOMER Acompanhar
  await webPage.click('a[href="/deliveries"]');
  await webPage.waitForTimeout(600);
  const detailLink = await webPage.$(`a[href="/deliveries/${DELIVERY_ID}"]`);
  if (detailLink) await detailLink.click();
  await webPage.waitForTimeout(600);

  await custPage.click('button:has-text("Acompanhar")');
  await custPage.waitForTimeout(600);

  // DRIVER: open Entrega tab
  await drvPage.click('button:has-text("Entrega")');
  await drvPage.waitForTimeout(600);
  await drvPage.screenshot({ path: path.join(SCREENSHOT_DIR, "tracking-driver-before.png") });

  const drvButtons = await drvPage.evaluate(() =>
    Array.from(document.querySelectorAll("button")).map((b) => ({
      text: b.innerText.trim(),
      disabled: b.disabled,
    })).filter((b) => b.text),
  );

  // Try clicking Iniciar Trânsito / Iniciar Rastreamento if present
  let startStatus = null;
  let startUrl = null;
  const startBtn = await drvPage.$('button:has-text("Iniciar Trânsito"), button:has-text("Iniciar Rastreamento"), button:has-text("Iniciar Entrega"), button:has-text("Iniciar")');
  if (startBtn) {
    const [res] = await Promise.all([
      drvPage.waitForResponse((r) => r.request().method() === "POST" && (r.url().includes("/transition") || r.url().includes("/tracking/"))).catch(() => null),
      startBtn.click(),
    ]);
    if (res) {
      startStatus = res.status();
      startUrl = res.url();
    }
    await drvPage.waitForTimeout(1000);
  }

  await drvPage.screenshot({ path: path.join(SCREENSHOT_DIR, "tracking-driver-after.png") });
  await custPage.screenshot({ path: path.join(SCREENSHOT_DIR, "tracking-customer-after.png") });
  await webPage.screenshot({ path: path.join(SCREENSHOT_DIR, "tracking-web-after.png") });

  await browser.close();

  console.log(
    JSON.stringify(
      {
        drvButtons,
        startStatus,
        startUrl,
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
