import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const kit = path.dirname(fileURLToPath(import.meta.url));
const upstream = path.resolve(process.argv[2] || path.join(kit, '..', 'airhand'));
const sources = ['android/app/build.gradle.kts',
    'android/app/src/main/java/app/airhand/android/ui/session/RemoteView.kt',
    'android/app/src/main/java/app/airhand/android/ui/session/PhoneSession.kt',
    'android/app/src/main/java/app/airhand/android/ui/phone/SettingsTab.kt',
    'android/app/src/main/res/values/strings.xml', 'android/app/src/main/res/values-zh/strings.xml'];
function fixture(ref) {
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'airhand-wheel-test-'));
  for (const name of sources) {
    const data = execFileSync('git', ['show', `${ref}:${name}`], { cwd: upstream });
    fs.mkdirSync(path.dirname(path.join(dest, name)), { recursive: true });
    fs.writeFileSync(path.join(dest, name), data);
  }
  return dest;
}
function run(dest, ...args) {
  return spawnSync(process.execPath, [path.join(kit, 'apply.mjs'), dest, ...args], { encoding: 'utf8' });
}
for (const ref of ['v0.4.0', 'origin/main']) {
  test(`${ref}: check, apply, repeat, restore`, () => {
    const dest = fixture(ref);
    try {
      const before = sources.map(f => fs.readFileSync(path.join(dest, f)));
      assert.equal(run(dest, '--check').status, 0);
      assert.equal(fs.existsSync(path.join(dest, '.wheel-patch-state', 'manifest.json')), false);
      assert.equal(run(dest).status, 0);
      assert.equal(run(dest).status, 0);
      const remote = fs.readFileSync(path.join(dest, sources[1]), 'utf8');
      assert(remote.indexOf('tabletWheelCompat.onTouchEvent(e)') < remote.indexOf('if (e.isFromSource(InputDevice.SOURCE_MOUSE))'));
      const instrumentation = fs.readFileSync(path.join(dest, 'android/app/src/androidTest/java/app/airhand/android/wheelpatch/WheelPatchInstrumentation.kt'), 'utf8');
      assert(!instrumentation.includes('// WHEEL_PATCH_CONFIGURE'));
      assert(instrumentation.includes(ref === 'v0.4.0' ? 'view.setWheel(reverse, 100)' : 'WheelMode.LINEAR, false'));
      assert.equal(run(dest, '--remove').status, 0);
      sources.forEach((f, i) => assert.deepEqual(fs.readFileSync(path.join(dest, f)), before[i]));
    } finally { fs.rmSync(dest, { recursive: true, force: true }); }
  });
}
test('interface change stops before changing any source', () => {
  const dest = fixture('v0.4.0');
  try {
    const remotePath = path.join(dest, sources[1]);
    fs.writeFileSync(remotePath, fs.readFileSync(remotePath, 'utf8').replace('private fun scroll(e: MotionEvent)', 'private fun renamedScroll(e: MotionEvent)'));
    const before = sources.map(f => fs.readFileSync(path.join(dest, f)));
    assert.notEqual(run(dest).status, 0);
    sources.forEach((f, i) => assert.deepEqual(fs.readFileSync(path.join(dest, f)), before[i]));
  } finally { fs.rmSync(dest, { recursive: true, force: true }); }
});
test('an outdated patch payload cannot pass repeat validation', () => {
  const dest = fixture('v0.4.0');
  try {
    assert.equal(run(dest).status, 0);
    const statePath = path.join(dest, '.wheel-patch-state', 'manifest.json');
    const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    state.payloadDigest = 'outdated';
    fs.writeFileSync(statePath, JSON.stringify(state));
    assert.notEqual(run(dest, '--check').status, 0);
    assert.equal(run(dest, '--remove').status, 0);
  } finally { fs.rmSync(dest, { recursive: true, force: true }); }
});
test('removal preserves edits made after applying patch', () => {
  const dest = fixture('v0.4.0');
  try {
    assert.equal(run(dest).status, 0);
    const remotePath = path.join(dest, sources[1]);
    fs.appendFileSync(remotePath, '\n// user changes\n');
    const edited = fs.readFileSync(remotePath);
    assert.notEqual(run(dest, '--remove').status, 0);
    assert.deepEqual(fs.readFileSync(remotePath), edited);
  } finally { fs.rmSync(dest, { recursive: true, force: true }); }
});
