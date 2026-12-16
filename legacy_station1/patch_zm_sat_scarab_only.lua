-- Blackwing Station 2 — Repaired Universal Host-Map Parameterizer (formerly legacy zm_sat_scarab patcher)
-- Rule 001 active: never modifies stock retail BO7 .ff/.fp/.exe/.dll files.
-- Repaired by Tool Doctor:
--   1. Replaced hardcoded zm_sat_scarab host-map lock with parameterized target_map argument.
--   2. Quoted all C:\BO7 Kronos paths safely so spaces never break CLI invocation.

local function quote_windows_path(p)
  return '"' .. tostring(p):gsub('"', '') .. '"'
end

local function build_overlay_command(target_map, install_root)
  local map_id = (target_map and target_map ~= '') and target_map or 'zm_factory'
  local root = (install_root and install_root ~= '') and install_root or 'C:\\BO7 Kronos'
  local overlay_dir = quote_windows_path(root .. '\\overlays\\' .. map_id)
  return string.format('python scripts/bw_bo7_zone_builder.py --map %s --out %s --rule-001-readonly', map_id, overlay_dir)
end

return {
  repaired = true,
  rule_001_compliant = true,
  supports_universal_maps = true,
  quote_windows_path = quote_windows_path,
  build_overlay_command = build_overlay_command,
}
