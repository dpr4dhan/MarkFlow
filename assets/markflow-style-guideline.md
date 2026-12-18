# MarkFlow Style Guideline
> Desktop Markdown (.md) Viewer & Editor — Visual Identity & Brand System

---

## 1. Brand Essence

**MarkFlow** is a streamlined, high-performance desktop application for viewing and editing Markdown files. The visual identity reflects the core principles of Markdown itself: **clarity, structure, efficiency, and minimalism**.

- **Utility:** Unobtrusive, focused, built for writers and developers.
- **Tone:** Technical, precise, utilitarian, and distraction-free.
- **Aesthetic:** Minimalist monochrome Swiss typography mixed with geometric structural iconography.

---

## 2. Color Palette

Strict three-color monochrome system, ensuring optimal contrast and distraction-free viewing.

| Swatch | Color Name | Hex Code | Purpose / Application |
| :---: | :--- | :--- | :--- |
| ⬛ | **Deep Black** | `#0D0D0D` | Canvas background, app icon container, dark-mode window |
| ⬜ | **Pure White** | `#FFFFFF` | Primary iconography, brand wordmark (`Mark`), primary text |
| 🔘 | **Neutral Gray** | `#8E959E` | Secondary wordmark (`Flow`), subtitle, formatting lines, subtle borders |
| 🔘 | **Muted Gray** | `#4A4F57` | Subdued borders, secondary metadata, inactive states |

---

## 3. App Icon & Logo Anatomy

```text
 ┌───────────────────────────┐
 │   ┌───────────────────┐   │
 │   │   M           ▲   │   │  ◄── Top: Primary white 'M' with 
 │   │   M           │   │   │      integrated downward flow arrow '↓'
 │   │   M   M       ▼   │   │
 │   │   ─── ───         │   │  ◄── Bottom-left: Gray syntax/formatting lines
 │   │   ─── ─── ───     │   │
 │   └───────────────────┘   │  ◄── Squircle container (#0D0D0D) with gray rim
 └───────────────────────────┘

         MarkFlow               ◄── Bold white 'Mark' + Medium Gray 'Flow'
  MARKDOWN EDITOR & VIEWER      ◄── Muted gray small caps, generous tracking
```

### Key Elements
1. **The 'M↓' Monogram:** 
   - A bold, geometric letter **M** where the right vertical stroke transitions into a downward arrow (`↓`).
   - Represents the classic Markdown symbol fused with "flow" (smooth document viewing/editing).
2. **Text Formatting Bars:** 
   - Small horizontal lines beneath the left leg of the `M` denoting structured Markdown source text.
3. **Container:** 
   - Squircle bounding box with subtle double-nested gray stroke boundaries (`#33373E` / `#22262D`).

---

## 4. Typography

### Primary Font Family
- **Typeface:** `Inter` (or system default geometric sans-serif like `San Francisco` / `Segoe UI`)
- **Characteristics:** High x-height, neutral geometric proportions, excellent legibility at micro scales.

### Hierarchy & Scale

```text
MarkFlow                     [ Inter Bold, #FFFFFF, 24pt ]
MARKDOWN EDITOR & VIEWER     [ Inter Light / Medium, #8E959E, 9pt, Tracking: +150 ]

# Heading 1                  [ Inter Bold, #FFFFFF, 20pt ]
## Heading 2                 [ Inter SemiBold, #FFFFFF, 16pt ]
### Heading 3                [ Inter Medium, #8E959E, 13pt ]

Body Text                    [ Inter Regular, #E2E8F0, 11pt, Leading: 1.5 ]
Code / Syntax                [ JetBrains Mono / Geist Mono, #A0A5AE, 10pt ]
```

---

## 5. Usage & Consistency Rules

### ✅ Dos
- Maintain a strict **Black, White, Gray** color relationship.
- Keep icon elements flat with geometric alignment.
- Ensure the wordmark is written as **MarkFlow** (capital M, capital F, no space).
- Allow generous negative space around the icon in docks and presentation layouts.

### ❌ Don'ts
- Do not introduce color gradients, glowing accents, cyan, or blue highlights.
- Do not round or soft-bevel the sharp geometry of the arrow.
- Do not obscure the visual contrast between the bold white `Mark` and the gray `Flow`.
- Avoid unnecessary 3D textures, glossy surfaces, or realistic skeuomorphism.