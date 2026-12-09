/* Lift Log exercise database.
   Each line: "Name|other names people use" -> muscles it trains.
   1 = a main muscle for the lift, 0.5 = a muscle that helps (counted as half a set).
   Based on training and EMG studies: e.g. squats grow quads, glutes and adductors
   but not hamstrings (Kubo et al. 2019); bench press grows chest, triceps and
   front delts; rows and pulldowns work lats with biceps, and rows also rear delts
   (Lehman et al. 2004). Exercises not listed here are matched by keywords in core.js.
   Muscles: chest, shoulders, back, biceps, triceps, forearms, quads, hamstrings,
   glutes, calves, abs. A "g:" entry sets the calendar group when a lift trains
   nothing on the diagram (e.g. adductors). */
const EXERCISE_DB_TEXT = `
# ---------- chest ----------
Bench Press|Barbell Bench Press|Flat Bench|Flat Bench Press|Bench|Smith Bench Press|Smith Machine Bench Press = chest 1, triceps .5, shoulders .5
Dumbbell Bench Press|Dumbbell Press|Flat Dumbbell Press|Dumbbell Chest Press = chest 1, triceps .5, shoulders .5
Incline Bench Press|Incline Dumbbell Bench Press|Incline Barbell Bench Press|Incline Smith Bench Press|Incline Bench|Incline Press|Incline Smith Press|Incline Dumbbell Press|Incline Dumbbell Bench|Incline Chest Press|Incline Machine Press|Low Incline Press = chest 1, triceps .5, shoulders .5
Decline Bench Press|Decline Dumbbell Bench Press|Decline Barbell Bench Press|Decline Bench|Decline Press|Decline Dumbbell Press = chest 1, triceps .5
Chest Press|Seated Chest Press|Machine Chest Press|Hammer Strength Chest Press|Plate Loaded Chest Press|Converging Chest Press = chest 1, triceps .5, shoulders .5
Floor Press|Dumbbell Floor Press = chest 1, triceps .5
Push Up|Pushup|Press Up|Weighted Push Up|Deficit Push Up|Incline Push Up|Decline Push Up = chest 1, triceps .5, shoulders .5
Dip|Chest Dip|Weighted Dip|Parallel Bar Dip|Assisted Dip = chest 1, triceps .5, shoulders .5
Pec Fly|Pec Deck|Pec Dec|Chest Fly|Fly|Machine Fly|Dumbbell Fly|Cable Fly|Cable Crossover|Crossover|Standing Cable Fly|Seated Cable Fly|Flat Dumbbell Fly = chest 1
Incline Fly|Incline Cable Fly|Incline Dumbbell Fly|Low to High Cable Fly|Low to High Fly|High to Low Cable Fly|High to Low Fly = chest 1
Svend Press|Plate Press = chest 1
Dumbbell Pullover|Pullover = back 1, chest .5
# ---------- shoulders ----------
Overhead Press|OHP|Military Press|Shoulder Press|Seated Shoulder Press|Dumbbell Shoulder Press|Machine Shoulder Press|Smith Shoulder Press|Standing Overhead Press|Seated Dumbbell Press|Push Press|Behind the Neck Press = shoulders 1, triceps .5
Arnold Press = shoulders 1, triceps .5
Landmine Press|Single Arm Landmine Press = shoulders 1, chest .5, triceps .5
Lateral Raise|Lat Raise|Side Raise|Side Lateral Raise|Dumbbell Lateral Raise|Cable Lateral Raise|Machine Lateral Raise|Lateral Raise Machine|Lean Away Lateral Raise|Y Raise|Cable Y Raise|Lu Raise = shoulders 1
Front Raise|Plate Front Raise|Dumbbell Front Raise|Cable Front Raise = shoulders 1
Rear Delt Fly|Reverse Fly|Reverse Pec Deck|Rear Delt Raise|Bent Over Reverse Fly|Rear Delt Machine|Reverse Cable Fly|Cable Rear Delt Fly|Rear Delt Row = shoulders 1, back .5
Face Pull|Rope Face Pull = shoulders 1, back .5
Upright Row|Cable Upright Row = shoulders 1, back .5
# ---------- back ----------
Lat Pulldown|Pulldown|Wide Grip Pulldown|Wide Grip Lat Pulldown|Close Grip Pulldown|Close Grip Lat Pulldown|Neutral Grip Pulldown|Reverse Grip Pulldown|Underhand Pulldown|Single Arm Pulldown|Single Arm Lat Pulldown|Kneeling Pulldown|Machine Pulldown = back 1, biceps .5
Pull Up|Pullup|Weighted Pull Up|Assisted Pull Up|Wide Grip Pull Up|Neutral Grip Pull Up = back 1, biceps .5
Chin Up|Chinup|Weighted Chin Up|Assisted Chin Up = back 1, biceps .5
Seated Cable Row|Cable Row|Seated Row|Close Grip Row|Wide Grip Row|Machine Row|Low Row|Seated Machine Row|Neutral Grip Row|High Row|Single Arm Cable Row = back 1, biceps .5, shoulders .5
Barbell Row|Bent Over Row|Bent Over Barbell Row|Pendlay Row|Yates Row|Underhand Row = back 1, biceps .5, shoulders .5
Dumbbell Row|One Arm Row|Single Arm Row|Single Arm Dumbbell Row|Kroc Row|Bench Supported Row = back 1, biceps .5, shoulders .5
T Bar Row|Tbar Row|Chest Supported Row|Chest Supported T Bar Row|Seal Row|Meadows Row|Inverted Row|Hammer Strength Row|Iso Row|Iso Lateral Row|Pendulum Row = back 1, biceps .5, shoulders .5
Straight Arm Pulldown|Straight Arm Pushdown|Lat Pushdown|Standing Lat Pushdown|Standing Lat Pulldown|Straight Arm Lat Pulldown|Lat Prayer|Rope Pullover = back 1
Shrug|Barbell Shrug|Dumbbell Shrug|Trap Bar Shrug|Smith Shrug|Machine Shrug = back 1
Deadlift|Conventional Deadlift|Sumo Deadlift|Trap Bar Deadlift|Hex Bar Deadlift|Barbell Deadlift = glutes 1, hamstrings .5, quads .5, back .5
Rack Pull|Block Pull = back 1, glutes .5, hamstrings .5
Back Extension|Hyperextension|45 Degree Back Extension|Reverse Hyper|Roman Chair Back Extension = glutes 1, hamstrings .5
Good Morning|Seated Good Morning = hamstrings 1, glutes .5
Muscle Up = back 1, biceps .5, triceps .5, chest .5
# ---------- arms ----------
Bicep Curl|Curl|Barbell Curl|Dumbbell Curl|Cable Curl|EZ Bar Curl|Machine Curl|Standing Curl|Alternating Curl|Bicep Curl Machine|Barbell Bicep Curl|Dumbbell Bicep Curl|Cable Bicep Curl = biceps 1
Preacher Curl|Machine Preacher Curl|Dumbbell Preacher Curl|EZ Bar Preacher Curl|Spider Curl|Concentration Curl|Incline Curl|Incline Dumbbell Curl|Bayesian Curl|Drag Curl|High Cable Curl|Lying Cable Curl = biceps 1
Hammer Curl|Cross Body Curl|Cross Body Hammer Curl|Rope Hammer Curl|Cable Hammer Curl = biceps 1, forearms .5
Reverse Curl|Reverse Grip Curl|EZ Bar Reverse Curl|Zottman Curl = forearms 1, biceps .5
Wrist Curl|Barbell Wrist Curl|Cable Wrist Curl|Dumbbell Wrist Curl|Seated Wrist Curl|Behind the Back Wrist Curl = forearms 1
Reverse Wrist Curl|Wrist Extension|Reverse Barbell Wrist Curl|Reverse Dumbbell Wrist Curl = forearms 1
Farmer Carry|Farmers Walk|Farmer Walk|Dead Hang|Plate Pinch|Wrist Roller|Gripper = forearms 1
Tricep Pushdown|Pushdown|Rope Pushdown|Cable Pushdown|Single Arm Pushdown|Single Arm Tricep Pushdown|V Bar Pushdown|Straight Bar Pushdown|Reverse Grip Pushdown|Tricep Rope Pushdown = triceps 1
Overhead Tricep Extension|Overhead Extension|Cable Overhead Extension|Overhead Cable Extension|Dumbbell Overhead Extension|French Press|Katana Extension|Tricep Extension|Cable Tricep Extension|Machine Tricep Extension = triceps 1
Skull Crusher|Skullcrusher|Lying Tricep Extension|EZ Bar Skull Crusher|Dumbbell Skull Crusher|JM Press|Tate Press = triceps 1
Tricep Kickback|Kickback|Dumbbell Kickback|Cable Tricep Kickback = triceps 1
Tricep Dip|Bench Dip|Seated Dip|Tricep Dip Machine = triceps 1, chest .5, shoulders .5
Close Grip Bench Press|Close Grip Bench|Close Grip Press|Diamond Push Up|Close Grip Push Up = triceps 1, chest .5, shoulders .5
# ---------- legs ----------
Squat|Back Squat|Barbell Squat|High Bar Squat|Low Bar Squat|Front Squat|Smith Squat|Smith Machine Squat|Safety Bar Squat|SSB Squat|Box Squat|Goblet Squat|Zercher Squat|Pause Squat = quads 1, glutes .5
Hack Squat|Pendulum Squat|Belt Squat|V Squat|Reverse Hack Squat|Hack Squat Machine = quads 1, glutes .5
Leg Press|Single Leg Press|Horizontal Leg Press|Seated Leg Press|45 Degree Leg Press|Vertical Leg Press = quads 1, glutes .5
Lunge|Walking Lunge|Reverse Lunge|Dumbbell Lunge|Barbell Lunge|Forward Lunge|Curtsy Lunge|Bulgarian Split Squat|Split Squat|Rear Foot Elevated Split Squat|Step Up|Box Step Up = quads 1, glutes 1
Leg Extension|Quad Extension|Single Leg Extension|Sissy Squat = quads 1
Leg Curl|Lying Leg Curl|Seated Leg Curl|Hamstring Curl|Standing Leg Curl|Single Leg Curl|Prone Leg Curl|Nordic Curl|Nordic Hamstring Curl|Glute Ham Raise|GHR|Sliding Leg Curl = hamstrings 1
Romanian Deadlift|RDL|Stiff Leg Deadlift|SLDL|Single Leg RDL|Single Leg Romanian Deadlift|Dumbbell RDL|Barbell RDL = hamstrings 1, glutes .5
Hip Thrust|Barbell Hip Thrust|Glute Bridge|Hip Thrust Machine|Single Leg Hip Thrust|Glute Drive|Smith Hip Thrust = glutes 1
Glute Kickback|Cable Glute Kickback|Donkey Kick|Glute Kickback Machine = glutes 1
Hip Abduction|Abductor|Abduction|Abductor Machine|Seated Abduction|Cable Hip Abduction|Banded Abduction = glutes 1
Cable Pull Through|Pull Through|Kettlebell Swing|KB Swing = glutes 1, hamstrings .5
Hip Adduction|Adductor|Adduction|Adductor Machine|Copenhagen Plank = g:legs
Calf Raise|Standing Calf Raise|Seated Calf Raise|Calf Press|Leg Press Calf Raise|Donkey Calf Raise|Smith Calf Raise|Single Leg Calf Raise|Calf Raise Machine = calves 1
Tibialis Raise|Tib Raise = g:legs
Sled Push|Prowler Push = quads 1, glutes .5
# ---------- abs ----------
Crunch|Cable Crunch|Machine Crunch|Ab Crunch|Decline Crunch|Sit Up|Situp|Decline Sit Up|Weighted Sit Up = abs 1
Hanging Leg Raise|Leg Raise|Knee Raise|Hanging Knee Raise|Captains Chair|Lying Leg Raise|Toes to Bar = abs 1
Plank|Side Plank|Weighted Plank = abs 1
Ab Wheel|Ab Rollout|Rollout|Barbell Rollout = abs 1
Russian Twist|Woodchopper|Cable Woodchop|Pallof Press|Oblique Crunch = abs 1
Dead Bug|Hollow Hold|V Up|Mountain Climber|Bicycle Crunch = abs 1
# ---------- full body ----------
Power Clean|Clean|Hang Clean|Clean and Jerk|Snatch|Hang Snatch = glutes 1, quads .5, hamstrings .5, back .5
Thruster = quads 1, shoulders 1, glutes .5, triceps .5
`;

/* turn the text above into [{ names:[...], muscles:{...}, group }] */
const EXERCISE_DB = EXERCISE_DB_TEXT.split('\n')
  .map(l => l.trim())
  .filter(l => l && !l.startsWith('#'))
  .map(l => {
    const [names, rhs] = l.split('=').map(s => s.trim());
    const muscles = {};
    let group = null;
    rhs.split(',').map(s => s.trim()).forEach(p => {
      if (p.startsWith('g:')) { group = p.slice(2); return; }
      const [m, k] = p.split(/\s+/);
      muscles[m] = Number(k);
    });
    return { names: names.split('|').map(s => s.trim()), muscles, group };
  });

if (typeof module !== 'undefined') module.exports = { EXERCISE_DB };
