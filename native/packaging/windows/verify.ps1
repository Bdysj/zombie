param([Parameter(Mandatory)][string]$ReleaseDir)
$ErrorActionPreference = "Stop"
if ($env:RUNNER_ENVIRONMENT -ne "github-hosted" -or !$env:RUNNER_TEMP) {
    throw "This installation test requires a disposable GitHub-hosted Windows runner."
}

function Invoke-Silent([string]$Exe, [string]$Options) {
    $flags = "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART $Options"
    $p = Start-Process -FilePath $Exe -ArgumentList $flags -WindowStyle Hidden -Wait -PassThru
    if ($p.ExitCode -ne 0) { throw "$Exe failed: $($p.ExitCode)" }
}

$source = (Resolve-Path -LiteralPath (Join-Path $ReleaseDir "夜光花园")).Path
$setup = Join-Path $ReleaseDir "NightGarden-0.6.1-windows-x64-setup.exe"
$app = Join-Path $env:RUNNER_TEMP "安装 测试-$([guid]::NewGuid())"
$options = '/SP- /DIR="{0}"' -f $app
Invoke-Silent $setup $options
foreach ($file in Get-ChildItem -LiteralPath $source -File -Recurse) {
    $relative = $file.FullName.Substring($source.Length + 1)
    $copy = Join-Path $app $relative
    if ((Get-FileHash -LiteralPath $file.FullName).Hash -ne (Get-FileHash -LiteralPath $copy).Hash) {
        throw "Installed file differs: $relative"
    }
}

$editable = @("garden.json", "skins.json", "balance.txt", "管理数据/probe.txt")
New-Item -ItemType Directory -Path (Join-Path $app "管理数据") | Out-Null
foreach ($name in $editable) {
    Set-Content -LiteralPath (Join-Path $app $name) -Value "edited $name" -Encoding UTF8 -NoNewline
}
function Assert-Edits {
    foreach ($name in $editable) {
        if ((Get-Content -LiteralPath (Join-Path $app $name) -Raw) -cne "edited $name") {
            throw "User data changed: $name"
        }
    }
}

Invoke-Silent $setup $options
Assert-Edits
Invoke-Silent (Join-Path $app "unins000.exe") ""
Assert-Edits
foreach ($name in "夜光花园.exe", "管理中心/管理中心.exe") {
    if (Test-Path -LiteralPath (Join-Path $app $name)) { throw "Not removed: $name" }
}
Write-Host "Verified installation, reinstall and uninstall without launching the game or editor."
