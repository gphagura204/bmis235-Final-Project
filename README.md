# Lift Log

A workout log built to replace logging lifts in the notes app. Nothing to pay, and old notes can be pasted in so the history comes along. It works offline and can be installed on a phone like an app. An optional account keeps the same log on a phone and a computer, encrypted so only the password can open it.

## Pages
- `index.html`: sends the site's main address straight to Log a Workout.
- `log.html`: **Log a Workout**. Pick Chest, Back, Legs or Upper day; exercises load from the last time with those numbers next to each set, and each set shows what went up or down.
- `calendar.html`: **Calendar** of gym days, each one color mixed from the muscle groups trained (chest + back = purple), labeled like "Chest + Legs". Click a day for the full breakdown.
- `progress.html`: **Progress**. A graph per exercise (heaviest weight, estimated 1-rep max, or total volume) with a table of every session. A muscle balance body diagram uses the same research-based ranges for everyone; your plan (which days you aim for each week, set on that page) drives the weekly goal and which muscles you're expected to train.
  It also has a **Muscle balance** body diagram: hard sets per muscle per week sorted into low (under 5), solid (5–9), high (10–20) and very high (over 20), the groups used in training research (sources listed on the page).
- `import.html`: **Import & Exercises**. Paste workouts from the notes app, check what it read, set muscle groups, merge names, back up data, and sign in to sync.
  The reader handles how notes are really written: reps without the word "reps", half reps, "till failure" (counted as RIR -1 to 0), RIR before or after the numbers, typos like "gor 8", warmup labels and cardio lines. Dates already logged are skipped, and dates later than today count as last year unless a year is written ("Dec 24, 2025:").

## How it works
- `core.js`: storage, the notes reader, exercise names, muscle groups and day labels.
- `exercises.js`: a built-in list of about 970 exercise names and the muscles each trains (main = 1 set, helper = ½).
  Names are read forgivingly: gym shorthand (inc db bp, BSS, RDL), typos (tricpe pushdwn) and run-together words (wristcurls) are matched, and partial names get a best guess instead of a question.
- `app.js`: the logic for each page.
- `sync.js` and `worker.js`: the optional account. Signed in, the browser encrypts the log with a key made from the password (AES-GCM, PBKDF2) and sends only that; `worker.js` stores it on Cloudflare and can't read it. Devices merge by workout: the newer edit wins and deletions carry over.
- Privacy: workouts are saved in the browser of whoever uses the site (localStorage). Without an account nothing is uploaded; with one, only the encrypted copy is. Nobody can see anyone else's data. Each person names their own gyms (Log → Edit gyms), and a lift is only compared with workouts at the same gym, since the machines differ.
- Shortcuts: once installed on Android, long-press the app icon to start a Chest, Back, Leg or Upper day, or open Progress.

## Keeping it running
Lift Log is plain HTML, CSS and JavaScript with nothing to build or install: no frameworks, no outside services, fonts included. Any static web host can serve this folder as it is. The only part that needs Cloudflare is the optional account; on any other host the Account section hides itself and everything else works.

- **Hosting:** Cloudflare Workers serves the repo (`wrangler.jsonc`) and redeploys on every push to `main`. A copy runs on GitHub Pages. To move hosts, upload the folder anywhere.
- **Changing it:** edit the files and push to `main`. Then raise the number in `CACHE` at the top of `sw.js` (`liftlog-v35` → `v36`) so installed phones pick up the new files. They show the new version the second time the app opens.
- **Your data:** workouts live in each browser's storage for this site's address, so a new phone, a new browser or a new address starts empty. Move them by signing in to an account on both, or with Import → Download backup, then Restore from backup. Download as notes gives a plain text copy that any program can read.
- **Accounts:** each one is a small database on Cloudflare (a Durable Object, made automatically when the site deploys, within the free plan). It holds a hash of the username, checks for the password and the recovery code, the account's key locked with each, and the encrypted log: nothing it can read. A forgotten password is reset with the recovery code (shown once when the account is made), or from any device that's still signed in. If the account service ever stopped, every device would still have its own full copy.
- **Storage:** about 500 characters per workout, so four workouts a week for 40 years uses about 85% of the 5 million characters a browser allows. The Backup section warns at 50%.
- **Formats:** the browser copy uses a compact format (`compactData` in `core.js`). Backups use the readable one (`packData`). Both load, and so do backups from older versions.

## How it was built
I chose the features (import from notes, day templates, last-time numbers, calendar colors, gym split) and tested them on my own workout notes. Claude Code wrote the code.
