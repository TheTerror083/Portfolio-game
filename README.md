# PORTFOLIO GAME V1

**A 3D racing game in the browser — where the road is only the beginning.**

Race a rival on a moonlit loop over dark water. Drive off the road and your car becomes a speedboat. Sail to the edge of the world, break through the wall, and fly out into space as a jet.

> *Life can feel like a race. But with a bit of creativity.... You can break bounds.*

![The start line](media/start.jpg)

## Play

- **Online:** enable GitHub Pages for this repository (see below) and open the link.
- **Offline:** download [`docs/index.html`](docs/index.html) and open it in any modern browser. It is one self-contained file with no network requests.

## Features

- **Racing against an AI rival** on a long loop with lap times, best laps and a start/finish gantry with start lights.
- **Two alternate routes:**
  - a middle route through an underground cave with a domed cavern;
  - a waterfront route past a café on the water.
- **Car → boat → jet.**
  - Fall into the water and the car turns into a speedboat.
  - Touch the road again and it becomes a car.
  - Reach the edge of the map and you break the boundary and become a fighter jet flying into a starry nebula.
- **Car football.** In the stadium, drive onto the glowing pad and press `E`. First to 3 goals within 5 minutes wins, and the score shows on a floating LED scoreboard.
- **Physics everywhere.** Knock over the giant 3D letters, barrels, café tables, chairs and parasols, and watch them splash into the sea.
- **A living world.** A small harbor with cruising steamboats, three towers, bridges, islands and light trails.
- **Map and fast travel.** Press `M` to open the map, then click a ◆ to jump there.
- **Mobile support** with touch controls.

![Sailing](media/boat.jpg)

## Controls

| Key | Action |
| --- | --- |
| `W A S D` / arrow keys | Drive and steer. Any drive key starts the race. |
| `Shift` | Boost |
| `Space` | Drift |
| `R` | Respawn on the track. In space, it returns you to the track. |
| `C` | Switch camera (diorama / chase) |
| `M` | Map and fast travel (`Esc` closes it) |
| `E` | Start the football match while standing on the glowing pad |
| `H` | Horn |
| `K` | Mute |

**Touch:**
- Put one finger down and drag to drive and steer.
- Hold a second finger to boost.
- Double-tap to respawn.

## Build from source

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
npm install
npm run build      # writes docs/index.html
```

The build bundles the game, three.js and the embedded font into a single file, `docs/index.html`.

## Publish with GitHub Pages

1. Push this repository to GitHub.
2. Go to **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**.
4. Select branch `main` and folder **`/docs`**, then save.
5. After a minute the game is live at `https://<your-user>.github.io/<repo-name>/`.

## Project structure

```
src/
  game.js         the whole game: world, vehicles, physics, AI, sound, map, football
  shell.html      page template: UI overlays, styles and font loader
  font3d.json     outlines of the 3D letters (generated from the PG Display typeface)
fonts/            the PG Display / PG Text typeface as web fonts (generated)
tools/font/       generator for the PG Display / PG Text typeface (Python)
docs/             the built game, served by GitHub Pages
media/            screenshots
build.mjs         build script
```

## Everything is made from code

Every model, texture, sound and effect in PORTFOLIO GAME V1 is generated procedurally in code. There are no image, model or audio files.

- **Sounds** are synthesized live with the Web Audio API.
- **Textures** are drawn on canvases.
- **The typeface** (*PG Display* and *PG Text*) is an original design. `tools/font/pgfont.py` draws every glyph from stroke skeletons and exports the web fonts and the 3D letter outlines.

To regenerate the font, install the Python requirements and run:

```bash
pip install -r tools/font/requirements.txt
npm run fonts
```

![The PG Display / PG Text typeface](media/font-specimen.png)

## Credits

The 3D rendering uses [three.js](https://threejs.org) (MIT License). It is bundled into the built file; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
