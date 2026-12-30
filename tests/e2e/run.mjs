// Clicks through the built site in a real browser, the way people use it.
//
//   npm run build && npm run test:e2e
//
// By default it serves ./out itself. To test a site that is already running:
//   BASE_URL=http://localhost:3000 npm run test:e2e
// When that site uses a live server filled by `npm run seed:demo`, also set
// DEMO_PASSWORD so the tests can log in.
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { chromium } from "playwright";

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, timezoneId: "America/New_York" };
const DESKTOP = { viewport: { width: 1360, height: 850 }, timezoneId: "Asia/Baku" };
const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".txt": "text/plain",
  ".woff2": "font/woff2",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

function serve(folder) {
  const server = createServer((req, res) => {
    let file = join(folder, decodeURIComponent(new URL(req.url, "http://site").pathname));
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    const found = existsSync(file);
    if (!found) file = join(folder, "404.html");
    res.writeHead(found ? 200 : 404, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(existsSync(file) ? readFileSync(file) : "");
  });
  return new Promise((resolve) =>
    server.listen(Number(process.env.E2E_PORT ?? 0), "127.0.0.1", () =>
      resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() }),
    ),
  );
}

const site = process.env.BASE_URL ? { url: process.env.BASE_URL.replace(/\/$/, ""), close() {} } : await serve("out");
const password = process.env.DEMO_PASSWORD;
const browser = await chromium.launch({
  args: [
    "--enable-unsafe-swiftshader", // draws the 3D page on machines without a graphics card, such as GitHub's
    "--use-fake-device-for-media-stream", // a moving test picture instead of a real camera
    "--use-fake-ui-for-media-stream", // as if the person allowed the camera
  ],
});
const problems = [];

/** A fresh phone or computer. Any error in the browser console fails the test. */
async function device(kind) {
  const context = await browser.newContext(kind);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.on("pageerror", (e) => problems.push(`${page.url()}: ${e.message}`));
  page.on("console", (m) => {
    // Refused requests and missing 3D graphics are handled on screen, and tested there.
    if (m.type() === "error" && !/Failed to load resource|^THREE\.WebGLRenderer/.test(m.text()))
      problems.push(`${page.url()}: ${m.text()}`);
  });
  return page;
}
const open = (page, path) => page.goto(site.url + path);
const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });

const ACCOUNTS = {
  fan: ["Azarkeş", "azarkes"],
  gate: ["Qapı nəzarətçisi", "qapi"],
  cashier: ["Kassir", "kassa"],
  manager: ["Menecer", "menecer"],
  admin: ["Admin", "admin"],
};

/** Logs in on the login page that is already open. */
async function signIn(page, role) {
  const [label, name] = ACCOUNTS[role];
  if (password) {
    await page.getByLabel("E-poçt").fill(`${name}@demo.az`);
    await page.getByLabel("Parol").fill(password);
    await page.locator("form").getByRole("button", { name: "Daxil ol" }).click();
  } else await button(page, new RegExp(`^${label}`)).click();
  await link(page, "Hesab").waitFor();
}
async function signInFresh(page, role) {
  await open(page, "/hesab/");
  await signIn(page, role);
}

/** Picks `count` free seats next to each other's order in sector `sector` of the next match. */
async function pickSeats(page, count, sector = "S4") {
  await open(page, "/");
  await link(page, "Bilet al").first().click();
  await button(page, new RegExp(`^Sektor ${sector}:`))
    .first()
    .click();
  await link(page, "Yer seç").click();
  const free = page.getByRole("button", { name: /, boş$/, pressed: false });
  await free.first().waitFor();
  for (let i = 0; i < count; i++) await free.nth(20).click();
}

