# Content, Learning, Health and Meals (Milestones 8–11)

From their artboards. Built 22 Dec 2026. Entered by hand, except where a connection fills it (`connections.md`): one YouTube playlist, Coursera deadlines and Google Health.

## Content (8)
- Pieces are a video, short or stream ("short"/"stream" in a new idea sets the type, `parseIdea`), moving Ideas → Making → Ready → Published
  by drag or the stage menu. A 7-step checklist (Script, Record, Edit, Thumbnail, Title, Description, Scheduled).
- Next four weeks, Monday first, flag weeks with no video or short (`contentWeeks`).
- Published pieces take views, likes, comments and subscribers gained, typed in; a card totals the last 30 days.

## Learning (9)
- Library of courses, videos and books; a pasted link picks the kind (YouTube → video, Coursera/Udemy/edX/… → course; no link → book).
- "I worked on it today" records a study day (and starts a saved item); 4-week strip, streak, "needs a nudge" after 7 days untouched.
- Courses in progress are also on the Tasks day until you tick them, which records the study day (`toStudy` in `tasks/TasksApp.tsx`).
- Topics board (Now, Next, Later, Learned) with drag or menu; target role and study-days goal per week (default 4) in `user_preferences`.

## Health (10)
- The page starts with goals: sleep, steps, screen time (a limit) and exercise minutes, saved with the account (`AppSettings.goals`), and workout days a week (`gymDays`).
  *Edit goals* changes them. Each card shows its newest number and the day it is from, so a day the phone hasn't sent yet doesn't look empty.
- Below them: Sleep & recovery (last night's stages, seven nights, resting heart rate and HRV against the 7 days before), Digital balance (screen time against the limit,
  top apps, apps you flag as distractions; the flags stay in the browser), Movement & workouts, and Mood & energy with a weekly line.
- Workout check-ins: one choice a day, Gym or Pilates or yoga (`PUT /health-data/checkins/:date/:category`), up to 7 weeks back. The other one switches it, a second tap clears it.
  A day with a body part, a note or two sessions is locked (409) until those sessions are removed under *Other sessions this week*. Tasks shows no workouts.
- Accounts made with the welcome (`app.plain`) keep the page without goals: four stat cards, Training with a strip of the last 7 days and one tile per activity or gym focus, notes,
  sessions per week for 8 weeks, and gym plans. With a gym goal, their Tasks day shows the focus trained longest ago until the week's goal is met.
- Health habits are ordinary habits with `habits.on_health`, so Health and Habits share ticks, streaks and XP. A tick habit with
  `auto_from = 'gym'` follows logged gym sessions (days within the 7-day edit window) and unticks when a day's last session is removed.
- Gym plans (`gym_plans`, only on that second page; other accounts keep what they saved): uploaded pictures (private, like project files) or YouTube videos played on the page through youtube-nocookie.com;
  the title comes from YouTube's public oEmbed address, no key. The video id is all that is stored. "Did this today" logs the workout.
  Gym plans stay apart from the planned Boards because they log workouts.
- Water through the water habit linked on Home.
- Mood check-ins any time on a 5×5 energy × pleasant grid with feelings; today's list; best hours by weekday and 3-hour slot (a slot needs 2 check-ins).
- Sleep, steps, resting heart rate and screen time typed in per day (`daily_metrics`, source `typed`), on small cards with 14-day bars (dots from lowest to highest day for heart rate).
- Google Health (source `google`) fills steps, sleep and resting heart rate for the last 30 days, every 15 minutes and when Health opens. A typed number wins; clearing it lets Google’s back in at the next update. Screen time stays typed.
  A card shows the newest day with a number and says which day it is; the 14-day average leaves out today until it is over (`metricSummary`).
  Logging starts from today's value or the 14-day average; an empty box clears the day. The phone app fills these later.
  Sleep is hours only; the spec's bedtime/wake-time sleep log is not built.
- Patterns (`moodPatterns`) are plain counts from your entries and need 5 matching days on each side. Not causes, not medical advice.
- Home: **Mood** and **Sleep** widgets.

## Meals (11)
- Save a recipe link (the name comes from the link, `recipeFromUrl`; the page is never fetched) or write your own with steps and ingredients.
- To try → "I made it" → Tried, 1–5 stars, favourites, a note. Your own recipes start as tried.
- Your cookbook: tabs All, To try, Tried, Favourites and My own; find by any word in the name, website, ingredients, steps or note; sort by newest, name or stars; pictures or a list.
- An open recipe: untick the ingredients you already have before adding the rest to the grocery list, and tick the steps while you cook. Ticks are gone when you close the recipe.
- Grocery list at the top of the page (`grocery_items`): type several at once with commas, or add a recipe's ingredients; something already on the list is not added twice.
  Tap a row to tick it, Clear ticked empties the basket (with Undo). It loads again when the phone is unlocked. It needs a connection to the laptop: no offline copy.

## API
`/content`, `/learning` (+ `/items`, `/items/:id/days`, `/topics`, `/prefs`), `/health-data` (+ `/workouts`, `/checkins/:date/:category`, `/moods`, `/metrics/:date/:kind`), `/gym-plans` (+ `/images`), `/recipes`, `/groceries`.
