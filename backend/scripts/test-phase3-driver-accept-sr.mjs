import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PASS = process.env.DEV_SEED_PASSWORD ?? "ViagemLocal#2026";
const SCREENSHOT_DIR = "C:\\Users\\enzzo\\.gemini\\antigravity\\brain\\5e410d3d-90de-4d30-ab25-aa6046f054fb\\scratch";
const TARGET_SR_ID = "b8a4504f-008b-487b-9a3a-d0594436c633";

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
  const drvPage = await browser.newPage();
  const custPage = await browser.newPage();
  const webPage = await browser.newPage();

  await Promise.all([
    loginApp(drvPage, "http://localhost:5174/", "driver.a@viagem.local", "DRIVER"),
    loginApp(custPage, "http://localhost:5175/", "customer.a@viagem.local", "CUSTOMER"),
    loginApp(webPage, "http://localhost:5173/login", "owner.a@viagem.local", "OWNER"),
  ]);

  // 0. If DRIVER has an active delivery from earlier test, finalize it via UI first
  await drvPage.click('button:has-text("Entrega")');
  await drvPage.waitForTimeout(400);
  const finishBtn = await drvPage.$('button:has-text("Finalizar Entrega")');
  if (finishBtn) {
    const isDisabled = await finishBtn.isDisabled();
    if (!isDisabled) {
      await finishBtn.click();
      await drvPage.waitForTimeout(600);
    }
  }

  // 1. DRIVER: open Solicitações tab
  let receivedStatus = null;
  let receivedCount = 0;
  let hasTargetSr = false;
  drvPage.on("response", async (r) => {
    if (r.url().includes("/service-requests/received")) {
      receivedStatus = r.status();
      const body = await r.json().catch(() => ({}));
      const list = body?.serviceRequests ?? body?.requests ?? [];
      receivedCount = list.length;
      hasTargetSr = list.some((s) => s.id === TARGET_SR_ID);
    }
  });

  await drvPage.click('button:has-text("Solicitações")');
  await drvPage.waitForTimeout(800);
  await drvPage.screenshot({ path: path.join(SCREENSHOT_DIR, "sr-driver-before.png") });

  // 2. DRIVER: click Aceitar for first/target request
  let acceptStatus = null;
  let acceptBody = null;
  const acceptBtn = await drvPage.waitForSelector('button:has-text("Aceitar")', { timeout: 5000 }).catch(() => null);
  if (acceptBtn) {
    const [accRes] = await Promise.all([
      drvPage.waitForResponse((r) => r.url().includes("/service-requests/") && r.url().includes("/accept") && r.request().method() === "POST"),
      acceptBtn.click(),
    ]);
    acceptStatus = accRes.status();
    acceptBody = await accRes.json().catch(() => null);
    await drvPage.waitForTimeout(600);
  }
  await drvPage.screenshot({ path: path.join(SCREENSHOT_DIR, "sr-driver-after.png") });

  // 3. CUSTOMER: check Solicitar tab for ACCEPTED status
  await custPage.click('button:has-text("Solicitar")');
  await custPage.waitForTimeout(600);
  const custText = await custPage.evaluate(() => document.body.innerText);
  await custPage.screenshot({ path: path.join(SCREENSHOT_DIR, "sr-customer-after.png") });

  // 4. WEB: navigate to /deliveries via React Router link
  const navDel = await webPage.$('a[href="/deliveries"]');
  let webHasDeliveries = false;
  if (navDel) {
    await navDel.click();
    await webPage.waitForTimeout(800);
    const webText = await webPage.evaluate(() => document.body.innerText);
    webHasDeliveries = webText.includes("Av. Paulista") || webText.includes("DELIVERED") || webText.includes("CREATED") || webText.includes("READY");
    await webPage.screenshot({ path: path.join(SCREENSHOT_DIR, "sr-web-deliveries.png") });
  }

  await browser.close();

  console.log(
    JSON.stringify(
      {
        receivedStatus,
        receivedCount,
        hasTargetSr,
        acceptStatus,
        acceptBody,
        customerShowsAccepted: custText.includes("ACCEPTED") || custText.includes("Aceita"),
        webHasDeliveries,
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
