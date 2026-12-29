# Design System

MarkFlow's visual identity is defined by the strict monochrome Swiss system in [`assets/markflow-style-guideline.md`](../assets/markflow-style-guideline.md). This document explains how that guideline is implemented in [`src/styles.css`](../src/styles.css) and the HTML markup.

## Brand idea

MarkFlow is a focused, technical writing tool. The UI should feel like a precise document instrument:

- **Clarity, structure, efficiency, minimalism** — generous negative space, hairline rules, small tracked labels.
- **Monochrome only** — Black, White, and neutral grays. No gradients, glows, cyan/blue highlights, 3D bevels, or glass effects.
- **Typography first** — Inter for UI and prose, JetBrains Mono for code and metadata.
- **MarkFlow wordmark** — always written `MarkFlow` (capital M, capital F, no space): `Mark` in bold white, `Flow` in medium gray.

## Palette

### Brand core

| Token | Hex | Role |
| --- | --- | --- |
| Deep Black | `#0D0D0D` | Canvas, window chrome, icon container background |
| Pure White | `#FFFFFF` | Primary iconography, `Mark` wordmark, primary text, primary buttons |
| Neutral Gray | `#8E959E` | `Flow` wordmark, subtitle, metadata, secondary text, inactive controls |
| Muted Gray | `#4A4F57` | Subdued borders, dividers, quiet accents |

### Supporting neutrals

The guideline also specifies body and code ink values; these are built into the CSS tokens:

| Usage | Hex |
| --- | --- |
| Markdown body text (dark) | `#E2E8F0` |
| Code / syntax ink (dark) | `#A0A5AE` |
| Border hairline (dark) | `#22262D` |
| Strong border / dividers (dark) | `#33373E` |

### Dark theme tokens (default)

Defined on `:root` in `styles.css`:

| Variable | Value | Used for |
| --- | --- | --- |
| `--canvas` | `#0d0d0d` | App background, top bar, status bar |
| `--surface` | `#111111` | Document shell, cards, hover fills |
| `--surface-2` | `#171717` | Inline code fill, table header fill, keycaps |
| `--surface-3` | `#1f1f1f` | Reserved for deeper neutral fills |
| `--ink` | `#ffffff` | Headings, primary labels, active text |
| `--body` | `#e2e8f0` | Markdown prose |
| `--gray` | `#8e959e` | Secondary text, metadata, inactive controls |
| `--muted` | `#4a4f57` | Blockquote border, quiet status text |
| `--line` | `#22262d` | Hairline borders and separators |
| `--line-strong` | `#33373e` | Stronger borders, segmented control outline |
| `--code-bg` | `#090909` | Code block and Source view background |
| `--code-ink` | `#a0a5ae` | Default code text |
| `--code-comment` | `#6b727c` | Comments (italic) |
| `--code-string` | `#cfd4da` | String literals and variables |
| `--code-keyword` | `#ffffff` | Keywords, storage, constants, numerics |
| `--code-fn` | `#e2e8f0` | Entities, functions, support tokens |
| `--btn-bg` / `--btn-ink` | `#ffffff` / `#0d0d0d` | Primary button and active segmented tab |
| `--overlay` | `rgba(13, 13, 13, 0.9)` | Drag-and-drop dim layer (no blur) |

All surfaces, borders, and syntax colors are neutral grays — no blue cast, no saturated accent.

### Light theme tokens (monochrome inverse)

Toggled via `[data-theme="light"]` on `#app` and persisted in `localStorage["mdviewer.theme"]`. It is a strict inversion, not a second color scheme:

- `--canvas: #ffffff`, `--surface: #ffffff`, `--surface-2: #f4f4f4`, `--surface-3: #ebebeb`
- `--ink: #0d0d0d`, `--body: #1f2328`, `--gray: #5e646c`, `--muted: #8e959e`
- `--line: #e6e6e6`, `--line-strong: #d0d3d8`
- `--code-bg: #f5f5f5`, `--code-ink: #3f444b`, `--code-comment: #8e959e`, `--code-string: #2f3338`
- `--btn-bg: #0d0d0d`, `--btn-ink: #ffffff`

The app does **not** follow `prefers-color-scheme`; Deep Black is the home aesthetic and only an explicit user toggle (or saved preference) switches to light.

## Typography

### Font stacks

| Purpose | Stack |
| --- | --- |
| UI and prose | `"InterVariable", "Inter", "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif` |
| Code and metadata | `"JetBrainsMono", "JetBrains Mono", "Geist Mono", "Cascadia Mono", "Cascadia Code", Consolas, "Courier New", monospace` |

Both fonts are bundled locally as WOFF2 variable fonts in `src/fonts/` and declared with `@font-face`; no Google Fonts or network requests are used. The design system sets `font-feature-settings: "cv02", "cv03", "cv04", "cv11"` on `body` and antialiases text for dense desktop UI.

### Scale

The guideline scale maps to CSS pixels as follows (1 pt = 4/3 px):

