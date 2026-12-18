# Real-Excel cross-check: the official DOEE calculators, filled by the
# populator and recalculated by Excel, must agree with the template.
#   node populator/tools/export-official.mjs <dir>
#   powershell -File populator/tools/cross-check.ps1 -Dir <dir>
# Compares, per sample:
#   General Retention '2. BMP Data' (matched on BMP name, col E = template A):
#     P max credit = AR, Q upstream = CE, R max to BMP = CF, U remaining = CG,
#     T retention summed over the BMP's rows = AS (the official sheet puts each
#     tree class of a BMP on its own row under the same name)
#     MS4 checks on the BMP's first row: O min vehicular volume = DOEE_BMP_DATA N,
#     V additional treatment = P, W retained + treated = Q, Y addressed = R
#   General Retention '1. Site Drainage Areas' per SDA: AJ SWRv = DOEE_SDA L,
#     AS retained = DOEE_COMPLIANCE C, and the minimum requirements:
#     AK WQTv = DOEE_SDA O, AL vehicular access volume = DOEE_SDA N,
#     AT treated = DOEE_COMPLIANCE I, AX = G, AY = H, AZ = J, BA = K, BB = L,
#     BC = M, BD Minimum Requirements Met = N ("N/A" text compares as text)
#   General Retention '1. Site Drainage Areas' row 8 (Total Site) = DOEE_COMPLIANCE
#     total row: AJ = B, AS = C, AT = I, AX..BD = G, H, J, K, L, M, N, and
#     AK / AL = the sums of DOEE_SDA O / N
#   The apps' JS mirror (manifest js): per BMP O/T/V/W/Y = DOEE_BMP_DATA N..R,
#     per SDA AK, AL, AS, AT, AX..BD = DOEE_SDA / DOEE_COMPLIANCE
#   Tidal MS4 samples: '3. Detention' AD7 and every template 2-yr flag
#     (DOEE_DETENTION K, DOEE_DETENTION_BMP M) read "No"
#   Duplicate template BMP names count as mismatches.
#   A template value that is missing (a BMP absent from DOEE_BMP_DATA, an
#   empty cell) counts as a mismatch; only "" and "—" read as 0.
#   SWMP-BMP Calc per BMP: Sv = AO, Rv = AQ - AN (structural). Swale Method =
#     Actual is a documented deviation (the official sheet computes DOEE Eq.
#     3.23) and is reported as expected, not as a mismatch. A SWMP-BMP Calc
#     output that matches no template BMP counts as a mismatch.
#     Infiltration also compares '3.8' C48 with the template dmax condition
#     (BMP CS d > CV dmax): "Out of Range" when it holds, "Within range"
#     otherwise; when CV is "" (the official C47 is an error) C48 must not
#     read "Within range".
#   Rainwater Harvesting calculator per RWH BMP (Input L7 / L9 = its CDA):
#     the 1.7" storm volume 'P" storm'!Q17 = L4·0.623377·(0.95·L7 + 0.25·L9)
#     (gal; 0.623377 gal per SF-inch) converted back, Q17 / 0.623377 / 12 = AR
#     (DOEE's General Retention P, same weights), and every cell of
#     'Storage Volume Results (in ft3)' row 20 (Sv per cistern) is a number.
# export-official.mjs also writes an MSI variant (<Name>-MSI) and an AWDZ variant
# (<Name>-AWDZ, General Retention only) of each sample, plus the Edge variant
# (populator/tools/edge_variant.py) and the NewTypesEdge variant
# (populator/tools/new_types_edge_variant.py, every target).
# -Log <file> also writes every value comparison (label, official, template, ok).
param([Parameter(Mandatory)][string]$Dir, [string]$Log)
$ErrorActionPreference = 'Stop'
$manifest = Get-Content (Join-Path $Dir 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$xl = New-Object -ComObject Excel.Application
$xl.Visible = $false; $xl.DisplayAlerts = $false; $xl.AutomationSecurity = 3
$mism = New-Object System.Collections.ArrayList
$expected = New-Object System.Collections.ArrayList
$trace = New-Object System.Collections.ArrayList
$n = 0

# $null (a missing value or an empty cell) is not a number; "" and "—" are 0.
function Get-Num($v) {
  if ($null -eq $v) { return $null }
  if ($v -is [double]) { return $v }
  if ($v -is [int] -or $v -is [long] -or $v -is [decimal]) { return [double]$v }   # JSON integers
  if ("$v" -eq '' -or "$v" -eq [string][char]0x2014) { return 0.0 }
  return $null
}
function Test-Close($a, $b) {
  # A missing template value never matches; an empty official cell reads as "".
  if ($null -eq $b) { return $false }
  if ($null -eq $a) { $a = '' }
  $x = Get-Num $a; $y = Get-Num $b
  if ($null -eq $x -or $null -eq $y) { return ("$a" -eq "$b") }
  return ([Math]::Abs($x - $y) -le [Math]::Max(1e-6, 1e-9 * [Math]::Abs($y)))
}
function Add-Check($label, $official, $template) {
  $script:n++
  $ok = Test-Close $official $template
  [void]$script:trace.Add("$label | official=$official | template=$template | $(if ($ok) { 'ok' } else { 'MISMATCH' })")
  if (-not $ok) {
    $tv = if ($null -eq $template) { '<missing>' } else { "$template" }
    [void]$script:mism.Add("$label | official=$official | template=$tv")
  }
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
      # Template BMP sheet (A6:CZ55): A name, D type, AN tree credit, AO Sv,
      # AQ Rv, AR max credit, AS retention, CE upstream, CF max to BMP, CG remaining.
      $b = $twb.Worksheets.Item('BMP').Range('A6:CZ55').Value2
      $tBmp = @{}
      for ($i = 1; $i -le 50; $i++) {
        $name = "$($b[$i,(Get-Col 'A')])"; if ($name -eq '') { continue }
        if ($tBmp.ContainsKey($name)) { [void]$mism.Add("$sample template: duplicate BMP name '$name'"); continue }
        $an = Get-Num $b[$i,(Get-Col 'AN')]; if ($null -eq $an) { $an = 0.0 }
        $tBmp[$name] = @{ Type = "$($b[$i,(Get-Col 'D')])"; AN = $an
          AO = $b[$i,(Get-Col 'AO')]; AQ = $b[$i,(Get-Col 'AQ')]; AR = $b[$i,(Get-Col 'AR')]; AS = $b[$i,(Get-Col 'AS')]
          CE = $b[$i,(Get-Col 'CE')]; CF = $b[$i,(Get-Col 'CF')]; CG = $b[$i,(Get-Col 'CG')]
          CS = $b[$i,(Get-Col 'CS')]; CV = $b[$i,(Get-Col 'CV')] }
      }
      # DOEE_BMP_DATA A4:R53 (D name; N/P/Q/R = official O/V/W/Y).
      $bd = $twb.Worksheets.Item('DOEE_BMP_DATA').Range('A4:R53').Value2
      for ($i = 1; $i -le 50; $i++) {
        $name = "$($bd[$i,(Get-Col 'D')])"; if ($name -eq '' -or -not $tBmp.ContainsKey($name)) { continue }
        $tBmp[$name].O = $bd[$i,(Get-Col 'N')]; $tBmp[$name].T = $bd[$i,(Get-Col 'O')]; $tBmp[$name].V = $bd[$i,(Get-Col 'P')]
        $tBmp[$name].W = $bd[$i,(Get-Col 'Q')]; $tBmp[$name].Y = $bd[$i,(Get-Col 'R')]
      }
      # DOEE_SDA A4:O23 (A SDA, L SWRv, N AL, O AK); DOEE_COMPLIANCE A4:N23
      # (A SDA, C retained, G..N = official AX, AY, AT, AZ, BA, BB, BC, BD).
      $sda = $twb.Worksheets.Item('DOEE_SDA').Range('A4:O23').Value2
      $cmp = $twb.Worksheets.Item('DOEE_COMPLIANCE').Range('A4:N23').Value2
      $tSda = @{}
      for ($i = 1; $i -le 20; $i++) {
        $k = Get-SdaKey $sda[$i,(Get-Col 'A')]; if ($null -eq $k) { continue }
        $tSda[$k] = @{ SWRv = $sda[$i,(Get-Col 'L')]; AL = $sda[$i,(Get-Col 'N')]; AK = $sda[$i,(Get-Col 'O')] }
      }
      $cmpMap = [ordered]@{ AS = 'C'; AX = 'G'; AY = 'H'; AT = 'I'; AZ = 'J'; BA = 'K'; BB = 'L'; BC = 'M'; BD = 'N' }
      for ($i = 1; $i -le 20; $i++) {
        $k = Get-SdaKey $cmp[$i,(Get-Col 'A')]; if ($null -eq $k -or -not $tSda.ContainsKey($k)) { continue }
        foreach ($c in $cmpMap.Keys) { $tSda[$k][$c] = $cmp[$i,(Get-Col $cmpMap[$c])] }
      }
      # Detention: PROJECT B5 sewer system, DOEE_DETENTION K (2-yr per SDA),
      # DOEE_DETENTION_BMP M (2-yr per CDA).
      $tMs4 = "$($twb.Worksheets.Item('PROJECT').Range('B5').Value2)"
      $det2 = @($twb.Worksheets.Item('DOEE_DETENTION').Range('K4:K23').Value2) + @($twb.Worksheets.Item('DOEE_DETENTION_BMP').Range('M4:M23').Value2) |
        Where-Object { "$_" -ne '' }
      # Total row (DOEE_COMPLIANCE row 25 = official row 8).
      $tot = $twb.Worksheets.Item('DOEE_COMPLIANCE').Range('A25:N25').Value2
      $tTotal = @{ AJ = $tot[1,(Get-Col 'B')] }
      foreach ($c in $cmpMap.Keys) { $tTotal[$c] = $tot[1,(Get-Col $cmpMap[$c])] }
      $sumO = 0.0; $sumN = 0.0
      for ($i = 1; $i -le 20; $i++) {
        if ($sda[$i,(Get-Col 'O')] -is [double]) { $sumO += $sda[$i,(Get-Col 'O')] }
        if ($sda[$i,(Get-Col 'N')] -is [double]) { $sumN += $sda[$i,(Get-Col 'N')] }
      }
      $tTotal.AK = $sumO; $tTotal.AL = $sumN
    } finally { $twb.Close($false) }

    foreach ($it in $items) {
      $path = Join-Path $Dir $it.file
      if ($it.target -eq 'general-retention') {
        $wb = Open-Calc $path
        try {
        # '2. BMP Data' A7:Y55: E name, O min vehicular volume, P max credit, Q upstream,
        # R max to BMP, T retention, U remaining, V treatment, W retained + treated, Y addressed.
        $r = $wb.Worksheets.Item('2. BMP Data').Range('A7:Y55').Value2
        # One official row per BMP, plus one row per extra tree class (name + " 2"...):
        # compare P/Q/R/U on the first row, T summed over every row of the name.
        $first = @{}; $tSum = @{}
        for ($i = 1; $i -le 49; $i++) {
          $name = "$($r[$i,(Get-Col 'E')])"
          # Extra tree-class rows carry the BMP name plus " 2", " 3", ...: strip
          # the suffix only when the name is not itself a template BMP and the
          # base BMP has tree credit.
          if (-not $tBmp.ContainsKey($name)) {
            $base = $name -replace ' \d+$', ''
            if ($base -ne $name -and $tBmp.ContainsKey($base) -and $tBmp[$base].AN -gt 0) { $name = $base }
          }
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
          Add-Check "$lbl O(min vehicular volume)" $r[$i,(Get-Col 'O')] $t.O
          Add-Check "$lbl V(additional treatment)" $r[$i,(Get-Col 'V')] $t.V
          Add-Check "$lbl W(retained + treated)" $r[$i,(Get-Col 'W')] $t.W
          Add-Check "$lbl Y(vehicular addressed)" $r[$i,(Get-Col 'Y')] $t.Y
        }
        # The apps' JS mirror (manifest js, summary_calculator doeeMinimumRequirements)
        # must equal the template's DOEE_BMP_DATA N..R and DOEE_SDA / DOEE_COMPLIANCE.
        if ($null -eq $it.js) { [void]$mism.Add("$sample GR: manifest has no JS mirror") }
        else {
          foreach ($jb in $it.js.bmps) {
            if (-not $tBmp.ContainsKey($jb.name)) { [void]$mism.Add("$sample JS BMP '$($jb.name)' not in template"); continue }
            foreach ($c in @('O', 'T', 'V', 'W', 'Y')) { Add-Check "$sample JS $($jb.name) $c" $jb.$c $tBmp[$jb.name][$c] }
          }
          if (@($it.js.bmps).Count -ne $tBmp.Count) { [void]$mism.Add("$sample JS: $(@($it.js.bmps).Count) BMPs vs template $($tBmp.Count)") }
          foreach ($js in $it.js.sdas) {
            $k = Get-SdaKey $js.sdaId
            if ($null -eq $k -or -not $tSda.ContainsKey($k)) { [void]$mism.Add("$sample JS SDA '$($js.sdaId)' not in template"); continue }
            foreach ($c in @('AK', 'AL', 'AS', 'AT', 'AX', 'AY', 'AZ', 'BA', 'BB', 'BC', 'BD')) {
              Add-Check "$sample JS SDA $k $c" $js.$c $tSda[$k][$c]
            }
          }
        }
        # '3. Detention' AD7 is a site-level 2-yr flag (site Adjusted CN vs the
        # pre-development natural CN, MLD areas only); the template flags each
        # SDA / CDA on Adj CN > 70, so the two only coincide under the Tidal MS4
        # waiver, where both must read "No".
        if ($tMs4 -eq 'Tidal MS4') {
          Add-Check "$sample GR 3. Detention AD7 (Tidal MS4 waiver)" $wb.Worksheets.Item('3. Detention').Range('AD7').Value2 'No'
          foreach ($v in $det2) { Add-Check "$sample template 2-yr Det Req'd (Tidal MS4 waiver)" 'No' $v }
        }
        if ($matched -ne $tBmp.Count) { [void]$mism.Add("$sample GR: matched $matched of $($tBmp.Count) template BMP rows by name") }
        # '1. Site Drainage Areas' D9:BD25: D SDA number, AJ SWRv, AK WQTv, AL vehicular
        # access volume, AS retained, AT treated, AX..BD minimum requirements.
        $s = $wb.Worksheets.Item('1. Site Drainage Areas').Range('D9:BD25').Value2
        $s8 = $wb.Worksheets.Item('1. Site Drainage Areas').Range('D8:BD8').Value2
        foreach ($c in @('AJ', 'AK', 'AL', 'AS', 'AT', 'AX', 'AY', 'AZ', 'BA', 'BB', 'BC', 'BD')) {
          Add-Check "$sample GR Total Site $c" $s8[1,(Get-Col $c 'D')] $tTotal[$c]
        }
        foreach ($k in $tSda.Keys) {
          $row = $null
          for ($i = 1; $i -le 17; $i++) { if ((Get-SdaKey $s[$i,(Get-Col 'D' 'D')]) -eq $k) { $row = $i } }
          if ($null -eq $row) { [void]$mism.Add("$sample GR SDA $k not found"); continue }
          Add-Check "$sample GR SDA $k SWRv(AJ)" $s[$row,(Get-Col 'AJ' 'D')] $tSda[$k].SWRv
          foreach ($c in @('AK', 'AL', 'AS', 'AT', 'AX', 'AY', 'AZ', 'BA', 'BB', 'BC', 'BD')) {
            Add-Check "$sample GR SDA $k $c" $s[$row,(Get-Col $c 'D')] $tSda[$k][$c]
          }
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
          'Grass Channel'      { @('3.9 O-1 Grass Channel', 'D22', 'E22') }
          # One row per disconnection type; its D (Rv = rate*SAp/100) is
          # both the template's Sv (AO holds the Rv) and its structural Rv.
          'Impervious Surface Disconnection' {
            $dr = @{ 'D-1 (A/B)' = 26; 'D-1 (C/D)' = 27; 'D-2' = 28; 'D-3' = 29 }[[string]$it.bmp.subType]
            if ($dr) { @('3.4 Impervious Surface Discon.', "D$dr", "D$dr") } else { $null }
          }
          # C35 Sv (Eq. 3.1, x 0.5 when C34 = Irrigated); C36 Rv = C35.
          'Green Roof'         { @('3.2 Green Roof', 'C35', 'C36') }
          # C49 Sv (Eqs. 3.12 / 3.16), C50 Rv = C49; C48 range check below.
          'Infiltration'       { @('3.8 Infiltration', 'C49', 'C50') }
          default              { $null }
        }
        if ($null -eq $cells) { continue }   # tree-only rows: compared per SDA via General Retention
        $wb = Open-Calc $path
        try {
          $ws = $wb.Worksheets.Item($cells[0])
          $sv = $ws.Range($cells[1]).Value2; $rv = $ws.Range($cells[2]).Value2
          $range = if ($it.bmp.type -eq 'Infiltration') { "$($ws.Range('C48').Value2)" } else { $null }
        } finally { $wb.Close($false) }
        $lbl = "$sample SWMP $($it.bmp.name)"
        if ($it.bmp.swaleMethod -eq 'Actual') {
          [void]$expected.Add("$lbl (Swale Method = Actual): official Sv=$sv Rv=$rv vs template Sv=$($t.AO) Rv=$((Get-Num $t.AQ) - $t.AN)")
          continue
        }
        Add-Check "$lbl Sv" $sv $t.AO
        Add-Check "$lbl Rv(structural)" $rv ((Get-Num $t.AQ) - $t.AN)
        if ($null -ne $range) {
          # '3.8' C48 vs the template dmax condition: CS d > CV dmax.
          $script:n++
          $isNum = { param($v) $v -is [double] -or $v -is [int] -or $v -is [long] -or $v -is [decimal] }
          if (-not (& $isNum $t.CV)) {
            $ok = $range -ne 'Within range'          # C47 error: C48 is not "Within range"
          } else {
            $want = if ((& $isNum $t.CS) -and [double]$t.CS -gt [double]$t.CV) { 'Out of Range' } else { 'Within range' }
            $ok = $range -eq $want
          }
          [void]$trace.Add("$lbl C48 | official=$range | template d=$($t.CS) dmax=$($t.CV) | $(if ($ok) { 'ok' } else { 'MISMATCH' })")
          if (-not $ok) {
            [void]$mism.Add("$lbl C48 '$range' vs template d $($t.CS) / dmax '$($t.CV)'")
          }
        }
      } elseif ($it.target -eq 'rainwater-harvesting') {
        if ($null -eq $it.bmp -or -not $tBmp.ContainsKey($it.bmp.name)) {
          [void]$mism.Add("$sample RWH output '$($it.file)' matches no template BMP"); continue
        }
        $t = $tBmp[$it.bmp.name]
        $wb = Open-Calc $path
        try {
          $q17 = $wb.Worksheets.Item('P" storm').Range('Q17').Value2
          $row20 = $wb.Worksheets.Item('Storage Volume Results (in ft3)').Range('C20:O20').Value2
        } finally { $wb.Close($false) }
        $lbl = "$sample RWH $($it.bmp.name)"
        Add-Check "$lbl 1.7in storm volume (P storm Q17 / 0.623377 / 12) = AR" ((Get-Num $q17) / 0.623377 / 12) $t.AR
        foreach ($v in $row20) {
          $script:n++
          if ($null -eq (Get-Num $v) -or -not ($v -is [double])) { [void]$mism.Add("$lbl row 20 Sv not a number: $v") }
        }
      }
    }
  }
} finally { $xl.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($xl) }

if ($Log) { $trace | Set-Content -Path $Log -Encoding UTF8 }

"values compared=$n mismatches=$($mism.Count) expected-deviations=$($expected.Count)"
$mism | Select-Object -First 80
if ($expected.Count) { 'Expected (documented) deviations:'; $expected }
if ($mism.Count) { exit 1 }
