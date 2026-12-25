Version 52: the end credits work, and so does every other OBS page.

- FIXED: the end credits now roll when you switch to your Credits scene. OBS only lets all your browser sources together keep 6 connections open to the app. With 7 or more BBR pages in OBS, the last ones got stuck: credits didn't roll, music didn't start, some pages stayed blank. Every page now uses a different kind of connection without that limit.
- FIXED: at the end of a real stream, the credits no longer wait 13 seconds for the "Viewer of the Stream" reveal when your overlay isn't in the Credits scene.
- The app now finds OBS within 5 seconds of it opening (it was up to 30).
