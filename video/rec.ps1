# Record the browser-pane area of the screen for N seconds.
# Usage: rec.ps1 -Name s3_talk -Seconds 75
param([string]$Name, [int]$Seconds = 60, [int]$X = 845, [int]$Y = 168, [int]$W = 1070, [int]$H = 776)
$ff = "$env:LOCALAPPDATA\Microsoft\WinGet\Links\ffmpeg.exe"
$out = Join-Path $PSScriptRoot "raw\$Name.mp4"
& $ff -hide_banner -loglevel error -f gdigrab -framerate 20 -draw_mouse 0 `
  -offset_x $X -offset_y $Y -video_size "${W}x${H}" -i desktop -t $Seconds `
  -c:v libx264 -preset ultrafast -crf 18 -pix_fmt yuv420p -y $out
"saved $out"
