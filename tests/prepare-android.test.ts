import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SCRIPT = new URL("../scripts/prepare-android.mjs", import.meta.url).pathname;

/** The parts of Capacitor 8's Android template that the script changes. */
function project() {
  const root = mkdtempSync(join(tmpdir(), "kepez-android-"));
  const write = (path: string, text: string) => {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  write(
    "app/src/main/AndroidManifest.xml",
    `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher">
    </application>
    <uses-permission android:name="android.permission.INTERNET" />
</manifest>`,
  );
  write(
    "app/build.gradle",
    `defaultConfig {\n        applicationId "az.kepez.bilet"\n        versionCode 1\n        versionName "1.0"\n}`,
  );
  write(
    "app/src/main/res/values/ic_launcher_background.xml",
    `<resources>\n    <color name="ic_launcher_background">#FFFFFF</color>\n</resources>`,
  );
  write(
    "app/src/main/res/values/styles.xml",
    `<style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">\n        <item name="android:background">@drawable/splash</item>\n    </style>`,
  );
  write("app/src/main/res/drawable/splash.png", "old");
  write("app/src/main/res/drawable-port-hdpi/splash.png", "old");
  return {
    root,
    read: (path: string) => readFileSync(join(root, path), "utf8"),
    done: () => rmSync(root, { recursive: true }),
  };
}
const run = (root: string, code = "42") =>
  execFileSync(process.execPath, [SCRIPT, root], {
    env: { ...process.env, ANDROID_VERSION_CODE: code },
    encoding: "utf8",
    stdio: "pipe",
  });
const version = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;

test("the Android project gets the camera, a version, icons, and no backup of logins", () => {
  const p = project();
  run(p.root);
  const manifest = p.read("app/src/main/AndroidManifest.xml");
  assert.match(manifest, /android:allowBackup="false"/);
  assert.match(manifest, /dataExtractionRules="@xml\/data_extraction_rules"/);
  assert.match(manifest, /android\.permission\.CAMERA/);
  assert.match(manifest, /android\.permission\.INTERNET/);
  assert.match(p.read("app/src/main/res/xml/data_extraction_rules.xml"), /<device-transfer>[\s\S]*domain="root"/);
  const gradle = p.read("app/build.gradle");
  assert.match(gradle, /versionCode 42\n/);
  assert.ok(gradle.includes(`versionName "${version}"`));
  assert.ok(gradle.includes('applicationId "az.kepez.bilet"'), "the app keeps its identity");
  assert.match(p.read("app/src/main/res/values/ic_launcher_background.xml"), /#0B46B5/);
  assert.notEqual(p.read("app/src/main/res/drawable-port-hdpi/splash.png"), "old");
  p.done();
});

test("running it twice changes nothing more", () => {
  const p = project();
  run(p.root);
  const once = p.read("app/src/main/AndroidManifest.xml") + p.read("app/src/main/res/values/styles.xml");
  run(p.root);
  assert.equal(p.read("app/src/main/AndroidManifest.xml") + p.read("app/src/main/res/values/styles.xml"), once);
  p.done();
});

test("an unfamiliar template stops the build instead of shipping without the camera", () => {
  const p = project();
  writeFileSync(join(p.root, "app/src/main/AndroidManifest.xml"), "<manifest>something new</manifest>");
  assert.throws(() => run(p.root), /no longer looks as expected/);
  p.done();
});

test("a nonsense version code is refused", () => {
  const p = project();
  for (const bad of ["0", "1.5", "abc", "99999999999"]) assert.throws(() => run(p.root, bad), /ANDROID_VERSION_CODE/);
  p.done();
});

test("without an Android project it explains what to do", () => {
  assert.throws(() => run("/nonexistent"), /cap add android/);
});
