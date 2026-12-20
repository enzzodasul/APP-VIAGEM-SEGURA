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
  const custPage = await browser.newPage();

  const custRequests = [];
  custPage.on("response", async (r) => {
    if (r.url().includes("/service-requests") || r.url().includes("/delivery")) {
      let body = null;
      try { body = await r.json(); } catch {}
      custRequests.push({ method: r.request().method(), url: r.url(), status: r.status(), body });
    }
  });

  await loginApp(custPage, "http://localhost:5175/", "customer.a@viagem.local", "CUSTOMER");

  // Click Solicitar tab
  await custPage.click('button:has-text("Solicitar")');
  await custPage.waitForTimeout(400);
  await custPage.screenshot({ path: path.join(SCREENSHOT_DIR, "ops-customer-before.png") });

  // Inspect form controls in detail
  const formDetails = await custPage.evaluate(() => {
    const els = Array.from(document.querySelectorAll("input, select, textarea"));
    return els.map((el, idx) => ({
      idx,
      tag: el.tagName.toLowerCase(),
      type: el.getAttribute("type"),
      placeholder: el.getAttribute("placeholder"),
      options: el.tagName === "SELECT" ? Array.from(el.querySelectorAll("option")).map((o) => ({ value: o.value, text: o.textContent })) : undefined,
    }));
  });

  // Fill inputs if present
  const textInputs = await custPage.$$('input[type="text"], input:not([type]), textarea');
  if (textInputs.length >= 2) {
    await textInputs[0].fill("Av. Paulista, 1000, São Paulo - SP");
    await textInputs[1].fill("Rua Augusta, 500, São Paulo - SP");
  }
  if (textInputs.length >= 3) {
    await textInputs[2].fill("Teste real jornada E2E");
  }

  // Click Enviar Solicitação
  await custPage.click('button:has-text("Enviar Solicitação")');
  await custPage.waitForTimeout(1000);
  await custPage.screenshot({ path: path.join(SCREENSHOT_DIR, "ops-customer-after.png") });

  const afterText = await custPage.evaluate(() => document.body.innerText.slice(0, 500));

  await browser.close();

  console.log(
    JSON.stringify(
      {
        formDetails,
        custRequests: custRequests.slice(-5),
        afterText,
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
