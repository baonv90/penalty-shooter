/** Plays the game by itself and photographs exact moments. See README.md in this folder. */
import { mkdir, rm, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createServer } from "vite";
import { installClock } from "./clock.mjs";
import { DEVICES, SCENES } from "./scenes.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    device: { type: "string", default: "desktop,tv" },
    stadium: { type: "string", default: "stamford-bridge" },
    keeper: { type: "string", default: "human" },
    out: { type: "string", default: "photos" },
  },
});
const names = positionals.length ? positionals : Object.keys(SCENES);
const deviceNames = flags.device.split(",");
for (const [list, known] of [[names, SCENES], [deviceNames, DEVICES]])
  for (const name of list) if (!(name in known)) {
    console.error(`Unknown "${name}". Choose from: ${Object.keys(known).join(", ")}`);
    process.exit(1);
  }

let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)("playwright"));
} catch {
  console.error("Playwright is missing. Install it once, without changing package.json:\n" +
    "  npm install --no-save --no-package-lock playwright\n  npx playwright install chromium");
  process.exit(1);
}

/** Three.js polls a material that React's development remount has already freed. Builds never do this. */
const KNOWN_ERROR = "Cannot read properties of undefined (reading 'isReady')";
const DRIVER_NOISE = /GPU stall|ReadPixels|KHR_parallel_shader_compile/;

/** Dice that lead to each result. The game rolls in a fixed order, so a rule change may need new ones. */
const DICE = {
  goal: [[0.99, 0, 0.5], [0.99, 0.99, 0.5]],
  save: [[0, 0.5], [0.1, 0.5, 0.5]],
};
const BANNER = { goal: /GOAL/, save: /SAVED/ };

async function photograph(browser, url, name, deviceName, dice) {
  const scene = SCENES[name], device = DEVICES[deviceName];
  const page = await browser.newPage({ viewport: { width: device.width, height: device.height } });
  page.setDefaultTimeout(60000);
  const problems = new Set(), files = [];
  page.on("pageerror", (error) => { if (error.message !== KNOWN_ERROR) problems.add(error.message); });
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type()) && !DRIVER_NOISE.test(message.text())) problems.add(message.text().slice(0, 300));
  });
  let missed = false;
  const helper = {
    wait: (ms) => page.waitForTimeout(ms),
    click: (text) => page.getByText(text, { exact: true }).first().click(),
    tab: (index) => page.getByRole("tab").nth(index).click(),
    step: (seconds, fps = 30) => page.evaluate(([s, f]) => window.__step(s, f), [seconds, fps]),
    async press() { await page.keyboard.press("Space"); await page.waitForTimeout(60); },
    async snap(label) {
      const file = path.join(out, `${name}-${deviceName}-${label}.png`);
      await page.screenshot({ path: file });
      files.push(file);
    },
    store: (file, code, options = {}) => page.evaluate(async ([file, code, options]) => {
      const module = await import(`/src/store/${file}.ts`);
      new Function("m", "o", code)(module, options);
    }, [file, code, options]),
    /** Aims, strikes on green and stops 0.9 s later; checks that the result is the one asked for. */
    async shoot({ side, height, result }) {
      await helper.step(side); await helper.press();
      await helper.step(height); await helper.press();
      await helper.step(0.27);
      await page.evaluate((rolls) => { Math.random = () => (rolls.length ? rolls.shift() : 0.9); }, [0.5, 0.5, 0.5, 0.5, ...DICE[result][dice]]);
      await helper.press();
      await helper.step(0.9);
      const banner = page.locator(".shot-result-text");
      for (let i = 0; i < 6 && !(await banner.count()); i++) await helper.step(0.1);
      const text = (await banner.count()) ? (await banner.first().textContent()) : "nothing";
      if (BANNER[result].test(text.toUpperCase())) return;
      missed = dice + 1 < DICE[result].length;
      throw new Error(`expected a ${result}, got "${text}"`);
    },
  };
  try {
    if (!scene.menu) await page.addInitScript(installClock);
    await page.goto(`${url}?tv=${device.tv ? 1 : 0}`);
    await page.waitForSelector("#home-title");
    if (!scene.menu) {
      await scene.start(flags)(helper);
      await page.waitForFunction(() => document.querySelector(".app-shell canvas") && !document.querySelector(".home-screen") &&
        !document.body.innerText.includes("Preparing"));
      await page.evaluate(() => { window.__takeClock(); Math.random = () => 0.26; });
      if (await page.$(".skip-intro")) await helper.press();
      await helper.step(0.15);
    }
    await scene.play(helper, { device });
  } catch (error) {
    if (!missed) problems.add(error.message.split("\n")[0]);
  } finally {
    await page.close();
  }
  return missed ? photograph(browser, url, name, deviceName, dice + 1) : { files, problems: [...problems] };
}

/** All photographs of one scene side by side: rhythm and layout mistakes show up at once. */
async function contactSheet(browser, files, target) {
  const images = await Promise.all(files.map(async (file) => {
    const data = (await readFile(file)).toString("base64");
    return `<figure><img src="data:image/png;base64,${data}"><figcaption>${path.basename(file, ".png")}</figcaption></figure>`;
  }));
  const page = await browser.newPage({ viewport: { width: 1920, height: 600 } });
  await page.setContent(`<style>body{margin:0;background:#111;color:#ddd;font:15px sans-serif;display:flex;flex-wrap:wrap;gap:8px;padding:8px}
    figure{margin:0}img{display:block;height:356px}figcaption{padding:4px 0}</style>${images.join("")}`);
  await page.screenshot({ path: target, fullPage: true });
  await page.close();
}

const out = path.resolve(root, flags.out);
await mkdir(out, { recursive: true });
// A private server and cache, so a running `npm run dev` is left alone.
const server = await createServer({
  root, logLevel: "error", cacheDir: path.join(root, "node_modules/.vite-photos"),
  server: { port: 5198, hmr: false, watch: null },
});
let failed = false, browser;
try {
  await server.listen();
  browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  // The first visit waits for Vite to prepare the code; do it once, before three pages compete for it.
  const warmUp = await browser.newPage();
  await warmUp.goto(server.resolvedUrls.local[0], { timeout: 90000 });
  await warmUp.waitForSelector("#home-title", { timeout: 90000 });
  await warmUp.close();
  const jobs = deviceNames.flatMap((device) => names.map((name) => ({ name, device })));
  // More pages at once only makes software rendering time out.
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { files, problems } = await photograph(browser, server.resolvedUrls.local[0], job.name, job.device, 0);
      const sheet = path.join(out, `sheet-${job.name}-${job.device}.png`);
      await rm(sheet, { force: true });
      if (files.length) await contactSheet(browser, files, sheet);
      failed ||= problems.length > 0;
      console.log(`${problems.length ? "FAIL" : "ok  "} ${job.name} (${job.device}): ${files.length} photos`);
      for (const problem of problems) console.log(`     ${problem}`);
    }
  }));
  console.log(`Photos are in ${out}`);
} finally {
  await browser?.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
