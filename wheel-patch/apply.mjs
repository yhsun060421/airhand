#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const kit = path.dirname(fileURLToPath(import.meta.url));
const VERSION = '1.0.0';
const payloadHash = crypto.createHash('sha256');
payloadHash.update(fs.readFileSync(fileURLToPath(import.meta.url)));
for (const dir of ['src', 'tests', 'resources', 'instrumentation']) {
  for (const name of fs.readdirSync(path.join(kit, dir)).sort()) {
    payloadHash.update(`${dir}/${name}\0`).update(fs.readFileSync(path.join(kit, dir, name)));
  }
}
const payloadDigest = payloadHash.digest('hex');
const argv = process.argv.slice(2);
const repoArg = argv.find(arg => !arg.startsWith('--'));
if (!repoArg) {
  console.error('Usage: node apply.mjs <airhand-source> [--check|--remove]');
  process.exit(2);
}
const repo = fs.realpathSync(repoArg);
const statePath = path.join(repo, '.wheel-patch-state', 'manifest.json');
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const read = name => fs.readFileSync(path.join(repo, name), 'utf8').replace(/\r\n/g, '\n');
const fail = message => { throw new Error(message); };
const plan = new Map();
const put = (name, content) => plan.set(name, content);
const once = (text, anchor, replacement, file) => {
  const count = text.split(anchor).length - 1;
  if (count !== 1) fail(`Upstream interface changed: ${file}: expected one anchor, found ${count}: ${anchor.slice(0, 90)}`);
  return text.replace(anchor, replacement);
};
const addImport = (text, name) => text.replace(/^(package [^\n]+\n)/, `$1\nimport ${name}\n`);

