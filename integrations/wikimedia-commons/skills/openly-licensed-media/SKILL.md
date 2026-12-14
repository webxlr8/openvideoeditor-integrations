---
name: Openly licensed media from Wikimedia Commons
description: Find images, video or sound on Wikimedia Commons, import them, and keep their attribution. Use when the person needs free stock media, a map, a historical photo, or a sound and is fine with openly licensed material.
---

# Openly licensed media from Wikimedia Commons

1. Search with `search_media` (`kind`: image, video or audio). Prefer results whose licence is CC0, public domain, CC BY
   or CC BY-SA; tell the person when a result is CC BY-SA (adaptations must keep the same licence).
2. Show the person the few best candidates (title, licence, author) and let them choose when the choice matters.
3. `download_media` returns a `path` in this integration's folder and an `attribution` line. Import the path with the
   editor's `add_media` tool (one revision the person can undo).
4. Keep every `attribution` line: add a marker at the clip with it in the note, and offer to add it to the credits.

Do not download files the person did not ask for, and do not send the project's text or frames in a search.
