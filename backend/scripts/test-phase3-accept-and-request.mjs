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
  const drvPage = await browser.newPage();
  const custPage = await browser.newPage();

  await Promise.all([
    loginApp(drvPage, "http://localhost:5174/", "driver.a@viagem.local", "DRIVER"),
    loginApp(custPage, "http://localhost:5175/", "customer.a@viagem.local", "CUSTOMER"),
  ]);

  // 1. DRIVER: open Redes tab and accept pending connection
  let receivedStatus = null;
  let receivedBody = null;
  drvPage.on("response", async (r) => {
    if (r.url().includes("/driver-network/requests/received")) {
      receivedStatus = r.status();
      receivedBody = await r.json().catch(() => null);
    }
  });
  await drvPage.click('button:has-text("Redes")');
  await drvPage.waitForTimeout(800);
  await drvPage.screenshot({ path: path.join(SCREENSHOT_DIR, "accept-driver-before.png") });

  let acceptStatus = null;
  let acceptBody = null;
  const acceptBtn = await drvPage.waitForSelector('button:has-text("Aceitar")', { timeout: 5000 }).catch(() => null);
  if (acceptBtn) {
    const [accRes] = await Promise.all([
      drvPage.waitForResponse((r) => r.url().includes("/accept") && r.request().method() === "POST"),
      acceptBtn.click(),
    ]);
    acceptStatus = accRes.status();
    acceptBody = await accRes.json().catch(() => null);
    await drvPage.waitForTimeout(600);
  }
  await drvPage.screenshot({ path: path.join(SCREENSHOT_DIR, "accept-driver-after.png") });

  // 2. CUSTOMER: open Solicitar tab and check connected driver + submit request
  await custPage.click('button:has-text("Solicitar")');
  await custPage.waitForTimeout(600);
  await custPage.screenshot({ path: path.join(SCREENSHOT_DIR, "request-customer-before.png") });

  const custTextBefore = await custPage.evaluate(() => document.body.innerText.slice(0, 400));

  const textInputs = await custPage.$$('input[type="text"], input:not([type]), textarea');
  if (textInputs.length >= 2) {
    await textInputs[0].fill("Av. Paulista, 1000, São Paulo - SP");
    await textInputs[1].fill("Rua Augusta, 500, São Paulo - SP");
  }
  if (textInputs.length >= 3) {
    await textInputs[2].fill("Teste real jornada E2E");
  }

  let createReqStatus = null;
  let createReqBody = null;
  const [reqRes] = await Promise.all([
    custPage.waitForResponse((r) => r.url().endsWith("/service-requests") && r.request().method() === "POST"),
    custPage.click('button:has-text("Enviar Solicitação")'),
  ]);
  createReqStatus = reqRes.status();
  createReqBody = await reqRes.json().catch(() => null);

  await custPage.waitForTimeout(600);
  await custPage.screenshot({ path: path.join(SCREENSHOT_DIR, "request-customer-after.png") });

  await browser.close();

  console.log(
    JSON.stringify(
      {
        receivedStatus,
        receivedBody,
        acceptStatus,
        acceptBody,
        hasDriverInCustomer: custTextBefore.includes("Driver Org A"),
        createReqStatus,
        createReqId: createReqBody?.serviceRequest?.id ?? createReqBody?.id ?? null,
        createReqBody,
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