try {
  if (fs.existsSync(statePath)) {
    const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    for (const file of state.files) {
      const full = path.join(repo, file.name);
      if (!fs.existsSync(full) || hash(fs.readFileSync(full)) !== file.afterHash)
        fail(`Patched file was changed: ${file.name}. Preserve these changes and reapply to a fresh upstream checkout.`);
    }
    if (!argv.includes('--remove')) {
      if (state.patchVersion !== VERSION || state.payloadDigest !== payloadDigest)
        fail('Patch payload changed; remove the previous patch or use a fresh upstream checkout.');
      try {
        const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
        if (head !== state.upstreamCommit) fail('Upstream commit changed under an applied patch; use a fresh checkout.');
      } catch (error) {
        if (error.message.startsWith('Upstream commit')) throw error;
      }
      console.log(`Patch ${VERSION} is already applied; all ${state.files.length} file hashes verified.`);
      process.exit(0);
    }
    // Only restore files which still exactly match our output. Never discard later user edits.
    for (const file of state.files) {
      const full = path.join(repo, file.name);
      if (file.before === null) fs.unlinkSync(full);
      else fs.writeFileSync(full, Buffer.from(file.before, 'base64'));
    }
    fs.unlinkSync(statePath);
    console.log('Patch removed; originals restored.');
    process.exit(0);
  }
  if (argv.includes('--remove')) fail('No patch manifest found; nothing was removed.');

  const java = 'android/app/src/main/java/app/airhand/android';
  const remoteName = `${java}/ui/session/RemoteView.kt`;
  let remote = read(remoteName);
  // Explicit interface guards; no fuzzy replacement or silently skipped hook.
  for (const symbol of ['private fun scroll(e: MotionEvent)', 'private fun touch(e: MotionEvent)',
    'override fun onTouchEvent(e: MotionEvent)', 'if (!hasWindowFocus) {', 'host.onInput']) {
    if (!remote.includes(symbol)) fail(`Input interface changed in ${remoteName}: ${symbol}`);
  }
  remote = addImport(remote, 'app.airhand.android.wheelpatch.TabletWheelCompat');
  remote = once(remote, '    private var mouseButtons = 0',
    '    // Airhand wheel patch: intercept vendor-generated unknown-tool swipes before Gestures.\n' +
    '    private val tabletWheelCompat = TabletWheelCompat(context) { scroll(it) }\n\n    private var mouseButtons = 0', remoteName);
  remote = once(remote, '        if (e.isFromSource(InputDevice.SOURCE_MOUSE)) return mouse(e)',
    '        if (tabletWheelCompat.onTouchEvent(e)) return true\n        if (e.isFromSource(InputDevice.SOURCE_MOUSE)) return mouse(e)', remoteName);
  remote = once(remote, '        if (!hasWindowFocus) {',
    '        if (!hasWindowFocus) {\n            tabletWheelCompat.reset()', remoteName);
  // Opening the layout editor also ends any intercepted scroll sequence.
  remote = once(remote, '            if (v != null) {\n                game.releaseAll()',
    '            if (v != null) {\n                tabletWheelCompat.reset()\n                game.releaseAll()', remoteName);
  put(remoteName, remote);
  let configureWheel;
  if (remote.includes('fun setWheel(reverse: Boolean, percent: Int)')) {
    configureWheel = 'view.setWheel(reverse, 100)';
  } else if (remote.includes('fun setWheel(reverse: Boolean, percent: Int, mode: WheelMode, smoothEnabled: Boolean)')) {
    configureWheel = 'view.setWheel(reverse, 100, app.airhand.android.data.WheelMode.LINEAR, false)';
  } else fail('Wheel configuration signature changed; update the device regression test first.');

  const settingsName = `${java}/ui/phone/SettingsTab.kt`;
  let settings = addImport(read(settingsName), 'app.airhand.android.wheelpatch.TabletWheelSettings');
  const reverse = /^(\s*)Toggle\(Icons\.Outlined\.SwapVert, stringResource\(R\.string\.reverse_wheel\),/m.exec(settings);
  if (!reverse) fail(`Settings interface changed: ${settingsName}: reverse_wheel toggle missing`);
  settings = once(settings, reverse[0], `${reverse[1]}TabletWheelSettings()\n${reverse[0]}`, settingsName);
  put(settingsName, settings);

  // Add the same control to the session menu. Upstream has two known menu structures.
  const phoneName = `${java}/ui/session/PhoneSession.kt`;
  let phone = addImport(read(phoneName), 'app.airhand.android.wheelpatch.TabletWheelSettings');
  if (phone.includes('    MenuSection(stringResource(R.string.scroll_section_mouse))')) {
    phone = once(phone, '    MenuSection(stringResource(R.string.scroll_section_mouse))',
      '    TabletWheelSettings()\n    MenuSection(stringResource(R.string.scroll_section_mouse))', phoneName);
  } else {
    phone = once(phone, '    // 操作方式：两个大按钮，一眼看出当前是哪种',
      '    TabletWheelSettings()\n\n    // 操作方式：两个大按钮，一眼看出当前是哪种', phoneName);
  }
  put(phoneName, phone);

  const gradleName = 'android/app/build.gradle.kts';
  let gradle = read(gradleName);
  gradle = once(gradle, '        applicationId = "app.airhand.android"',
    '        applicationId = "app.airhand.android.wheelpatch"', gradleName);
  gradle = once(gradle, '        versionName = appVersion',
    '        versionName = "$appVersion-wheelpatch.1"', gradleName);
  put(gradleName, gradle);

  for (const locale of ['values', 'values-zh']) {
    const name = `android/app/src/main/res/${locale}/strings.xml`;
    let strings = read(name);
    const appName = /<string name="app_name"[^>]*>[^<]+<\/string>/g;
    const labelCount = [...strings.matchAll(appName)].length;
    if (locale === 'values' && labelCount !== 1) fail(`App label interface changed: ${name}`);
    if (labelCount === 1) {
      strings = strings.replace(appName, `<string name="app_name" translatable="false">Airhand Wheel</string>`);
      put(name, strings);
    }
    put(`android/app/src/main/res/${locale}/wheel_patch.xml`, fs.readFileSync(path.join(kit, 'resources', `${locale}.xml`), 'utf8'));
  }
  for (const name of fs.readdirSync(path.join(kit, 'src')).filter(n => n.endsWith('.kt'))) {
    const dest = `${java}/wheelpatch/${name}`;
    if (fs.existsSync(path.join(repo, dest))) fail(`Refusing to overwrite existing file: ${dest}`);
    put(dest, fs.readFileSync(path.join(kit, 'src', name), 'utf8'));
  }
  for (const name of fs.readdirSync(path.join(kit, 'tests')).filter(n => n.endsWith('.kt'))) {
    const dest = `android/app/src/test/java/app/airhand/android/wheelpatch/${name}`;
    if (fs.existsSync(path.join(repo, dest))) fail(`Refusing to overwrite existing test: ${dest}`);
    put(dest, fs.readFileSync(path.join(kit, 'tests', name), 'utf8'));
  }
  for (const name of ['AndroidManifest.xml', 'WheelPatchInstrumentation.kt']) {
    const dest = name.endsWith('.xml') ? `android/app/src/androidTest/${name}` :
      `android/app/src/androidTest/java/app/airhand/android/wheelpatch/${name}`;
    if (fs.existsSync(path.join(repo, dest))) fail(`Refusing to overwrite existing device test: ${dest}`);
    put(dest, fs.readFileSync(path.join(kit, 'instrumentation', name), 'utf8')
      .replace('// WHEEL_PATCH_CONFIGURE', configureWheel));
  }
  let commit = 'unknown';
  try { commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim(); } catch {}
  const files = [...plan].map(([name, after]) => ({
    name, before: fs.existsSync(path.join(repo, name)) ? fs.readFileSync(path.join(repo, name)).toString('base64') : null,
    afterHash: hash(Buffer.from(after)),
  }));
  if (argv.includes('--check')) {
    console.log(`Compatible source interface: ${commit}; ${files.length} planned files. No files changed.`);
    process.exit(0);
  }
  // All anchors and destination files have been checked before any source file is changed.
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  const written = [];
  try {
    for (const [name, content] of plan) {
      const full = path.join(repo, name);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content);
      written.push(name);
    }
    fs.writeFileSync(statePath, JSON.stringify({ patchVersion: VERSION, payloadDigest, upstreamCommit: commit, files }, null, 2) + '\n');
  } catch (error) {
    for (const name of written.reverse()) {
      const file = files.find(f => f.name === name);
      if (file.before === null) fs.unlinkSync(path.join(repo, name));
      else fs.writeFileSync(path.join(repo, name), Buffer.from(file.before, 'base64'));
    }
    throw error;
  }
  console.log(`Applied wheel patch ${VERSION} to ${commit}: ${files.length} files. Run Gradle tests before distributing an APK.`);
} catch (error) {
  console.error(`Wheel patch stopped: ${error.message}`);
  process.exit(1);
}