| Element | CSS | Weight / Style | Color |
| --- | --- | --- | --- |
| Lockup wordmark | 32px (`24pt`), `-0.03em` | `Mark` 700, `Flow` 500 | White / Neutral Gray |
| Lockup subtitle | 11px, `0.2em` tracking, uppercase | 500 | Neutral Gray |
| Top-bar brand | 17px, `-0.025em` | 700, `Flow` 500 | White / Neutral Gray |
| Document title | 30px, `-0.025em` | 700 | White |
| Document kicker / source label | 10.5px, `0.18em` tracking, uppercase | 600 | Neutral Gray |
| H1 (Markdown) | 27px (`20pt`), `-0.02em`, bottom hairline | 700 | White |
| H2 (Markdown) | 21px (`16pt`), `-0.015em` | 650 | White |
| H3 (Markdown) | 17px (`13pt`) | 500 | Neutral Gray |
| H4 | 15px | 600 | White |
| H5 / H6 | 12px, uppercase, `0.12em` tracking | 600 | Neutral Gray |
| Body / Markdown prose | 15px (`11pt`), line-height 1.55 UI / 1.68 prose | 400 | `#E2E8F0` |
| Inline code | `0.86em`, mono | 400 | `#A0A5AE` |
| Code blocks / Source | 12.75px mono, line-height 1.68 / 1.7 | 400 | `#A0A5AE` |
| Tables | 13.5px, line-height 1.55 | 400 | Body / White headers |
| Status bar | 11px; right stats 10.5px mono | 400 | Neutral Gray / Muted Gray |

The empty state lockup uses an 86px icon (64px on narrow screens) with a 22px gap, the wordmark at 32px, and the subtitle directly beneath. On small screens the lockup scales down to fit a mobile-width window without wrapping the subtitle.

## Layout and components

- **App frame**: flex column with a fixed 58px top bar, scrollable main area, and 30px status bar. Top and bottom bars use `--canvas` with 1px `--line` separators.
- **Top bar**: left side holds the icon + `MarkFlow` brand, a 1px vertical divider, and file name/path metadata. Right side holds a segmented Preview/Source toggle, Open icon button, and theme icon button.
- **Segmented toggle**: 8px-radius container with a 1px `--line-strong` border; active tab is inverted (white fill, black text). Inactive tabs are Neutral Gray and brighten on hover.
- **Document shell**: centered max-width 960px surface with 1px hairline border and 14px radius. Layout is flat: no drop shadows, no backdrop blur, no gradients.
- **Table of contents**: 248px column on `--canvas` with a 1px `--line` separator, tracked `CONTENTS` label, 12.5px Neutral Gray entries indented 12px per level; the current section is white on `--surface-2`. Below 1000px it becomes a 30px edge rail with a flat 280px flyout.
- **Zoom**: CSS `zoom` on the document shell only, via `--doc-zoom`; controls sit at the right of the status bar while a document is open. Buttons, keys, and the mouse wheel step through fixed levels; trackpad pinches are continuous and centered on the pointer: the page is scaled with a transform during the gesture and reflowed once when it ends.
- **Document header**: tracked uppercase kicker, large title, monospaced path subtitle, separated from content by a 1px rule.
- **Empty state**: vertically centered brand lockup (icon + wordmark + subtitle), a short 44px hairline rule, heading "Open a Markdown file", hint text with keycap-style `.kbd`/`Ctrl` `O` hints, and a white primary **Open file** button.
- **Error state**: flat rounded error mark containing an outlined warning glyph, heading, message, optional monospaced detail path, and primary Open button; the lockup is hidden.
- **Drop overlay**: opaque Deep Black dim layer with a bordered surface card; no blur or translucency effects beyond the flat overlay color.
- **Status bar**: left status text; right side shows line/word counts for the open document; both truncate with ellipsis.

### Markdown content styles

- **Headings**: follow the H1–H6 scale above. H3 is intentionally Neutral Gray, creating hierarchy without color.
- **Paragraphs and lists**: body ink; list markers in Neutral Gray; nested lists tighten vertical spacing.
- **Task lists**: native checkbox inputs with `accent-color: var(--ink)` and grayscale filter; flex-aligned with text.
- **Blockquotes**: 2px `--muted` left border, Neutral Gray text, generous vertical rhythm.
- **Links**: white ink with a gray underline that brightens to white on hover; no blue.
- **Inline code**: monospaced `#A0A5AE` on `--surface-2`, 1px `--line-strong` border, 4px radius.
- **Code blocks**: `--code-bg` surface, 1px `--line` border, 8px radius, horizontal scrolling, `tab-size: 2`. Monochrome tokens via CSS classes.
- **Tables**: full-width block with horizontal scroll, 1px cell borders, tracked uppercase Neutral Gray/White headers on `--surface-2`, subtle alternating row tint. Overflow never breaks layout.
- **Images**: `max-width: 100%`, 1px border, 6px radius, `--surface-2` fill. No shadows or frames.
- **Horizontal rules**: 1px `--line-strong` background; no border.
- **Definition lists**: white term, Neutral Gray description.
- **Footnotes**: separated by a top hairline, slightly smaller Neutral Gray text.
- **Keyboard keys** inside prose: monospaced keycap with 1px border and 2px bottom border.

