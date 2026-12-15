#Requires -Version 7.0
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidateSet('Characters', 'Blender', 'Voice-v1')]
    [string] $Package,
    [string] $GptRoot = $env:IRIS_GPT_SOVITS_ROOT,
    [string] $Archive
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$target = $repo
if ($Package -eq 'Voice-v1') {
    if (-not $GptRoot -or -not (Test-Path -LiteralPath (Join-Path $GptRoot 'GPT_SoVITS') -PathType Container)) {
        throw '请用 -GptRoot 指定包含 GPT_SoVITS 子目录的 GPT-SoVITS 根目录。'
    }
    $target = (Resolve-Path -LiteralPath $GptRoot).Path
}

$name = "Iris-$Package.zip"
$line = @(Get-Content -LiteralPath (Join-Path $repo 'resources.sha256') | Where-Object { ($_ -split '\s+')[1] -eq $name })
if ($line.Count -ne 1) { throw "缺少唯一的校验值 $name" }
$hash = ($line[0] -split '\s+')[0]
if (-not $Archive) {
    $cache = Join-Path $repo '.tmp/resources-v1'
    New-Item -ItemType Directory -Path $cache -Force | Out-Null
    $Archive = Join-Path $cache $name
    if (-not (Test-Path -LiteralPath $Archive)) {
        $url = "https://github.com/WXH-seu/Iris-Desktop/releases/download/resources-v1/$name"
        $part = "$Archive.$([guid]::NewGuid()).partial"
        Invoke-WebRequest -Uri $url -OutFile $part
        if ((Get-FileHash -LiteralPath $part -Algorithm SHA256).Hash -ne $hash) {
            throw "下载校验失败，请检查网络和临时文件 $part"
        }
        Move-Item -LiteralPath $part -Destination $Archive
    }
}
$Archive = (Resolve-Path -LiteralPath $Archive).Path
if ((Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash -ne $hash) {
    throw "SHA-256 校验失败，未解压。请重新下载 $Archive"
}

$zip = [IO.Compression.ZipFile]::OpenRead($Archive)
try {
    $prefix = [IO.Path]::GetFullPath($target).TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
    $pending = @()
    foreach ($entry in $zip.Entries) {
        $file = [IO.Path]::GetFullPath((Join-Path $target $entry.FullName))
        if (-not $file.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) { throw '压缩包包含越界路径。' }
        if (Test-Path -LiteralPath $file) {
            $stream = $entry.Open()
            try { $expected = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash }
            finally { $stream.Dispose() }
            if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $expected) {
                throw "发现内容不同的本地文件，已停止。请先备份并移走 $file"
            }
        } else {
            $pending += $entry
        }
    }
    foreach ($entry in $pending) {
        $file = Join-Path $target $entry.FullName
        [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($file)) | Out-Null
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $file, $false)
    }
    Write-Host "$name 校验通过，共 $($zip.Entries.Count) 个文件，本次新增 $($pending.Count) 个。"
} finally {
    $zip.Dispose()
}
