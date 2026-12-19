param([ValidateRange(0,80)][double]$RaiseMm=45, [switch]$Resume)
$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot
function Invoke-Checked([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Command failed: $Program $Arguments" }
}
$python = ".\.venv\Scripts\python.exe"
if (!(Test-Path -LiteralPath $python)) {
    Invoke-Checked python @("-m","venv",".venv")
}
Invoke-Checked $python @("-m","pip","install","--disable-pip-version-check","-r","requirements.txt")
Invoke-Checked $python @("-m","pip","check")
New-Item -ItemType Directory -Force work | Out-Null
$flags = @("-std=c++20","-O3","-fopenmp","-ffp-contract=off")
foreach ($prog in @("verify","wave")) {
    $cpp = if ($prog -eq "wave") { "solver/main.cpp" } else { "solver/verify.cpp" }
    $binary = "work/$prog.exe"
    if (!$Resume -or !(Test-Path $binary) -or
        (Get-Item $cpp,"solver/wave.hpp" | Where-Object LastWriteTime -gt (Get-Item $binary).LastWriteTime)) {
        Invoke-Checked g++ ($flags + @($cpp,"-o",$binary))
    }
}
Invoke-Checked $python @("-m","bench.inputs")
Invoke-Checked $python @("-m","unittest","bench.test_metrics")
$checks = & .\work\verify.exe
if ($LASTEXITCODE -ne 0) { throw "Solver checks failed" }
[IO.File]::WriteAllText((Join-Path $PSScriptRoot "solver/checks.csv"), ($checks -join "`n")+"`n", [Text.UTF8Encoding]::new($false))
$run = @("-m","bench.run","--raise-mm",$RaiseMm.ToString([Globalization.CultureInfo]::InvariantCulture))
if ($Resume) { $run += "--resume" }
Invoke-Checked $python $run
Invoke-Checked $python @("solver/field_check.py","-v")
Invoke-Checked $python @("tests/audit.py")
Invoke-Checked node @("tests/check.mjs")
