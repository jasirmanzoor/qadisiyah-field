import { chromium } from "playwright";

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});
page.on("pageerror", (err) => errors.push(err.message));

await page.goto("http://127.0.0.1:8080/login", { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Need an account? Sign up" }).click();
const email = `mind${Date.now()}@example.com`;
await page.getByPlaceholder("Name").fill("Umair");
await page.getByPlaceholder("Email").fill(email);
await page.getByPlaceholder("Password").fill("FieldPass9!");
await page.getByRole("button", { name: "Create account" }).click();

// Seed is ~317 inserts — wait until HUD shows roster size
let body = "";
for (let i = 0; i < 40; i++) {
  await page.waitForTimeout(1500);
  if (page.url().includes("login")) continue;
  body = await page.locator("body").innerText();
  if (/\d+\s*\/\s*\d+/.test(body) && /walked|تمت/i.test(body)) break;
}
await page.screenshot({ path: "/workspace/screenshots/map-loaded.png" });
console.log("URL", page.url());
console.log("MAP TEXT", body.slice(0, 900));

const hud = body.match(/(\d+)\s*\/\s*(\d+)/);
console.log("HUD", hud ? hud[0] : "none");
console.log("HAS_TRAINED_CHIP", /Trained|مُدرَّب/.test(body));
console.log("HAS_INDUCTION_CHIP", /Induction|التدريب/.test(body));

// Filter trained
const trainedChip = page.locator("button").filter({ hasText: /Trained|مُدرَّب/ }).first();
if (await trainedChip.count()) {
  await trainedChip.click();
  await page.waitForTimeout(800);
  const tbody = await page.locator("body").innerText();
  console.log("TRAINED FILTER", tbody.slice(0, 500));
  await page.screenshot({ path: "/workspace/screenshots/map-trained.png" });
}

// Search Saleh
const search = page.getByPlaceholder(/Search showrooms|بحث المعارض/i);
await search.fill("Saleh");
await page.waitForTimeout(600);
const salehHit = page.locator("button").filter({ hasText: /Saleh/i }).first();
console.log("HAS_SALEH", (await salehHit.count()) > 0);
if (await salehHit.count()) {
  await salehHit.click();
  await page.waitForTimeout(800);
  const sheet = await page.locator("body").innerText();
  console.log("SALEH SHEET", sheet.slice(0, 800));
  console.log("HAS_ACTIVE_USER", /Active user|مستخدم نشط|Trained|مُدرَّب/.test(sheet));
  console.log("HAS_SURVEY_CTA", /Start survey|Continue survey|بدء|متابعة/.test(sheet));
  await page.screenshot({ path: "/workspace/screenshots/dealer-sheet.png" });
}

// Search Adel
await search.fill("Adel");
await page.waitForTimeout(500);
const adel = page.locator("button").filter({ hasText: /Adel/i }).first();
if (await adel.count()) {
  await adel.click({ force: true });
  await page.waitForTimeout(600);
  await page.screenshot({ path: "/workspace/screenshots/map-adel.png" });
}

// D0308 Hamat
await search.fill("Hamat Al Astoorah");
await page.waitForTimeout(500);
const hamat = page.locator("button").filter({ hasText: /Hamat/i }).first();
console.log("HAS_HAMAT", (await hamat.count()) > 0);

// D0069 Al Khiyar — GIS live pin, no longer closed
await search.fill("Khiyar");
await page.waitForTimeout(500);
const khiyar = page.locator("button").filter({ hasText: /Khiyar|الخيار/i }).first();
console.log("HAS_KHIYAR", (await khiyar.count()) > 0);
if (await khiyar.count()) {
  await khiyar.click();
  await page.waitForTimeout(600);
  const ksheet = await page.locator("body").innerText();
  console.log("KHIYAR_STATUS_CLOSED", /\bClosed\b/.test(ksheet.split("\n").slice(0, 20).join("\n")));
  console.log("KHIYAR_SHEET", ksheet.slice(0, 400));
  await page.screenshot({ path: "/workspace/screenshots/dealer-khiyar.png" });
}

await search.fill("");
await page.waitForTimeout(300);

const shifaBtn = page.getByRole("tab", { name: /Al Shifa|الشفا/ }).first();
console.log("HAS_SHIFA_TAB", (await shifaBtn.count()) > 0);
if (await shifaBtn.count()) {
  await shifaBtn.click();
  await page.waitForTimeout(1200);
  const sbody = await page.locator("body").innerText();
  console.log("SHIFA MAP", sbody.slice(0, 700));
  console.log("SHIFA_USED", /Used-car|المستعمل/.test(sbody));
  console.log("HAS_BOTH_CHIP", /Both markets|في السوقين/.test(sbody));
  console.log("SHIFA_ALL_DUAL_TIPS", await page.locator(".qads-tip-dual").count());
  console.log("HAS_NEXT_DESK", /Next desk|المعرض التالي/.test(sbody));
  await page.screenshot({ path: "/workspace/screenshots/map-shifa.png" });
  const bothChip = page.locator("button").filter({ hasText: /Both markets|في السوقين/ }).first();
  if (await bothChip.count()) {
    await bothChip.click();
    await page.waitForTimeout(800);
    const bothBody = await page.locator("body").innerText();
    console.log("BOTH FILTER", bothBody.match(/Showing\s+\d+|المعروض\s+\d+/)?.[0] ?? "none");
    console.log("SHIFA_BOTH_DUAL_TIPS", await page.locator(".qads-tip-dual").count());
    console.log("BOTH_SALEH", /Saleh Group/.test(bothBody));
    console.log("BOTH_NUKHBA", /Nukhba|النخبة/.test(bothBody));
    await page.screenshot({ path: "/workspace/screenshots/map-shifa-dual.png" });
  }
  await search.fill("Haraj");
  await page.waitForTimeout(600);
  const haraj = page.locator("button").filter({ hasText: /Haraj|حراج/i }).first();
  console.log("HAS_HARAJ", (await haraj.count()) > 0);
  if (await haraj.count()) {
    await haraj.click();
    await page.waitForTimeout(800);
    const hsheet = await page.locator("body").innerText();
    console.log("HARAJ SHEET", hsheet.slice(0, 700));
    console.log("HARAJ_USED_BADGE", /Used-car market|سوق المستعمل/.test(hsheet));
    console.log("HARAJ_ROUGH", /rough notes|ملاحظات أولية/i.test(hsheet));
    console.log("HARAJ_LOT_PASTE", /Inventory:\s*[—–-]/.test(hsheet) && /Showroom size:\s*[—–-]/.test(hsheet));
    console.log("HARAJ_COPY", /Copy|نسخ/.test(hsheet));
    console.log("HARAJ_CLOSED_CTA", /Lot closed|المعرض مغلق/.test(hsheet));
    await page.screenshot({ path: "/workspace/screenshots/dealer-haraj.png" });
  }
  await search.fill("");
  await page.waitForTimeout(300);

  const allChip = page.locator(".qads-chips button").first();
  if (await allChip.count()) {
    await allChip.click();
    await page.waitForTimeout(400);
  }

  const listBtn = page.getByRole("button", { name: /^List$|^قائمة$/ }).first();
  console.log("HAS_LIST_BTN", (await listBtn.count()) > 0);
  if (await listBtn.count()) {
    await listBtn.click();
    await page.waitForTimeout(800);
    const listBody = await page.locator("body").innerText();
    const listCol = page.locator("[data-list='1']");
    console.log("HAS_LIST_COL", (await listCol.count()) > 0);
    console.log("LIST_HAS_HARAJ", /Haraj Al Shifa/.test(listBody));
    console.log("LIST_HAS_SALEH", /Saleh Group/.test(listBody));
    console.log("LIST_HAS_CORRIDOR", /Ahmad Al Basri/.test(listBody));
    await page.screenshot({ path: "/workspace/screenshots/map-shifa-list.png" });
    const salehRow = listCol.locator("button").filter({ hasText: /Saleh Group/i }).first();
    if (await salehRow.count()) {
      await salehRow.click({ force: true });
      await page.waitForTimeout(800);
      const salehSheet = await page.locator("body").innerText();
      console.log("LIST_SALEH_SHEET", salehSheet.slice(0, 900));
      console.log("HAS_ROUGH_NOTES", /rough notes|ملاحظات أولية/i.test(salehSheet));
      console.log("HAS_SALEH_INV", /Inventory:\s*140/.test(salehSheet));
      console.log("HAS_SALEH_SIZE", /Showroom size:\s*2,?000/.test(salehSheet));
      await page.screenshot({ path: "/workspace/screenshots/dealer-saleh-shifa.png" });
    }
    const harajRow = listCol.locator("button").filter({ hasText: /Haraj/i }).first();
    if (await harajRow.count()) {
      await harajRow.click({ force: true });
      await page.waitForTimeout(600);
      const hsheet = await page.locator("body").innerText();
      console.log("LIST_HARAJ_POPUP", /Haraj Al Shifa/.test(hsheet) && /Start survey|بدء/.test(hsheet));
      console.log("LIST_HARAJ_LOT_PASTE", /Inventory:\s*[—–-]/.test(hsheet) && /Showroom size:\s*[—–-]/.test(hsheet));
      await page.screenshot({ path: "/workspace/screenshots/dealer-haraj-list.png" });
    }
    const najoomRow = listCol.locator("button").filter({ hasText: /Najoom/i }).first();
    if (await najoomRow.count()) {
      await najoomRow.click({ force: true });
      await page.waitForTimeout(600);
      const nsheet = await page.locator("body").innerText();
      console.log("NAJOOM_LOT_PASTE", /Najoom Al Shifa/.test(nsheet) && /Inventory:\s*[—–-]/.test(nsheet) && /Showroom size:\s*[—–-]/.test(nsheet));
      console.log("NAJOOM_NO_QADS_INV", !/Inventory:\s*140/.test(nsheet));
      await page.screenshot({ path: "/workspace/screenshots/dealer-najoom-shifa.png" });
    }
    console.log("LIST_HAS_NUKHBA_CRUISE", /Nukhba Cruise/.test(listBody));
    console.log("LIST_HAS_MUSTAQBAL", /Mustaqbal Al Sura/.test(listBody));
    console.log("LIST_HAS_NAJM_THAQIB", /Najm Al Thaqib|النجم الثاقب/.test(listBody));
    console.log("LIST_HAS_4CARS", /4cars|فور كارز/.test(listBody));
    await listBtn.click();
    await page.waitForTimeout(400);
  }

  await search.fill("Nukhba Cruise");
  await page.waitForTimeout(600);
  const cruiseHit = page.locator("button").filter({ hasText: /Nukhba Cruise/i }).first();
  console.log("HAS_CRUISE_HIT", (await cruiseHit.count()) > 0);
  if (await cruiseHit.count()) {
    await cruiseHit.click({ force: true });
    await page.waitForTimeout(800);
    const csheet = await page.locator(".qads-sheet").innerText().catch(() => page.locator("body").innerText());
    console.log("CRUISE_SHEET", csheet.slice(0, 900));
    console.log("CRUISE_INV", /Inventory:\s*17/.test(csheet));
    console.log("CRUISE_INSIDE", /Inside:\s*14/.test(csheet));
    console.log("CRUISE_SIZE", /Showroom size:\s*500/.test(csheet));
    console.log("CRUISE_JETOUR", /Jetour/.test(csheet));
    await page.screenshot({ path: "/workspace/screenshots/dealer-nukhba-cruise.png" });
  }
  await search.fill("Mustaqbal");
  await page.waitForTimeout(500);
  const mustaq = page.locator("button").filter({ hasText: /Mustaqbal/i }).first();
  if (await mustaq.count()) {
    await mustaq.click({ force: true });
    await page.waitForTimeout(600);
    const msheet = await page.locator(".qads-sheet").innerText().catch(() => "");
    console.log("MUSTAQBAL_INV", /Inventory:\s*14/.test(msheet));
    console.log("MUSTAQBAL_LICENSE", /4520/.test(msheet));
    await page.screenshot({ path: "/workspace/screenshots/dealer-mustaqbal.png" });
  }
  await search.fill("Thaqib");
  await page.waitForTimeout(500);
  const thaqib = page.locator("button").filter({ hasText: /Thaqib|النجم الثاقب/i }).first();
  if (await thaqib.count()) {
    await thaqib.click({ force: true });
    await page.waitForTimeout(600);
    const tsheet = await page.locator(".qads-sheet").innerText().catch(() => "");
    console.log("THAQIB_INV", /Inventory:\s*20/.test(tsheet));
    console.log("THAQIB_MERCEDES", /Mercedes/.test(tsheet));
    await page.screenshot({ path: "/workspace/screenshots/dealer-najm-thaqib.png" });
  }
  await search.fill("Takamul");
  await page.waitForTimeout(500);
  const takamul = page.locator("button").filter({ hasText: /Takamul|التكامل/i }).first();
  console.log("HAS_TAKAMUL_HIT", (await takamul.count()) > 0);
  if (await takamul.count()) {
    await takamul.click({ force: true });
    await page.waitForTimeout(600);
    const ksheet = await page.locator(".qads-sheet").innerText().catch(() => "");
    console.log("TAKAMUL_INV", /Inventory:\s*34/.test(ksheet));
    console.log("TAKAMUL_FORD", /Ford/.test(ksheet));
    await page.screenshot({ path: "/workspace/screenshots/dealer-takamul.png" });
  }
  await search.fill("4cars");
  await page.waitForTimeout(500);
  const fourcars = page.locator("button").filter({ hasText: /4cars|فور كارز/i }).first();
  console.log("HAS_4CARS_HIT", (await fourcars.count()) > 0);
  if (await fourcars.count()) {
    await fourcars.click({ force: true });
    await page.waitForTimeout(600);
    const fsheet = await page.locator(".qads-sheet").innerText().catch(() => "");
    console.log("FOURCARS_INV", /Inventory:\s*40/.test(fsheet));
    console.log("FOURCARS_MERCEDES", /Mercedes/.test(fsheet));
    await page.screenshot({ path: "/workspace/screenshots/dealer-4cars.png" });
  }
  await search.fill("Jaidi");
  await page.waitForTimeout(500);
  const jaidi = page.locator("button").filter({ hasText: /Jaidi|الجعيدي/i }).first();
  console.log("HAS_JAIDI_HIT", (await jaidi.count()) > 0);
  if (await jaidi.count()) {
    await jaidi.click({ force: true });
    await page.waitForTimeout(600);
    const jsheet = await page.locator(".qads-sheet").innerText().catch(() => "");
    console.log("JAIDI_INV", /Inventory:\s*19/.test(jsheet));
    console.log("JAIDI_GENESIS", /Genesis/.test(jsheet));
    await page.screenshot({ path: "/workspace/screenshots/dealer-jaidi.png" });
  }
  await search.fill("");
  const closeSheet = page.locator(".qads-sheet button").first();
  if (await closeSheet.count()) await closeSheet.click({ force: true }).catch(() => {});
  await page.waitForTimeout(400);

  const addBtn = page.locator("[data-add='1']").first();
  console.log("HAS_ADD_BTN", (await addBtn.count()) > 0);
  if (await addBtn.count()) {
    await addBtn.click({ force: true });
    await page.waitForTimeout(600);
    const addBody = await page.locator("body").innerText();
    console.log("HAS_ADD_SHEET", /Add showroom|إضافة معرض/.test(addBody));
    console.log("HAS_SAVE_AND_SURVEY", /Save and survey|حفظ وبدء المسح/.test(addBody));
    await page.screenshot({ path: "/workspace/screenshots/add-showroom.png" });
    const nameField = page.getByPlaceholder(/Name \(English\)|الاسم \(إنجليزي\)/);
    if (await nameField.count()) await nameField.fill("Walk Lot Test");
    const saveSurvey = page.locator("[data-save-survey='1']");
    if (await saveSurvey.count()) {
      await saveSurvey.click();
      await page.waitForTimeout(1500);
      console.log("SURVEY_URL", page.url());
      const stext = await page.locator("body").innerText();
      console.log("HAS_FIELD_CAPTURE", /Cars inside|سيارات بالداخل/.test(stext));
      console.log("HAS_FIELD_PHOTOS", /Facade and floor|الواجهة/.test(stext));
      console.log("HAS_AGE_SLIDER", /Older than 5 years|أقدم من 5 سنوات/.test(stext));
      await page.screenshot({ path: "/workspace/screenshots/survey-identity.png" });
    }
    const mapLink = page.getByRole("button", { name: /^Map$|^الخريطة$/ }).first();
    if (await mapLink.count()) {
      await mapLink.click();
      await page.waitForTimeout(800);
    } else {
      await page.goto("http://127.0.0.1:8080/", { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(800);
    }
  }
}

await search.fill("");
await page.waitForTimeout(300);

const qadsBtn = page.getByRole("tab", { name: /Al Qadisiyah|القادسية/ }).first();
if (await qadsBtn.count()) {
  await qadsBtn.click();
  await page.waitForTimeout(600);
}

const dash = page.getByRole("link", { name: /Dashboard|لوحة/i });
if (await dash.count()) {
  await dash.click();
  await page.waitForTimeout(2000);
  const targets = page.getByRole("button", { name: /Targets|أهداف/i });
  if (await targets.count()) {
    await targets.click();
    await page.waitForTimeout(400);
  }
  const dtext = await page.locator("body").innerText();
  console.log("DASH TEXT", dtext.slice(0, 900));
  console.log("HAS_TRAINED_STAT", /Trained|مُدرَّب/.test(dtext));
  console.log("HAS_INDUCTION_INSIGHT", /Dealer induction|تدريب المعارض|trained desks|مكتب مُدرَّب/.test(dtext));
  await page.screenshot({ path: "/workspace/screenshots/dashboard.png" });
}

const ops = page.getByRole("link", { name: /Ops|تشغيل/i });
if (await ops.count()) {
  await ops.click();
  await page.waitForTimeout(1500);
  const otext = await page.locator("body").innerText();
  console.log("OPS TEXT", otext.slice(0, 900));
  console.log("HAS_ONBOARDED", /Onboarded/.test(otext));
  console.log("HAS_SALEH_OPS", /Saleh/.test(otext));
  console.log("HAS_ADEL_OPS", /Adel/.test(otext));
  await page.screenshot({ path: "/workspace/screenshots/ops.png" });
}

console.log("CONSOLE_ERRORS", errors.length ? errors.slice(0, 8) : "none");
await browser.close();
