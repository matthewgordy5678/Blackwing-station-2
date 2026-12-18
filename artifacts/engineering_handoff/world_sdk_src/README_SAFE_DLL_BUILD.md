# BlackwingOriginalWorldSDK.dll (Safe C++20 Native Shared Library)

## Security & Compliance Boundary
This DLL is strictly compliant with **Rule 001** and all engine security protections:
- **NEVER** bypasses BO7 anti-cheat, FastFile signature checks, or executable integrity checks.
- **NEVER** patches protected game binaries or injects unauthorized code into BO7.
- **NEVER** circumvents encrypted Call of Duty: Ghosts asset containers.
- **NEVER** bypasses Windows UAC, authentication, or security clearances.

## Included Native C++20 Capabilities
1. **Original World Compiler & Validator (Blocker #2)**: Geometry, world AABBs, streaming cell partitions, 4-tile collision serialization (`f3=1`), and NavMesh connectivity checks.
2. **Transparent Material Matrix Validator (Blocker #4)**: Enforces `depthWrite=0` on glass/water/decals and valid `alphaCutoff` on foliage.
3. **Iceman Compiler Storage Safeguard (Blocker #5)**: Read-only preview by default + disk-space threshold audit.
4. **Custom Model, Enemy AI & Independent Save-Identity Registry**: Isolated `bw_*` identifiers and sandboxed save paths (`saves/bw_isolated/<mapId>/`).
5. **Documented Host SDK Adapter**: Fail-closed until bound to an official documented host interface (Godot GDExtension or a future documented Kronos SDK).

## Build Windows x64 DLL
```powershell
cmake -B build -A x64
cmake --build build --config Release
.\build\Release\blackwing_world_sdk_tests.exe
```
