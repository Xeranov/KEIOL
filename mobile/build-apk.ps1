$ErrorActionPreference = 'Stop'
$baseDir = 'C:\Users\xera\.android-toolchain'
$jdkDir = Join-Path $baseDir 'jdk-17.0.21+9'
$sdkDir = Join-Path $baseDir 'sdk'

$env:JAVA_HOME = $jdkDir
$env:PATH = "$($jdkDir)\bin;" + $env:PATH
$env:ANDROID_HOME = $sdkDir
$env:ANDROID_SDK_ROOT = $sdkDir

Set-Location -Path "c:\GIT\vidplayer\mobile\android"

$outputApk = "c:\GIT\vidplayer\mobile\android\app\build\outputs\apk\debug\app-debug.apk"
$targetApk = "c:\GIT\vidplayer\mobile\KEIOL-mobile.apk"
if (Test-Path $outputApk) {
    Remove-Item -Path $outputApk -Force -ErrorAction SilentlyContinue
}

Write-Host "Starting Gradle assembleDebug..."
.\gradlew.bat assembleDebug --stacktrace
if ($LASTEXITCODE -ne 0) {
    throw "Gradle assembleDebug failed with exit code $LASTEXITCODE"
}

if (Test-Path $outputApk) {
    Copy-Item -Path $outputApk -Destination $targetApk -Force
    Write-Host "Successfully updated KEIOL-mobile.apk at $targetApk"
}
