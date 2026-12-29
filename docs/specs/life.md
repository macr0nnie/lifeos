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
- Gym goal: 4 gym days a week (`GYM_GOAL`). Until it is met, and on days without a session, gym is on the Tasks day with the focus trained longest ago; ticking it logs the session. A missed day leaves nothing overdue.
- Training: a strip of the last 7 days (tap one to log or fix it), one tap logs a gym focus (Legs, Back, Arms, Full body), yoga, pilates or
  meditation, each with how long ago it was done; a second tap removes it with Undo. Notes are added after logging. Sessions per week for 8 weeks.
- Health habits are ordinary habits with `habits.on_health`, so Health and Habits share ticks, streaks and XP. A tick habit with
  `auto_from = 'gym'` follows logged gym sessions (days within the 7-day edit window) and unticks when a day's last session is removed.
- Gym plans (`gym_plans`): uploaded pictures (private, like project files) or YouTube videos played on the page through youtube-nocookie.com;
  the title comes from YouTube's public oEmbed address, no key. The video id is all that is stored. "Did this today" logs the workout.
  Gym plans stay apart from the planned Boards because they log workouts.
- Water through the water habit linked on Home.
- Mood check-ins any time on a 5×5 energy × pleasant grid with feelings; today's list; best hours by weekday and 3-hour slot (a slot needs 2 check-ins).
- Sleep, steps, resting heart rate and screen time typed in per day (`daily_metrics`, source `typed`), on small cards with 14-day bars (dots from lowest to highest day for heart rate).
- Google Health (source `google`) fills steps, sleep and resting heart rate for the last 30 days, every 6 hours and when Health opens. A typed number wins; clearing it lets Google’s back in at the next update. Screen time stays typed.
  Logging starts from today's value or the 14-day average; an empty box clears the day. The phone app fills these later.
  Sleep is hours only; the spec's bedtime/wake-time sleep log is not built.
- Patterns (`moodPatterns`) are plain counts from your entries and need 5 matching days on each side. Not causes, not medical advice.
- Home: **Mood** and **Sleep** widgets.

## Meals (11)
- Save a recipe link (the name comes from the link, `recipeFromUrl`; the page is never fetched) or write your own with steps and ingredients.
- To try → "I made it" → Tried, 1–5 stars, favourites, a note. Your own recipes start as tried. Saved recipes can be edited in place (title, ingredients and steps) without changing their source link, notes or rating. The collection has all/to-try/tried/favourites/mine, search over title, ingredients, steps, notes and source, rating/name/recent sorting and tile/list views.
- Paste a recipe you have copied into the own-recipe draft using a title, Ingredients and Instructions/Method headings. The parsed draft is editable before saving; the original website is never fetched. In a recipe, select only ingredients you need to add to groceries and tick cooking steps as you go. The cook checklist is temporary and resets when the recipe closes.
- Grocery list at the top of the page (`grocery_items`): type several at once with commas, or add a recipe's ingredients; something already on the list is not added twice.
  Tap a row to tick it, Clear ticked empties the basket (with Undo). It loads again when the phone is unlocked. It needs a connection to the laptop: no offline copy.

## API
`/content`, `/learning` (+ `/items`, `/items/:id/days`, `/topics`, `/prefs`), `/health-data` (+ `/workouts`, `/moods`, `/metrics/:date/:kind`), `/gym-plans` (+ `/images`), `/recipes`, `/groceries`.
