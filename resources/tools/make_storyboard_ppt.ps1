# Storyboard PPT builder (HyperStudio)
# Fills the team's ORIGINAL PowerPoint template with storyboard text and images.
# The template file itself is never modified: it is copied first, then the copy is filled.
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File make_storyboard_ppt.ps1 -Data <storyboard.json> -Template <template.pptx> -Out <output.pptx>
#
# Template slide order (fixed): 1 = cover, 2 = content (overview), 3 = preview (cut), 4 = closing
# storyboard.json keys (ASCII on purpose, this script must stay ASCII-only):
#   title, subtitle, event, date,
#   sections[]: heading, program, description, cuts[]: title, image, seconds, camera, description, transition, note
#
# Requires Microsoft PowerPoint installed on this PC.

param(
  [Parameter(Mandatory = $true)][string]$Data,
  [Parameter(Mandatory = $true)][string]$Template,
  [Parameter(Mandatory = $true)][string]$Out
)

$ErrorActionPreference = 'Stop'
$Data = (Resolve-Path -LiteralPath $Data).Path
$Template = (Resolve-Path -LiteralPath $Template).Path
$outDir = Split-Path -Parent $Out
if (-not $outDir) { $outDir = (Get-Location).Path }
$Out = Join-Path (Resolve-Path -LiteralPath $outDir).Path (Split-Path -Leaf $Out)
if (Test-Path -LiteralPath $Out) { throw "Output already exists, choose a new version name: $Out" }

