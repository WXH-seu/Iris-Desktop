$ErrorActionPreference = 'Stop'
$service = Join-Path $PSScriptRoot 'voice_service.py'
$prefs = Join-Path $PSScriptRoot 'iris.local.json'
$localConfig = if (Test-Path -LiteralPath $prefs) { Get-Content -LiteralPath $prefs -Raw -Encoding UTF8 | ConvertFrom-Json }
$python = @($localConfig.python, $localConfig.paths.python, $env:IRIS_PYTHON,
  "$env:USERPROFILE\miniforge3\envs\GPTSoVits\python.exe",
  "$env:USERPROFILE\miniconda3\envs\GPTSoVits\python.exe",
  "$env:USERPROFILE\anaconda3\envs\GPTSoVits\python.exe",
  "$PSScriptRoot\.venv\Scripts\python.exe", "$env:CONDA_PREFIX\python.exe") |
  Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) } | Select-Object -First 1
if (!$python) { throw 'Select python.exe in the Iris workbench first.' }
$port = [int](Get-Content -LiteralPath (Join-Path $PSScriptRoot 'voice.json') -Raw -Encoding UTF8 | ConvertFrom-Json).port
if ($env:IRIS_VOICE_PORT) { $port = [int]$env:IRIS_VOICE_PORT }
function Test-IrisVoiceReady {
    $client = [Net.Sockets.TcpClient]::new()
    try {
        $connect = $client.ConnectAsync('127.0.0.1', $port)
        if (-not $connect.Wait(3000)) { throw 'Iris voice connection timed out.' }
    } catch {
        $cause = $_.Exception.GetBaseException()
        if ($cause -is [Net.Sockets.SocketException] -and $cause.SocketErrorCode -eq 'ConnectionRefused') {
            return $false
        }
        throw
    } finally {
        $client.Dispose()
    }
    $health = Invoke-RestMethod -Uri "http://127.0.0.1:$port/health" -TimeoutSec 5
    if ($health.service -ne 'iris-voice') { throw "Port $port is occupied by another service." }
    return $true
}
$mutex = [Threading.Mutex]::new($false, "Local\IrisVoiceStart-$port")
$held = $false
try {
    try { $held = $mutex.WaitOne(25000) } catch [Threading.AbandonedMutexException] { $held = $true }
    if (-not $held) { throw 'Iris voice startup is still pending.' }
    if (Test-IrisVoiceReady) {
        Write-Output 'Iris voice service is already running.'
        return
    }
    $worker = Start-Process -FilePath $python -ArgumentList @(('"' + $service + '"'), '--background') -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru
    $deadline = [DateTime]::UtcNow.AddSeconds(20)
    do {
        Start-Sleep -Milliseconds 300
        if (Test-IrisVoiceReady) {
            Write-Output "Iris voice service is ready on port $port."
            return
        }
        if ($worker.HasExited) { throw "Iris voice exited with code $($worker.ExitCode). See logs/service.log." }
    } while ([DateTime]::UtcNow -lt $deadline)
    throw 'Iris voice did not become ready. See logs/service.log.'
} finally {
    if ($held) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
