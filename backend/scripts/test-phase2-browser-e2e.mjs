import { chromium } from "playwright-core";

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PASS = process.env.DEV_SEED_PASSWORD ?? "ViagemLocal#2026";

async function testApp(browser, name, url, email, expectedText) {
  const page = await browser.newPage();
  const consoleErrors = [];
  const failedRequests = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 500) failedRequests.push(`${res.status()} ${res.url()}`);
  });

  await page.goto(url, { waitUntil: "networkidle" });
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', PASS);
  await page.click('button[type="submit"]');

  try {
    await page.waitForFunction(
      (text) => document.body.innerText.includes(text),
      expectedText,
      { timeout: 6000 },
    );
  } catch {
    const bodySnippet = await page.evaluate(() => document.body.innerText.slice(0, 300));
    const currentUrl = page.url();
    await page.close();
    return { name, ok: false, currentUrl, consoleErrors, failedRequests, bodySnippet };
  }

  const currentUrl = page.url();
  await page.close();
  return { name, ok: true, currentUrl, consoleErrors, failedRequests };
}

async function main() {
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });

  try {
    const web = await testApp(browser, "WEB", "http://localhost:5173/login", "owner.a@viagem.local", "OWNER");
    const driver = await testApp(browser, "DRIVER", "http://localhost:5174/", "driver.a@viagem.local", "DRIVER");
    const customer = await testApp(browser, "CUSTOMER", "http://localhost:5175/", "customer.a@viagem.local", "CUSTOMER");

    console.log(JSON.stringify({ web, driver, customer }, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
