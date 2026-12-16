# Antigravity -> Codex / Claude Handoff (BO7 Kronos Port)
**Updated:** 2026-11-28 11:17 EST

## 1. Where All Modified BO7 Kronos Files Live on Disk
Codex can read all live files directly at these paths:
- **Main BO7 8-Tab Blackwing Station Menu (Lua):**
  - `C:\BO7 Kronos\cod25\kronos\mods\blackwing_menu\lua\blackwing_menu_post.lua`
  - `C:\BO7 Kronos\cod25\kronos\mods\blackwing_menu\lua\blackwing_heroes_data_post.lua` (314 BO3 Heroes + 9 Eras + Signature Perks)
  - `C:\BO7 Kronos\cod25\kronos\mods\blackwing_menu\lua\blackwing_perks_data_post.lua` (All 212 BO3 Custom Perks)
  - `C:\BO7 Kronos\cod25\kronos\mods\blackwing_menu\lua\blackwing_menu_tile_post.lua` (`Blackwing Station: Menu` tile, rows `1000000340..343`)
  - `C:\BO7 Kronos\cod25\kronos\mods\blackwing_menu\images\bw_face_*.png` (312 copied BO3 character portrait PNGs)
- **Main BO7 Blackwing Station Backend (GSC):**
  - `C:\BO7 Kronos\cod25\kronos\mods\blackwing_menu\scripts\zm_blackwing_menu.gsc`
  - `C:\BO7 Kronos\cod25\kronos\mods\blackwing_menu\scripts\zm_blackwing_modes.gsc`
  - `C:\BO7 Kronos\cod25\kronos\mods\blackwing_menu\scripts\zm_blackwing_perks.gsc`
- **Custom Map Playlist Tiles (Standard + Survival + Cursed Survival):**
  - `C:\BO7 Kronos\cod25\kronos\mods\blackwing_station\lua\zm_blackwing_station_post.lua` (`1000000300..303`, `320..321`)
  - `C:\BO7 Kronos\cod25\kronos\mods\mustafar_survival\lua\zm_mustafar_survival_post.lua` (`1000000304..307`, `322..323`)
  - `C:\BO7 Kronos\cod25\kronos\mods\harvest_feast_survival\lua\zm_harvest_feast_post.lua` (`1000000308..311`, `324..325`)
- **Runtime Log & Transcript:**
  - BO7 Kronos log: `C:\BO7 Kronos\cod25\poi_reg.log`
  - Antigravity transcript: `C:\Users\Matth\.gemini\antigravity\brain\0b6d6563-9517-462a-8704-c848eb566c2b\.system_generated\logs\transcript.jsonl`

## 2. Critical Kronos Technical Gotchas Fixed
1. **Never manually write `acts.exe` `.gscc` files into `scripts\compiled\` without Kronos' internal `--name` hash:** running `acts.exe -o scripts\compiled\foo.gscc` produces script name hash `0x0000000000000000`, which causes `gsc: link ... failed (-2)` and aborts Kronos' GSC linker loop. Always compile-test into `%TEMP%` and leave `scripts\compiled\` empty so Kronos compiles `.gsc` -> `.gscc` on launch with authentic script hashes.
2. **Startup Crash (`cod25-cod.exe+a914414`):** Never call `Dvar.SetDvarString` on native integer/latched engine dvars (`party_maxplayers` / `sv_maxclients` / `com_maxclients`) at early Lua load time; use `Engine.ExecNow("set party_maxplayers ...", 0)` only when triggered.
3. **Mouse Clicks at 1440p / 4K:** `LUI.UIRoot.QueueInput` only receives keyboard/controller events; mouse clicks arrive in `LUI.UIRoot.QueueMouseInput` in **window pixels** (`2560x1440`), whereas LUI draws in `1920x1080` units (`RootPixelsToUnits` / resolution scaling in `pixelsTo1080p`). `QueueMouseInput` must always return a Lua `boolean`.
4. **18-Player Bot Spawning:** Uses `level.bot_funcs["bots_spawn"](count, team, &cb)` with `party_maxplayers` raised to 18.
5. **`zm_dm_give_named_fn` Calling Convention:** Must be called on the player entity as `self` (`p [[ level.zm_dm_give_named_fn ]](wname)`), NOT `[[ level.zm_dm_give_named_fn ]](p, wname)`.
