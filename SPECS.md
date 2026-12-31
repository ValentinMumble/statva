# Statva specs

Statva is a personal training log built on top of Strava. It reads your activities, adds
the things Strava does not track (bike parts, chain rotation, maintenance, FTP tests,
costs) and turns the lot into a home page, stats and records.

It is open source. Each rider logs in with Strava and sees only their own data. Anything
personal (bikes, goals, heart rate, club) is a setting, not part of the code.

---

## 1. Pages and navigation

| Page | Path | What it is for |
|---|---|---|
| Home | `/` | This week, the latest activities, recent weeks, the most worn parts |
| Activities | `/activities` | Every activity in a searchable, sortable list |
| Activity | `/activities/:id` | One activity: map, figures, zones, photos, notes |
| Gear | `/gear/:bikeId?` | One bike's parts, history, charts and running costs, and running shoes (old `/bike` links redirect) |
| Stats | `/stats` | Totals per sport and period, and charts in tabs |
| Records | `/records` | All-time numbers, year in review, streaks, explorer map, hall of fame |
| KOM hunt | `/koms` | The segments ridden, the closest to their fastest time first |
| Ride weather | `/weather` | The forecast along a planned route, at your pace, with head and tail wind |
| Shared ride | `/w/:id` | A ride shared from Ride weather, for anyone with the link, no login |
| Club | `/club` | Everything about the club rides (only with a club set, named after the club) |
| Settings | `/settings` | Settings, labels, export and disconnect |

Anyone not logged in sees a **Connect with Strava** screen with a way into the demo. When
a login fails, it says why (not on the allowed list, a scope unticked, access denied,
took too long).

On a computer, a sidebar holds the pages, **Refresh**, **Log an event** (a wrench) and the
account row (log out, or leave the demo). On a phone, a header shows the page title (on Home,
"Statva" with the rider's Eddington number beside it, a small orange route icon and
"85") with
Records, KOM hunt, Club, Settings, Refresh and Log icons, and a floating tab bar in the style of iOS
Liquid Glass (a frosted, see-through capsule) holds Home, Activities, Ride weather, Gear and
Stats; a swipe left or right on one of their pages opens the next or previous tab: the page
follows the finger, then slides out as the next one slides in, as in Tillroll (no motion
with Reduce motion; not from the screen's edges, a map, chart, slider, field or anything
that scrolls sideways). Pages do not repeat the
header's title on a phone; a page can add a short note beside it (the activity count). Maps use Esri's grey canvas (light or dark with the theme) with its place names laid
over it. Two pages carry a count, beside their name in the sidebar and as a dot on their tab:
Activities, the activities still without an emoji (3.4), and Gear, the parts due or overdue
on the bikes still in use. Date and time boxes show day/month/year and a 24-hour clock whatever the
device's own format, with the browser's picker still opening on a click or a tap.

**Refresh** syncs with Strava now (11.3) and says "Up to date" or how many activities
came in. **Log** opens the event dialog (5.2). With the "no emoji" setting on (3.4),
Activities carries a count in the sidebar and a dot on the tab.

---

## 2. Home

1. **This week**: distance, time, climbing and training load (sum of Strava's suffer
   score) since Monday, each against the same days of last week (last week's total before
   anything is done), and one bar per day. "This week" is counted from when the activity
   list last changed, so a Refresh on a page left open since last week moves to this week.
2. **Latest**: the 6 newest activities: route shape, the name alone on its first line; under
   it the sport's icon (and its name on a computer), day, kudos and marks (private, race, KOM or Top 10 on a segment, no
   emoji); first photo; then normalized power (coloured by zone) and distance, with climbing
   and time under them. The route shape is a little smaller on a phone.
3. **Weeks**: the last 5 weeks (+4 on demand). Each day shows its longest activity, each
   week its distance and training load. A week can be renamed in place (stored as a label).
4. **Bike**: the main bike's distance and its 4 most worn parts, the chain always among
   them (in last place when it is not one of the most worn), with a button to log a
   change.
5. **Eddington**: the rides' Eddington number, this year's, and a bar of the days done
   toward the next one.

---

## 3. Activities

### 3.1 List
- Every stored activity in a virtual list (only the visible rows are drawn, so thousands
  stay fast), newest first by default.
- A race's route shape sits on a solid orange tile with a white arc circling its rim; a
  100 km day's has an orange ring a bright arc slowly circles (both still for those who ask
  for less motion).
- Each row: route shape (or sport icon), name, marks (race, KOM or Top 10 on a
  segment once the details are in), the sport's icon (and its name on a computer), day, climbing (on a phone; a column
  on a computer), gear, commute. Private activities are drawn
  faded.
- On a computer each chosen metric gets a column; on a phone a row shows distance and
  moving time.
- A row opens the Activity page. Coming back finds the same filters and scroll position.

### 3.2 Metric columns
Any of these can be a column and sorted on. Headers carry short names (Distance, Climb, NP,
HR...), the full name on hover; a row above them gives each column's total or average
over the filtered list, right above its column. Columns that make no sense for a sport stay blank. Sorted by
date, each week starts with a divider: its name when renamed on Home ("Alps trip"), else
"Week of 2 Nov" or "This week", with its distance
and number of activities. Only the rows on screen are drawn, and scrolling redraws them
alone, not the filters or totals.

| Metric | Cell | Header |
|---|---|---|
| Distance | km (m for swims) | sum |
| Climbing (D+) | m (laps for swims) | sum |
| Climbing ratio | D+ / distance | overall ratio |
| Moving time, elapsed time | h:mm | sum in days |
| Average speed | km/h, min/km for runs and hikes, min/100 m for swims | average |
| Max speed | km/h | max |
| Average, weighted and max power | W | average / max |
| Normalized power | W, coloured by power zone | average |
| Intensity | normalized power / FTP at that date | average |
| Average and max heart rate | bpm, average coloured by heart rate zone | average / max |
| Suffer score | Strava's relative effort | average |
| Calories | kcal (estimated when Strava has none) | sum |
| Cadence, temperature | raw | average |
| PRs, achievements, kudos, photos | count | sum |
| Athletes | group size | average |