const tests = {
  async "a fan on a phone buys two tickets and gets two different codes"() {
    const page = await device(PHONE);
    await pickSeats(page, 2);
    await page.getByText("6 ₼", { exact: true }).waitFor();
    await button(page, "Daxil ol və davam et").click();
    await page.getByText("Seçdiyiniz yerlər yadda saxlanıldı").waitFor();
    await signIn(page, "fan");
    await button(page, "Davam et").click();
    const timer = page.getByRole("timer");
    await timer.waitFor();
    assert.match(await timer.innerText(), /^(9:\d\d|10:00)$/);
    await button(page, "Sifarişi təsdiqlə").click();
    await page.getByRole("heading", { name: "Biletləriniz hazırdır" }).waitFor();
    await link(page, "QR kodu göstər").click();
    const code = () => page.getByRole("img", { name: "Biletin QR kodu" }).innerHTML();
    const first = await code();
    await button(page, "Növbəti bilet").click();
    await page.getByText("2 / 2").waitFor();
    assert.notEqual(await code(), first);
    await open(page, "/");
    await page.getByText("2 biletiniz hazırdır").waitFor();
  },

  async "kick-off is shown in Gəncə time even when the phone is set to New York"() {
    const page = await device(PHONE);
    await open(page, "/oyunlar/");
    await page
      .getByText(/şənbə, 18:00/)
      .first()
      .waitFor();
  },

  async "a seat someone else took meanwhile is dropped with an explanation"() {
    const page = await device(PHONE);
    await signInFresh(page, "fan");
    await pickSeats(page, 1, "S5");
    const seat = await page.locator("button[aria-pressed=true][aria-label^=Sıra]").getAttribute("aria-label");
    // The same person books it in a second window first.
    const other = await page.context().newPage();
    await other.goto(page.url());
    await other.getByRole("button", { name: seat, exact: true }).click();
    await button(other, "Davam et").click();
    await other.getByRole("timer").waitFor();
    await button(page, "Davam et").click();
    await page
      .getByRole("alert")
      .getByText(/artıq tutulub/)
      .waitFor();
    await page.getByRole("button", { name: seat.replace("boş", "tutulub"), exact: true, disabled: true }).waitFor();
    await page.getByText("Boş yerlərə toxunun").waitFor();
    await button(other, "Ləğv et").click();
    await other.getByRole("heading", { name: "Sifariş ləğv edildi" }).waitFor();
  },

  async "no more than six seats can be chosen"() {
    const page = await device(PHONE);
    await pickSeats(page, 7, "S3");
    await page.getByText("Bir oyun üçün ən çox 6 yer seçmək olar.").waitFor();
    assert.equal(await page.locator("button[aria-pressed=true][aria-label^=Sıra]").count(), 6);
  },

  async "the gate accepts a ticket once and refuses it the second time"() {
    const page = await device(PHONE);
    await signInFresh(page, "fan");
    await pickSeats(page, 1, "S5");
    // Reads the code the way the server sent it, as a camera would.
    const reply = password ? page.waitForResponse((r) => r.url().endsWith("/confirm")) : null;
    await button(page, "Davam et").click();
    await button(page, "Sifarişi təsdiqlə").click();
    await page.getByRole("heading", { name: "Biletiniz hazırdır" }).waitFor();
    const code = reply
      ? (await (await reply).json()).tickets[0].qr
      : await page.evaluate(
          () => `DEMO.${JSON.parse(localStorage.getItem("kepez.demo")).bookings.at(-1).tickets[0].id}`,
        );
    await open(page, "/hesab/");
    await button(page, "Hesabdan çıx").click();
    await link(page, "Daxil ol").waitFor();
    await signInFresh(page, "gate");
    await open(page, "/yoxlama/");
    const check = async (text) => {
      await page.getByLabel(/Kodu yazın/).fill(text);
      await button(page, "Yoxla").click();
    };
    await check(code);
    await page.getByText("Buraxın", { exact: true }).waitFor();
    await check(code);
    await page.getByText("Buraxmayın", { exact: true }).waitFor();
    await page
      .getByRole("status")
      .getByText(/artıq istifadə olunub/)
      .waitFor();
    await check("KPZ1.saxta.kod");
    await page.getByRole("status").getByText("Kod tanınmadı").waitFor();
  },

  async "the camera reads a code once while it stays in view, and is off after closing"() {
    const page = await device(PHONE);
    await page.addInitScript(() => {
      // Chrome on a computer has no QR reader. This stands in for the one on Android.
      window.BarcodeDetector = class {
        static getSupportedFormats = async () => ["qr_code"];
        detect = async () => (window.codeInView ? [{ rawValue: window.codeInView }] : []);
      };
      window.cameras = [];
      const start = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (wanted) => {
        const stream = await start(wanted);
        window.cameras.push(...stream.getTracks());
        return stream;
      };
    });
    await signInFresh(page, "gate");
    await open(page, "/yoxlama/");
    await page.getByText(/Hələ bilet yoxlanmayıb|Son \d+ yoxlamadan/).waitFor();
    const entries = () => page.locator("section li").count();
    const before = await entries();
    await button(page, "Kameranı aç").click();
    await page.getByLabel("Kamera görüntüsü").waitFor();
    await page.evaluate(() => {
      window.codeInView = "KPZ1.saxta.kod";
    });
    await page.getByRole("status").getByText("Kod tanınmadı").waitFor();
    await page.waitForTimeout(1500);
    assert.equal(await entries(), before + 1, "one code in view is one check, not many");
    await button(page, "Kameranı bağla").click();
    await page.getByLabel("Kamera görüntüsü").waitFor({ state: "hidden" });
    assert.deepEqual(await page.evaluate(() => window.cameras.map((c) => c.readyState)), ["ended"]);
  },

  async "a browser that cannot read QR codes says so and offers another way"() {
    const page = await device(DESKTOP);
    await page.addInitScript(() => {
      delete window.BarcodeDetector;
    });
    await signInFresh(page, "gate");
    await open(page, "/yoxlama/");
    await button(page, "Kameranı aç").click();
    await page
      .getByRole("alert")
      .getByText(/kodu skanerlə daxil edin/)
      .waitFor();
  },

  async "a manager adds a match, prices a sector, and fans can buy it"() {
    const page = await device(DESKTOP);
    await signInFresh(page, "manager");
    await open(page, "/idare/?b=oyunlar");
    await button(page, "Yeni oyun").click();
    await button(page, "Yadda saxla").click();
    await page.getByText("Qonaq komandanı yazın.").waitFor();
    const rival = `Sınaq ${Date.now() % 100000}`;
    await page.getByLabel("Qonaq", { exact: true }).fill(rival);
    await page.getByLabel("Tarix və saat").fill("2031-05-10T20:30");
    await page.getByLabel("Vəziyyət").selectOption("on_sale");
    await button(page, "Yadda saxla").click();
    await page.getByText(`Kəpəz – ${rival} yadda saxlanıldı.`).waitFor();
    await page
      .getByRole("row", { name: new RegExp(rival) })
      .getByRole("link", { name: "Qiymətlər" })
      .click();
    await button(page, /^Sektor S4,/).click();
    await page.getByLabel("Qiymət, ₼").fill("7,50");
    await page.getByLabel("Satışa açıq").check();
    await button(page, "Yadda saxla").click();
    await page.getByText("Sektor S4 yadda saxlanıldı.").waitFor();
    await open(page, "/oyunlar/");
    const row = page.getByRole("listitem").filter({ hasText: rival });
    await row.getByText("7,50 ₼-dan").waitFor();
    await row.getByText("şənbə, 20:30").waitFor();
  },

  async "staff cancel a booking only after confirming, and roles hide what they should"() {
    const page = await device(DESKTOP);
    await signInFresh(page, "fan");
    await pickSeats(page, 1, "S3");
    await button(page, "Davam et").click();
    await button(page, "Sifarişi təsdiqlə").click();
    const reference = await page.getByText(/^KPZ-/).innerText();
    await open(page, "/idare/");
    await page.getByText("Bu bölmə klub əməkdaşları üçündür").waitFor();
    await open(page, "/hesab/");
    await button(page, "Hesabdan çıx").click();
    await link(page, "Daxil ol").waitFor();
    await signInFresh(page, "manager");
    await open(page, "/idare/?b=sifarisler");
    assert.equal(await link(page, "İstifadəçilər").count(), 0, "managers do not manage accounts");
    await page.getByLabel("Axtarış").fill(reference);
    const row = page.getByRole("row", { name: new RegExp(reference) });
    await row.getByRole("button", { name: "Ləğv et" }).click();
    await row.getByText("Biletlər etibarsız olacaq.").waitFor();
    await row.getByRole("button", { name: "Ləğv et" }).click();
    await row.getByText("Ləğv edilib").waitFor();
  },

  async "the whole purchase works with the keyboard alone"() {
    const page = await device(DESKTOP);
    await signInFresh(page, "fan");
    await open(page, "/");
    const press = async (target) => {
      await target.focus();
      await page.keyboard.press("Enter");
    };
    await press(link(page, "Bilet al").first());
    const sector = page.getByRole("button", { name: /^Sektor S5:/ }).first();
    await sector.waitFor();
    await sector.focus();
    await page.keyboard.press("Space");
    await press(link(page, "Yer seç"));
    const seat = page.getByRole("button", { name: /, boş$/ }).nth(5);
    await seat.waitFor();
    await seat.focus();
    await page.keyboard.press("Space");
    await press(button(page, "Davam et"));
    await press(button(page, "Sifarişi təsdiqlə"));
    await page.getByRole("heading", { name: "Biletiniz hazırdır" }).waitFor();
  },

  async "a fan deletes their account from the store link, and the login stops working"() {
    const page = await device(PHONE);
    const email = `e2e-${Date.now()}@example.com`,
      secret = "uzun-parol-1";
    await open(page, "/hesab/?sil=1");
    await page.getByText("Hesabı silmək üçün əvvəlcə daxil olun.").waitFor();
    await button(page, "Yeni hesab").click();
    await page.getByLabel("Ad və soyad").fill("Sınaq Azarkeşi");
    await page.getByLabel("E-poçt").fill(email);
    await page.getByLabel("Parol").fill(secret);
    await button(page, "Hesab yarat").click();
    await page.getByRole("heading", { name: "Hesabı sil" }).waitFor();
    await page.getByLabel("Parol", { exact: true }).fill(secret);
    await button(page, "Hesabı həmişəlik sil").click();
    await page.getByText("Hesabınız silindi.").waitFor();
    await page.getByLabel("E-poçt").fill(email);
    await page.getByLabel("Parol").fill(secret);
    await page.locator("form").getByRole("button", { name: "Daxil ol" }).click();
    await page.getByText(/E-poçt və ya parol səhvdir|Bu e-poçt ilə demo hesab yoxdur/).waitFor();
  },

  async "a crafted login link cannot send people to another site"() {
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example"]) {
      const page = await device(PHONE);
      await open(page, `/hesab/?qayit=${encodeURIComponent(bad)}`);
      await signIn(page, "fan");
      await page.getByRole("heading", { name: "Biletlərim" }).waitFor();
      assert.ok(page.url().startsWith(site.url), page.url());
    }
  },

  async "every page fits a small phone, has one main heading, and names its controls"() {
    const page = await device({ ...PHONE, viewport: { width: 320, height: 640 } });
    await signInFresh(page, "admin");
    const paths = [
      "/",
      "/oyunlar/",
      "/klub/",
      "/xeberler/",
      "/biletlerim/",
      "/hesab/",
      "/yoxlama/",
      "/3d/",
      ...["panel", "sifarisler", "oyunlar", "satis", "stadion", "xeberler", "istifadeciler", "jurnal"].map(
        (b) => `/idare/?b=${b}`,
      ),
    ];
    for (const path of paths) {
      await open(page, path);
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(150);
      const found = await page.evaluate(() => {
        const shown = (el) => el.checkVisibility?.() ?? true;
        const nameOf = (el) =>
          (el.getAttribute("aria-label") || el.innerText || el.labels?.[0]?.innerText || el.textContent || "").trim();
        return {
          sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          headings: [...document.querySelectorAll("h1")].filter(shown).length,
          unnamed: [...document.querySelectorAll("a, button, input, select, textarea, [role=button]")]
            .filter((el) => shown(el) && !nameOf(el))
            .map((el) => el.outerHTML.slice(0, 120)),
        };
      });
      assert.equal(found.sideways, 0, `${path} scrolls sideways by ${found.sideways}px`);
      if (path !== "/3d/") assert.equal(found.headings, 1, `${path} has ${found.headings} main headings`);
      assert.deepEqual(found.unnamed, [], `${path} has controls without a name`);
    }
  },
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  problems.length = 0;
  try {
    await run();
    assert.deepEqual(problems, [], "errors in the browser console");
    console.log(`ok      ${name}`);
  } catch (e) {
    failed++;
    console.log(
      `FAILED  ${name}\n        ${String(e.message ?? e)
        .split("\n")
        .slice(0, 12)
        .join("\n        ")}`,
    );
    await browser
      .contexts()
      .at(-1)
      ?.pages()
      .at(-1)
      ?.screenshot({ path: `/tmp/e2e-failed-${failed}.png` })
      .catch(() => {});
  }
  for (const context of browser.contexts()) await context.close();
}
await browser.close();
site.close();
console.log(
  failed ? `\n${failed} of ${Object.keys(tests).length} failed` : `\nall ${Object.keys(tests).length} passed`,
);
process.exit(failed ? 1 : 0);
