$ErrorActionPreference = 'Stop'
$baseDir = 'C:\Users\xera\.android-toolchain'
$jdkDir = Join-Path $baseDir 'jdk-17.0.21+9'
$sdkDir = Join-Path $baseDir 'sdk'

$env:JAVA_HOME = $jdkDir
$env:PATH = "$($jdkDir)\bin;" + $env:PATH
$env:ANDROID_HOME = $sdkDir
$env:ANDROID_SDK_ROOT = $sdkDir

Set-Location -Path "c:\GIT\vidplayer\mobile\android"

Write-Host "Starting Gradle assembleDebug..."
.\gradlew.bat assembleDebug --stacktrace