Default columns: cadence, average heart rate, average speed, distance, D+, max speed,
moving time, normalized power, suffer score. Headers are labels (emojis by default).

### 3.3 Search and filters
- Search by name, ignoring accents and case, or by date (`2024-11-02`, `02/11/2024`,
  `2 nov`, `nov 2024`, `2 november 2024`...). A search also looks through private
  activities. Escape clears it.
- **Sport groups** (All, Rides, Runs, Other) in one tap, and a **Sports** menu for any mix.
- **Gear**, **commutes** (all, none, only; computer only) and **device** (from the
  details; Records links here).
- A **private** toggle. When private activities match but are hidden, a card says how
  many and offers to show them.
- **Clear filters** appears as soon as a filter narrows the list.
- Search, gear, commutes, device and sort live in the address. The sports, the private
  toggle and the columns are remembered in the browser.

### 3.4 Activities without an emoji
For riders who tag names with an emoji (a setting, off by default). A card at the top
counts the activities whose name has none and lists the five newest, each with a name to
save on Strava: the name most often given to the same route (same start and end, about
the same length), or its own name with an emoji no name uses yet. Saving needs Strava
write access, which riders who logged in before Statva asked for it grant by logging in
again.

### 3.5 Merging activities
For a ride recorded in parts (a watch stopped and started again). **Merge** next to the
count (on a phone, a merge icon beside the lock, the count beside the header's title) turns the rows into checkboxes: pick 2 to 10 activities, then **Merge**. A dialog
lists the parts in time order with their total distance, moving time and the stops between
them, and asks for the name (the first part's), the bike or shoes and the commute flag
(the first part's too). A part may fall in another's pause: its points go in at their own
time. Parts recorded while another moved cannot be merged: they were recorded twice, not in
parts. The dialog says so when two move for longer than the time they share; otherwise the
server tells from their points (between two of them, the other part went under 1 m/s).

The server joins the parts' data streams (time, position, altitude, distance running on
from part to part, heart rate, cadence, power) into a TCX file and uploads it to Strava as
a new activity of the first part's sport, with the name, commute flag and the parts'
descriptions, then sets the gear. Strava's API cannot delete activities: the dialog lists
the parts with links to delete them on Strava, and Statva drops them at once. Kudos, comments and photos stay on the
parts; Strava works the segments out again. The merge starts a second after its first part:
Strava refuses an upload starting at the same moment as one of the rider's activities, as a
duplicate, so this lets it go up while the parts are still there.

Should Strava refuse the upload anyway, Statva keeps the file and a card on the Activities
page says so: delete the parts, then **Upload again** (or **Forget it**). The activities
Strava's message names are links to them on Strava, next to the list of parts.

---

## 4. Activity page

- Back link to the list as it was left (on a phone, the header's title, "← Activities");
  date, where it went (the towns at its start and end
  from OpenStreetMap, "Rosnoën → Plœmeur", or "Loop from Nantes" when it ends within 2 km
  of its start; nothing indoors), name, and badges (gear, race, commute, private,
  KOM or top 10 trophy, number of riders; a 100 km day's "100 km+" badge has the same moving
  ring as its thumbnail in the lists). Another activity opens at the top of the page. **Refresh** fetches it from Strava again; **Strava** opens it.
- **Duplicate** (any activity with recorded data, not a manual entry) copies the ride to the
  day and start time chosen, where it was ridden (today at its own time by default), for a
  ride done again the same way with nothing recorded, a commute say: its data streams move
  to the new start and it goes up to Strava with its name and description, and the gear
  and commute flag picked in the dialog (the ride's own to start with), kept off followers'
  feeds, then opens. Not when the copy would end in the future.
- The name has a pencil to rename it, and, when it has no emoji, a button that opens the
  editor with a suggested name (the name most given to the same route, or the name with an
  emoji not used yet). The gear badge is a menu to move a ride to
  another bike (or a run to other shoes, or to none; retired gear only when it is already
  on it). A commute shows a Commute badge and a private activity a Private badge, which
  cannot be changed here: Strava does not let apps change either. Both edits are saved on
  Strava, which needs write access (a login after Statva asked
  for it), and in the stored copies.
- **Map** of the full track (the summary track until the details are in), with the photos
  where they were taken (a thumbnail per spot, with how many when several; a click opens it).
- **Figures**: a strip of large numbers (distance, moving time with the elapsed time,
  climbing with its gradient and, for rides and runs, a terrain tag from Flat to
  Mountainous graded against the rider's rides or runs, speed with the max, normalized
  power with its zone), then a list, a line each, two columns on a wide screen: average
  power with the weighted, max power, intensity, heart rate with the max, suffer score, stops (total
  time and how many), cadence, calories, temperature, and kudos, achievements and PRs on
  one line. Zones show as a dot in their colour. Anything missing is left out.
- **Photos**: all of them, fetched from Strava on open; one opens full size.
- **Comments**, when the activity has some: who wrote each and when, and a box to answer.
  Strava lets apps read comments but not post them, so the box copies the text and opens
  the activity on Strava to paste it there.
- **Notes**: the description and the private note, each with a pencil to change it (or
  write one), saved on Strava. When Strava answers but keeps a note as it was (apps may
  not be allowed to write it), nothing changes in Statva and the rider is told to edit it
  on Strava. **Heart rate zones** (time in each of
  the rider's zones from Settings, worked out from its heart rate points, moving time only:
  Strava gives its own zones to subscribers only), **stops** (outdoors: from its recorded points, fetched from Strava when
  it opens, every stop of 3 minutes or more, where the rider was not moving or the device
  paused itself: an amber square where it began on the map, bigger when longer, with how long
  and when; their number and total time with the figures; gaps in the daylight bar),
  **daylight** (outdoors, above the notes on a phone: sunrise and sunset where it started, at its local
  time, how long before sunrise it started or before or after sunset it finished, and the
  same daylight bar as Ride weather) and **recorded with** (device, power meter or not).

---

## 5. Bike, parts and maintenance

### 5.1 Events
An event is something that happened to a bike on a date.

| Type | Extra fields | Wears out? |
|---|---|---|
| Chain | which chain (an id, emojis in practice) | yes, per stint |
| Cassette | brand, model, range | yes, summed over every stint |
| Tire | brand, model, width | yes |
| Brake pads, brake bleed, battery | none | yes |
| Saddle | brand, model, width | no |
| Puncture | none | no, one-off |
| Fall | description | no, one-off |

### 5.2 Log flow
1. Pick what happened from a grid of the 9 types (skipped when opened from a part).
2. Confirm. The date (today), the bike and the part are already filled in:
   - for a chain, the least used chain of the set is preselected (not the one on the
     bike, not retired ones), with each chain's total km;
   - for tires, cassettes and saddles, the last 3 parts fitted are offered as chips, with
     "Something else" to type a new one.
3. A toast confirms, with **Undo**.

On a phone the dialog opens from the bottom, with thumb-sized buttons.

### 5.3 Gear page
- A chip per bike, the main bike first (retired bikes and shoes behind a **Retired gear** toggle); figures for distance, this year, rides,
  events.
- **Parts**: every wearing part's distance since fitted against its expected life, as a
  bar (green, amber from 80 %, red from 100 %), most worn first, with the fitting date,
  weeks left at the pace of the last 8 weeks, and a **Replace** button.
- Expected life is the part's limit from the settings (by default chain 400 km per stint,
  tire 8000 km, cassette 30 000 km over all its stints), otherwise the average life of the
  earlier parts of that type on that bike.
- **History**: every event, newest first, grouped by month, each removable (with Undo).
- **Chain rotation**: one bar per chain split into stints, current chain in orange, next
  chain in green, km left before the current one is due, and a line at the average life
  of retired chains.
- **Parts, stint by stint**: distance or D+ per stint for each part type.
- **Timeline**: a Gantt chart of each part's time on the bike, with falls and punctures.
- **Running costs**, on the bike set for costs: cost per km and per hour month by month,
  monthly spend as bars, an option to skip the oldest months, and the expenses list.
- **Running shoes**: each pair in service, its km against how far a pair lasts (Settings,
  700 km by default), with weeks left at the pace of the last 8 weeks. With the toggle, retired
  pairs follow, dimmed and marked retired.
- **Tyre pressure**: front and rear in bar (psi underneath) from Frank Berto's 15 % tyre
  drop (fit: psi = 600 × wheel load in lb / width² + 0.75 × width − 25), on the total weight
  (rider, the bike's weight from Settings, kit) split 45 % front and 55 % rear, the width of
  the latest tire change ("28", or "30/32" for a front and a rear width), and 8 % lower for
  tubeless. Below 23 mm it warns the rule reads high. It lists those inputs for a
  cross-check on SILCA's calculator, and keeps the pressures the rider actually runs, in bar.

### 5.4 Costs
An expense has a date, an amount (negative for a sale) and a description.

---

## 6. Stats

**Totals**: chips for All and each sport chosen in the settings, and a period (this year,
12 months, all time). It shows activities, distance, time, climbing, longest and average
speed. For rides it adds the Eddington number (with the days needed for the next one),
the club's rides, and the yearly goal: km done, a mark for today, and where the current
pace ends up.

**Charts**, in tabs (only the open tab is drawn):

| Tab | Charts |
|---|---|
| Training | Power curve by year, time in power zones week by week, threshold power (with a form to add an FTP test), aerobic fitness (normalized power per heartbeat), heart rate drift on long rides, heart rate and power per ride, suffer score per period and per ride, cadence per ride |
| Volume | Distance, activities by sport, moving time, climbing, calories, per day, week, month or year |
| Commutes | Routes (same name 3 times or more, with speeds and what a car would have cost), commute distance, commute speed |
| Running | Best times from 1 km to the marathon, year by year, from Strava's best efforts |
| Gear | Distance, time and climbing per gear, average speed per bike |
| Eddington | Eddington number over time, days over each distance |
| Other | Solo or in a group, swims per pool, tennis per court |

Pools and courts are read from activity names (`Natation <pool>`, `Tennis <court>`).

---

## 7. Records

Reads only the stored activity details, never Strava, so it can be opened as often as
you like. An activity whose details are not stored yet does not count.

1. **Totals**: distance, time, climbing, activities, calories, kudos, work (MJ).
2. **Milestones**: rides over 100, 150, 200 and 300 km, and over 1000 m of climbing.
3. **Year in review** (any year): totals, new explorer tiles, biggest day, longest ride,
   most used bike, best month, most kudos, top emojis, first and last activity.
4. **Per year**: distance and climbing. **Season pace**: cumulative km by week over 4
   years. **This year vs last year**, up to the same day.
5. **Where the wheels went**: every track on a map, the explorer tiles (zoom 14, about
   2.4 km wide), the biggest square of explored tiles, and the yard (the biggest connected
   group of tiles whose 4 neighbours are all explored, as Squadrats defines it).
6. **Latest photos**: 12, linked to their activity.
7. **Eddington**: days over each distance, days needed for the next number, per year.
   **More Eddingtons** (as VeloViewer counts them), each with what the next one needs:
   climbing (E days of at least 20 × E m), minutes (E days of at least E minutes ridden),
   kudos (VeloViewer's K-Index: E activities with at least E kudos) and riders (E rides
   with at least E riders, as Strava matched them). **Dark rides**: outdoor rides started
   before sunrise or still out after sunset where they started (sun times from the usual
   solar formulas), in all and this year, their share, and the latest.
8. **Month by month** grid, and a **calendar** of one square per day shaded by distance.
9. **When you ride** (weekday by hour) and **streaks** (longest and current runs of days
   and weeks, longest break).
10. **The fleet** (distance per gear, activities per sport), **threshold power** over
    time, **start hour**, **weekday**, **ride length**.
11. **Hall of fame** (top 3 each, skiing left out): longest, most climbing, hilliest,
    fastest, strongest (normalized power), hardest, most PRs, coldest, hottest, earliest
    start, most kudos, biggest group.
12. **Maintenance and running costs**: events per type, spend, cost per km, PRs, KOMs,
    photos, rides with power, solo rides, commutes and CO2 not driven, indoor rides,
    weekday vs weekend, typical stop, days out, biggest week and month,
    Everests climbed, times around the Earth.
13. **Conditions**: average heart rate, temperature, recording devices (a device opens
    the Activities list filtered on it).

---

## 7.5 KOM hunt

The segments the rider has done, to find the records within reach. Strava gives apps no
leaderboard, so there is no place beyond the top 10 an effort may land in: the gap between the
rider's best time and the fastest time anyone set (the KOM, the QOM for a woman) is what ranks
them.

- **At a glance**: records held, segments within 5% and within 10% of the fastest time, and
  how many segments there are (with how many have their fastest time read, while it fills).
- **The list**, the closest first, the records held leading it with a crown and their time.
  The podium rows carry a tint of their medal (gold for a record held, silver for 2nd, bronze
  for 3rd). Each row: name (opens the segment on Strava) with its sport's icon
  (a bike, a runner...); town, length, grade with an arrow up, level or down (2% either way is flat), tries, how many
  people did it, the day of the rider's best time ("best 14 May 2023"); the gap as a share of the record and in
  time, the one the list is ordered by first (green within 5%, orange within 10%), with the rider's place beside it as an
  orange badge: "2nd of 3,749" when it was read from Strava's own segment page (below), else
  "4th" when an effort landed in the top 10, the only places Strava tells apps (a first place
  of the day that someone has since beaten shows no place: the rider is second at best); the rider's best (opens that activity) against
  the fastest time, and for rides the two speeds. 50 rows, then "Show more".
- **Search**: a box over the filters keeps the segments whose name or town holds every word
  typed, whatever the case or accents (for the visit only).
- **Filters**, kept on the device. Always shown: climbs, flat or descents (all by default),
  where (anywhere, "Near me": segments starting within 25 km of the device's position, asked for
  then and shown as a blue dot on the map, or one of the 60 towns with the most segments, with
  their counts), and the order (closest in %, closest in seconds, most ridden, best place; segments equal
  on it, those with no place say, go by the closest in %).
  Behind a **Filters** button, which counts the ones in use: places (every place, without the
  1st places, only the 1st places, in the top 10), sport (when there is more than one), length
  (under 1 km, 1 to 5 km, over 5 km), "100 people or more" (a record means little where few
  went), and Clear.
- **The map**: the 60 closest of the list, a dot where each starts (same colours) and a line to
  where it ends; a dot's popup gives the gap and the link. A click on a row picks its segment:
  the map goes to it and draws its real shape in orange (one Strava read, a straight line until
  it comes), the row is marked, and a second click lets go. A click on a dot picks it too and
  brings its row into view. On a computer the map stays in view while the list scrolls. A button under the zoom ones asks
  the device where it is, goes there and marks it with a blue dot.
- **Where it comes from**: each activity's details list its segment efforts; Statva keeps, per
  segment, the best time, the day and activity it was set in, the tries and a top 10 place
  (segments Strava flags as hazardous are left out, as it ranks nobody there). The fastest time
  is one Strava read per segment, which also gives how many people did it and the rider's own
  best and tries as Strava counts them (these win). A segment within 15% is read again after
  30 days, the others after 120, a new or improved one as soon as there is room: top 10 places
  and better times first, then the segments ridden most often, down to those ridden once; one Strava no longer has is dropped.
- **Places beyond the top 10**: Strava's API refuses apps the leaderboard, but its segment page
  tells a logged-in member their current place and out of how many. Statva shows a place noted
  from there (`places`, by segment id: place, out of how many, when read), which wins over the
  top 10 place of the day. Nothing in Statva reads Strava's site: the owner's places are noted
  from their own browser, on request, for the closest segments.
- **Filling in**: activities stored before the hunt hold no efforts, so each is read from Strava
  again, newest first (indoor, virtual and typed-in ones are skipped). This rides on the backfill
  (11.3), 6 activities and 18 fastest times per call (a call stops reading after 40 seconds, inside
  the 60 its function is given in `vercel.json`), within 90% of Strava's limit: about 900
  reads a day, so a long history takes about a week. While the page is open it keeps asking,
  shows what is left, puts the segments each call changed (the call's answer names them) into its
  list without loading it again, and waits for the next quarter hour when the limit has no room. A call
  that fails (no network, the computer asleep) is tried again a minute later.

---

## 8. Training calculations

- **FTP tests**: date, weight, FTP. The FTP at a date is the latest test before it.
- **Normalized power**: worked out on the server from the power stream the way Sauce for
  Strava does (one-second series, 30-second rolling average, stops left out, nothing
  under 5 minutes), only for rides with a power meter. A setting reads it from the
  private note instead (`NP: 245`) where the server has none.
- **Power analysis**, stored with the details: normalized power, best power over 10
  durations (5 s to 1 h), moving time in 25 W bands, and heart rate drift (power per
  heartbeat in the first half against the second, rides over an hour).
- **Intensity**: Statva's normalized power against the FTP of the day (Strava's weighted
  power until the normalized power is in), on rides only.
- **Zones**: heart rate zones from bpm thresholds in the settings; 7 power zones as
  Coggan percentages of FTP.
- **Calories**: from kilojoules when Strava has them, otherwise estimated for runs and
  swims from duration, distance, heart rate and body weight.
- **Training load** on Home is Strava's suffer score.

---

## 9. Settings

Stored settings sit on top of defaults, so a new rider sees a working app at once.
Changes are kept as a draft until **Save**.

| Section | Settings |
|---|---|
| Bikes | Main bike (default: Strava's primary bike), the bike running costs follow, retired bikes, each bike's weight and whether it runs tubeless, the weight of kit carried |
| Parts | Life limits (chain per stint, tires, cassette, brake pads, battery), retired chains, how far running shoes last |
| Ride rules | For recurring rides: where they turn around (and how close), the longest they are, weekdays only, then the name, commute flag and bike they get |
| Goal and sports | Yearly riding goal, car cost per km, the sports Stats shows |
| Body | Weight, heart rate zone thresholds |
| Club | On or off, club name, the club's website, groups marked by emojis or words, other group-ride words |
| Display | Language for dates and numbers, where maps open, normalized power from notes, point out activities without an emoji |
| Labels | Add, change or remove labels |
| Account | Export my data (JSON of settings, labels, events, expenses, FTP tests), leave the demo, disconnect from Strava (deletes everything Statva holds) |

**Labels** are a key-to-text dictionary that renames anything: gear, metric keys, event
types, sports, periods, weeks, pools. The rider's labels win over gear names from Strava,
which win over built-in defaults (emojis for columns, parts, sports and periods).

## 9.5 Ride weather

The weather on a ride still to come, as Epic Ride Weather shows it.
- **Route**: one of the rider's saved routes on Strava (private ones need the `read_all`
  scope, so a rider who logged in before it logs in again), or a Komoot tour. With
  `KOMOOT_EMAIL` and `KOMOOT_PASSWORD` set, the owner (the first athlete allowed) picks one
  of their planned tours: the server logs in the way Komoot's apps and community tools do
  (Komoot has no open API) and keeps only the session key Komoot gives, logging in again
  when it runs out. Otherwise, or with "Paste a link…", a tour link: a public tour, or a
  private one through the link its Share button gives, read straight from the browser. Or a
  route of prendslaroue.fr's GPX tool from its link (`/gpxtool/<id>`): the server reads its GPX
  file (the site does not let other sites read it from the browser), the track or else the
  route, with its name and heights.
- **Start**: a day from a list of the next 15, written in Statva's language (a date input
  would show the device's own format), and a time from a list every 15 minutes, for the same
  reason (the next full hour by default), and **The other way round**, which rides the
  route from its finish (timing, climbs, wind and forecast follow; shared too). The
  Strava and Komoot choices carry their logos, Prends la roue a bike.
- **Pace**: fitted on the rider's outdoor rides of the last two years, half to twice the
  route's length (all of them under 5 such rides): moving time = a × distance + b ×
  climbing, by least squares. So each part of the route takes its length at the flat
  speed, plus the rider's own cost per metre climbed. A slider (10 to 45 km/h) shows the
  average speed this gives on the route; another average picked there scales the whole ride
  to it, still slower on the climbs, until "Back to yours" (25 km/h without enough rides).
- **Stops**: time off the bike on a slider (5 minutes a step, up to 3 hours), an eighth of
  the riding time by default (30 minutes in 4 hours) until moved ("Back to <default> min"). They
  are spread evenly along the way, so the rider gets to each point later and the forecast
  is read then; the wind's cost still comes from the riding speed. The finish shows them
  ("+ 39 min of stops · finish at 16:48").
- **Forecast**: Open-Meteo (no key), hourly, at a point about every 4 km (40 at most),
  read between the two hours around the time the rider gets there.
- **Shows**: the route's name, the towns it starts and ends in ("Nantes → Clisson", or "From
  and back to Nantes"; from OpenStreetMap's Nominatim, no key, in the page's language, left
  out when it knows none), day, start and finish, and where it comes from (its page on
  Strava, Komoot or prendslaroue.fr, with the logo; never a private share token); then distance (a loop, or
  how far from the start it ends), elevation (climbing with its terrain tag, Flat to
  Mountainous, graded as on an activity's page; metres per km, highest point), moving
  time (and the time back), average speed, temperature and feels like (lowest to highest), rain (highest
  chance and mm per hour, average cloud cover), wind (average speed, its usual direction
  with an arrow the way it blows, strongest gust), and the share of the route into a
  headwind and with a tailwind (over
  5 km/h along the way). The map has the route coloured by the wind, red against, green
  behind, gray across or light, the distance and the time the rider gets there every 5 to
  100 km (about 10 marks, plain text), and about 10 slim arrows pointing where the wind goes,
  in paler shades of the same colours, their length in proportion to the wind (2.4 px per
  km/h, 16 to 96 px), its speed under each.
  Under the figures, the ride at a glance like a weather app: the start, every full hour
  (every two past 10 hours) and the finish, each with the sky where the rider is then (rain,
  rain likely, cloudy, some clouds, sun or moon), the temperature and the wind, its arrow
  pointing where it blows (as long as the wind is strong), red against, green behind.
  The name, places and times head the advice (below), which comes first; then the map, on a
  wide screen beside the figures and that row; then charts
  against the time of day: temperature and feels like; chance of rain and cloud cover in %,
  with how hard it rains as bars on the same height, read in words on the right (very light,
  light, moderate, heavy, very heavy, from 0.5, 2, 5, 10 and 20 mm per hour; the mm per
  hour in the tooltip); wind, gusts and the part
  against the rider; and altitude. The altitude comes from the route itself, not the forecast
  points: every point, or the lowest and highest of each of 300 stretches on a long route, on
  a scale fitted to the route's own heights, coloured by the slope uphill over 100 m either
  side (grey under 3 %, then yellow, orange, red and dark red from 3, 6, 9 and 12 %), with a
  key under it and the slope in the tooltip.
- **For this ride**, once the forecast is in:
  - **Weather** (first): the ride's weather as one big emoji and a word (Rain, Showers
    likely, Windy, Overcast, Mostly cloudy, Partly cloudy, Mostly sunny, Sunny), by the same
    rules as the shared page's heading.
  - **Wind**: the minutes it costs (or saves) at the same effort. Each stretch between
    forecast points is ridden at its speed without wind, then at the speed the same power
    gives into the wind along it (a typical rider: 85 kg with the bike, CdA 0.32, Crr 0.005).
  - **Best start**: the start 3 hours either side (by the hour) with the least rain and wind,
    when it beats the chosen one by 3 minutes of wind or 20 points of rain chance.
  - **The other way round** (loops only, start and finish within 2 km): the wind cost
    ridden the other way, at the same forecast points.
  - **Daylight**: sunset where the ride starts, and whether it ends in the dark or starts
    before sunrise. Under it, the day as a sky from night to night (dawn, day, the warm hour
    before sunset, dusk), the ride framed on it, and the sunrise and sunset times.
  - **Rain on the way**: from the first km to the last where rain is likely (40 % chance
    or 0.3 mm per hour), with the times, or dry.
  - **What to wear**: from the coldest feels like on the way, plus a rain jacket when rain
    is likely and a word on gusts over 45 km/h.
- **Where am I**: a button on the map follows the phone's location while out on the ride: a
  blue dot with its accuracy, kept in view (centred once, then moved only when the rider
  leaves the view), and how far along the nearest point of the route is ("km 42 of 91 · 49
  km to go", the share done and the climbing still ahead), against the plan at that point (on time within 2 minutes, or how far behind or
  ahead, stops included). Over 300 m from the route, it says how far off it is instead.
  On the route, a blue "You" line marks that moment of the plan on every chart. Pressed
  again, or on leaving the page, it stops.
- Pointing at a chart marks that moment on the map with an orange dot, and the four charts
  show the same moment together (each its point closest in time).
- The heading is taken over the next kilometre, so a hairpin does not swap head and tail
  wind. The choices of source, route and link are kept on the device.
- **Share** makes a link (`/w/<id>`, on Statva's own address, so it opens in the app when
  installed) to copy or send through the phone's share sheet. It keeps the route (at most 800 points), its name, start, pace and stops on the server for
  15 days;
  anyone with the link sees the same page without logging in, with the forecast fetched
  fresh when they open it, in English (UK): English words, day, month, year, 24-hour clock.
  Its heading and tab show the ride's name after one emoji for its
  weather, once the forecast is in: 🌧️ when rain is likely at 30 % of the forecast points,
  🌦️ when likely somewhere, 💨 for wind of 30 km/h on average or gusts of 55, else the
  average cloud cover (☁️ from 80 %, 🌥️ 55, ⛅ 30, 🌤️ 10, ☀️). They can change the day,
  start, speed, direction and stops there (starting from the shared ones, with "Back to the
  shared speed"); that stays on their page, never in the link. After a change to the
  route, day, start, speed, stops or direction, the link stays, greyed, and Copy or Send
  makes a new one with the changes (bookmarked like any of the rider's shares). The demo
  has no Share button.
- **Bookmarks**: a shared page shows a ☆ Bookmark button, and a link back to Ride weather,
  only to a logged-in rider (they show once their bookmarks load). The rider's own shares are bookmarked when made. Ride weather lists them under
  **Upcoming rides**, soonest first, with a cross to remove each. One opens inside Ride
  weather (`/weather?ride=<id>`, the menu still there) with its own day, start, speed, stops
  and direction to change, its link to copy or send, and "Your routes" to go back. Changes
  made there are saved to that same link a moment after the last one ("Saved" under it),
  so anyone with it sees the ride as it is now; only the rider who made a link may change
  it (links from before makers were kept: any rider). A bookmark goes for good when its
  link expires or a day after its start.

---

## 10. Club detection

Off until the rider sets a club.

- A club ride is one whose name contains the club name.
- Its group is read from the name (`Club #42 C1`), unless a group's marker sits in the
  name, description or private note (for example 🏴‍☠️ or the word "pirate" for a Pirate
  group).
- The finish place is read from a note line starting with `Finish`.
- A group ride (solo vs group chart) has more than one athlete, is a race, or has one of
  the group words in its name.
- The session number is the `#672` in the name: the club's own count of sessions.

### 10.1 Club page
Named after the club, with a link to the club's site when one is set, the month of the
first session and the usual weekday. It waits for the whole activity list before showing
figures.

**The club's calendar.** When the club's website is its team page on pedalons.fr
(`https://www.pedalons.fr/equipes/<team>`), the server reads the team's published rides
(number, local day, groups out, finish place) from the site's public API, the whole history
in a few pages of 200, and keeps them, reading them again at most every 6 hours. Posts,
drafts and deleted rides are left out. A series written under the club's initials
("NP #411") or in another case ("RAYMOND RIDE #42") counts as the same series. A ride
counts as ridden when a session has its number, or else falls on its day. No other site
is ever read. When the calendar lists other numbered rides the rider has done too (the
Sunday "Raymond Ride"), a switch at the top shows the whole page for either series.

- **Figures**: sessions ridden of those held since the first one (from the calendar;
  without it, from the session numbers), km and the share of all riding km, climbing,
  time, and the sessions and km of this year.
- **Attendance**: the current and longest run of weeks in a row with a session (this
  week does not break the current run until it is over), sessions missed of the last 8
  held, and a strip with one cell per week, a row per year, each filled cell opening its
  session. With the calendar, a week without any session held is outlined and neither
  breaks a run nor counts as missed.
- **Missed sessions**: from the calendar, the latest 8 (or all), with their day, finish
  bar and groups out.
- **Sessions**: the latest 8, with their route, group, finish place (from the notes, or
  else the calendar), riders, km and speed, and a link to all of them in the activities
  list, searched by the series' name.
- **Groups**: sessions, average riders, speed and power (rides with a power meter).
- **Bikes**: for each bike ridden to the club, its sessions, km, years used, average
  speed and power, and a bar for its share of the sessions.
- **Group size**: riders Strava matched on the same ride (1 counts as unknown), on
  average, the biggest ride, and month by month over the years.
- **Session records**: fastest, longest, hilliest, most power, hardest, most kudos,
  coldest, hottest, each opening its ride; PRs, achievements, kudos and photos in all.
- **Where it finished**: the 10 most visited finish places, from the notes or else the
  calendar, spellings of one place counted together ("Caf'K" and "CafK").
- **Routes**: every session's track on one map, with the 5 most used starts sized by use.
- **Charts**: sessions per period, speed and power, heart rate and power.

---

## 11. Server and data

Who talks to whom, and what happens when a part fails, is in
[docs/how-it-works.md](docs/how-it-works.md). This section holds the routes, the fields and the rules.

### 11.1 Server routes
Serverless functions in `api/`: 7 of the 12 the Hobby plan takes per deployment (a test
fails above 12), so related routes share one. `api/auth.ts` answers every `/api/auth/<step>`
(vercel.json rewrites it to `?step=`), `api/sync.ts` also backfills, and `api/activity.ts`
also merges, copies and shares rides. All but login, callback, the webhook and reading a
shared ride need a session.

| Route | Does |
|---|---|
| `GET /api/auth/login`, `/callback` | Strava OAuth: consent page, then code for tokens and session cookie |
| `GET /api/auth/me`, `/logout` | Logged in or not (and the session starts over, so it never runs out on a browser in use); clear the cookie |
| `POST /api/auth/disconnect` | Revoke access on Strava, delete the rider's data and tokens |
| `GET /api/strava` | Call Strava for the rider, on a short list of allowed paths; the profile is kept and served when Strava does not answer |
| `POST /api/store` | Read and write the rider's own data |
| `POST /api/sync` | Bring the rider's stored activities up to date, quickly |
| `POST /api/sync?step=backfill` | Fill in the details and power data of a few older activities, then the KOM hunt's segments (7.5) |
| `POST /api/activity?id=` | Fetch one activity again and store it |
| `GET /api/activity?action=komoot`, `&id=` | The owner's planned Komoot tours, or one with its points (9.5) |
| `GET /api/activity?action=gpx&id=` | A route of prendslaroue.fr's GPX tool, with its points, read from its GPX file (9.5) |
| `POST /api/activity?action=share`, `GET ?action=share&id=`, `PUT ?action=share&id=` | Keep a planned ride for a share link (15 days); read it, with no login; change it behind the same link, by its maker (9.5) |
| `POST /api/activity?action=copy&id=` | Copy a ride to the day and time given (`{date, time}`, today at its own time by default), on Strava and in Statva (4) |
| `GET, POST, DELETE /api/activity?action=merge` | Merge activities into a new one on Strava (3.5); the merge Strava refused, uploaded again or forgotten |
| `GET /api/club` | The club's calendar from its team on pedalons.fr, read again at most every 6 hours |
| `PUT /api/activity?id=` | Rename an activity, move it to other gear, or change its description or private note, on Strava and in Statva (422 when Strava keeps a field as it was) |
| `GET, POST /api/webhook` | Strava's subscription check, and its events |

### 11.2 What comes from Strava

| Call | Used for | Cost |
|---|---|---|
| `GET /athlete` | Name, gear | 1 per visit |
| `GET /athlete/activities` | The activity list | 1 per 200 activities for the history, then 1 per sync |
| `GET /activities/{id}` | Details: notes, photo, calories, KOMs, device, full track | 1 per activity, again on a webhook event or Refresh |
| `GET /activities/{id}/streams` | Power analysis, merges, copies; on the activity page its stops and heart rate zones | 1 per activity with a power meter, 1 per merged part or copy, 1 per page open |
| `POST /uploads`, `GET /uploads/{id}` | Merges, copies | 1 upload and a few status checks each |
| `GET /activities/{id}/photos` | Activity page | 1 per page open |
| `GET /athletes/{id}/routes`, `/routes/{id}/streams` | Ride weather (the rider's own routes only) | 1 per page open, 1 per route picked |

Strava ids are 64-bit, more than a JavaScript number holds exactly, so Statva keeps every
Strava id as a string. Strava's `id_str` covers activities and athletes only, not webhook events
or uploads, so the server puts the ids in quotes in Strava's JSON before parsing it
(`api/_lib/strava-ids.ts`), and the browser gets them as strings through the server. Activities
stored with number ids are read back with string ids.

### 11.3 Sync
- The app syncs on every visit and on Refresh. The first syncs page through the whole
  history, a few pages per call, and the list fills up after each. After that a sync
  fetches what started since the newest known activity, minus a month for late uploads.
  The app then reloads the newest 20 stored activities, which also takes out of the list
  the ones among them deleted on Strava (the webhook removes them from the store).
- A sync also fetches the details of the activities that are new (up to 10), and answers.
  The app then puts just those details into what it has loaded, rather than reloading all,
  and reads the newest 20 stored activities, so one the webhook stored before the sync
  (which then finds nothing new) still shows at once.
- After each sync the app asks for a backfill without waiting for it: the details of a
  few older activities (newest first) and the power data of a few that lack it. Its
  details are merged in the same way when it ends. With room left, it then fills in the KOM
  hunt (7.5).
- Strava's read limit is shared by every rider of the app (100 calls per 15 minutes and
  1000 a day, twice that after the upgrade to 10 athletes). The server records the usage
  Strava reports; the backfill (details, power, the KOM hunt) stops at 90% of either window,
  which leaves the rest for visits and the webhook.

### 11.4 Webhook
Strava calls it when an activity is created, changed or deleted, and when a rider
disconnects. These calls are not signed, so nothing trusts the event: other athletes and
ids that are not Strava's are ignored, an activity event fetches the activity again (removed
if Strava answers 404), and a disconnect is checked with Strava before the tokens are dropped.
The data stays (Disconnect in Settings deletes it): once the API access lapses, the check
fails for anyone.

On a new activity (and on one a sync brings in after the history is in), the rider's ride
rules apply: a pedalled ride, short enough, on a weekday if asked, whose farthest point
from its start is by the rule's place, gets the rule's name (only if its own has no
emoji), the commute flag and the bike, on Strava and in Statva. Only the first time it is
read, so a change made on Strava later is never undone. Strava does not let apps change the
commute flag, so that part is left out where Strava keeps it; what it takes (name, bike) is
stored. A merge Statva uploaded (a merge, 3.5, or a copy, 4) is left as the rider set it up.

### 11.5 What Statva stores
Upstash Redis hashes. Each rider's data sits under `athlete:<id>:<name>`. The store route
adds that prefix itself, so no request can reach another rider's data or the tokens.

| Name | Holds | Written by |
|---|---|---|
| `activities` | Summaries for the list (no notes, photos or full track), without the Strava fields nothing reads | server |
| `details` | Full activities, cut down (no splits or laps, none of the Strava fields nothing reads, segment efforts reduced to the KOM rank, the full track without the light one the summary holds), with the power analysis | server |
| `sync` | History progress and the newest start time | server |
| `power` | Activities whose power is worked out (0 without a power meter) | server |
| `club` | The club's calendar read from its website, and when it was read | server |
| `segments` | The segments ridden: best time, tries, fastest time known (7.5). Each is a list of values in a fixed order (no field names, places to a metre); the store route serves them by field name | server |
| `events`, `labels`, `ftp_tests`, `expenses`, `settings` | What the rider enters | rider |
| `places` | The rider's place on a segment, noted from Strava's page (7.5) | rider |
| `merge` | A merge Strava refused, with its file, until uploaded again or forgotten | server, never read by the browser |
| `profile` | The rider's Strava profile (name, gear, FTP), as last read | server, served by `/api/strava` |
| `ride-bookmarks` | The shared rides the rider bookmarked, by id | server, served by `/api/activity` |
| `activities-changed`, `details-changed` | When each activity and its details last changed or were removed, by id, so a browser that keeps them reads only what is new to it | server, served as the changes since a time |
| `segment-activities`, `segment-due` | The activities whose efforts were read, and when each segment's fastest time is due | server only |

The rider can read every name but the server-only `merge`, `profile`, `ride-bookmarks`,
`activities-changed`, `details-changed`, `segment-activities` and `segment-due`,
and write only their own six. Shared keys:
`strava_tokens` (every rider's tokens, never reachable from the browser),
`strava:usage` (the app's rate limit usage), `ride-share:<id>` (a ride shared by link and
its maker's id, gone 15 days after it was made or last changed; anyone with the id reads it,
without the maker) and `komoot_session` (the owner's Komoot
session key, never the password, never reachable from the browser).

The browser also keeps the rider's activities and their details as last loaded (IndexedDB
`statva`, one entry per athlete, saved once the whole list has arrived and again after each
change), with the time they were last up to date. A visit shows them at once, then reads only
what changed since: the list's after the first sync, the details' when a page needs them.
Logging out or disconnecting deletes them from the browser. In a private window or with storage
blocked, the app loads from the server as before.

A service worker (`sw/sw.js`, written into the build with the list of its files and an id that
changes with them) keeps the page and every file of the build on the device, the fonts outside
Latin only once a page needs them. So the app opens at once, and with no network at all: the
login check then falls back to the rider of the last visit (kept in localStorage, forgotten on
a 401), the activities show from IndexedDB, and what needs the server says "No connection to
Statva". An answer that is a page and not data (a Wi-Fi login) is an error, never data shown.
The `/api/` calls always go to the network. The files under `/assets/` are cached for a year
(their names change with their content), and the fonts (Inter, Space Grotesk) come with the
app, not from Google.

The app keeps itself current: a new deploy is a new service worker, which installs in the
background (copying the files that did not change from the build before), takes over and drops
the old files. The page then reloads into it at once while nothing was tapped yet, else when it
next comes back to the front. Each return to the front (at most once a minute) checks for a new
deploy, and a page left open across a deploy that asks for a file the deploy removed reloads. An
app on a phone's home screen could otherwise sit in memory on an old deploy for days.

### 11.6 Without Strava
Strava's API needs a paid subscription on the account that owns the app. Once it lapses,
Statva keeps working on what it has stored: the activities, their details, the profile and
everything the rider entered. A browser already logged in stays so (each visit starts the
session over), Refresh says Strava could not be reached, and what writes to Strava (rename,
gear, rules, merge, copy) fails. Logging in on a new browser needs Strava again.

### 11.7 Scripts
Run with `node` from the repo root, reading `.env.local`, for the first athlete in
`STRAVA_ATHLETE_IDS` (log in once first).

- **webhook-subscribe**: registers the webhook with Strava, or shows the current one.
- **prune-deleted-activities**: lists stored activities gone from Strava (deleted while the
  webhook was not set up or missed), and removes them with `--remove`.
- **compact-store**: rewrites entries stored before the store got leaner, with `--apply`.
- **reupload-device**: uploads rides again under another recording device, since Strava
  cannot change it (prepare, delete the originals on Strava, upload).

None is needed to run the app: the server fills in details and power data on its own.

---

## 12. Demo mode

Two years of made-up riding with bikes, parts, FTP tests, expenses, a club and 30 segments for
the KOM hunt. Dates follow
today and the same day gives the same data. A stand-in for the server answers from memory,
so anything logged lasts until a reload. Visitors enter it from the login screen; local
development runs on it, or on the real data with `npm run dev:real` (the page and the server
functions together, through the Vercel CLI).

---

## 13. Requirements

### 13.1 Security
- No secret in the browser: the Strava client secret, the tokens, the session secret and
  the database token are server-only settings (no `VITE_` prefix).
- No personal data in the code or the build. Map tiles need no token.
- Each rider only ever sees their own data (also required by Strava's terms).

### 13.2 Login
- Sign in with Strava, asking for `activity:read_all` (private activities) and
  `profile:read_all` (gear), which must be granted, and `read_all` (private routes, for
  Ride weather), which may not be. A state cookie ties the answer to the browser.
- Only athletes in `STRAVA_ATHLETE_IDS` may log in. A refused athlete has their access
  handed back to Strava at once and nothing is stored.
- The session cookie holds the athlete id and an expiry, signed with `SESSION_SECRET`.
  It lasts 400 days (the most browsers keep) from the latest visit, and is HttpOnly, Secure, SameSite=Lax.
- Tokens are refreshed on the server before they expire.
- Disconnecting from Settings deletes the rider's tokens and data; on Strava's side, the tokens only (11.4).

### 13.3 Self-hosting
- Anyone can run a copy with their own Strava app: a README with the steps, a
  `.env.example`, a one-click deploy to Vercel, Upstash Redis from Vercel's storage.
- The demo lets anyone try the app without an account, and develop without real data.

### 13.4 Phones
- Floating tab bar, swipe between tabs, one column at a time, thumb-sized buttons, dialogs
  from the bottom, pages kept clear of the notch and the home indicator.
- Installable as an app (web manifest), which opens with no network (11.5).

### 13.5 Quality
- Every calculation lives in `src/models` with tests, except the column formatting
  (`tag.ts`). The server has tests for login, the Strava proxy, sync, the store, the
  webhook and power.
- Charts follow one palette (orange ramp for periods, a fixed series order).
- Code is laid out by Prettier, with the same settings as the other personal projects
  (chords, hk): `npm run lint` fails on a file it would change, `npm run format` fixes it.

---

## 14. Out of scope

- Showing one rider's data to another (forbidden by Strava's terms).
- Searching activities by the people you rode with (Strava's API does not expose them).
- Using Strava data for AI training (forbidden by Strava's terms).