$json = [System.IO.File]::ReadAllText($Data, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
$dataDir = Split-Path -Parent $Data
$warnings = New-Object System.Collections.ArrayList
Add-Type -AssemblyName System.Drawing

function Resolve-Image([string]$p) {
  if (-not $p) { return $null }
  $full = $p
  if (-not [System.IO.Path]::IsPathRooted($p)) { $full = [System.IO.Path]::GetFullPath((Join-Path $dataDir $p)) }
  if (-not (Test-Path -LiteralPath $full)) { [void]$warnings.Add("image not found: $p"); return $null }
  return $full
}

# All text-bearing shapes on a slide, including ones inside groups
function Get-TextShapes($slide) {
  $list = New-Object System.Collections.ArrayList
  foreach ($sh in $slide.Shapes) {
    if ($sh.Type -eq 6) { foreach ($g in $sh.GroupItems) { if ($g.HasTextFrame) { [void]$list.Add($g) } } }
    elseif ($sh.Type -ne 14 -and $sh.HasTextFrame) { [void]$list.Add($sh) }
  }
  return $list
}

# Find the text shape closest to a position (inches) and set its text, keeping the template formatting
function Set-TextAt($slide, [double]$leftIn, [double]$topIn, [string]$text) {
  $best = $null; $bestD = 1e9
  foreach ($sh in (Get-TextShapes $slide)) {
    if (-not $sh.TextFrame.HasText) { continue }
    $d = [Math]::Abs($sh.Left / 72 - $leftIn) + [Math]::Abs($sh.Top / 72 - $topIn)
    if ($d -lt $bestD) { $bestD = $d; $best = $sh }
  }
  if ($best -eq $null -or $bestD -gt 0.6) { [void]$warnings.Add("text slot not found near ($leftIn, $topIn)"); return }
  $best.TextFrame.TextRange.Text = $text
}

# Place an image inside a box (inches), keeping its aspect ratio, centered
function Add-ImageContained($slide, [string]$file, [double]$x, [double]$y, [double]$w, [double]$h, [bool]$toBack) {
  $img = [System.Drawing.Image]::FromFile($file)
  $iw = $img.Width; $ih = $img.Height; $img.Dispose()
  $r = [Math]::Min($w / $iw, $h / $ih)
  $pw = $iw * $r; $ph = $ih * $r
  $pic = $slide.Shapes.AddPicture($file, 0, -1, ($x + ($w - $pw) / 2) * 72, ($y + ($h - $ph) / 2) * 72, $pw * 72, $ph * 72)
  if ($toBack) { $pic.ZOrder(1) }
}

Copy-Item -LiteralPath $Template -Destination $Out
$app = New-Object -ComObject PowerPoint.Application
try {
  $pres = $app.Presentations.Open($Out, $false, $false, $false)
  $slideW = $pres.PageSetup.SlideWidth / 72
  $slideH = $pres.PageSetup.SlideHeight / 72

  # 1. cover
  $cover = $pres.Slides.Item(1)
  if ($json.event) { Set-TextAt $cover 3.33 3.03 $json.event }
  if ($json.title) { Set-TextAt $cover 1.67 3.46 $json.title }
  if ($json.subtitle) { Set-TextAt $cover 3.48 4.16 $json.subtitle }
  if ($json.date) { Set-TextAt $cover 3.48 4.40 $json.date }

  # 2. sections: one content slide + one preview slide per cut, inserted before the closing slide
  foreach ($sec in $json.sections) {
    $s = $pres.Slides.Item(2).Duplicate().Item(1)
    $s.MoveTo($pres.Slides.Count - 1)
    Set-TextAt $s 2.93 0.30 ([string]$sec.heading)
    Set-TextAt $s 0.48 1.26 ([string]$sec.program)
    Set-TextAt $s 0.48 1.72 ([string]$sec.description)
    # image area of the original content slide: x 0.48, y 2.48, w 12.37, h 3.91
    for ($j = $s.Shapes.Count; $j -ge 1; $j--) { $t = $s.Shapes.Item($j).Type; if ($t -eq 6 -or $t -eq 13) { $s.Shapes.Item($j).Delete() } }
    $imgs = @($sec.cuts | ForEach-Object { Resolve-Image $_.image } | Where-Object { $_ } | Select-Object -First 8)
    if ($imgs.Count -gt 0) {
      $rows = 1; if ($imgs.Count -gt 4) { $rows = 2 }
      $cols = [Math]::Ceiling($imgs.Count / $rows); $gap = 0.2
      $cw = (12.37 - $gap * ($cols - 1)) / $cols; $ch = (3.91 - $gap * ($rows - 1)) / $rows
      for ($i = 0; $i -lt $imgs.Count; $i++) {
        $r = [Math]::Floor($i / $cols); $c = $i % $cols
        Add-ImageContained $s $imgs[$i] (0.48 + $c * ($cw + $gap)) (2.48 + $r * ($ch + $gap)) $cw $ch $false
      }
    }

    foreach ($cut in $sec.cuts) {
      $p = $pres.Slides.Item(3).Duplicate().Item(1)
      $p.MoveTo($pres.Slides.Count - 1)
      Set-TextAt $p 0.48 0.83 ([string]$cut.title)
      $file = Resolve-Image $cut.image
      if ($file) { Add-ImageContained $p $file 0 0 $slideW $slideH $true }
      $notes = @()
      if ($cut.seconds) { $notes += "Duration: $($cut.seconds)s" }
      foreach ($k in 'description', 'camera', 'transition', 'note') { if ($cut.$k) { $notes += "${k}: $($cut.$k)" } }
      if ($notes.Count -gt 0) { $p.NotesPage.Shapes.Placeholders.Item(2).TextFrame.TextRange.Text = ($notes -join "`r") }
    }
  }

  # 3. remove the two template source slides (preview first, then content)
  $pres.Slides.Item(3).Delete()
  $pres.Slides.Item(2).Delete()

  $count = $pres.Slides.Count
  $pres.Save()
  $pres.Close()
  Write-Output "done: $Out"
  Write-Output "slides: $count"
  if ($warnings.Count -gt 0) { Write-Output "warnings:"; $warnings | ForEach-Object { Write-Output " - $_" } }
}
finally {
  $app.Quit()
  [void][Runtime.InteropServices.Marshal]::ReleaseComObject($app)
}
