param(
    [Parameter(Mandatory=$true)][string]$Manifest,
    [Parameter(Mandatory=$true)][string]$OutputDirectory,
    [switch]$InstallDependencies
)
$ErrorActionPreference = 'Stop'
# Explicit first-time dependency install; calculations never require a network.
$Root = $PSScriptRoot
$ManifestPath = (Resolve-Path -LiteralPath $Manifest).Path
$OutputPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDirectory)
if (Test-Path -LiteralPath $OutputPath) { throw 'Output directory already exists. Choose a new directory.' }
$EnvPath = Join-Path $Root '.venv-calibration'
$Python = Join-Path $EnvPath 'Scripts\python.exe'
if ($InstallDependencies) {
    if (!(Test-Path -LiteralPath $Python)) {
        & py -3.12 -m venv $EnvPath
        if ($LASTEXITCODE -ne 0) { throw 'Python 3.12 virtual environment setup failed.' }
    }
    & $Python -m pip install -r (Join-Path $Root 'requirements-calibration.txt')
    if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
}
if (!(Test-Path -LiteralPath $Python)) { throw 'Install Python 3.12, then rerun with -InstallDependencies once.' }
& $Python -c "import numpy, scipy, skrf; assert (numpy.__version__,scipy.__version__,skrf.__version__)==('2.3.5','1.17.0','2.0.0'), 'Pinned dependency versions required'"
if ($LASTEXITCODE -ne 0) { throw 'Dependency verification failed. Rerun with -InstallDependencies.' }
$Job = Get-Content -LiteralPath $ManifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
if ($Job.PSObject.Properties.Name -contains 'method') { $Script = 'calibration_engine.py' }
elseif ($Job.PSObject.Properties.Name -contains 'kind') { $Script = 'characterize_cal_kit.py' }
else { throw 'Manifest must specify calibration method or kit kind.' }
& $Python (Join-Path $Root $Script) $ManifestPath $OutputPath
if ($LASTEXITCODE -ne 0) { throw 'Calculation refused or failed. Check terminal and any diagnostic JSON in the output directory.' }
Write-Host "Engineering output (not a calibration certificate): $OutputPath"