### Monochrome syntax tokens

comrak's syntect adapter runs with `.css()` so tokens arrive as classes (no inline colors). Selectors in `styles.css` map syntect's spaced classes to shades:

| Token class(es) | Style |
| --- | --- |
| `.keyword`, `.storage` | White, weight 500 |
| `.string` | `#CFD4DA` |
| `.comment` | `#6B727C`, italic |
| `.constant`, `.numeric` | White |
| `.entity`, `.support` | `#E2E8F0` |
| `.variable` | `#CFD4DA` |
| `.punctuation` | Neutral Gray |
| Default code ink | `#A0A5AE` |

Syntect emits **nested** spans (for example `source rust` → `meta function rust` → `storage type function rust`). Token selectors target leaf classes and avoid coloring broad wrapper classes such as `meta` or `function`, so inherited ink stays consistent. Wrapper classes are never given explicit colors.

The lightweight Source-view highlighter uses its own classes (`md-tok-heading`, `md-tok-quote`, `md-tok-list`, `md-tok-code`, `md-tok-fence`, `md-tok-hr`, `md-tok-meta`, `md-tok-link`, `md-tok-comment`) with white/gray/body/mono shades only.

## Brand assets and iconography

| File | Purpose |
| --- | --- |
| `assets/markflow-icon-source.png` | Original Image 1 reference (squircle `M↓` icon on textured background) |
| `assets/markflow-icon-master.png` | Masked master (814×814, transparent background) used to generate app icons |
| `assets/markflow-logo-source.png` | Original Image 2 reference (full logo lockup on textured background) |
| `assets/markflow-style-guideline.md` | Authoritative visual identity guideline |
| `src/icon.png` | 256×256 transparent icon used by the UI top bar and empty state |
| `src-tauri/icons/` | Tauri bundle icons: `32x32.png`, `128x128.png`, `128x128@2x.png`, `icon.png` (512), `icon.ico` (16–256 multi-size) |

The **wordmark** is rebuilt in HTML/CSS (`Mark` + `Flow` + `MARKDOWN EDITOR & VIEWER`) rather than cropped from the textured Image 2, so it stays crisp at any size and remains consistent in both themes. The **icon** is masked to a transparent squircle so its dark container blends naturally with the Deep Black canvas and the taskbar.

## Editing UI

- **Source view** is a real editor: a transparent textarea layered over a highlighted `<pre>` backdrop (same font/metrics) so syntax tint remains visible while typing.
- **Preview editing** uses an inline block editor (monochrome toolbar + textarea) inserted in place of the clicked top-level block. The rest of the document remains rendered.
- **Formatting toolbar** is intentionally minimal: Bold, Italic, Heading, Link, and Inline code. It uses flat gray/white controls and no color accents.
- **Dirty state** is shown by a small dot on the Save button/file name and a `•` prefix in the window title; no modal autosave UI.

## Motion, focus, and accessibility

- Transitions are brief (160ms) and limited to background, color, border-color, and transform; no pulsing/glowing animations.
- `@media (prefers-reduced-motion: reduce)` disables all transitions.
- `:focus-visible` uses a 1px Neutral Gray outline with 2px offset.
- Selection is inverted monochrome: white background with `--canvas` text.
- Scrollbars are thin, using `--line-strong` thumbs over transparent tracks.
- Print styles strip the app chrome and render Markdown on white with dark text and light code blocks.

## Do and don't checklist

**Do**

- Keep the strict Black / White / Gray relationship and flat surfaces.
- Use the wordmark spelling **MarkFlow**.
- Give the icon generous negative space.
- Keep typography Inter for prose/UI and JetBrains Mono for code.
- Use hairline borders and spacing for hierarchy rather than shadows or color.

**Don't**

- Don't introduce gradients, glows, cyan/blue/colored accents, or colored syntax themes.
- Don't add drop shadows, glass blur, rounded bevels, or skeuomorphic textures to UI chrome.
- Don't weaken the contrast between bold white `Mark` and gray `Flow`.
- Don't paste the textured logo background into the app UI.

## Changing the design safely

1. Update design tokens in the `:root` (dark) and `[data-theme="light"]` blocks of `styles.css`; avoid hard-coded colors in component rules.
2. Update Markdown/type rules only for real hierarchy needs; preserve the H1/H2/H3 scale relationship.
3. For brand changes, update source assets in `assets/`, regenerate `src/icon.png` and `src-tauri/icons/*`, then update `docs/DESIGN.md` and the guideline if the identity itself changes.
4. Run a visual check of both views (Preview/Source), both themes, empty state, error state, code blocks with a few languages, tables, task lists, and narrow window widths.
