# "Nafis" piece set: 3D source

The default piece set ("Nafis") is rendered from the original 3D models in `render.js`:
- lathe-turned Staunton profiles for the king, queen, bishop, rook and pawn;
- a sculpted head for the knight;
- polished-ebony and ivory materials, with thin gold rings on the king's and queen's collars.

The app ships only the rendered images, `src/assets/pieces/staunton/*.webp` (256 px, about 97 KB in total). It does not ship three.js or this folder.

## Regenerating the images

1. In this folder, run `npm init -y && npm install three@0.187.0`. three.js is MIT-licensed and is used only to render.
2. Serve the folder: `python3 -m http.server 5199 --bind 127.0.0.1`.
3. Open these pages:
   - `http://127.0.0.1:5199/index.html` shows the preview of all 12 pieces on a neutral background.
   - `http://127.0.0.1:5199/index.html?big=wN,bB` shows close-ups.
   - `http://127.0.0.1:5199/index.html?export=1` shows the board images. `window.__exports` holds `{ wK: "data:image/webp;base64,…", … }`. Decode each entry into `src/assets/pieces/staunton/<key>.webp`.

Export mode renders at 768 px and downsamples to 256 px. It also:
- enlarges the pawn by 15% and the rook by 8%, so they stay legible in small squares;
- bakes a soft shadow into each image, so ivory pieces stay visible on light squares.

The same settings produce byte-identical images.
