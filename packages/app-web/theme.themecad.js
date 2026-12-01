export default {
  project: 'Observatory',

  output: {
    css: 'src/tokens.css',
    manifest: 'src/themes.js',
    prefix: 'color-',
    format: 'oklch',
    scope: ':root',
    switchMode: ['media', 'attribute'],
    defaultTheme: 'dark',
    fallback: false,
  },

  pcad: `space oklab
units none deg
gamut srgb

# Structural parameters (locked per theme, overridden by dark / chromatic / light worlds)
var stepL      = 0.036  locked
var borderStep = 0.080  locked
var strongStep = 0.145  locked
var surfaceDC  = 0.005  locked
var accentC    = 0.145  locked

# Reusable constraint macros (contrast against fixed anchor canvas for clean decoupling)
def readingTier(tok, minCanvas) {
  contrast tok canvas >= minCanvas note "Reading contrast vs canvas"
}

def semanticToken(guide, tok) {
  lock H guide tok
  C tok = accentC weight 0.6
  contrast tok canvas >= 5.2 note "WCAG AA+ semantic contrast vs canvas"
  distance guide tok -> min weight 0.08
}

# Anchors (designer-chosen inputs)
point canvas at oklch(16% 0.015 255)   anchor
point brand  at #38bdf8                anchor

# Orientation points (fixed per-theme hue & chroma guides, not exported)
point surfaceTint at oklch(35% 0.022 255)  orientation
point readingGray at oklch(76% 0.018 255)  orientation
point hueEmerald  at oklch(78% 0.15 162)   orientation
point hueAmber    at oklch(84% 0.15 84)    orientation
point hueRose     at oklch(72% 0.16 16)    orientation
point hueViolet   at oklch(75% 0.15 292)   orientation

# Derived surfaces & borders
point surface1     at oklch(19.6% 0.017 255) derived
point surface2     at oklch(23.2% 0.019 255) derived
point surface3     at oklch(26.8% 0.021 255) derived
point border       at oklch(27.6% 0.020 255) derived
point borderStrong at oklch(34.1% 0.022 255) derived

# Derived reading family
point text          at oklch(94% 0.008 255)  derived
point textSecondary at oklch(76% 0.018 255)  derived
point textMuted     at oklch(66% 0.018 255)  derived
point codeText      at oklch(89% 0.022 250)  derived

# Derived brand & semantic accents
point accent  at oklch(76% 0.14 232) derived
point onBrand at oklch(16% 0.015 255) derived
point emerald at oklch(78% 0.14 162) derived
point amber   at oklch(84% 0.14 84)  derived
point rose    at oklch(72% 0.15 16)  derived
point violet  at oklch(75% 0.14 292) derived

# Surface elevation ladder
dL canvas surface1   = stepL note "Even elevation step 0 -> 1"
dL surface1 surface2 = stepL note "Even elevation step 1 -> 2"
dL surface2 surface3 = stepL note "Even elevation step 2 -> 3"
lock H surfaceTint surface1 surface2 surface3 weight 0.5
lock C surface1 surface2 surface3 weight 0.4
dC canvas surface2 = surfaceDC weight 0.4

# Structural borders
dL surface1 border       = borderStep note "Subtle border separation"
dL surface1 borderStrong = strongStep note "Strong control border separation"
lock H readingGray border borderStrong weight 0.5
lock C readingGray border borderStrong weight 0.4

# Reading typography family (WCAG AAA primary, AA+ secondary & muted on vivid canvases)
lock H readingGray text textSecondary textMuted codeText weight 0.6
lock C readingGray textSecondary textMuted weight 0.5
readingTier text 9.0
readingTier textSecondary 5.8
readingTier textMuted 4.8
readingTier codeText 8.0

# Primary interactive accent & brand foreground
lock H brand accent
contrast accent canvas >= 5.2 note "Primary accent WCAG AA+ on canvas"
distance accent brand -> min weight 0.2
lock H readingGray onBrand weight 0.3
contrast onBrand brand >= 4.6 note "Legible mark on brand"

# Semantic telemetry & status accents
semanticToken hueEmerald emerald
semanticToken hueAmber amber
semanticToken hueRose rose
semanticToken hueViolet violet

# ============================================================================
# CLASSIC ANCHORS
# ============================================================================

# 1. Dark (default) — Observatory slate-navy with electric sky cyan
theme dark {
  canvas      at oklch(16% 0.015 255)
  brand       at #38bdf8
  surfaceTint at oklch(32% 0.022 255)
  readingGray at oklch(76% 0.018 255)
}

# 2. Light — Crisp daylight laboratory alabaster with ocean cobalt
theme light {
  canvas      at oklch(97.5% 0.006 250)
  brand       at #0369a1
  surfaceTint at oklch(90% 0.010 250)
  readingGray at oklch(40% 0.018 255)
  hueEmerald  at oklch(45% 0.11 162)
  hueAmber    at oklch(47% 0.11 72)
  hueRose     at oklch(46% 0.13 14)
  hueViolet   at oklch(45% 0.12 290)
  var stepL      = -0.024
  var borderStep = -0.088
  var strongStep = -0.160
  var accentC    = 0.115
  surface1     at oklch(95.1% 0.008 250)
  surface2     at oklch(92.7% 0.010 250)
  surface3     at oklch(90.3% 0.012 250)
  border       at oklch(86.3% 0.012 255)
  borderStrong at oklch(79.1% 0.016 255)
  text          at oklch(24% 0.016 255)
  textSecondary at oklch(40% 0.018 255)
  textMuted     at oklch(48% 0.018 255)
  codeText      at oklch(28% 0.022 255)
  accent        at oklch(49% 0.12 242)
  onBrand       at oklch(98% 0.004 250)
  emerald       at oklch(45% 0.11 162)
  amber         at oklch(47% 0.11 72)
  rose          at oklch(46% 0.13 14)
  violet        at oklch(45% 0.12 290)
}

# ============================================================================
# CHROMATIC DARK WORLDS (aligned with GitScope 13-theme standard)
# ============================================================================

# 3. Synthwave — Royal ultraviolet-plum with neon magenta & electric cyan
theme synthwave {
  canvas      at oklch(21% 0.105 282)
  brand       at #ff5db1
  surfaceTint at oklch(32% 0.115 282)
  readingGray at oklch(88% 0.028 280)
  hueEmerald  at oklch(86% 0.15 186)
  hueAmber    at oklch(89% 0.16 92)
  hueRose     at oklch(78% 0.18 352)
  hueViolet   at oklch(82% 0.15 292)
  var stepL      = 0.038
  var borderStep = 0.105
  var strongStep = 0.185
  var surfaceDC  = 0.006
  var accentC    = 0.16
  surface1     at oklch(24.8% 0.108 282)
  surface2     at oklch(28.6% 0.111 282)
  surface3     at oklch(32.4% 0.114 282)
  border       at oklch(35.3% 0.082 282)
  borderStrong at oklch(43.3% 0.074 282)
  text          at oklch(96% 0.014 280)
  textSecondary at oklch(82% 0.028 280)
  textMuted     at oklch(74% 0.028 280)
  codeText      at oklch(92% 0.036 196)
  accent        at oklch(77% 0.19 352)
  onBrand       at oklch(16% 0.080 282)
  emerald       at oklch(86% 0.15 186)
  amber         at oklch(89% 0.15 92)
  rose          at oklch(78% 0.17 352)
  violet        at oklch(82% 0.15 292)
}

# 4. Cyber Amber — Roasted umber-bronze with molten amber gold & cobalt
theme cyberAmber {
  canvas      at oklch(24% 0.062 48)
  brand       at oklch(82.5% 0.175 84)
  surfaceTint at oklch(34% 0.070 52)
  readingGray at oklch(88% 0.026 68)
  hueEmerald  at oklch(85% 0.14 166)
  hueAmber    at oklch(87% 0.15 84)
  hueRose     at oklch(78% 0.16 22)
  hueViolet   at oklch(81% 0.13 244)
  var stepL      = 0.038
  var borderStep = 0.100
  var strongStep = 0.175
  var surfaceDC  = 0.005
  var accentC    = 0.14
  surface1     at oklch(27.8% 0.065 50)
  surface2     at oklch(31.6% 0.067 50)
  surface3     at oklch(35.4% 0.069 50)
  border       at oklch(37.8% 0.050 54)
  borderStrong at oklch(45.3% 0.046 56)
  text          at oklch(96% 0.016 70)
  textSecondary at oklch(82% 0.026 68)
  textMuted     at oklch(74% 0.026 68)
  codeText      at oklch(92% 0.028 84)
  accent        at oklch(84% 0.16 84)
  onBrand       at oklch(18% 0.045 48)
  emerald       at oklch(85% 0.13 166)
  amber         at oklch(87% 0.14 84)
  rose          at oklch(79% 0.15 22)
  violet        at oklch(81% 0.13 244)
}

# 5. Nordic — Deep twilight fjord blue with glacial cyan & aurora coral
theme nordic {
  canvas      at oklch(26% 0.085 244)
  brand       at oklch(84.0% 0.135 198)
  surfaceTint at oklch(36% 0.092 240)
  readingGray at oklch(88% 0.026 234)
  hueEmerald  at oklch(85% 0.14 166)
  hueAmber    at oklch(88% 0.15 84)
  hueRose     at oklch(78% 0.16 18)
  hueViolet   at oklch(82% 0.13 305)
  var stepL      = 0.040
  var borderStep = 0.110
  var strongStep = 0.190
  var surfaceDC  = 0.006
  var accentC    = 0.145
  surface1     at oklch(30.0% 0.088 242)
  surface2     at oklch(34.0% 0.090 242)
  surface3     at oklch(38.0% 0.092 242)
  border       at oklch(41.0% 0.068 238)
  borderStrong at oklch(49.0% 0.060 236)
  text          at oklch(96% 0.012 234)
  textSecondary at oklch(84% 0.026 234)
  textMuted     at oklch(76% 0.026 234)
  codeText      at oklch(93% 0.028 210)
  accent        at oklch(84% 0.135 198)
  onBrand       at oklch(18% 0.060 244)
  emerald       at oklch(85% 0.14 166)
  amber         at oklch(88% 0.15 84)
  rose          at oklch(80% 0.15 18)
  violet        at oklch(83% 0.13 305)
}

# 6. Emerald — Botanical pine-malachite with sunlit jade & wild orchid
theme emerald {
  canvas      at oklch(26% 0.075 162)
  brand       at oklch(85.0% 0.165 142)
  surfaceTint at oklch(36% 0.082 160)
  readingGray at oklch(88% 0.024 156)
  hueEmerald  at oklch(86% 0.15 148)
  hueAmber    at oklch(88% 0.15 86)
  hueRose     at oklch(79% 0.16 20)
  hueViolet   at oklch(82% 0.13 317)
  var stepL      = 0.038
  var borderStep = 0.105
  var strongStep = 0.185
  var surfaceDC  = 0.005
  var accentC    = 0.145
  surface1     at oklch(29.8% 0.078 160)
  surface2     at oklch(33.6% 0.080 160)
  surface3     at oklch(37.4% 0.082 160)
  border       at oklch(40.3% 0.060 158)
  borderStrong at oklch(48.3% 0.055 156)
  text          at oklch(96% 0.012 150)
  textSecondary at oklch(84% 0.024 156)
  textMuted     at oklch(76% 0.024 156)
  codeText      at oklch(93% 0.028 142)
  accent        at oklch(85% 0.16 142)
  onBrand       at oklch(18% 0.055 162)
  emerald       at oklch(86% 0.14 148)
  amber         at oklch(88% 0.15 86)
  rose          at oklch(80% 0.15 20)
  violet        at oklch(83% 0.13 317)
}

# 7. Crimson — Velvet burgundy-garnet with molten tangerine & electric aqua
theme crimson {
  canvas      at oklch(23% 0.085 16)
  brand       at oklch(78.0% 0.185 42)
  surfaceTint at oklch(33% 0.092 18)
  readingGray at oklch(88% 0.024 24)
  hueEmerald  at oklch(84% 0.14 170)
  hueAmber    at oklch(88% 0.15 84)
  hueRose     at oklch(80% 0.16 14)
  hueViolet   at oklch(82% 0.13 200)
  var stepL      = 0.038
  var borderStep = 0.105
  var strongStep = 0.180
  var surfaceDC  = 0.005
  var accentC    = 0.145
  surface1     at oklch(26.8% 0.088 18)
  surface2     at oklch(30.6% 0.090 18)
  surface3     at oklch(34.4% 0.092 18)
  border       at oklch(37.3% 0.065 20)
  borderStrong at oklch(44.8% 0.060 22)
  text          at oklch(96% 0.012 28)
  textSecondary at oklch(82% 0.024 24)
  textMuted     at oklch(74% 0.024 24)
  codeText      at oklch(92% 0.026 42)
  accent        at oklch(79% 0.17 42)
  onBrand       at oklch(18% 0.065 16)
  emerald       at oklch(84% 0.14 170)
  amber         at oklch(88% 0.14 84)
  rose          at oklch(81% 0.15 14)
  violet        at oklch(82% 0.13 200)
}

# 8. High Contrast — Obsidian dark with maximum WCAG AAA+ legibility
theme highContrast {
  canvas      at oklch(11% 0.005 261)
  brand       at oklch(90.0% 0.175 95)
  surfaceTint at oklch(20% 0.010 261)
  readingGray at oklch(88% 0.006 258)
  hueEmerald  at oklch(86% 0.16 152)
  hueAmber    at oklch(90% 0.16 88)
  hueRose     at oklch(80% 0.17 18)
  hueViolet   at oklch(84% 0.14 290)
  var stepL      = 0.048
  var borderStep = 0.160
  var strongStep = 0.250
  var surfaceDC  = 0.004
  var accentC    = 0.155
  surface1     at oklch(15.8% 0.007 261)
  surface2     at oklch(20.6% 0.009 261)
  surface3     at oklch(25.4% 0.010 261)
  border       at oklch(31.8% 0.008 258)
  borderStrong at oklch(40.8% 0.008 258)
  text          at oklch(98% 0.004 258)
  textSecondary at oklch(88% 0.006 258)
  textMuted     at oklch(80% 0.006 258)
  codeText      at oklch(96% 0.008 258)
  accent        at oklch(90% 0.175 95)
  onBrand       at oklch(12% 0.005 261)
  emerald       at oklch(86% 0.15 152)
  amber         at oklch(90% 0.15 88)
  rose          at oklch(80% 0.16 18)
  violet        at oklch(84% 0.14 290)
}

# ============================================================================
# CHROMATIC LIGHT & ATMOSPHERIC PASTEL WORLDS
# ============================================================================

# 9. Warm — Antique linen & kraft-paper canvas with pine-emerald
theme warm {
  canvas      at oklch(89.5% 0.044 76)
  brand       at oklch(44.5% 0.145 152)
  surfaceTint at oklch(82% 0.052 72)
  readingGray at oklch(32% 0.026 64)
  hueEmerald  at oklch(42% 0.12 156)
  hueAmber    at oklch(45% 0.13 64)
  hueRose     at oklch(44% 0.16 16)
  hueViolet   at oklch(42% 0.13 310)
  var stepL      = -0.028
  var borderStep = -0.110
  var strongStep = -0.195
  var surfaceDC  = 0.005
  var accentC    = 0.12
  surface1     at oklch(86.7% 0.047 74)
  surface2     at oklch(83.9% 0.049 72)
  surface3     at oklch(81.1% 0.051 72)
  border       at oklch(75.7% 0.040 68)
  borderStrong at oklch(67.2% 0.038 66)
  text          at oklch(20% 0.024 64)
  textSecondary at oklch(33% 0.026 64)
  textMuted     at oklch(38% 0.026 64)
  codeText      at oklch(22% 0.026 64)
  accent        at oklch(43% 0.13 152)
  onBrand       at oklch(96% 0.020 76)
  emerald       at oklch(42% 0.11 156)
  amber         at oklch(45% 0.12 64)
  rose          at oklch(43% 0.15 16)
  violet        at oklch(41% 0.12 310)
}

# 10. Sakura — Cherry-blossom petal-pink canvas with crimson-cherry
theme sakura {
  canvas      at oklch(88.5% 0.056 352)
  brand       at oklch(41.0% 0.155 356)
  surfaceTint at oklch(81% 0.064 350)
  readingGray at oklch(31% 0.028 346)
  hueEmerald  at oklch(41% 0.12 162)
  hueAmber    at oklch(45% 0.13 66)
  hueRose     at oklch(43% 0.16 14)
  hueViolet   at oklch(41% 0.14 292)
  var stepL      = -0.028
  var borderStep = -0.110
  var strongStep = -0.195
  var surfaceDC  = 0.005
  var accentC    = 0.125
  surface1     at oklch(85.7% 0.059 350)
  surface2     at oklch(82.9% 0.062 350)
  surface3     at oklch(80.1% 0.064 350)
  border       at oklch(74.7% 0.048 348)
  borderStrong at oklch(66.2% 0.044 348)
  text          at oklch(19% 0.026 346)
  textSecondary at oklch(32% 0.028 346)
  textMuted     at oklch(37% 0.028 346)
  codeText      at oklch(22% 0.028 346)
  accent        at oklch(40% 0.145 356)
  onBrand       at oklch(96% 0.022 352)
  emerald       at oklch(41% 0.11 162)
  amber         at oklch(44% 0.12 66)
  rose          at oklch(42% 0.15 14)
  violet        at oklch(40% 0.13 292)
}

# 11. Oceanic — Sea-glass & coastal lagoon canvas with deep cobalt
theme oceanic {
  canvas      at oklch(88.0% 0.058 216)
  brand       at oklch(44.0% 0.170 252)
  surfaceTint at oklch(81% 0.066 220)
  readingGray at oklch(31% 0.028 232)
  hueEmerald  at oklch(41% 0.12 162)
  hueAmber    at oklch(45% 0.13 66)
  hueRose     at oklch(43% 0.16 18)
  hueViolet   at oklch(41% 0.13 292)
  var stepL      = -0.028
  var borderStep = -0.110
  var strongStep = -0.195
  var surfaceDC  = 0.005
  var accentC    = 0.125
  surface1     at oklch(85.2% 0.061 220)
  surface2     at oklch(82.4% 0.064 220)
  surface3     at oklch(79.6% 0.066 220)
  border       at oklch(74.2% 0.046 226)
  borderStrong at oklch(65.7% 0.042 226)
  text          at oklch(19% 0.026 232)
  textSecondary at oklch(32% 0.028 232)
  textMuted     at oklch(37% 0.028 232)
  codeText      at oklch(22% 0.028 232)
  accent        at oklch(43% 0.15 252)
  onBrand       at oklch(96% 0.020 216)
  emerald       at oklch(41% 0.11 162)
  amber         at oklch(44% 0.12 66)
  rose          at oklch(42% 0.15 18)
  violet        at oklch(40% 0.12 292)
}

# 12. Solarized — Sunlit golden ochre parchment canvas with deep cyan-teal
theme solarized {
  canvas      at oklch(89.5% 0.072 92)
  brand       at oklch(43.0% 0.125 198)
  surfaceTint at oklch(82% 0.080 88)
  readingGray at oklch(32% 0.026 84)
  hueEmerald  at oklch(42% 0.12 156)
  hueAmber    at oklch(45% 0.13 62)
  hueRose     at oklch(44% 0.16 18)
  hueViolet   at oklch(41% 0.14 345)
  var stepL      = -0.028
  var borderStep = -0.110
  var strongStep = -0.195
  var surfaceDC  = 0.005
  var accentC    = 0.125
  surface1     at oklch(86.7% 0.075 89)
  surface2     at oklch(83.9% 0.078 88)
  surface3     at oklch(81.1% 0.080 88)
  border       at oklch(75.7% 0.056 84)
  borderStrong at oklch(67.2% 0.050 82)
  text          at oklch(20% 0.024 84)
  textSecondary at oklch(33% 0.026 84)
  textMuted     at oklch(38% 0.026 84)
  codeText      at oklch(22% 0.026 84)
  accent        at oklch(42% 0.12 198)
  onBrand       at oklch(96% 0.025 92)
  emerald       at oklch(42% 0.11 156)
  amber         at oklch(45% 0.12 62)
  rose          at oklch(43% 0.15 18)
  violet        at oklch(41% 0.13 345)
}

# 13. Lavender — Dreamy wisteria-lilac canvas with royal amethyst
theme lavender {
  canvas      at oklch(87.5% 0.062 294)
  brand       at oklch(43.5% 0.195 288)
  surfaceTint at oklch(81% 0.070 292)
  readingGray at oklch(31% 0.028 288)
  hueEmerald  at oklch(39% 0.10 165)
  hueAmber    at oklch(42% 0.11 68)
  hueRose     at oklch(40% 0.13 4)
  hueViolet   at oklch(39% 0.12 288)
  var stepL      = -0.028
  var borderStep = -0.110
  var strongStep = -0.195
  var surfaceDC  = 0.005
  var accentC    = 0.11
  surface1     at oklch(84.7% 0.065 292)
  surface2     at oklch(81.9% 0.068 292)
  surface3     at oklch(79.1% 0.070 292)
  border       at oklch(73.7% 0.048 288)
  borderStrong at oklch(65.2% 0.044 288)
  text          at oklch(19% 0.024 288)
  textSecondary at oklch(32% 0.028 288)
  textMuted     at oklch(37% 0.028 288)
  codeText      at oklch(23% 0.028 288)
  accent        at oklch(42% 0.16 288)
  onBrand       at oklch(96% 0.022 294)
  emerald       at oklch(39% 0.10 165)
  amber         at oklch(42% 0.11 68)
  rose          at oklch(40% 0.13 4)
  violet        at oklch(39% 0.12 288)
}

solver gauss-newton iterations 60 tolerance 1e-6

view camera (280, 240, 380) target (0, 0, 180) up (0, 0, 1) perspective
view grid none show labels axes hide seeds`,

  preview: {
    html: `<div class="shell">
  <header class="bar"><span class="mark">Ω</span> <b>Observatory</b> <span class="pill ok">webR: ready</span> <span class="pill warn">syncing</span> <span class="pill alert">2 alerts</span></header>
  <div class="card">
    <div class="card-h"><b>Macro Signals</b> <span class="tag">#inflation</span></div>
    <p>Primary observation text on <code>surface1</code>. <span class="sec">Secondary metadata</span> · <span class="muted">Muted caption</span></p>
    <div class="stat-row">
      <div class="stat"><div class="muted">MEAN</div><div class="val">3.42%</div></div>
      <div class="stat"><div class="muted">Z-SCORE</div><div class="val accent">+1.84σ</div></div>
    </div>
    <div class="actions"><span class="btn primary">Run R</span> <span class="btn">Inspect</span></div>
  </div>
</div>`,
    css: `body { margin: 0; padding: 16px; font: 13px/1.45 system-ui, sans-serif; background: var(--color-canvas); color: var(--color-text); }
.bar { display: flex; align-items: center; gap: 8px; padding: 8px 12px; background: var(--color-surface-1); border: 1px solid var(--color-border); border-radius: 8px; margin-bottom: 12px; }
.mark { display: inline-flex; width: 22px; height: 22px; align-items: center; justify-content: center; border-radius: 5px; background: linear-gradient(135deg, var(--color-brand), var(--color-emerald)); color: var(--color-on-brand); font-weight: 700; }
.pill { padding: 2px 8px; border-radius: 99px; font-size: 11px; border: 1px solid var(--color-border); }
.pill.ok { color: var(--color-emerald); background: color-mix(in oklab, var(--color-emerald) 12%, transparent); border-color: color-mix(in oklab, var(--color-emerald) 35%, transparent); }
.pill.warn { color: var(--color-amber); background: color-mix(in oklab, var(--color-amber) 12%, transparent); border-color: color-mix(in oklab, var(--color-amber) 35%, transparent); }
.pill.alert { color: var(--color-rose); background: color-mix(in oklab, var(--color-rose) 12%, transparent); border-color: color-mix(in oklab, var(--color-rose) 35%, transparent); }
.card { background: var(--color-surface-1); border: 1px solid var(--color-border); border-radius: 8px; padding: 12px; }
.card-h { display: flex; justify-content: space-between; margin-bottom: 8px; }
.tag { font-family: ui-monospace, monospace; font-size: 11px; padding: 1px 6px; border-radius: 4px; color: var(--color-violet); background: color-mix(in oklab, var(--color-violet) 14%, transparent); }
.sec { color: var(--color-text-secondary); }
.muted { color: var(--color-text-muted); font-size: 11px; }
.stat-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 10px 0; }
.stat { background: var(--color-surface-2); border: 1px solid var(--color-border); border-radius: 6px; padding: 8px; }
.val { font-family: ui-monospace, monospace; font-size: 15px; font-weight: 600; }
.val.accent { color: var(--color-accent); }
.actions { display: flex; gap: 8px; }
.btn { padding: 4px 10px; border-radius: 6px; background: var(--color-surface-2); border: 1px solid var(--color-border-strong); font-size: 12px; }
.btn.primary { color: var(--color-accent); background: color-mix(in oklab, var(--color-accent) 16%, transparent); border-color: color-mix(in oklab, var(--color-accent) 50%, transparent); }`,
  },
};
