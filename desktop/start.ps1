$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$runtime=Join-Path $PSScriptRoot 'node_modules\electron\dist\electron.exe'
if(-not(Test-Path -LiteralPath $runtime)){throw '桌宠运行环境缺失，请在此文件夹运行 npm install。'}
Start-Process -FilePath $runtime -ArgumentList @('.', '--no-console') -WorkingDirectory $PSScriptRoot -WindowStyle Hidden
