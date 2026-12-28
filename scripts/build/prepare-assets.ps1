# Copies YOUR assets from materials/ into public/assets/ in a web-friendly form.
# - Companion sprites: cropped to their visible pixels, optionally cropped to a bust framing,
#   resized to at most 720 px tall (fast to load, still sharp).
# - Pet sprite sheet and sounds: copied with clean file names.
# Re-run after changing art:  powershell -ExecutionPolicy Bypass -File scripts/build/prepare-assets.ps1
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$src = Join-Path $root 'materials'
$out = Join-Path $root 'public\assets'
New-Item -ItemType Directory -Force (Join-Path $out 'companion'), (Join-Path $out 'pet'), (Join-Path $out 'sounds') | Out-Null

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public static class AlphaBox {
  public static Rectangle Find(Bitmap bmp, byte threshold) {
    var rect = new Rectangle(0, 0, bmp.Width, bmp.Height);
    var data = bmp.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
    int stride = data.Stride; byte[] px = new byte[stride * bmp.Height];
    Marshal.Copy(data.Scan0, px, 0, px.Length); bmp.UnlockBits(data);
    int minX = bmp.Width, minY = bmp.Height, maxX = -1, maxY = -1;
    for (int y = 0; y < bmp.Height; y++) for (int x = 0; x < bmp.Width; x++) {
      if (px[y * stride + x * 4 + 3] > threshold) {
        if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
    if (maxX < 0) return rect;
    return new Rectangle(minX, minY, maxX - minX + 1, maxY - minY + 1);
  }
}
'@

# name in materials -> output name, and fraction of the cropped height to keep (bust framing)
$sprites = @(
  @{ in = 'normal.png';             out = 'neutral.png';      keep = 1.0 },
  @{ in = 'approve.png';            out = 'approve.png';      keep = 1.0 },
  @{ in = 'confused.png';           out = 'confused.png';     keep = 1.0 },
  @{ in = 'dissapointed.png';       out = 'disappointed.png'; keep = 0.62 },
  @{ in = 'background-removed.png'; out = 'evil.png';         keep = 0.70 }
)
$maxH = 720
foreach ($s in $sprites) {
  $p = Join-Path $src "character_assets\sprites\$($s.in)"
  if (-not (Test-Path $p)) { Write-Warning "missing $($s.in)"; continue }
  $bmp = [System.Drawing.Bitmap]::FromFile($p)
  $box = [AlphaBox]::Find($bmp, 24)
  $h = [int][Math]::Round($box.Height * $s.keep)
  $crop = New-Object System.Drawing.Rectangle $box.X, $box.Y, $box.Width, $h
  $scale = [Math]::Min(1.0, $maxH / $crop.Height)
  $w2 = [int][Math]::Round($crop.Width * $scale); $h2 = [int][Math]::Round($crop.Height * $scale)
  $dst = New-Object System.Drawing.Bitmap $w2, $h2, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($dst)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.DrawImage($bmp, (New-Object System.Drawing.Rectangle 0, 0, $w2, $h2), $crop, [System.Drawing.GraphicsUnit]::Pixel)
  $g.Dispose(); $bmp.Dispose()
  $dst.Save((Join-Path $out "companion\$($s.out)"), [System.Drawing.Imaging.ImageFormat]::Png)
  $dst.Dispose()
  Write-Output ("companion/{0}: {1}x{2}" -f $s.out, $w2, $h2)
}

Copy-Item (Join-Path $src 'character_assets\sprites\pet sprite.png') (Join-Path $out 'pet\cat.png') -Force
Write-Output 'pet/cat.png copied'

$sounds = @{ 'app start.mp3' = 'app-start.mp3'; 'click.mp3' = 'click.mp3'; 'error.mp3' = 'error.mp3'; 'evil laugh.mp3' = 'evil-laugh.mp3' }
foreach ($k in $sounds.Keys) {
  $p = Join-Path $src "music\$k"
  if (Test-Path $p) { Copy-Item $p (Join-Path $out "sounds\$($sounds[$k])") -Force; Write-Output "sounds/$($sounds[$k]) copied" }
}
