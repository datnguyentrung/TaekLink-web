# TaekLink Game — Asset QA Report

- **Source SVG Frames**: 1,254 across 11 actors (`p01_commander_male`, `p02_commander_female`, `h01_minh_phong`..`h09_nguyet_chi`).
- **Packing Method**: Extracted embedded base64 PNGs losslessly, trimmed transparent bounds while preserving `sourceSize` and `spriteSourceSize` + ground anchor `(0.5, 0.92)`, packed into `<=2048x2048` lossless WebP atlases with 2px padding via `maxrects-packer`.
- **Known Source Warnings (from GDD Section 6)**:
  - 40 images with foreground touching cell border.
  - 144 frames with alpha cleanup requiring visual review.
  - 96 frames padded due to non-square source grid.
  - **Rule**: Source files in `public/character/` are untouched; all derived atlases live in `public/game/assets/v1/atlases/`.
- **Action Prefix Mapping**: All 26 prefixes mapped 1-to-1 to canonical `A01`–`A26`. `A07_dodge` (`dodge`) and `A12_roundhouse_kick` (`round_kick`) flagged for coach/human visual review (`NEEDS_REVIEW`).
