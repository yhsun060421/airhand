[CmdletBinding()]
param(
    [string]$Ref = 'latest',
    [string]$Source = '',
    [string]$WorkRoot = (Join-Path $env:LOCALAPPDATA 'AirhandWheel/work'),
    [string]$ReferenceApk = '',
    [string]$GradleInit = '',
    [switch]$CheckOnly
)
$ErrorActionPreference = 'Stop'
$kitDir = $PSScriptRoot

function Invoke-Checked {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed (exit $LASTEXITCODE)" }
}

if (-not $Source) {
    if ($Ref -eq 'latest') {
        $remoteTags = & git ls-remote --tags --refs https://github.com/sqlpxc/airhand.git
        if ($LASTEXITCODE -ne 0) { throw 'Cannot read upstream tags.' }
        $versions = @($remoteTags | ForEach-Object {
            if ($_ -match 'refs/tags/v(\d+\.\d+\.\d+)$') { [version]$Matches[1] }
        } | Sort-Object -Descending)
        if ($versions.Count -eq 0) { throw 'No stable semantic-version tag found. Pass -Ref explicitly.' }
        $Ref = 'v' + $versions[0].ToString()
    }
    $safeRef = $Ref -replace '[^a-zA-Z0-9._-]', '_'
    if ($WorkRoot -match '[^\x00-\x7F]') { throw 'Use -WorkRoot with an ASCII path, for example D:\AirhandWheelBuild\work.' }
    $Source = Join-Path $WorkRoot ($safeRef + '-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
    Invoke-Checked git @('clone', '--depth', '1', '--branch', $Ref, 'https://github.com/sqlpxc/airhand.git', $Source)
    # Upstream release CI stamps versions from the tag; reproduce that in our fresh checkout.
    if ($Ref -match '^v(\d+\.\d+\.\d+(?:-rc\.\d+)?)$' -and -not $CheckOnly) {
        Invoke-Checked node @((Join-Path $Source '.github/scripts/set-version.mjs'), $Matches[1])
    }
}
$Source = (Resolve-Path -LiteralPath $Source).Path
if ($Source -match '[^\x00-\x7F]') {
    throw 'Android/Gradle unit tests require an ASCII source path on this Windows JDK. Use an ASCII junction or omit -Source.'
}
Invoke-Checked node @((Join-Path $kitDir 'apply.mjs'), $Source, '--check')
if ($CheckOnly) { return }
Invoke-Checked node @((Join-Path $kitDir 'apply.mjs'), $Source)

# Keep this identity for the lifetime of this personal app. Official APK signing is independent.
$signingDir = Join-Path $kitDir '.signing'
New-Item -ItemType Directory -Path $signingDir -Force | Out-Null
$keystorePath = Join-Path $signingDir 'wheelpatch.jks'
if (-not (Test-Path -LiteralPath $keystorePath)) {
    if (Test-Path -LiteralPath (Join-Path $kitDir 'dist')) {
        if (Get-ChildItem -LiteralPath (Join-Path $kitDir 'dist') -Filter '*.apk') {
            throw 'Signing key is missing but previous builds exist. Restore .signing/wheelpatch.jks from your backup before upgrading.'
        }
    }
    Invoke-Checked keytool @('-genkeypair', '-keystore', $keystorePath, '-storepass', 'airhand-wheel-local',
        '-alias', 'wheelpatch', '-keypass', 'airhand-wheel-local', '-keyalg', 'RSA', '-keysize', '3072',
        '-validity', '10000', '-dname', 'CN=Airhand Wheel Personal Build', '-noprompt')
}
$gradleArgs = @(':app:testReleaseUnitTest', ':app:lintRelease', ':app:assembleRelease', '--console=plain',
    '-Pandroid.overridePathCheck=true', "-Pairhand.keystore=$keystorePath", '-Pairhand.keystorePassword=airhand-wheel-local',
    '-Pairhand.keyAlias=wheelpatch', '-Pairhand.keyPassword=airhand-wheel-local')
if ($ReferenceApk) {
    # This shortcut is only valid for the exact official v0.4.0 source and artifact.
    # Future versions compile Rust normally; never silently reuse an old networking core.
    $expectedCommit = 'd9868a631f8b94d0142a00cb0e22fe41b9973cc3'
    $commit = (& git -C $Source rev-parse HEAD).Trim()
    if ($LASTEXITCODE -ne 0 -or $commit -ne $expectedCommit) {
        throw '-ReferenceApk is restricted to the verified official v0.4.0 commit. Build the Rust core for this version.'
    }
    & git -C $Source diff --quiet HEAD -- android/native crates Cargo.toml Cargo.lock
    if ($LASTEXITCODE -ne 0) { throw 'Rust source differs from the official reference commit; compile the native core instead.' }
    $apkPath = (Resolve-Path -LiteralPath $ReferenceApk).Path
    $expectedHash = '4eb308e636b3c7e0edc2d153a11eebf9bd59e5af67c029801fec36f71df0e999'
    if ((Get-FileHash -Algorithm SHA256 -LiteralPath $apkPath).Hash.ToLowerInvariant() -ne $expectedHash) {
        throw 'Reference APK hash mismatch. No native libraries were copied.'
    }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [IO.Compression.ZipFile]::OpenRead($apkPath)
    try {
        foreach ($abi in @('arm64-v8a', 'armeabi-v7a', 'x86_64')) {
            $entryName = "lib/$abi/libairhand_android.so"
            $entry = $archive.GetEntry($entryName)
            if ($null -eq $entry) { throw "Missing $entryName" }
            $destDir = Join-Path $Source "android/app/build/rustJniLibs/$abi"
            New-Item -ItemType Directory -Path $destDir -Force | Out-Null
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $destDir 'libairhand_android.so'), $true)
        }
    } finally { $archive.Dispose() }
    $gradleArgs += @('-x', ':app:cargoBuild')
}
if ($GradleInit) { $gradleArgs += @('--init-script', (Resolve-Path -LiteralPath $GradleInit).Path) }
$previousLocation = Get-Location
try {
    Set-Location -LiteralPath (Join-Path $Source 'android')
    Invoke-Checked '.\gradlew.bat' $gradleArgs
} finally { Set-Location -LiteralPath $previousLocation.Path }

$apkFiles = @(Get-ChildItem -LiteralPath (Join-Path $Source 'android/app/build/outputs/apk/release') -Filter '*.apk')
if ($apkFiles.Count -ne 1) { throw 'Expected exactly one release APK.' }
$outDir = Join-Path $kitDir 'dist'
New-Item -ItemType Directory -Path $outDir -Force | Out-Null
$commit = (& git -C $Source rev-parse HEAD).Trim()
$dest = Join-Path $outDir ('Airhand-Wheel-' + $commit.Substring(0, 8) + '.apk')
Copy-Item -LiteralPath $apkFiles[0].FullName -Destination $dest
$hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $dest).Hash.ToLowerInvariant()
$metadata = [ordered]@{
    upstreamCommit = $commit
    patchVersion = '1.0.0'
    applicationId = 'app.airhand.android.wheelpatch'
    sha256 = $hash
    builtAtUtc = (Get-Date).ToUniversalTime().ToString('o')
    nativeCore = $(if ($ReferenceApk) { 'verified-official-v0.4.0' } else { 'compiled-from-source' })
    checks = @('testReleaseUnitTest', 'lintRelease', 'assembleRelease')
}
$metadata | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath ($dest + '.json') -Encoding utf8
Write-Host "APK: $dest"
Write-Host "SHA256: $hash"
Write-Host 'Keep wheel-patch/.signing/wheelpatch.jks backed up. It is required for future upgrades.'
