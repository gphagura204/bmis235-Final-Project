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
Bench Press|Barbell Bench Press|Flat Bench|Flat Bench Press|Bench|Smith Bench Press|Smith Machine Bench Press|Paused Bench Press|Pause Bench|Competition Bench|Spoto Press|Larsen Press|Touch and Go Bench|Wide Grip Bench Press = chest 1, triceps .5, shoulders .5
Dumbbell Bench Press|Dumbbell Press|Flat Dumbbell Press|Dumbbell Chest Press|DB Bench|Neutral Grip Dumbbell Press|Single Arm Dumbbell Press|Squeeze Press = chest 1, triceps .5, shoulders .5
Incline Bench Press|Incline Dumbbell Bench Press|Incline Barbell Bench Press|Incline Smith Bench Press|Incline Bench|Incline Press|Incline Smith Press|Incline Dumbbell Press|Incline Dumbbell Bench|Incline Chest Press|Incline Machine Press|Low Incline Press|Incline Hammer Strength Press|Incline Plate Loaded Press|30 Degree Incline Press|45 Degree Incline Press|Incline Converging Press = chest 1, triceps .5, shoulders .5
Decline Bench Press|Decline Dumbbell Bench Press|Decline Barbell Bench Press|Decline Bench|Decline Press|Decline Dumbbell Press = chest 1, triceps .5
Chest Press|Seated Chest Press|Machine Chest Press|Hammer Strength Chest Press|Plate Loaded Chest Press|Converging Chest Press|Chest Press Machine|Iso Lateral Chest Press|Iso Chest Press|Cable Chest Press|Standing Cable Chest Press|Wide Chest Press|Decline Chest Press|Pec Press = chest 1, triceps .5, shoulders .5
Floor Press|Dumbbell Floor Press = chest 1, triceps .5
Push Up|Pushup|Press Up|Weighted Push Up|Deficit Push Up|Incline Push Up|Decline Push Up|Push-Up|Plyo Push Up|Clap Push Up|Archer Push Up|Wide Push Up|Knee Push Up|Banded Push Up|Ring Push Up|Feet Elevated Push Up = chest 1, triceps .5, shoulders .5
Dip|Chest Dip|Weighted Dip|Parallel Bar Dip|Assisted Dip|Ring Dip|Dip Machine|Assisted Dip Machine|Bar Dip = chest 1, triceps .5, shoulders .5
Pec Fly|Pec Deck|Pec Dec|Chest Fly|Fly|Machine Fly|Dumbbell Fly|Cable Fly|Cable Crossover|Crossover|Standing Cable Fly|Seated Cable Fly|Flat Dumbbell Fly|Pec Fly Machine|Butterfly|Butterfly Machine|Cable Chest Fly|Single Arm Cable Fly|Banded Fly|Dumbbell Chest Fly|Mid Cable Fly|Cable Fly Machine = chest 1
Incline Fly|Incline Cable Fly|Incline Dumbbell Fly|Low to High Cable Fly|Low to High Fly|High to Low Cable Fly|High to Low Fly = chest 1
Svend Press|Plate Press = chest 1
Dumbbell Pullover|Pullover|Dumbbell Pullover Machine|Pullover Machine|Machine Pullover|Cable Pullover = back 1, chest .5
Landmine Chest Press|Landmine Squeeze Press = chest 1, shoulders .5, triceps .5
Cable Press Around|Press Around = chest 1
Dumbbell Squeeze Fly|Hex Press = chest 1, triceps .5
# ---------- shoulders ----------
Overhead Press|OHP|Military Press|Shoulder Press|Seated Shoulder Press|Dumbbell Shoulder Press|Machine Shoulder Press|Smith Shoulder Press|Standing Overhead Press|Seated Dumbbell Press|Push Press|Behind the Neck Press|Strict Press|Seated Barbell Press|Shoulder Press Machine|Hammer Strength Shoulder Press|Plate Loaded Shoulder Press|Viking Press|Z Press|Single Arm Shoulder Press|Half Kneeling Press|Kettlebell Press|Kettlebell Overhead Press|Bottoms Up Press|Band Overhead Press|Overhead Dumbbell Press = shoulders 1, triceps .5
Arnold Press = shoulders 1, triceps .5
Landmine Press|Single Arm Landmine Press = shoulders 1, chest .5, triceps .5
Lateral Raise|Single Arm Lateral Raise Machine|Machine Lateral Raises|Lat Raise|Side Raise|Side Lateral Raise|Dumbbell Lateral Raise|Cable Lateral Raise|Machine Lateral Raise|Lateral Raise Machine|Lean Away Lateral Raise|Y Raise|Cable Y Raise|Lu Raise|Lateral Raises|Single Arm Lateral Raise|Seated Lateral Raise|Leaning Lateral Raise|Partial Lateral Raise|Band Lateral Raise|Behind the Back Cable Lateral Raise|Delt Raise|Side Delt Raise|Lateral Raise Cable|Egyptian Lateral Raise|Cuffed Lateral Raise = shoulders 1
Front Raise|Plate Front Raise|Dumbbell Front Raise|Cable Front Raise|Barbell Front Raise|Rope Front Raise|Bus Driver = shoulders 1
Rear Delt Fly|Rear Delt Row Machine|High Cable Rear Delt Row|Reverse Fly|Reverse Pec Deck|Rear Delt Raise|Bent Over Reverse Fly|Rear Delt Machine|Reverse Cable Fly|Cable Rear Delt Fly|Rear Delt Row|Rear Delt Flies|Rear Fly|Reverse Flies|Single Arm Reverse Fly|Reverse Fly Machine|Rear Delt Cable Fly|Band Pull Apart|Pull Apart|Prone Rear Delt Raise|Incline Rear Delt Raise|Chest Supported Rear Delt Raise|Rear Delt Swing = shoulders 1, back .5
Face Pull|Rope Face Pull|Band Face Pull|Cable Face Pull|High Face Pull = shoulders 1, back .5
Upright Row|Cable Upright Row|Barbell Upright Row|Dumbbell Upright Row|Smith Upright Row|Wide Grip Upright Row = shoulders 1, back .5
Reverse Cable Crossover|Cable Reverse Crossover = shoulders 1, back .5
Cuban Press|Cuban Rotation|External Rotation|Cable External Rotation|Band External Rotation|Internal Rotation|Rotator Cuff = shoulders 1
Handstand Push Up|HSPU|Pike Push Up|Wall Walk = shoulders 1, triceps .5
Overhead Carry|Waiter Walk|Overhead Hold = shoulders 1, abs .5
# ---------- back ----------
Lat Pulldown|Pulldown|Wide Grip Pulldown|Wide Grip Lat Pulldown|Close Grip Pulldown|Close Grip Lat Pulldown|Neutral Grip Pulldown|Reverse Grip Pulldown|Underhand Pulldown|Single Arm Pulldown|Single Arm Lat Pulldown|Kneeling Pulldown|Machine Pulldown|Lat Pulldown Machine|Wide Pulldown|V Bar Pulldown|Close Grip V Bar Pulldown|Hammer Strength Pulldown|Iso Lateral Pulldown|Plate Loaded Pulldown|Front Pulldown|Behind the Neck Pulldown|Half Kneeling Pulldown|Banded Pulldown|Lat Pull Down = back 1, biceps .5
Pull Up|Pullup|Weighted Pull Up|Assisted Pull Up|Wide Grip Pull Up|Neutral Grip Pull Up|Pull-Up|Pullups|Machine Pull Up|Assisted Pull Up Machine|Band Assisted Pull Up|Negative Pull Up|Commando Pull Up|L Sit Pull Up|Archer Pull Up = back 1, biceps .5
Chin Up|Chinup|Weighted Chin Up|Assisted Chin Up|Chin-Up|Chinups|Machine Chin Up|Band Assisted Chin Up|Negative Chin Up = back 1, biceps .5
Seated Cable Row|Cable Row|Seated Row|Close Grip Row|Wide Grip Row|Machine Row|Low Row|Seated Machine Row|Neutral Grip Row|High Row|Single Arm Cable Row|Cable Seated Row|Low Cable Row|V Bar Row|Wide Grip Cable Row|Mid Grip Row|Rope Row|Plate Loaded Row|Seated Row Machine|Row Machine|Lat Row|Single Arm Machine Row|Unilateral Row = back 1, biceps .5, shoulders .5
Barbell Row|Bent Over Row|Bent Over Barbell Row|Pendlay Row|Yates Row|Underhand Row|BB Row|Smith Row|Smith Machine Row|Reverse Grip Barbell Row|Landmine Row|Gorilla Row|Kettlebell Row = back 1, biceps .5, shoulders .5
Dumbbell Row|One Arm Row|Single Arm Row|Single Arm Dumbbell Row|Kroc Row|Bench Supported Row|DB Row|Incline Dumbbell Row|Chest Supported Dumbbell Row|Helms Row|Renegade Row|Kneeling Dumbbell Row = back 1, biceps .5, shoulders .5
T Bar Row|Tbar Row|Chest Supported Row|Chest Supported T Bar Row|Seal Row|Meadows Row|Inverted Row|Hammer Strength Row|Iso Row|Iso Lateral Row|Pendulum Row|T-Bar Row|Chest Supported Machine Row|Incline Row|Prone Row|Ring Row|TRX Row|Australian Pull Up|Body Row = back 1, biceps .5, shoulders .5
Straight Arm Pulldown|Straight Arm Pushdown|Lat Pushdown|Standing Lat Pushdown|Standing Lat Pulldown|Straight Arm Lat Pulldown|Lat Prayer|Rope Pullover|Straight Arm Cable Pulldown|Rope Straight Arm Pulldown = back 1
Shrug|Barbell Shrug|Dumbbell Shrug|Trap Bar Shrug|Smith Shrug|Machine Shrug|Shrugs|Cable Shrug|Kelso Shrug|Behind the Back Shrug|Farmers Shrug = back 1
Deadlift|Deads|Conventional Deadlift|Sumo Deadlift|Trap Bar Deadlift|Hex Bar Deadlift|Barbell Deadlift|Deadlifts|Deficit Deadlift|Pause Deadlift|Snatch Grip Deadlift|Kettlebell Deadlift|Dumbbell Deadlift|Jefferson Deadlift = glutes 1, hamstrings .5, quads .5, back .5
Rack Pull|Block Pull = back 1, glutes .5, hamstrings .5
Back Extension|Hyperextension|45 Degree Back Extension|Reverse Hyper|Roman Chair Back Extension|Back Extensions|Hyperextensions|Hyper|Back Extension Machine|Lower Back Extension|Superman|Bird Dog = glutes 1, hamstrings .5
Good Morning|Seated Good Morning|Jefferson Curl = hamstrings 1, glutes .5
Muscle Up = back 1, biceps .5, triceps .5, chest .5
Lat Pullover|Dumbbell Lat Pullover = back 1
Inverted Row Feet Elevated = back 1, biceps .5
Snatch Grip High Pull|High Pull|Kettlebell High Pull = back 1, shoulders .5
Pull Up Hold|Scapular Pull Up|Scap Pull Up|Active Hang = back 1, forearms .5
# ---------- arms ----------
Bicep Curl|Curl|Barbell Curl|Dumbbell Curl|Cable Curl|EZ Bar Curl|Machine Curl|Standing Curl|Alternating Curl|Bicep Curl Machine|Barbell Bicep Curl|Dumbbell Bicep Curl|Cable Bicep Curl|Bicep Curls|Biceps Curl|Curls|EZ Curl|Cable EZ Bar Curl|Band Curl|Kettlebell Curl|Rope Curl|Straight Bar Cable Curl|Standing Cable Curl|Seated Dumbbell Curl|Supinated Curl|21s|Bicep 21s|Plate Curl|Barbell Curls = biceps 1
Preacher Curl|Machine Preacher Curl|Dumbbell Preacher Curl|EZ Bar Preacher Curl|Spider Curl|Concentration Curl|Incline Curl|Incline Dumbbell Curl|Bayesian Curl|Drag Curl|High Cable Curl|Lying Cable Curl|Preacher Curls|Preacher Curl Machine|Cable Preacher Curl|Single Arm Preacher Curl|Scott Curl|Waiter Curl|Incline Curls|Incline DB Curl|Face Away Cable Curl|Behind the Back Cable Curl|Prone Incline Curl|Seated Incline Curl = biceps 1
Hammer Curl|Cross Body Curl|Cross Body Hammer Curl|Rope Hammer Curl|Cable Hammer Curl|Hammer Curls|Dumbbell Hammer Curl|Neutral Grip Curl|Pinwheel Curl|Hammer Preacher Curl|Incline Hammer Curl = biceps 1, forearms .5
Reverse Curl|Reverse Grip Curl|EZ Bar Reverse Curl|Zottman Curl|Reverse Curls|Cable Reverse Curl|Reverse Barbell Curl|Reverse Dumbbell Curl|Reverse EZ Curl|Overhand Curl|Pronated Curl = forearms 1, biceps .5
Wrist Curl|Barbell Wrist Curl|Cable Wrist Curl|Dumbbell Wrist Curl|Seated Wrist Curl|Behind the Back Wrist Curl|Wrist Curls|Forearm Curl|Wrist Flexion|Cable Wrist Curls = forearms 1
Reverse Wrist Curl|Wrist Extension|Reverse Barbell Wrist Curl|Reverse Dumbbell Wrist Curl|Reverse Wrist Curls|Cable Reverse Wrist Curl|Wrist Extensions|Forearm Extension = forearms 1
Farmer Carry|Farmers Walk|Farmer Walk|Dead Hang|Plate Pinch|Wrist Roller|Gripper|Farmers Carry|Suitcase Carry|Trap Bar Carry|Fat Grip Hold|Towel Hang|Grip Trainer|Wrist Twist|Pronation Supination|Radial Deviation = forearms 1
Tricep Pushdown|Pushdown|Rope Pushdown|Cable Pushdown|Single Arm Pushdown|Single Arm Tricep Pushdown|V Bar Pushdown|Straight Bar Pushdown|Reverse Grip Pushdown|Tricep Rope Pushdown|Triceps Pushdown|Tricep Pushdowns|Pushdowns|Bar Pushdown|EZ Bar Pushdown|Underhand Pushdown|Cross Body Pushdown|Single Arm Rope Pushdown|Band Pushdown|Tricep Pressdown|Pressdown|Cable Pressdown = triceps 1
Overhead Tricep Extension|Overhead Extension|Cable Overhead Extension|Overhead Cable Extension|Dumbbell Overhead Extension|French Press|Katana Extension|Tricep Extension|Cable Tricep Extension|Machine Tricep Extension|Overhead Triceps Extension|Rope Overhead Extension|Single Arm Overhead Extension|Overhead EZ Bar Extension|Seated Overhead Extension|Cross Body Extension|Cable Cross Body Extension|Tricep Extension Machine|Band Overhead Extension = triceps 1
Skull Crusher|Skullcrusher|Lying Tricep Extension|EZ Bar Skull Crusher|Dumbbell Skull Crusher|JM Press|Tate Press|Skull Crushers|Skullcrushers|Barbell Skull Crusher|Cable Skull Crusher|Incline Skull Crusher|Decline Skull Crusher|Rolling Extension = triceps 1
Tricep Kickback|Kickback|Dumbbell Kickback|Cable Tricep Kickback|Triceps Kickback|Kickbacks|Single Arm Kickback = triceps 1
Tricep Dip|Bench Dip|Seated Dip|Tricep Dip Machine|Bench Dips|Tricep Dips|Assisted Tricep Dip|Seated Dip Machine = triceps 1, chest .5, shoulders .5
Close Grip Bench Press|Bench Push Up|Sphinx Push Up|Tiger Bend Push Up|Close Grip Bench|Close Grip Press|Diamond Push Up|Close Grip Push Up|CGBP|Narrow Grip Bench Press|Smith Close Grip Bench|Close Grip Smith Press|Close Grip Dumbbell Press = triceps 1, chest .5, shoulders .5
Machine Bicep Curl|Bicep Machine|Arm Curl Machine|Seated Machine Curl = biceps 1
Cable Lying Curl|Overhead Cable Curl|Double Bicep Cable Curl|Crucifix Curl = biceps 1
Tricep Press Machine|Seated Tricep Press|Dip Press = triceps 1, chest .5
Tricep Extension Overhead Machine|Overhead Tricep Machine = triceps 1
# ---------- legs ----------
Squat|Back Squat|Barbell Squat|High Bar Squat|Low Bar Squat|Front Squat|Smith Squat|Smith Machine Squat|Safety Bar Squat|SSB Squat|Box Squat|Goblet Squat|Zercher Squat|Pause Squat|Squats|Front Squats|Heel Elevated Squat|Cyclist Squat|Kettlebell Goblet Squat|Dumbbell Squat|Landmine Squat|Overhead Squat|Jump Squat|Bodyweight Squat|Air Squat|Pin Squat|Anderson Squat|Tempo Squat = quads 1, glutes .5
Hack Squat|Pendulum Squat|Belt Squat|V Squat|Reverse Hack Squat|Hack Squat Machine|Hack Squats|Machine Hack Squat|Plate Loaded Hack Squat|Barbell Hack Squat|Pendulum Squat Machine|Super Squat|Power Squat|Leverage Squat|Smith Hack Squat = quads 1, glutes .5
Leg Press|Single Leg Press|Horizontal Leg Press|Seated Leg Press|45 Degree Leg Press|Vertical Leg Press|Leg Press Machine|Hammer Strength Leg Press|Plate Loaded Leg Press|Narrow Stance Leg Press = quads 1, glutes .5
Lunge|Walking Lunge|Reverse Lunge|Dumbbell Lunge|Barbell Lunge|Forward Lunge|Curtsy Lunge|Bulgarian Split Squat|Split Squat|Rear Foot Elevated Split Squat|Step Up|Box Step Up|Lunges|Walking Lunges|Reverse Lunges|Smith Lunge|Smith Split Squat|Deficit Reverse Lunge|Lateral Lunge|Side Lunge|Cossack Squat|Jumping Lunge|Front Foot Elevated Split Squat|Bulgarians|Dumbbell Step Up|Pistol Squat|Skater Squat|Shrimp Squat = quads 1, glutes 1
Leg Extension|Sissy Squat Machine|Quad Extension|Single Leg Extension|Sissy Squat|Leg Extensions|Quad Extensions|Leg Extension Machine|Reverse Nordic = quads 1
Leg Curl|Hamstring Slide|Slider Leg Curl|Lying Leg Curl|Seated Leg Curl|Hamstring Curl|Standing Leg Curl|Single Leg Curl|Prone Leg Curl|Nordic Curl|Nordic Hamstring Curl|Glute Ham Raise|GHR|Sliding Leg Curl|Leg Curls|Hamstring Curls|Seated Hamstring Curl|Lying Hamstring Curl|Kneeling Leg Curl|Cable Leg Curl|Swiss Ball Leg Curl|Stability Ball Leg Curl|Banded Leg Curl|Leg Curl Machine = hamstrings 1
Romanian Deadlift|RDL|Stiff Leg Deadlift|SLDL|Single Leg RDL|Single Leg Romanian Deadlift|Dumbbell RDL|Barbell RDL|RDLs|Romanian Deadlifts|Stiff Legged Deadlift|Smith RDL|Cable RDL|Kettlebell RDL|B Stance RDL|Kickstand RDL|Trap Bar RDL = hamstrings 1, glutes .5
Hip Thrust|Barbell Hip Thrust|Glute Bridge|Hip Thrust Machine|Single Leg Hip Thrust|Glute Drive|Smith Hip Thrust|Hip Thrusts|Glute Bridges|Dumbbell Hip Thrust|Banded Hip Thrust|B Stance Hip Thrust|Frog Pump|Kas Glute Bridge|Plate Loaded Hip Thrust = glutes 1
Glute Kickback|Cable Glute Kickback|Donkey Kick|Glute Kickback Machine|Glute Kickbacks|Smith Glute Kickback|Banded Kickback|Fire Hydrant = glutes 1
Hip Abduction|Abductor|Abduction|Abductor Machine|Seated Abduction|Cable Hip Abduction|Banded Abduction|Hip Abductor|Hip Abductors|Abductors|Outer Thigh Machine|Lateral Band Walk|Monster Walk|Side Lying Hip Abduction = glutes 1
Cable Pull Through|Pull Through|Kettlebell Swing|KB Swing = glutes 1, hamstrings .5
Hip Adduction|Adductor|Adduction|Adductor Machine|Copenhagen Plank|Hip Adductor|Hip Adductors|Adductors|Inner Thigh Machine|Cable Hip Adduction|Side Lying Adduction = g:legs
Calf Raise|Standing Calf Raise|Seated Calf Raise|Calf Press|Leg Press Calf Raise|Donkey Calf Raise|Smith Calf Raise|Single Leg Calf Raise|Calf Raise Machine|Calf Raises|Calves|Seated Calf Raises|Standing Calf Raises|Calf Raise on Leg Press|Calf Press on Leg Press|Dumbbell Calf Raise|Hack Squat Calf Raise|Toe Press|Calf Extension|Seated Calf Machine = calves 1
Tibialis Raise|Tib Raise = g:legs
Sled Push|Prowler Push = quads 1, glutes .5
Wall Sit|Spanish Squat|Static Squat = quads 1
Box Jump|Broad Jump|Jump Lunge|Depth Jump|Plyometrics = quads 1, glutes .5, calves .5
Hip Hinge Machine|Glute Ham Developer|45 Degree Hyperextension Glute Focus = glutes 1, hamstrings .5
Single Leg Deadlift|Kettlebell Single Leg Deadlift|Staggered Stance RDL = hamstrings 1, glutes 1
Step Down|Lateral Step Up|Peterson Step Up = quads 1, glutes .5
Sled Pull|Sled Drag|Backward Sled Drag = quads 1, hamstrings .5, glutes .5
Jump Rope|Calf Jumps|Pogo Hops = calves 1
# ---------- abs ----------
Crunch|Cable Crunch|Machine Crunch|Ab Crunch|Decline Crunch|Sit Up|Situp|Decline Sit Up|Weighted Sit Up|Crunches|Cable Crunches|Ab Crunch Machine|Rope Crunch|Kneeling Cable Crunch|Reverse Crunch|Weighted Crunch|GHD Sit Up|Stability Ball Crunch = abs 1
Hanging Leg Raise|Leg Raise|Knee Raise|Hanging Knee Raise|Captains Chair|Lying Leg Raise|Toes to Bar|Leg Raises|Hanging Leg Raises|Knee Raises|Roman Chair Leg Raise|Captain Chair|Dragon Flag|L Sit|Windshield Wiper = abs 1
Plank|Side Plank|Weighted Plank|Planks|RKC Plank|Plank Hold|Body Saw = abs 1
Ab Wheel|Ab Rollout|Rollout|Barbell Rollout|Ab Roller|Wheel Rollout|Stability Ball Rollout = abs 1
Russian Twist|Woodchopper|Cable Woodchop|Pallof Press|Oblique Crunch|Woodchop|Cable Woodchopper|Landmine Rotation|Side Bend|Dumbbell Side Bend|Oblique Twist|Cable Oblique Crunch = abs 1
Dead Bug|Hollow Hold|V Up|Mountain Climber|Bicycle Crunch = abs 1
Hanging Oblique Raise|Oblique Knee Raise = abs 1
Ab Machine|Abdominal Crunch Machine|Torso Rotation Machine|Rotary Torso = abs 1
Stir the Pot|Plank Up Down|Bear Crawl|Hollow Rock|Flutter Kick|Scissor Kick|Heel Touch|Toe Touch = abs 1
Suitcase Deadlift|Single Arm Farmer Carry = abs 1, forearms 1
# ---------- full body ----------
Power Clean|Clean|Hang Clean|Clean and Jerk|Snatch|Hang Snatch|Power Cleans|Hang Power Clean|Clean Pull|Power Snatch|Hang Power Snatch|Muscle Snatch|Clean and Press = glutes 1, quads .5, hamstrings .5, back .5
Thruster = quads 1, shoulders 1, glutes .5, triceps .5

Turkish Get Up|Get Up = shoulders 1, abs .5, glutes .5
Kettlebell Clean|Kettlebell Snatch|Dumbbell Snatch|Dumbbell Clean = glutes 1, shoulders .5, hamstrings .5
Burpee|Man Maker|Devil Press = chest .5, quads .5, shoulders .5
Atlas Stone|Stone Load|Sandbag Load|Sandbag Clean|Tire Flip|Log Press|Yoke Walk|Keg Carry = glutes 1, back 1, quads .5
Battle Ropes|Battle Rope = shoulders 1
Wall Ball|Medicine Ball Slam|Ball Slam|Slam Ball = shoulders .5, abs .5, quads .5`;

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
