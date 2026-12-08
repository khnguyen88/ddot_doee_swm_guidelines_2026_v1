# 2026-12-08 — Treatment trains and one CDA per structural BMP (addendum)

Branch `feat/treatment-trains`. Addendum to `2026-12-07-bmp-sv-doee-parity.md`.

## Source of truth

Official DOEE General Retention Compliance Calculator, sheet `2. BMP Data`, rows 7..55:

```
B = CONCATENATE(C, "-", D)                                   BMP ID
P = 1.7/12 * (0*J + 0.25*K + 0.95*SUM(L:M))                  own-CDA 1.7" runoff
Q = SUMIFS(Volume_Remaining, BMP_ID, "<>", DownstreamBMP, B) upstream volume in
R = P + Q                                                    max volume to BMP
T = trees: count x credit; else MIN(factor * S, R)           retention
U = MAX(R - T, 0)                                            volume remaining
X = Downstream BMP (list of $B$7:$B$55)
```

SWDB and the SWMP-BMP Calc have no downstream field (the only "Downstream" text in SWDB is the
proprietary practice name "Downstream Defender").

## A. One CDA per structural BMP

- BMP col AV (Sizing Check) shows `⚠ CDA shared with another BMP` when
  `COUNTIFS(C, C{r}, D, "<>Planted Trees", D, "<>Preserve Trees", D, "<>") > 1`
  (COUNTIFS is case-insensitive). Tree-only rows are exempt. AV is 7,205 characters.
- `Area_Summary` N2 counts the affected rows.
- JS: `sharedCdaBmps`, `bmpWarnings` (aggregate), deck BMP page and Executive Summary,
  populator General Retention and SWDB warnings.

## B. Treatment trains (BMP cols CD..CH)

| Col | Header | Formula (row r) | Official |
|---|---|---|---|
| CD | Downstream BMP | input, list `=$A$6:$A$55` | X |
| CE | Upstream Volume In (CF) | `IF(A="","",IF(OR(CH=self,CH=loop),0,SUMIFS($CG,$CD,A,$CH,"✓")))` | Q |
| CF | Max Volume To BMP (CF) | `IF(A="","",IF(AR="",IF(COUNTIFS($CD,A,$CH,"✓")>0,CE,""),AR+CE))` | R |
| CG | Volume Remaining (CF) | `IF(OR(A="",CF=""),"",MAX(CF-(AQ-N(AN)),0))` | U |
| CH | Train Check | guards below | — |
| AS | Rv Applied | `IFERROR(IF(CF="",AQ,MIN(AQ-N(AN),CF)+N(AN)),0)` | T |

Blank AR (no CDA) means no cap (unchanged), unless an upstream BMP routes in: then R = Q (P = 0).

Train Check guards, in order: tree row sending; itself; not found; name not unique; target is a
tree row; loop (hops 2..4 via `INDEX($CD,MATCH(x,$A,0))`). Loops of 5+ BMPs are not detected in
the template and show as an Excel circular reference; the JS engine detects any length.
Looped/self rows receive 0 so the SUMIFS never closes a cycle.

Per-SDA compliance: DOEE_COMPLIANCE sums AS by each BMP's own SDA, so routed retention counts in
the SDA of the BMP that holds it, as in the official calc (which also sums T by its own SDA).
EISA sheets use AS (routed); detention uses Sv (unaffected).

## C. Apps

- Engine (`aggregate.mjs`): `trainChecks`, `trainOutputs` (memoised DFS), `rvProvidedPerBmp/Sda`
  routed. Synced to education.
- Deck: BMP page Rv block shows P, Q (with the upstream BMPs), R, Rv applied, U → downstream.
- Education: new Treatment Trains page (four blocks), BMP pages cap at R.
- Populator: General Retention col X = downstream row's official ID, only for ✓ rows; inserted
  tree rows never route. Test evaluates the official P–U over the written cells.

## D. TwoMethods (before → after)

| BMP | Rv applied before | after | U |
|---|---|---|---|
| BMP-01-BIO-A → SW-DOEE | 234.375 | 234.375 | 189.5625 |
| BMP-02-BIO-B → SW-ACT | 234.375 | 234.375 | 189.5625 |
| BMP-03-SW-DOEE | 536.016 | 458.729 (R = 269.167 + 189.563) | 0 |
| BMP-04-SW-ACT | 353.616 | 353.616 (storage-limited) | 105.113 |
| SITE TOTAL required / provided | 2,850 / 1,358.38 | 1,615 / 1,281.10 (FAIL) | |

Swale Sv unchanged (893.36 DOEE / 589.36 Actual). All Sizing Checks ✓; N2 and O2 ✓.
