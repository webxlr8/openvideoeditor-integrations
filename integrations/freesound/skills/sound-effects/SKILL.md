---
name: Sound effects from Freesound
description: Find sound effects and ambiences on Freesound, import them under the picture, and credit them. Use when the person asks for a sound effect, a room tone, an ambience or a transition sound.
---

# Sound effects from Freesound

1. Search with `search_sounds`. Keep `licence` at `cc-by` (CC0 and CC BY) unless the person says the video is not
   commercial; then `any` also allows CC BY-NC. Use `max_seconds` to stay near the length the cut needs.
2. Offer two or three candidates (name, length, licence) when the choice matters.
3. `download_sound` returns a `path` in this integration's folder and an `attribution` line. Import the path with the
   editor's `add_media` tool on an audio track, trim it to the moment, and lower it under dialogue.
4. Keep every `attribution` line in a marker note and offer to add it to the credits. Say so plainly when a sound is
   CC BY-NC (no commercial use).

If the tool says there is no API key, ask the person to add their Freesound key in Settings → Integrations → Freesound.

Test line for the submission workflow check.
