# Real-Excel cross-check: the official DOEE calculators, filled by the
# populator and recalculated by Excel, must agree with the template.
#   node populator/tools/export-official.mjs <dir>
#   powershell -File populator/tools/cross-check.ps1 -Dir <dir>
# Compares, per sample:
#   General Retention '2. BMP Data' (matched on BMP name, col E = template A):
#     P max credit = AR, Q upstream = CE, R max to BMP = CF, U remaining = CG,
#     T retention summed over the BMP's rows = AS (the official sheet puts each
#     tree class of a BMP on its own row under the same name)
#   General Retention '1. Site Drainage Areas' per SDA: AJ SWRv = DOEE_SDA L,
#     AS retained = DOEE_COMPLIANCE C
#   SWMP-BMP Calc per BMP: Sv = AO, Rv = AQ - AN (structural). Swale Method =
#     Actual is a documented deviation (the official sheet computes DOEE Eq.
#     3.23) and is reported as expected, not as a mismatch. A SWMP-BMP Calc
#     output that matches no template BMP counts as a mismatch.
# export-official.mjs also writes an MSI variant of each sample (<Name>-MSI).
param([Parameter(Mandatory)][string]$Dir)
$ErrorActionPreference = 'Stop'
$manifest = Get-Content (Join-Path $Dir 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$xl = New-Object -ComObject Excel.Application
$xl.Visible = $false; $xl.DisplayAlerts = $false; $xl.AutomationSecurity = 3
$mism = New-Object System.Collections.ArrayList
$expected = New-Object System.Collections.ArrayList
$n = 0

function Get-Num($v) { if ($v -is [double]) { return $v } if ("$v" -eq '' -or "$v" -eq [string][char]0x2014) { return 0.0 } return $null }
function Test-Close($a, $b) {
  $x = Get-Num $a; $y = Get-Num $b
  if ($null -eq $x -or $null -eq $y) { return ("$a" -eq "$b") }
  return ([Math]::Abs($x - $y) -le [Math]::Max(1e-6, 1e-9 * [Math]::Abs($y)))
}
function Add-Check($label, $official, $template) {
  $script:n++
  if (-not (Test-Close $official $template)) { [void]$script:mism.Add("$label | official=$official | template=$template") }
}
# Column letters -> 1-based index into a Range.Value2 array starting at $start.
function Get-Col([string]$letters, [string]$start = 'A') {
  $n = { param($s) $x = 0; foreach ($ch in $s.ToUpper().ToCharArray()) { $x = $x * 26 + ([int]$ch - 64) }; $x }
  return (& $n $letters) - (& $n $start) + 1
}
function Get-SdaKey($v) { $m = [regex]::Match("$v", '\d+'); if ($m.Success) { return [int]$m.Value } return $null }
function Open-Calc($path) { $wb = $xl.Workbooks.Open($path, 0, $true); $xl.CalculateFull(); return $wb }

try {
  foreach ($sample in ($manifest | Select-Object -ExpandProperty sample -Unique)) {
    $items = @($manifest | Where-Object { $_.sample -eq $sample })
    $twb = Open-Calc $items[0].template
    try {
      # Template BMP sheet (A6:CH55): A name, D type, AN tree credit, AO Sv,
      # AQ Rv, AR max credit, AS retention, CE upstream, CF max to BMP, CG remaining.
      $b = $twb.Worksheets.Item('BMP').Range('A6:CH55').Value2
      $tBmp = @{}
      for ($i = 1; $i -le 50; $i++) {
        $name = "$($b[$i,(Get-Col 'A')])"; if ($name -eq '') { continue }
        $an = Get-Num $b[$i,(Get-Col 'AN')]; if ($null -eq $an) { $an = 0.0 }
        $tBmp[$name] = @{ Type = "$($b[$i,(Get-Col 'D')])"; AN = $an
          AO = $b[$i,(Get-Col 'AO')]; AQ = $b[$i,(Get-Col 'AQ')]; AR = $b[$i,(Get-Col 'AR')]; AS = $b[$i,(Get-Col 'AS')]
          CE = $b[$i,(Get-Col 'CE')]; CF = $b[$i,(Get-Col 'CF')]; CG = $b[$i,(Get-Col 'CG')] }
      }
      # DOEE_SDA A4:L23 (A SDA, L SWRv); DOEE_COMPLIANCE A4:C23 (A SDA, C retained).
      $sda = $twb.Worksheets.Item('DOEE_SDA').Range('A4:L23').Value2
      $cmp = $twb.Worksheets.Item('DOEE_COMPLIANCE').Range('A4:C23').Value2
      $tSda = @{}
      for ($i = 1; $i -le 20; $i++) {
        $k = Get-SdaKey $sda[$i,(Get-Col 'A')]; if ($null -eq $k) { continue }
        $tSda[$k] = @{ SWRv = $sda[$i,(Get-Col 'L')] }
      }
      for ($i = 1; $i -le 20; $i++) {
        $k = Get-SdaKey $cmp[$i,(Get-Col 'A')]; if ($null -ne $k -and $tSda.ContainsKey($k)) { $tSda[$k].Retained = $cmp[$i,(Get-Col 'C')] }
      }
    } finally { $twb.Close($false) }

    foreach ($it in $items) {
      $path = Join-Path $Dir $it.file
      if ($it.target -eq 'general-retention') {
        $wb = Open-Calc $path
        try {
        # '2. BMP Data' A7:U55: E name, P max credit, Q upstream, R max to BMP, T retention, U remaining.
        $r = $wb.Worksheets.Item('2. BMP Data').Range('A7:U55').Value2
        # One official row per BMP, plus one row per extra tree class (name + " 2"...):
        # compare P/Q/R/U on the first row, T summed over every row of the name.
        $first = @{}; $tSum = @{}
        for ($i = 1; $i -le 49; $i++) {
          $name = "$($r[$i,(Get-Col 'E')])"
          # Extra tree-class rows carry the BMP name plus " 2", " 3", ...
          if (-not $tBmp.ContainsKey($name)) { $name = $name -replace ' \d+$', '' }
          if ($name -eq '' -or -not $tBmp.ContainsKey($name)) { continue }
          if (-not $first.ContainsKey($name)) { $first[$name] = $i; $tSum[$name] = 0.0 }
          $v = Get-Num $r[$i,(Get-Col 'T')]; if ($null -ne $v) { $tSum[$name] += $v }
        }
        $matched = $first.Count
        foreach ($name in $first.Keys) {
          $i = $first[$name]; $t = $tBmp[$name]
          $lbl = "$sample GR $name"
          Add-Check "$lbl P(max credit)" $r[$i,(Get-Col 'P')] $t.AR
          Add-Check "$lbl Q(upstream)" $r[$i,(Get-Col 'Q')] $t.CE
          Add-Check "$lbl R(max to BMP)" $r[$i,(Get-Col 'R')] $t.CF
          Add-Check "$lbl T(retention, all rows)" $tSum[$name] (Get-Num $t.AS)
          Add-Check "$lbl U(remaining)" $r[$i,(Get-Col 'U')] $t.CG
        }
        if ($matched -ne $tBmp.Count) { [void]$mism.Add("$sample GR: matched $matched of $($tBmp.Count) template BMP rows by name") }
        # '1. Site Drainage Areas' D9:AS25: D SDA number, AJ SWRv, AS retained.
        $s = $wb.Worksheets.Item('1. Site Drainage Areas').Range('D9:AS25').Value2
        foreach ($k in $tSda.Keys) {
          $row = $null
          for ($i = 1; $i -le 17; $i++) { if ((Get-SdaKey $s[$i,(Get-Col 'D' 'D')]) -eq $k) { $row = $i } }
          if ($null -eq $row) { [void]$mism.Add("$sample GR SDA $k not found"); continue }
          Add-Check "$sample GR SDA $k SWRv(AJ)" $s[$row,(Get-Col 'AJ' 'D')] $tSda[$k].SWRv
          Add-Check "$sample GR SDA $k retained(AS)" $s[$row,(Get-Col 'AS' 'D')] $tSda[$k].Retained
        }
        } finally { $wb.Close($false) }
      } elseif ($it.target -eq 'swmp-bmp-calc') {
        if ($null -eq $it.bmp -or -not $tBmp.ContainsKey($it.bmp.name)) {
          [void]$mism.Add("$sample SWMP output '$($it.file)' matches no template BMP"); continue
        }
        $t = $tBmp[$it.bmp.name]
        $cells = switch ($it.bmp.type) {
          'Permeable Pavement' { @('3.5 Permeable Pavement', 'C65', 'C67') }
          'Bioretention'       { @('3.6 Bioretention', 'C67', 'C74') }
          'Dry Swale'          { @('3.9 O-2 Dry Swale', 'C37', 'C38') }
          'Wet Swale'          { @('3.9 O-3 Wet Swale', 'E20', 'F20') }
          default              { $null }
        }
        if ($null -eq $cells) { continue }   # tree-only rows: compared per SDA via General Retention
        $wb = Open-Calc $path
        try {
          $ws = $wb.Worksheets.Item($cells[0])
          $sv = $ws.Range($cells[1]).Value2; $rv = $ws.Range($cells[2]).Value2
        } finally { $wb.Close($false) }
        $lbl = "$sample SWMP $($it.bmp.name)"
        if ($it.bmp.swaleMethod -eq 'Actual') {
          [void]$expected.Add("$lbl (Swale Method = Actual): official Sv=$sv Rv=$rv vs template Sv=$($t.AO) Rv=$((Get-Num $t.AQ) - $t.AN)")
          continue
        }
        Add-Check "$lbl Sv" $sv $t.AO
        Add-Check "$lbl Rv(structural)" $rv ((Get-Num $t.AQ) - $t.AN)
      }
    }
  }
} finally { $xl.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($xl) }

"values compared=$n mismatches=$($mism.Count) expected-deviations=$($expected.Count)"
$mism | Select-Object -First 80
if ($expected.Count) { 'Expected (documented) deviations:'; $expected }
if ($mism.Count) { exit 1 }
