# TaekLink Game — Audio Mapping

- **SFX Source**: CC0-1.0 Kenney packs (`kenney_digital-audio`, `kenney_impact-sounds`, `kenney_interface-sounds`). `Preview.ogg` excluded.
- **SFX Buses**: `MASTER`, `BGM`, `AMBIENT`, `UI`, `COMBAT`, `REWARD`.
- **Voice Cap**: Max 4 concurrent SFX (2 in `LOW` quality tier); 80ms coalesce window per cue ID.
- **BGM**: Original local Web Audio API pentatonic synthesizer (`ProceduralBgm.ts`) for `BGM_DOJO`, `BGM_CAMPAIGN_MAP`, `BGM_CH01`, `BGM_CH02`, `BGM_CH03`, `BGM_MONTHLY_BOSS`, `BGM_TOWER`, `BGM_VICTORY`, `BGM_DEFEAT` with 300ms crossfade. Mixkit MP3s are **excluded** due to unverified/restricted video-game licensing.
