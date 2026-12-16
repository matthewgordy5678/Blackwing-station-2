# Blackwing RULES rows (for merging into the F7 menu)

Logic: `cod25\kronos\mods\blackwing_menu\scripts\zm_blackwing_rules.gsc` (reads the dvars live; 0 = stock).
Page today: `lua\blackwing_rules_post.lua`, F5 / Aim + D-pad Right. Set dvars like the F7 menu's setDvar (hashed Dvar.SetDvarString, Engine.ExecNow "set" fallback).

| Label | Dvar | Values (first = stock) | When it counts |
|---|---|---|---|
| ZOMBIE SPEED | bw_rule_zspeed | 0 NORMAL, 1 WALKERS, 2 RUNNERS, 3 SPRINTERS, 4 SUPER SPRINTERS | live (every 0.5 s, all normal zombies) |
| HEADSHOTS ONLY | bw_rule_headshots | 0 OFF, 1 ON | live (bullets to the body do 0; melee/explosive/wonder still hurt) |
| HARDCORE | bw_rule_hardcore | 0 OFF, 1 ON | live (100 health max, no health regen) |
| VAMPIRE | bw_rule_vampire | 0 OFF, 1 ON | live (-2 HP/s down to 15, +25 HP per kill) |
| DIFFICULTY | bw_rule_difficulty | 0 NORMAL, 1 EASY (x1.5 dmg to zombies), 2 HARD (x0.8), 3 EXTREME (x0.6) | live |
| START ROUND | bw_rule_start_round | 0 ROUND 1, 10, 25, 50, 100, 255 | read at the first round start only (+ round x 1,000 pts, max 100,000) |
| POWER-UP DROPS | bw_rule_drops | 0 NORMAL, 1 MORE (5%/kill), 2 LOTS (15%/kill) | live (extra drops on top of stock) |

Lua row data (copy into F7's items): see `ROWS` in blackwing_rules_post.lua, `{ name, dvar, desc, opts = { {label, value}, ... } }`.
