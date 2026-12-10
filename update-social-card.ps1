# =====================================================================
#  update-social-card.ps1
#  Rebuilds assets/social/og-image.jpg, the picture that shows when
#  someone shares your link (Facebook, Messenger, LinkedIn, Discord, X).
#  It screenshots docs/social-card.html with Microsoft Edge, so the card
#  matches your name, status, role and photo in config/profile.js.
#  Run it by double-clicking update-social-card.bat, then deploy.
# =====================================================================
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$card = Join-Path $root 'docs\social-card.html'
$outDir = Join-Path $root 'assets\social'
$out = Join-Path $outDir 'og-image.jpg'

$browser = @(
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $browser) { throw 'Microsoft Edge or Google Chrome is needed to draw the card.' }

# A throwaway browser profile, so this never touches your normal Edge windows
$work = Join-Path $env:TEMP ('social-card-' + [guid]::NewGuid().ToString('N'))
$png = Join-Path $work 'card.png'
New-Item -ItemType Directory -Path $work | Out-Null
try {
    Write-Host 'Drawing the card...'
    $browserArgs = @('--headless=new', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
        "--user-data-dir=`"$work\profile`"", '--window-size=1200,630', '--virtual-time-budget=15000',
        "--screenshot=`"$png`"", "`"$card`"")
    $p = Start-Process -FilePath $browser -ArgumentList $browserArgs -PassThru -WindowStyle Hidden
    if (-not $p.WaitForExit(90000)) { $p.Kill(); throw 'The browser took too long to draw the card.' }
    if (-not (Test-Path $png)) { throw 'The browser did not save a screenshot.' }

    # Save as JPEG: about a quarter of the PNG's size, and WhatsApp skips previews over ~300 KB
    Add-Type -AssemblyName System.Drawing
    $img = [System.Drawing.Image]::FromFile($png)
    try {
        if ($img.Width -ne 1200 -or $img.Height -ne 630) { throw "Expected a 1200x630 picture but got $($img.Width)x$($img.Height)." }
        if (-not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir | Out-Null }
        $jpeg = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
        $quality = New-Object System.Drawing.Imaging.EncoderParameters 1
        $quality.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality, [long]90)
        $img.Save($out, $jpeg, $quality)
    } finally { $img.Dispose() }

    Write-Host ('Saved assets\social\og-image.jpg ({0:N0} KB).' -f ((Get-Item $out).Length / 1KB))
    Write-Host 'Deploy to put it online. Apps keep old previews for a while: paste your link into'
    Write-Host 'developers.facebook.com/tools/debug or linkedin.com/post-inspector to refresh them.'
} finally {
    Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
}
