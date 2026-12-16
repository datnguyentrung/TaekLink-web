# TaekLink Game — Decision Log

## D-001: Player Character SVG Frame Extraction
- **Observation**: `public/character/*/actions/*.svg` (1,254 files) each wrap an embedded base64 PNG (`<image href="data:image/png;base64,..."/>`).
- **Decision**: Extract the lossless embedded PNGs in `scripts/game/build-asset-pipeline.mjs` and pack into `<=2048x2048` lossless WebP PixiJS atlases under `public/game/assets/v1/atlases/`. Never overwrite `public/character/` source files and never load 1,254 SVGs at runtime.

## D-002: Action Prefix Alias Mapping (26 Canonical Actions)
- **Observation**: `public/character/*/actions/` uses prefixes `rowle`, `srowe_kick`, `enter_guard`, `run_stop`, `footwork`, `jab`, `cross`, `high_kick`, `power_punch`, `high_block`, `tired`, `power_up`, `cheer`, `palm_push`, `point`.
- **Decision**: Mapped 1-to-1 to GDD V6.0 canonical IDs `A01`–`A26` in `scripts/game/build-asset-pipeline.mjs` (`rowle`→`A01_idle`, `srowe_kick`→`A11_side_kick`, `enter_guard`→`A02_ready`, `run_stop`→`A05_brake`, `footwork`→`A06_return`, `jab`→`A08_basic_attack`, `cross`→`A09_straight_punch`, `high_kick`→`A14_armor_break`, `power_punch`→`A15_counter_attack`, `high_block`→`A17_block`, `tired`→`A20_stun`, `power_up`→`A21_buff`, `cheer`→`A22_heal`, `palm_push`→`A23_shield`, `point`→`A24_debuff`).

## D-003: BGM Licensing & Zero Additional Cost Policy
- **Observation**: `src/assets/music/` contains 67 Mixkit MP3s with `unverified` / Stock Music Free License (restricted for video games). `src/assets/sound-effects/` contains 292 usable Kenney OGGs under CC0-1.0.
- **Decision**: Exclude all Mixkit tracks from the game bundle. Use Kenney CC0 SFX cues (excluding `Preview.ogg`) + an original local Web Audio API procedural pentatonic ambient BGM synthesizer with silent fallback.

## D-004: Knowledge Questions & Movement Templates Review Status
- **Observation**: GDD V6.0 specifies 312 knowledge questions (100 concepts × 3 + 12 app) and 24 movement templates require coach/expert review before live student publish.
- **Decision**: All generated records carry `reviewStatus: "PENDING_REVIEW"`, and AI Camera feature flag defaults to `false` (OFF).
