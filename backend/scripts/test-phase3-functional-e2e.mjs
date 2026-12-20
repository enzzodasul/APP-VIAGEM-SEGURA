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

  // 1. WEB: login -> /dashboard -> /deliveries -> /deliveries/:id
  const webPage = await browser.newPage();
  const webErrors = [];
  webPage.on("console", (m) => { if (m.type() === "error") webErrors.push(m.text()); });
  webPage.on("response", (r) => { if (r.status() >= 500) webErrors.push(`${r.status()} ${r.url()}`); });

  await loginApp(webPage, "http://localhost:5173/login", "owner.a@viagem.local", "OWNER");
  await webPage.goto("http://localhost:5173/deliveries", { waitUntil: "networkidle" });
  const detailLink = await webPage.$('a[href^="/deliveries/"]');
  let webDetailUrl = null;
  if (detailLink) {
    await detailLink.click();
    await webPage.waitForTimeout(800);
    webDetailUrl = webPage.url();
  }
  await webPage.close();

  // 2. DRIVER: login -> switch tabs (MAPA / ENTREGA / CHAT)
  const drvPage = await browser.newPage();
  const drvErrors = [];
  drvPage.on("console", (m) => { if (m.type() === "error") drvErrors.push(m.text()); });
  drvPage.on("response", (r) => { if (r.status() >= 500) drvErrors.push(`${r.status()} ${r.url()}`); });

  await loginApp(drvPage, "http://localhost:5174/", "driver.a@viagem.local", "DRIVER");
  const drvTabs = [];
  for (const label of ["MAPA", "ENTREGA", "CHAT"]) {
    const btn = await drvPage.$(`button:has-text("${label}")`);
    if (btn) {
      await btn.click();
      await drvPage.waitForTimeout(200);
      drvTabs.push(label);
    }
  }
  await drvPage.close();

  // 3. CUSTOMER: login -> switch tabs (Solicitar / Acompanhar)
  const custPage = await browser.newPage();
  const custErrors = [];
  custPage.on("console", (m) => { if (m.type() === "error") custErrors.push(m.text()); });
  custPage.on("response", (r) => { if (r.status() >= 500) custErrors.push(`${r.status()} ${r.url()}`); });

  await loginApp(custPage, "http://localhost:5175/", "customer.a@viagem.local", "CUSTOMER");
  const custTabs = [];
  for (const label of ["Solicitar", "Acompanhar"]) {
    const btn = await custPage.$(`button:has-text("${label}")`);
    if (btn) {
      await btn.click();
      await custPage.waitForTimeout(200);
      custTabs.push(label);
    }
  }
  await custPage.close();

  await browser.close();

  console.log(
    JSON.stringify(
      {
        web: { ok: webErrors.length === 0, webDetailUrl, errors: webErrors },
        driver: { ok: drvErrors.length === 0, drvTabs, errors: drvErrors },
        customer: { ok: custErrors.length === 0, custTabs, errors: custErrors },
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
