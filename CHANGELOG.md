# Changelog

All notable changes to this project are documented here.
The project follows [Semantic Versioning](https://semver.org/). The current version is also in `web/js/version.js`.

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
