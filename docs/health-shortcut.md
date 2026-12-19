# Apple Health to the Daily Board

Apple Health keeps its data on the iPhone and has no web API.
A Shortcut on the iPhone reads today's numbers each evening and saves them as a small file in iCloud Drive.
iCloud Drive syncs that file to this Mac, and `npm run health` (also run by each data sync) reads it into the board's Health tab.

Nothing goes to any server but your own iCloud Drive. The files on the Mac stay out of git.

## What the Shortcut saves

One file a day, `iCloud Drive › Shortcuts › DailyBoard › health-YYYY-MM-DD.json`, holding a dictionary like this:

```json
{
  "date": "2026-11-23",
  "steps": 8123,
  "active_kcal": 512,
  "exercise_min": 34,
  "stand_hours": 11,
  "resting_hr": 61,
  "weight_lb": 172.4,
  "sleep_hours": 26280,
  "workouts": "Running | 2026-11-23T06:10:00-05:00 | 0:32:10\nTraditional Strength Training | 2026-11-23T18:02:00-05:00 | 45 min"
}
```

The importer is forgiving.

- Numbers can carry units or commas ("8,123 steps").
- Sleep can be hours, minutes or seconds.
- Workout lengths can be "0:32:10", "45 min" or "1 hr 5 min".
- A missing key just leaves that measure blank.

## Build the Shortcut (about 10 minutes)

Open **Shortcuts** on the iPhone, tap **+**, and name it **Daily Board export**. Add these actions in order.
To name a result, tap the action's output, choose **Rename**, and type the name shown in bold.

1. **Date.** Add **Format Date**. Set the date to **Current Date**, Date Format to **Custom**, and the format string to `yyyy-MM-dd`. Name it **Day**.
2. **Steps.** Add **Find Health Samples**.
   - Set Type to **Steps** and the filter to Start Date **is today**.
   - Add **Calculate Statistics**, set to **Sum**, and name it **Steps**.
3. **Active energy.** Do the same with Type **Active Energy**, then **Sum**. Name it **Energy**.
4. **Exercise minutes.** Do the same with Type **Exercise Minutes** (Apple Exercise Time), then **Sum**. Name it **Exercise**.
5. **Stand hours (optional).** Add Find Health Samples with Type **Stand Hours**, Start Date **is today**, then **Calculate Statistics › Count**. Name it **Stand**.
6. **Resting heart rate.** Add Find Health Samples with Type **Resting Heart Rate** and Start Date **is today**.
   - Sort by **Start Date**, **Latest First**, and turn on **Limit** at **1**. Name it **RestingHR**.
7. **Weight.** Add Find Health Samples with Type **Weight** and Start Date **is in the last 1 day**.
   - Sort latest first, Limit 1. Name it **Weight**. Set the unit to **lb** if it asks.
8. **Sleep.** Add Find Health Samples with Type **Sleep Analysis** and Start Date **is in the last 1 day**.
   - Add two filters: Value **is not** In Bed, and Value **is not** Awake.
   - Add **Get Details of Health Samples** and choose **Duration**.
   - Add **Calculate Statistics › Sum**. Name it **Sleep**.
9. **Workouts.** Add Find Health Samples with Type **Workouts** (on some iOS versions it's under "Workout") and Start Date **is today**.
   - Add **Repeat with Each** around it.
   - Inside the repeat, add a **Text** action that reads `[Repeat Item › Type] | [Repeat Item › Start Date] | [Repeat Item › Duration]`. To get these, tap Repeat Item and pick each detail. For Start Date, set the date format to **ISO 8601**.
   - After **End Repeat**, add **Combine Text** with **New Lines**. Name it **Workouts**.
10. **Dictionary.** Add a **Dictionary** action with these keys. Make each one a Number, except `date` and `workouts`, which are Text. Pick the named result as each value.

   | Key | Value |
   |---|---|
   | date | Day |
   | steps | Steps |
   | active_kcal | Energy |
   | exercise_min | Exercise |
   | stand_hours | Stand |
   | resting_hr | RestingHR |
   | weight_lb | Weight |
   | sleep_hours | Sleep |
   | workouts | Workouts |

11. **Save.** Add **Save File** with the Dictionary as input.
    - Turn **Ask Where to Save** off.
    - Set the destination to the **Shortcuts** folder, with subpath `DailyBoard/health-[Day].json`. Tap in the subpath and insert the **Day** variable.
    - Turn **Overwrite If File Exists** on.

Run it once by hand. Health asks which data the Shortcut may read: allow the types above.

## Run it every evening

In Shortcuts, open **Automation**, tap **+**, and choose **Time of Day**. Pick **9:00 PM**, **Daily**, and **Run Immediately**. Choose **Daily Board export**.

The board's sync runs at 6:45 pm every day, so it picks up the previous evening's file. Run `npm run health` any time to read it sooner.

## Check it on the Mac

1. The file lands in `~/Library/Mobile Documents/iCloud~is~workflow~my~workflows/Documents/DailyBoard/`.
   In Finder that's iCloud Drive › Shortcuts › DailyBoard.
2. Run `npm run health`. It prints how many days and workouts it read and names any file it couldn't use.
3. Open the board's **Health & to-dos** tab.

What Shortcuts writes varies a little between iOS versions. If a number looks wrong after the first run, ask Claude to check the newest file in that folder against the importer (`scripts/health-import.mjs`).

## Backfilling history

The Shortcut saves one day at a time. For older days, change the filters in steps 2–9 from **is today** to a specific date, then run the Shortcut once per day.
Or export everything from the Health app (profile picture › Export All Health Data) and ask Claude for a one-time import.
