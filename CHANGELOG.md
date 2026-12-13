# Changelog

All notable changes to this project are documented here.
The project follows [Semantic Versioning](https://semver.org/). The current version is also in `web/js/version.js`.

## [0.3.0] - 2026-12-13

### Added
- Guide "Where to find these files?" with default paths for the official launcher, Prism Launcher / MultiMC (including AutoModpack and the NeoForge jar with `c:` tags), CurseForge and Modrinth App on Windows, macOS and Linux, with copy buttons. The schematic tab has its own short version.
- Import a whole folder (e.g. `mods`): a "Choose a folder" button, and dropped folders are read too. Non-archive files are skipped, and the progress shows "file N of M".

### Changed
- Leftovers are now whole items that really remain after crafting. Outputs that depend on chance (crushing extras, failed sequenced assembly, experience nuggets) are listed separately as possible by-products with the usual and maximum amount, and are no longer used to cover other steps.
- Importing the same file again replaces the earlier copy instead of adding a duplicate.
- Own styles for number fields (with - / + buttons, no native spinners, mouse wheel no longer changes values), checkboxes and search.
- "64" is shown as "1 st" instead of "1 st + 0".

## [0.2.0] - 2026-12-13

### Fixed
- Blank page with `The requested module ... doesn't provide an export named` after deploying: JS and CSS were cached for an hour, so a browser or proxy could mix modules from different copies. They are now always revalidated (`Cache-Control: no-cache` with ETag), and security headers are applied to every response.
- If the app still cannot start, the page now explains how to recover (hard reload, turning off "Cache Assets" in Nginx Proxy Manager) instead of staying empty.

### Added
- Item icons rendered from imported jars: the importer reads item and block models (including 1.21.4+ item definitions) and draws inventory-style icons: flat sprites for items, isometric cubes for blocks, biome tint for grass and leaves. Works for Minecraft and mods; no Mojang textures are shipped with the site.
- Own SVG icon set for the interface.

### Changed
- Redesigned interface: no emoji, consistent control heights, aligned form grids and tables, metric footers on machine cards, segmented tabs and language switch, cleaner production steps (tags with a single option are folded into their item, inputs show the chosen item's icon), heat requirements as badges.
- Oak is preferred when a tag allows any wood type.

## [0.1.0] - 2026-12-13

First release.

### Added
- Static web app (no build step) with a hash router, a dark Create-inspired theme, and English / Ukrainian translations with automatic language detection.
- **Stress calculator** for Create:
  - sources: steam engines with boiler level, windmills by sail count, water wheels, large water wheels, hand cranks, creative motor, plain SU value;
  - 18 consumer types with Create's default stress impacts, plus custom machines; every value is editable;
  - capacity, usage, free SU, overstress status;
  - maximum RPM: shared speed, proportional scaling with the 256 RPM cap, single-machine change, and the nearest speed reachable with cogwheel ratios;
  - how many more machines fit; share link and JSON export; setup saved in the browser.
- **Material calculator**:
  - import of Minecraft / mod `.jar` and datapack `.zip` files in the browser (ZIP and ZIP64 reader, recipes, item tags, en_us / uk_ua names, item and block icons), stored in IndexedDB;
  - recipe parser for vanilla 1.20 and 1.21+ formats and Create processing recipes, including sequenced assembly, fluids, chances, heat requirements and kept deployer items;
  - schematic import: Litematica `.litematic`, structure / Create `.nbt`, Sponge `.schem` v2/v3, with block-to-item conversion rules;
  - solver with configurable production paths per item, default path selection that avoids loops, guessed members for loader tags (`c:` / `forge:`), base resources with stacks and shulker boxes, build steps, leftovers;
  - built-in demo recipe pack.
- Docker image (unprivileged nginx, read-only container, health check) and Docker Compose setup:
  - standalone service for an existing reverse proxy;
  - optional bundled nginx reverse proxy (`--profile proxy`) with HTTP or HTTPS templates;
  - override file for joining an Nginx Proxy Manager network.
- In-browser unit tests for NBT, ZIP, schematics, recipe parsing, the solver and stress math.
- README, Mine Calculators License (non-commercial, attribution required, contributions welcome).
