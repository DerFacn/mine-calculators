# Mine Calculators

Self-hosted calculators for Minecraft and the **Create** mod, in English and Ukrainian.

- **Stress calculator**: how much stress (SU) your kinetic network has, uses and can still take, and the highest safe RPM for every machine.
- **Material calculator**: every base resource you need to make any items, using recipes from your own Minecraft and mod `.jar` files, or for a whole schematic.

Everything runs in the browser. Mods, schematics and setups are read and stored locally (IndexedDB / localStorage) and are never uploaded, so the server only serves static files.

> **About this project.** Mine Calculators was written entirely by **Claude** (an AI model by Anthropic), following the instructions and ideas of [DerFacn](https://github.com/DerFacn). The design decisions, feature list and direction come from DerFacn; the code, texts and translations were produced by Claude.

---

## Features

### Stress (SU) calculator

- Sources: steam engines on a boiler (engine count + boiler level, up to 18), windmills (by sail count), water wheels, large water wheels, hand cranks, creative motor, or simply "I have N SU".
- Consumers: presses, mixers, millstones, crushing wheels, saws, drills, deployers, fans, crafters, arms, pumps, bearings, pistons, pulleys, turntables, ejectors, cuckoo clocks, plus custom machines with your own SU/RPM value.
- Every machine has its own count and RPM.
- Shows capacity, usage, free SU, load %, and whether the network is overstressed.
- Maximum speeds:
  - everything at one shared RPM,
  - everything scaled together keeping the current speed ratios (machines that hit 256 RPM stay there),
  - only one machine changed while the others stay put,
  - the nearest speed you can actually reach with plain cogwheel ratios from your generator speed.
- How many more of each machine fit at its current RPM.
- All stress values are editable (servers can change Create's config). Share a setup as a link or export it as JSON.

### Material calculator

- Import recipe sources one by one or as a whole folder (e.g. your `mods` folder): the Minecraft client jar, mod jars (Create and most mods with JSON recipes), datapack zips. Supports 1.20 (`recipes/`) and 1.21+ (`recipe/`) layouts, item and tag formats, Create processing recipes (mixing, compacting, pressing, crushing, milling, cutting, deploying, item application, filling, splashing, haunting, mechanical crafting, **sequenced assembly** with loops and chances), fluids (mB) and heat requirements.
- Item names (en_us / uk_ua) are taken from the jars, and inventory-style icons are rendered from the jars' item and block models (blocks as small 3D cubes). The site itself ships no Mojang textures: import the Minecraft client jar to get icons for vanilla items.
- Import schematics: **Litematica** `.litematic`, **Create / vanilla structure** `.nbt`, **WorldEdit / Sponge** `.schem` (v2/v3). Blocks are converted into the items that place them (double slabs count twice, doors and beds once, wall torches become torches, Create encased shafts need a shaft and a casing, and so on).
- Configurable production paths: for every item choose "base resource (gather it)" or any recipe that makes it. For example andesite can be mined, crafted from diorite + cobblestone, or compacted from flint + gravel + lava in Create. Choices are remembered.
- Sensible defaults: ores, raw metals, logs, stone types and other natural resources are treated as gathered; loops like ingot ↔ block ↔ nugget are detected and avoided.
- Shows base resources (with stacks and shulker boxes), production steps in build order with the number of runs, whole leftover items (e.g. 6 extra shafts, since a craft makes 8), and chance-based by-products separately with their usual and maximum amounts.
- A small built-in demo pack works without importing anything.

### Where to find the files

The site has a built-in guide with copyable paths (Windows / macOS / Linux) for the official launcher, Prism Launcher / MultiMC, CurseForge and Modrinth App. On Windows, for example:

| What | Prism Launcher | Official launcher |
| --- | --- | --- |
| Minecraft jar (recipes, vanilla icons) | `%APPDATA%\PrismLauncher\libraries\com\mojang\minecraft\<version>\minecraft-<version>-client.jar` | `%APPDATA%\.minecraft\versions\<version>\<version>.jar` |
| Mods | `%APPDATA%\PrismLauncher\instances\<instance>\minecraft\mods` | `%APPDATA%\.minecraft\mods` |
| Mods installed by AutoModpack | `%APPDATA%\PrismLauncher\instances\<instance>\minecraft\automodpack\modpacks\<server>\mods` | |
| NeoForge (common `c:` tags) | `%APPDATA%\PrismLauncher\libraries\net\neoforged\neoforge\<version>\neoforge-<version>-universal.jar` | |
| Schematics | `%APPDATA%\PrismLauncher\instances\<instance>\minecraft\schematics` | `%APPDATA%\.minecraft\schematics` |

The Minecraft jar contains only English names, so vanilla items show in English in the Ukrainian UI; most mods ship their own Ukrainian names.

---

## Running it

You need Docker with the Compose plugin.

```bash
git clone https://github.com/DerFacn/mine-calculators.git
cd mine-calculators
cp .env.example .env      # optional, defaults are fine
```

### Option A: as a plain service (for your own reverse proxy, e.g. Nginx Proxy Manager)

```bash
docker compose up -d --build
```

The app listens on port `8080` (change `APP_PORT` / `APP_BIND` in `.env`). Point your reverse proxy at `http://<host>:8080`.

If Nginx Proxy Manager runs in Docker on the same host, you can skip publishing a port and join its network instead:

```bash
# NPM_NETWORK in .env = the network NPM's container uses (default: npm_default)
docker compose -f docker-compose.yml -f docker-compose.npm.yml up -d --build
```

Then add a Proxy Host in NPM that forwards to `mine-calculators` port `8080`.

### Option B: with the bundled nginx reverse proxy

```bash
docker compose --profile proxy up -d --build
```

This also starts an nginx container on ports 80/443 that proxies to the app.

- `PROXY_MODE=http` (default): plain HTTP on `HTTP_PORT`.
- `PROXY_MODE=https`: TLS. Put `fullchain.pem` and `privkey.pem` into `deploy/proxy/certs/` and set `SERVER_NAME` to your domain.

### Without Docker

It is a static site: serve the `web/` folder with any web server, for example:

```bash
python -m http.server 8080 --directory web
```

### Caching and reverse proxies

The app is made of JavaScript modules. Its nginx sends `Cache-Control: no-cache` for HTML, JS and CSS so browsers always revalidate them (cheap 304 responses). Do not enable **Cache Assets** for this host in Nginx Proxy Manager or any other proxy cache: a cache that mixes files from two versions breaks the page with errors like `doesn't provide an export named`. If that happens, turn the cache off and reload with Ctrl+F5.

### Updating

```bash
git pull
docker compose up -d --build        # add --profile proxy if you use it
```

---

## Project layout

```
web/                      static site (no build step, no dependencies)
  index.html
  css/style.css
  js/app.js               router, layout
  js/i18n.js, locales/    English and Ukrainian texts
  js/stress/              stress calculator: data (Create defaults), math, UI
  js/materials/           binary.js (zip, gzip, NBT), recipes.js (recipe parser),
                          packs.js (jar import, IndexedDB), schematic.js, blockmap.js,
                          solver.js (registry + material solver), view.js (UI)
  tests/                  in-browser unit tests (open /tests/ on a local server)
deploy/app/nginx.conf     nginx config inside the app image
deploy/proxy/             bundled reverse proxy templates (http / https)
Dockerfile, docker-compose.yml, docker-compose.npm.yml
```

Run the tests: `python -m http.server 8080 --directory web` and open <http://localhost:8080/tests/>.

## Notes and limits

- Stress values are Create's default config values (0.5.1 / 6.x). If your server changed them, edit the numbers in the UI.
- The built-in demo recipes are hand-written examples and may differ from your version. Import real jars for exact data.
- Recipes that need mods you have not imported (compat recipes) are deprioritized, not removed.
- Tags defined only by the mod loader (`c:` / `forge:` tags such as `c:ingots/iron`) are guessed from item names when the loader jar is not imported. You can also import the NeoForge/Forge jar itself.
- Old MCEdit `.schematic` files with numeric block ids are not supported. Chest contents in schematics are not counted.

## Contributing

Contributions are welcome: bug reports, recipe format fixes, new calculators, translations. Open an issue or a pull request. By contributing you agree that your contribution is licensed under the project license.

Adding a language: copy `web/js/locales/en.js`, translate the values, and register it in `web/js/i18n.js`.

## License

[Mine Calculators License](LICENSE): free to use, modify, host and share for **non-commercial** purposes, as long as you **credit this project with a link to the source** and keep the license. Contributions are welcome.

Minecraft is a trademark of Mojang Studios / Microsoft. Create is made by the Create team. This project is not affiliated with or endorsed by them.
