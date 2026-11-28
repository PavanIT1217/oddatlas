# App icon

`resources/icon-source.svg` is the app icon: a lit orthographic render of the Earth (centred on north Africa)
with a beacon on the Richat Structure ("Eye of the Sahara"), on a dark sky.

The Earth is rendered from NASA's *Whole world – land and oceans* image (public domain), via
`globe.html` in Chrome:

1. Download the texture (3840 px wide is enough) from Wikimedia Commons:
   `File:Whole_world_-_land_and_oceans_12000.jpg` → save as `resources/icon-render/world.jpg` (not committed).
2. Open `globe.html` in Chrome with `--allow-file-access-from-files` and call
   `render({ lat0: 22, lon0: 6, R: 700, cx: 1024, cy: 1060, light: [-0.55, 0.55, 0.62] })`; it returns a 2048 px PNG.
3. Downscale it to 1400 px JPEG and embed it in the `<image>` of `icon-source.svg` (clipped to the sphere).
4. `npm run icons` regenerates every web, iOS and Android icon from the SVG.
