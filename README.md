# Final Project: Lift Log
**By:** Nihal (gphagura) · BMIS 235 · Final Project
**Live site:** https://bmis235-final-project.gphagura.workers.dev/ (backup: https://gphagura204.github.io/bmis235-Final-Project/)

A workout log built to replace logging lifts in the notes app. No account, nothing to pay, and old notes can be pasted in so the history comes along. The problem statement and the "Did it work?" section are on the home page, in my own words.

## Pages
- `index.html`: the problem, links to the tools, and "Did it work?"
- `log.html`: **Log a Workout**. Pick Chest, Back, Legs or Upper day; exercises load from the last time with those numbers next to each set, and each set shows what went up or down.
- `calendar.html`: **Calendar** of gym days, colored by muscle group (split or blended), labeled like "Chest + Legs".
- `import.html`: **Import & Exercises**. Paste workouts from the notes app, check what it read, set muscle groups, merge names, and back up data.

## How it works
- `core.js`: storage, the notes reader, exercise names, muscle groups and day labels.
- `app.js`: the logic for each page.
- `seed.js`: my real workouts from the notes app (Aug–Dec 2026), loaded only through my own link (`?load=nihal`); everyone else starts empty.
- Data is saved in the browser (localStorage). Workouts at the College gym are only compared with other College workouts, since the machines differ.

## What I decided vs what AI built
I chose the problem, the features (import from notes, day templates, last-time numbers, calendar colors, gym split) and supplied my real workout notes. Claude Code built the site and tested it with those notes.
