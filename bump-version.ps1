# bump-version.ps1
# 读取 version.json，递增补丁号，更新日期为当前时间
# 同步更新 package.json 中的 version 字段
# 使用 .NET API 读写文件，确保 UTF-8 无 BOM 且不损坏中文

$ErrorActionPreference = 'Stop'

# 设置控制台输出编码为 UTF-8，避免在 cmd 中乱码
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

# UTF8 无 BOM 编码
$utf8NoBom = New-Object System.Text.UTF8Encoding $false

$versionFile = Join-Path $PSScriptRoot 'version.json'
$packageFile = Join-Path $PSScriptRoot 'package.json'

# 读取当前版本
$verContent = [System.IO.File]::ReadAllText($versionFile, [System.Text.Encoding]::UTF8)
$v = $verContent | ConvertFrom-Json
$oldVersion = $v.version

# 递增补丁号 (X.Y.Z -> X.Y.Z+1)
$parts = $oldVersion.Split('.')
if ($parts.Length -ne 3) {
    Write-Host "[ERROR] Invalid version format: $oldVersion (expected X.Y.Z)" -ForegroundColor Red
    exit 1
}
$parts[2] = [int]$parts[2] + 1
$newVersion = "$($parts[0]).$($parts[1]).$($parts[2])"

# 当前日期时间
$now = Get-Date -Format 'yyyy.MM.dd HH:mm:ss'

# 写回 version.json
$newV = [PSCustomObject]@{
    version = $newVersion
    releaseDate = $now
}
$jsonContent = $newV | ConvertTo-Json
[System.IO.File]::WriteAllText($versionFile, $jsonContent, $utf8NoBom)

# 同步更新 package.json 中的 version 字段（仅替换顶层的 version 值，不改动其他内容）
$pkgContent = [System.IO.File]::ReadAllText($packageFile, [System.Text.Encoding]::UTF8)
$replacement = '${1}' + $newVersion + '${3}'
$pkgContent = $pkgContent -replace '(?m)^(\s*"version"\s*:\s*")([^"]*)(")', $replacement
[System.IO.File]::WriteAllText($packageFile, $pkgContent, $utf8NoBom)

Write-Host "  Version: $oldVersion -> $newVersion  ($now)" -ForegroundColor Green
