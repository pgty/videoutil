# download-ffmpeg.ps1
# 下载 Windows 版 FFmpeg (essentials 构建) 到 resources/ffmpeg-win/
# 用法:
#   powershell -ExecutionPolicy Bypass -File scripts/download-ffmpeg.ps1
#
# 说明:
#   - 仓库不包含任何 .exe（见 .gitignore），此脚本用于补齐打包必需的 ffmpeg.exe / ffprobe.exe
#   - 下载源: https://www.gyan.dev/ffmpeg/builds/ (本项目采用的 essentials 构建)
#   - macOS 用户请改用 `brew install ffmpeg` 或官方静态构建，放入 resources/ffmpeg-mac/

$ErrorActionPreference = "Stop"

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$OutDir   = Join-Path $RepoRoot "resources" "ffmpeg-win"
$ZipUrl   = "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip"
$TempZip  = Join-Path $env:TEMP "ffmpeg-release-essentials.zip"

# 确保输出目录存在
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

Write-Host "[1/3] 下载 FFmpeg essentials 构建 ..."
Write-Host "  URL : $ZipUrl"
if (Test-Path $TempZip) { Remove-Item $TempZip -Force }
# 强制 TLS 1.2，避免旧系统协议协商失败
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Invoke-WebRequest -Uri $ZipUrl -OutFile $TempZip -UseBasicParsing

Write-Host "[2/3] 解压 ffmpeg.exe / ffprobe.exe ..."
$tempExtract = Join-Path $env:TEMP "ffmpeg-essentials-extract"
if (Test-Path $tempExtract) { Remove-Item $tempExtract -Recurse -Force }
Expand-Archive -Path $TempZip -DestinationPath $tempExtract -Force

$srcDir = Get-ChildItem -Path $tempExtract -Filter "ffmpeg-*-essentials_build" -Directory | Select-Object -First 1
if (-not $srcDir) { throw "未找到解压后的 ffmpeg 目录，请检查下载是否完整。" }
$binDir = Join-Path $srcDir.FullName "bin"

foreach ($exe in @("ffmpeg.exe", "ffprobe.exe")) {
    $src = Join-Path $binDir $exe
    if (-not (Test-Path $src)) { throw "在压缩包中未找到 $exe" }
    Copy-Item -Path $src -Destination (Join-Path $OutDir $exe) -Force
    Write-Host "  已复制 $exe -> resources/ffmpeg-win/$exe"
}

# 清理临时文件
Remove-Item $TempZip -Force -ErrorAction SilentlyContinue
Remove-Item $tempExtract -Recurse -Force -ErrorAction SilentlyContinue

Write-Host "[3/3] 完成。FFmpeg 位于: $OutDir"
Write-Host "现在可以运行 build-installer.bat 或 build-portable.bat 进行打包。"
