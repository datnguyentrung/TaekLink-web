# TaekLink Game — License Review

| Asset Group | Source Path | License | Status | Decision |
|---|---|---|---|---|
| Player Sprites (11 actors, 1,254 frames) | `public/character/` | TaekLink Internal | APPROVED | Pack to `public/game/assets/v1/atlases/` |
| Campaign Enemies (30 NPCs, 750 PNGs) | `public/campaign_enemies/` | TaekLink Internal | APPROVED | Reference directly via manifest |
| Monthly Bosses (12 Bosses, 300 PNGs) | `public/monthly_bosses/` | TaekLink Internal | APPROVED | Reference directly via manifest |
| Environments (13 PNGs) | `public/backgrounds/` | TaekLink Internal | APPROVED | Use for CH01–CH03 + Dojo |
| Cards (36), Equip (24), Items (13), Status (16), Ach (28), Frames (5) | `public/{cards,equipment,items,combat_status,achievements,avatar_frames}/` | TaekLink Internal | APPROVED | Reference directly |
| Kenney SFX (292 OGGs, excl. Preview.ogg) | `src/assets/sound-effects/kenney_*` | CC0-1.0 | APPROVED | Copy mapped cues to `public/game/audio/sfx/` |
| Mixkit Music (67 MP3s) | `src/assets/music/` | Mixkit Stock Music Free License | RESTRICTED | **DO NOT USE** in game bundle or playback |
| Procedural Ambient BGM | `src/features/game/audio/ProceduralBgm.ts` | Original Local Web Audio | APPROVED | Used for BGM_DOJO/CH01/CH02/CH03/BOSS/WIN/LOSS |
