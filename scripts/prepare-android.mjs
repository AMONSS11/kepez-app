// Finishes the Android project that `npx cap add android` generates.
//
//   npm run build && npx cap add android && npm run android:prepare && npx cap sync android
//
// The android/ folder is generated fresh on every build, so everything the app
// needs beyond Capacitor's template lives here. If the template ever changes and
// a step no longer fits, this stops the build instead of quietly skipping it.
import { cpSync, existsSync, globSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const APP = join(process.argv[2] ?? "android", "app");
const MAIN = join(APP, "src/main");
const BLUE = "#0B46B5";

if (!existsSync(join(MAIN, "AndroidManifest.xml"))) {
  console.error(`No Android project in ${APP}. Run "npx cap add android" first.`);
  process.exit(1);
}

/** Changes one file. `done` recognises a file that was already changed, so running twice is safe. */
function edit(path, what, done, from, to) {
  const text = readFileSync(path, "utf8");
  if (done.test(text)) return;
  if (!from.test(text))
    throw new Error(`${what}: ${path} no longer looks as expected. Check Capacitor's Android template.`);
  writeFileSync(path, text.replace(from, to));
}

const manifest = join(MAIN, "AndroidManifest.xml");

// Logins and saved tickets stay on this phone: not in Google's backup, not on a new phone.
edit(
  manifest,
  "Backup",
  /android:allowBackup="false"/,
  /android:allowBackup="true"/,
  'android:allowBackup="false"\n        android:dataExtractionRules="@xml/data_extraction_rules"',
);
const nothing = ["root", "file", "database", "sharedpref", "external"]
  .map((d) => `        <exclude domain="${d}" path="." />`)
  .join("\n");
mkdirSync(join(MAIN, "res/xml"), { recursive: true });
writeFileSync(
  join(MAIN, "res/xml/data_extraction_rules.xml"),
  `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
    <cloud-backup>
${nothing}
    </cloud-backup>
    <device-transfer>
${nothing}
    </device-transfer>
</data-extraction-rules>
`,
);

// Gate staff scan QR codes with the camera. Phones without one can still install the app.
edit(
  manifest,
  "Camera permission",
  /android\.permission\.CAMERA/,
  /<uses-permission android:name="android\.permission\.INTERNET" \/>/,
  `<uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.CAMERA" />
    <uses-feature android:name="android.hardware.camera" android:required="false" />`,
);

// Android only installs an update whose version code is higher than the last one.
const code = process.env.ANDROID_VERSION_CODE ?? "1";
if (!/^[1-9]\d{0,8}$/.test(code)) throw new Error(`ANDROID_VERSION_CODE must be a whole number, not "${code}"`);
const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const gradle = join(APP, "build.gradle");
edit(gradle, "Version code", /(?!)/, /versionCode \d+/, `versionCode ${code}`);
edit(gradle, "Version name", /(?!)/, /versionName "[^"]*"/, `versionName "${version}"`);

// Icons, and a club-blue start screen instead of a white flash.
cpSync(new URL("../resources/android/res/", import.meta.url), join(MAIN, "res"), { recursive: true });
edit(
  join(MAIN, "res/values/ic_launcher_background.xml"),
  "Icon colour",
  /(?!)/,
  /(<color name="ic_launcher_background">)[^<]*/,
  `$1${BLUE}`,
);
edit(
  join(MAIN, "res/values/styles.xml"),
  "Start screen",
  /windowSplashScreenBackground/,
  /(<item name="android:background">@drawable\/splash<\/item>)/,
  `$1\n        <item name="windowSplashScreenBackground">@color/ic_launcher_background</item>`,
);
const splash = readFileSync(new URL("../resources/android/splash.png", import.meta.url));
const screens = globSync("res/drawable*/splash.png", { cwd: MAIN });
if (!screens.length) throw new Error("Start screen images are missing. Check Capacitor's Android template.");
for (const file of screens) writeFileSync(join(MAIN, file), splash);

console.log(`Android project ready: version ${version} (${code})`);
