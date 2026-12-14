---
name: Colour cards
description: Make a solid-colour card (a background, a title card's backing, a pause between scenes) with the Example Colour Card integration and put it on the timeline. Use when the person asks for a plain colour background or a coloured card.
---

# Colour cards

1. Pick the colour with the person, or from the project's look (`inspect_color` on a frame), as `#rrggbb`.
2. Call `make_color_card` with that colour and the timeline's size (1920×1080 for 16:9; 1080×1920 for 9:16). It returns
   a `path` in this integration's own folder.
3. Import that path with the editor's `add_media` tool. In the chat, `add_media` accepts files from an integration's
   folder only; the import is one revision the person can undo.
4. Place it where the person wants it (usually the Overlay or Main track) and check the frame with `look`.

Never ask for another folder or try to write the project yourself: results reach the timeline only through `add_media`.
