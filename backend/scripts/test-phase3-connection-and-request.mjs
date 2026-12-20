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

  // 1. DRIVER: open Convites tab and generate invite
  await drvPage.click('button:has-text("Convites")');
  await drvPage.waitForTimeout(400);
  let inviteCode = null;
  const genBtn = await drvPage.$('button:has-text("Gerar")');
  if (genBtn) {
    const [res] = await Promise.all([
      drvPage.waitForResponse((r) => r.url().includes("/driver-invites") && r.request().method() === "POST"),
      genBtn.click(),
    ]);
    const json = await res.json().catch(() => ({}));
    inviteCode = json?.invite?.inviteCode ?? json?.invite?.code ?? null;
  }
  await drvPage.screenshot({ path: path.join(SCREENSHOT_DIR, "conn-driver-invite.png") });

  // 2. CUSTOMER: open Conectar tab and accept invite code
  await custPage.click('button:has-text("Conectar")');
  await custPage.waitForTimeout(400);
  let resolveStatus = null;
  let resolveBody = null;
  if (inviteCode) {
    const codeInput = await custPage.$('input[placeholder*="INV-"]');
    if (codeInput) {
      await codeInput.fill(inviteCode);
      const [resRes] = await Promise.all([
        custPage.waitForResponse((r) => r.url().includes("/driver-invites/resolve")),
        custPage.click('button[type="submit"]'),
      ]);
      resolveStatus = resRes.status();
      resolveBody = await resRes.json().catch(() => null);
      await custPage.waitForTimeout(400);
      let connStatus = null;
      let connBody = null;
      const confirmBtn = await custPage.$('button[type="button"]:has-text("Solicitar Conexão")');
      if (confirmBtn) {
        const [connRes] = await Promise.all([
          custPage.waitForResponse((r) => r.url().includes("/driver-network/connections") && r.request().method() === "POST"),
          confirmBtn.click(),
        ]);
        connStatus = connRes.status();
        connBody = await connRes.json().catch(() => null);
        await custPage.waitForTimeout(500);

        // DRIVER accepts pending connection in Redes or Convites
        await drvPage.click('button:has-text("Redes")');
        await drvPage.waitForTimeout(600);
        const acceptBtn = await drvPage.$('button:has-text("Aceitar")');
        if (acceptBtn) {
          await acceptBtn.click();
          await drvPage.waitForTimeout(800);
        }
      }
    }
  }
  await custPage.screenshot({ path: path.join(SCREENSHOT_DIR, "conn-customer-connected.png") });

  // 3. CUSTOMER: open Solicitar tab and submit request
  await custPage.click('button:has-text("Solicitar")');
  await custPage.waitForTimeout(400);
  const textInputs = await custPage.$$('input[type="text"], input:not([type]), textarea');
  if (textInputs.length >= 2) {
    await textInputs[0].fill("Av. Paulista, 1000, São Paulo - SP");
    await textInputs[1].fill("Rua Augusta, 500, São Paulo - SP");
  }
  if (textInputs.length >= 3) {
    await textInputs[2].fill("Teste real jornada E2E");
  }

  let createReqStatus = null;
  let createReqId = null;
  const [reqRes] = await Promise.all([
    custPage.waitForResponse((r) => r.url().endsWith("/service-requests") && r.request().method() === "POST"),
    custPage.click('button:has-text("Enviar Solicitação")'),
  ]);
  createReqStatus = reqRes.status();
  const reqJson = await reqRes.json().catch(() => ({}));
  createReqId = reqJson?.serviceRequest?.id ?? reqJson?.id ?? null;

  await custPage.waitForTimeout(600);
  await custPage.screenshot({ path: path.join(SCREENSHOT_DIR, "conn-customer-request-after.png") });

  await browser.close();

  console.log(
    JSON.stringify(
      {
        inviteCode,
        resolveStatus,
        resolveBody,
        connStatus: typeof connStatus !== "undefined" ? connStatus : null,
        connBody: typeof connBody !== "undefined" ? connBody : null,
        createReqStatus,
        createReqId,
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
