# BO7 Kronos + Blackwing Station — Handoff Summary for Claude

## 1. Environment & Paths
- **BO7 Kronos root:** `C:\BO7 Kronos\`
  - Launcher: `C:\BO7 Kronos\KronosLauncher.exe` (run as Administrator)
  - Active GameDir (Registry `HKCU:\Software\Kronos\Launcher\GameDir`): `C:\BO7 Kronos\cod25`
  - Driver: `C:\BO7 Kronos\Randgrid.sys` (6,036,248 bytes, Kronos v1.41, service `lumen_randgrid_sat` fixed & working)
  - Installed modes: **Zombies only** (~90.4 GB in `C:\BO7 Kronos\cod25`). `carryForward` is set to `false` in `C:\BO7 Kronos\cod25\kronos\settings.json` (Carry-forward requires Warzone/all 4 modes). `imgui` is set to `true` (`INS` key).
  - GSC Compiler: `C:\BO7 Kronos\cod25\kronos\tools\acts.exe` (`acts.exe gscc -g bo7 -p bo7`)
  - Runtime log: `C:\BO7 Kronos\cod25\poi_reg.log`
- **BO3 Mod Tools Projects:** `D:\SteamLibrary\steamapps\common\Call of Duty Black Ops III 455130\`
  - Maps: `usermaps\zm_battlefront_outbreak` (Blackwing Station: Outbreak), `usermaps\zm_battlefront_mustafar`, `usermaps\zm_harvest_feast`
  - Menu mod: `mods\zm_outbreak_menu` (Blackwing Station: Main Menu — 26+ T7 Lua frontend files, 45+ BO3 GSC scripts)
  - Asset library: `D:\zm_outbreak_downloads\` (including `bo4_hud` perk/powerup PNGs, Star Wars assets, etc.)

## 2. Key Technical Findings & Constraints
- **BO3 -> BO7 direct porting is NOT possible for 3D geometry/models:** BO3 uses T7 Radiant/Linker `.ff`/`.xpak`; BO7 Kronos uses IW9/T11 (`cod25`) with no external 3D map/model compiler.
- **What BO7 Kronos DOES support natively (and how it works):**
  - **Custom Mods live in:** `C:\BO7 Kronos\cod25\kronos\mods\<mod_id>\` (`mod.json`, `scripts\*.gsc`, `lua\*_post.lua`, `images\*.png`). No external registration file is needed; Kronos auto-discovers mods in `kronos\mods\` and compiles `.gsc` scripts automatically on launch using `acts.exe`.
  - **CRITICAL Kronos GSC Rule:** Kronos GSC loses local variables across `wait` — always store persistent loop/callback state on `level.*` or `self.*`, never local variables across `wait`. Also defer `nengine_store_*` / `setdvar` work out of `autoexec` into a `level thread` after `level.gamemodebundle` is defined.
  - **Custom Survival Map Tiles in `Zombies > Survival`:** Hook `LUMEN_ZM_LOCAL_START.catalogue`, `Playlist.DoPlaylistId`, `PLAY_MENU`, `MP`, `Lobby`, and `MapInfo` via `lua\*_post.lua` (exact blueprint in `mods\blackwater_lake\lua\zm_blackwater_lake_post.lua` and `mods\rex_arena\lua\zm_rex_arena_post.lua`) without editing any Kronos core files.
  - **Custom In-Game 3D Map Layouts:** Built with **BO7 - World Builder** (`mods\forge_tool`, press **`F8`** in-game) using BO7's built-in props, machines, skyboxes, and spawns.
  - **Custom Menus:** Hook `LUI.UIRoot.QueueInput` in `lua\*_post.lua`, render with `LUI.UIElement` / `LUI.UIImage` / `LUI.UIStyledText` (`FONT_HANDLE`), and sync with GSC via dvars (`Engine.ExecNow("set ...")` + `Dvar.SetDvarString`).
  - **Custom HUD Themes:** Register via `KRONOS.hud.registerTheme(...)` requiring `bo3_hud`.
  - **Custom Perk / Power-Up Icon Packs:** Drop named PNGs into `kronos\Assets\Images\perks\<Pack>\` and `kronos\Assets\Images\powerups\<Pack>\`.
  - **Note on `zm_sat_scarab`:** `zm_sat_scarab` in Directed/Guided mode (`gt=zm_guided`) hit a `0xc0000005` collision crash (`collision: 4 tiles were missing from built worlds`), whereas *Ashes of the Damned* (`zm_sat_firefly`) booted and ran cleanly in-game.

## 3. Official Kronos Workshop Mods Installed (All SHA-256 Verified)
Catalog source: `https://raw.githubusercontent.com/Divity/kronos-data/main/index.json`
1. `forge_tool` — **BO7 - World Builder** (v1.70.1): press **`F8`** in-game to place/move/delete props, machines, spawns, skybox, and save custom builds.
2. `blackwater_lake` — **Blackwater Lake** (v1.0): Survival map on `zm_sat_firefly` (rows `1000000200..203`).
3. `rex_arena` — **Veytharion's Gauntlet** (v1.2.1): Boss arena Survival map (rows `1000000206..207`).
4. `phantom_menu` — **Phantom Menu** (v1.0): Full Zombies mod menu (**Aim + Knife** to open) with Forge, Boss Creator, Map Rotation, weapon/enemy spawner.
5. `random_perk_spawns` — installed by user.

