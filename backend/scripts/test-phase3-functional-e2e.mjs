import { chromium } from "playwright-core";

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PASS = process.env.DEV_SEED_PASSWORD ?? "ViagemLocal#2026";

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

  // 1. WEB: login -> dashboard -> entregas -> detalhes
  const webPage = await browser.newPage();
  const webErrors = [];
  webPage.on("console", (m) => { if (m.type() === "error") webErrors.push(m.text()); });
  webPage.on("response", (r) => { if (r.status() >= 500) webErrors.push(`${r.status()} ${r.url()}`); });

  await loginApp(webPage, "http://localhost:5173/login", "owner.a@viagem.local", "OWNER");
  const webDashboardUrl = webPage.url();
  const hasDashboardStats = await webPage.evaluate(() => document.body.innerText.length > 100);

  // Navigate to Deliveries if link exists
  const deliveriesLink = await webPage.$('a[href*="deliver"]');
  let webDeliveriesUrl = null;
  if (deliveriesLink) {
    await deliveriesLink.click();
    await webPage.waitForTimeout(800);
    webDeliveriesUrl = webPage.url();
  }
  await webPage.close();

  // 2. DRIVER: login -> tabs (MAPA / ENTREGA / CHAT)
  const drvPage = await browser.newPage();
  const drvErrors = [];
  drvPage.on("console", (m) => { if (m.type() === "error") drvErrors.push(m.text()); });
  drvPage.on("response", (r) => { if (r.status() >= 500) drvErrors.push(`${r.status()} ${r.url()}`); });

  await loginApp(drvPage, "http://localhost:5174/", "driver.a@viagem.local", "DRIVER");
  const drvBody = await drvPage.evaluate(() => document.body.innerText.slice(0, 200));
  await drvPage.close();

  // 3. CUSTOMER: login -> tabs (Acompanhar / Solicitar / Conectar)
  const custPage = await browser.newPage();
  const custErrors = [];
  custPage.on("console", (m) => { if (m.type() === "error") custErrors.push(m.text()); });
  custPage.on("response", (r) => { if (r.status() >= 500) custErrors.push(`${r.status()} ${r.url()}`); });

  await loginApp(custPage, "http://localhost:5175/", "customer.a@viagem.local", "CUSTOMER");
  const custBody = await custPage.evaluate(() => document.body.innerText.slice(0, 200));
  await custPage.close();

  await browser.close();

  console.log(
    JSON.stringify(
      {
        web: { ok: webErrors.length === 0, webDashboardUrl, webDeliveriesUrl, hasDashboardStats, errors: webErrors },
        driver: { ok: drvErrors.length === 0, hasContent: drvBody.length > 20, errors: drvErrors },
        customer: { ok: custErrors.length === 0, hasContent: custBody.length > 20, errors: custErrors },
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
