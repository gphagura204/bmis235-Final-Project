# Final Project: Lift Log
**By:** Nihal (gphagura) · BMIS 235 · Final Project
**Live site:** https://bmis235-final-project.gphagura.workers.dev/ (backup: https://gphagura204.github.io/bmis235-Final-Project/)

A workout log built to replace logging lifts in the notes app. No account, nothing to pay, and old notes can be pasted in so the history comes along. The problem statement and the "Did it work?" section are on the home page, in my own words.

## Pages
- `index.html`: the problem, links to the tools, and "Did it work?"
- `presentation.html`: the two-minute presentation (a landing slide and a takeaways slide)
- `log.html`: **Log a Workout**. Pick Chest, Back, Legs or Upper day; exercises load from the last time with those numbers next to each set, and each set shows what went up or down.
- `calendar.html`: **Calendar** of gym days, each one color mixed from the muscle groups trained (chest + back = purple), labeled like "Chest + Legs". Click a day for the full breakdown.
- `progress.html`: **Progress**. A graph per exercise (heaviest weight, estimated 1-rep max, or total volume) with a table of every session. A muscle balance body diagram uses the same research-based ranges for everyone; your plan (which days you aim for each week, set on that page) drives the weekly goal and which muscles you're expected to train.
  It also has a **Muscle balance** body diagram: hard sets per muscle per week sorted into low (under 5), solid (5–9), high (10–20) and very high (over 20), the groups used in training research (sources listed on the page).
- `import.html`: **Import & Exercises**. Paste workouts from the notes app, check what it read, set muscle groups, merge names, and back up data.
  The reader handles how notes are really written: reps without the word "reps", half reps, "till failure" (counted as RIR -1 to 0), RIR before or after the numbers, typos like "gor 8", warmup labels and cardio lines. Dates already logged are skipped, and dates later than today count as last year unless a year is written ("Dec 24, 2025:").

## How it works
- `core.js`: storage, the notes reader, exercise names, muscle groups and day labels.
- `exercises.js`: a built-in list of about 970 exercise names and the muscles each trains (main = 1 set, helper = ½).
  Names are read forgivingly: gym shorthand (inc db bp, BSS, RDL), typos (tricpe pushdwn) and run-together words (wristcurls) are matched, and partial names get a best guess instead of a question.
- `app.js`: the logic for each page.
- Privacy: workouts are saved only in the browser of whoever uses the site (localStorage). Nothing is uploaded, and nobody can see anyone else's data. Each person names their own gyms (Log → Edit gyms), and a lift is only compared with workouts at the same gym, since the machines differ.
- Sample workouts: the first time someone opens the site, it shows about 16 weeks of made-up sample workouts (dated relative to today) so every page has something to show, with a note saying so. They are cleared for good as soon as that person logs, imports or restores their own workouts, or clicks "Clear samples". Anyone who already has workouts saved never sees them.

## What I decided vs what AI built
I chose the problem, the features (import from notes, day templates, last-time numbers, calendar colors, gym split) and supplied my real workout notes. Claude Code built the site and tested it with those notes.
