# 汴河異遊 · On99 立體長卷

A dependency-free 2.5D HTML concept that reimagines a Northern Song riverside handscroll with the supplied on99 mascot and a few quietly animated cattle and townsfolk.

## Run locally

```bash
python3 -m http.server 4173
```

Then open <http://localhost:4173>.

The immersive bridge-and-market prototype is available at <http://localhost:4173/immersive.html>.

## Interaction

- Drag, scroll, or press the left/right arrow keys to move through the panorama.
- Move the pointer gently to see the depth layers.
- Use `+` / `−` to zoom.
- Use the motion control to pause character, cattle, and water animation.
- Select the round hotspots for short implementation notes.
- Choose `進入畫境` for the walkable WebGL scene. Use WASD/arrow keys to move, drag to look, or start the guided tour.

## Assets

- `assets/qingming-on99-panorama-cattle-cleared.png`: runtime historical panorama with the baked cattle removed so the animated cattle layer does not double-render.
- `assets/qingming-on99-panorama.png`: original generated panorama retained as the source version.
- `assets/on99-role-sprites.png`: generated 3×2 role/cattle sprite sheet. Its checkerboard background is removed at runtime with an edge-connected flood-fill, preserving white areas enclosed by each character silhouette.
- `assets/on99-mascot-turnaround.png`: generated front/side/back/three-quarter reconstruction reference used to guide the higher-detail procedural WebGL doll.

The immersive mascot is assembled from faceted Three.js geometry and now includes the shaped visor and `e` eyes, marked inset ears, muzzle, nose and mouth, hoodie and hood, medallion, chest mark, shorts, gloves, layered shoes, cape, role props, and lightweight idle animation.

The closest foreground character now uses `assets/models/on99-hero.glb`, authored in Blender from `blender/on99-hero.blend`. The procedural model remains as the automatic distant/failure LOD. Rebuild both assets with:

```bash
blender --background --factory-startup --python blender/build_hero.py
```

## Image generation brief

The panorama was generated as a respectful Northern Song riverside market concept, using the supplied image as a strict mascot identity reference. The role sheet keeps the white low-poly head, tall ears, purple visor, green eye marks, and paper-craft material while changing only occupations, props, and cattle pose. Both assets were generated with the built-in image-generation workflow.