## 4. Custom Blackwing Station BO7 Mods Built So Far
1. **`C:\BO7 Kronos\cod25\kronos\mods\blackwing_hud\`** (Verified working live in-game!)
   - `BLACKWING STATION` Sith crimson & gold holographic HUD theme (`id = 990777`), using real Blackwing Station preview art.
2. **`C:\BO7 Kronos\cod25\kronos\mods\blackwing_menu\`** (v1.0, newly built & compile-verified)
   - Press **`F7`** (lobby or in-match — zero conflict with `F8` World Builder, `Aim+Knife` Phantom Menu, or `INS` Kronos).
   - Features: Blackwing Mod toggle, Mode Presets (`Blackwing Outbreak`, `Standard BO7`, `Sith Overdrive`, `Force Sandbox`), Rank XP Multiplier (`1x..10x`), God Mode, Invisible to Zombies, Infinite Ammo, Movement Speed (`1.0x..2.5x`), Force Jump (Low Gravity), Wonder Weapon Melee Slot, Refill All Ammo, Skip +1 Round, plus live Blackwing Career Stats (`Best Round`, `Total Rounds`, `Matches`).
3. **`C:\BO7 Kronos\cod25\kronos\mods\blackwing_station\`** (v1.0, newly built & compile-verified)
   - Registers **`Blackwing Station: Outbreak`** rows (`1000000300..1000000303`) right under **Zombies > Survival** and **Cursed Survival** using real Blackwing Station card art, launching cleanly on `zm_sat_firefly` (`bw_station_active = 1`).

## 5. Recommended Next Steps for Continuing Together
1. Test **`F7` Blackwing Menu** and **`Blackwing Station: Outbreak`** under **Zombies > Survival** in BO7 Kronos and check `C:\BO7 Kronos\cod25\poi_reg.log`.
2. Add **Mustafar** & **Harvest Feast** HUD themes + **BO4 Perk & Power-Up Icon Packs** from `D:\zm_outbreak_downloads\bo4_hud\`.
3. Use **World Builder (`F8`)** inside **Blackwing Station: Outbreak** to build the custom Blackwing Station arena layout and bake it into `mods\blackwing_station\`.
4. Port favorite gameplay modes from BO3 `zm_outbreak_menu` (Gun Game, Knife Only, Relics, Challenges, Boss Waves) into `mods\blackwing_menu\scripts\`.
