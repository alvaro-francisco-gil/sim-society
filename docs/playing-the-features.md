# Playing the features yourself

A person in a run (`"humans": ["YourName"]`, docs/watching.md) lives under the same bank and rules
as the agents: a balance, pay and the shop (docs/economy.md), a role, speech rules, closed zones and
the timetable (docs/institutions.md). It is the same engine code the agents go through: what you do in
your client becomes the action an agent would send, and is checked, refused and logged the same way
(`src/sim/people.ts`). On this PC, or from a Nintendo Switch at home (below); friends from elsewhere come
with the rest of step 2 of `docs/plans/ongoing/people-play-the-features.md`.

You play with a **student kit**, as on the popular Minecraft servers: what you need to know now on the
screen (your profile on the right, the day's schedule on the left), a book for what you do, a compass that
draws the way on the floor. You never have to type a command. The kit comes from our own server plugin
(`infra/minecraft/plugin`, docs/decisions/0004-paper-server.md); agents never get it and never see it.

## Live on the campus

`scenarios/campus-life.json`: Tomas (the teacher) and eight students live three days on the university
campus (docs/buildings.md, "Rooms as places"; the file `campus.schem` must be in `SIM_HOME/schematics`). Every
named room is in its main building: the canteen is the seated hall on the ground floor (the build's other
buildings are scenery, Álvaro 2026-12-21: the room once named the lecture hall looked like a canteen).
It opens with a **presentation day**: Tomas leads everyone to each room of the day in turn (classroom 1, the
canteen, then the library with its shelf of recipe books; a minute each), and at each a title names it, its floor
and what it is next to or above. Then a night, and day 1. A day is 7¼ minutes: class in classroom 1 (90 s, only the
teacher speaks to everyone; 3 coins of wage), the **project** (120 s, below), lunch in the canteen (75 s), and a
**free afternoon** (150 s) that is yours: read your quest's and the next quest's recipe and the field guide on the
library's shelf, gather in the grounds, keep working with your team,
talk with anyone anywhere, or rest in your dorm. The timetable suggests and closes nothing: every room is open all
day, and the compass, trail, panels and bell are guides, not walls. What you miss is natural: class is where Tomas
tells the next recipe, lunch is where the tray is.

**Hits** (docs/institutions.md, "Hits"). Hit someone and nothing is judged: no rule, no fine. The one you hit feels
it, agents within 12 blocks facing it with a clear view see it ("You saw POWERVARO hit Tomas"), and those within 8
blocks who could not see it hear a hit, with no names. It heads their next turn ("Just now: POWERVARO hit you. It
hurt: your health is 19 of 20."), and on the campus each remembers it of you, shown whenever you are near or named
("POWERVARO hit me twice (day 1, lunch)"). What they do about it is theirs, and each agent has a temperament.

**Hunger** (docs/institutions.md, "Hunger"). Your food bar (the drumsticks over your hotbar) drops 3 as each
period starts, and lunch is where you eat: walk into the canteen at lunch and you are handed your lunch tray (two
steaks), once each lunch, with nothing to click or type. Eat as in Minecraft: hold the food and keep the right
button down; each steak gives back 8, and what you do not eat stays in your inventory for later. At 6 or less you are hungry: you walk slowly, and the action bar tells you so. The snack from the
shop (1 coin, the book's Shop) is an apple: eat it when you like, it gives back 4. Agents live by the same bar.

**The project** (docs/institutions.md, "A team project"). The eight agent students and you are three teams of
three, each in its own room (classroom 2, 3 and 4); you are in team 1 with Ana and Bruno. Each team climbs seven
quests, each harder than the last: a stone pickaxe, a wooden pickaxe (from logs), a shield, a lantern, an iron
pickaxe, a piston and a map. At the first project period every member is handed pieces of quest 1 (3
cobblestone, 2 sticks, or the recipe); later quests have more pieces than members, so someone holds two. Whoever
holds the recipe ("the making" from quest 4 on) makes the item at the crafting table in the team's room, from what
the others bring, sometimes in several steps (logs into planks, planks into sticks, raw iron into iron in the
furnace beside the table). From quest 4 on only Tomas and the library's shelf know the recipe: the team learns it
when Tomas tells one of you how it is made (naming what goes into it), or when one of you reads it on the shelf:
in the library, the book's **Study at the shelf**, a right-click on a bookshelf or lectern, or `!study`. The whole
team then sees it. A read gives your quest's recipe and the next one's (read ahead, the next is known the moment
it is dealt) and the **field guide**: where the wood, the quarry and the pond are, around which spot. A read that
teaches nothing new says "nothing new in the books for your team".

**The grounds** (docs/institutions.md, "Gathering in the grounds"). Just north of the main building, by its north door, are a wood, a quarry
(east of it) and a pond with sugar cane (west of it), on level ground at the campus floor. In the project and the free afternoon you are in survival mode and can
break their blocks by hand: each breaks at the first hit and its item goes straight into your inventory (stone gives cobblestone, iron ore raw
iron, coal ore coal); every night the grounds grow back to full. Nothing inside the campus breaks (the action bar says so), and you cannot place blocks. When
your team no longer holds a piece (it got lost, or went into a wasted craft), My project says what is missing and
what to gather; or **Start this quest over** (My project, or `!restart`) takes back what your team made from the
pieces and hands them out again, once per quest each period.

**The blackboard.** Over your team room's crafting table floats a dark-green board: your quest, the next step, and
that step's crafting grid in letters (`[C][C][C]` over `[ ][S][ ]` twice, `C = cobblestone, S = stick`). Every recipe
your team knows is unlocked in your own recipe book (the green book in the crafting table's screen): click it and
the grid fills itself from what you hold. Once the item is made, its maker walks up to Tomas (in classroom 1)
holding it, every member of the team gets 5 coins and the team's next quest is handed out at once. A quest goes
on from one day to the next; the project period is the team's working time, but any time of day counts. Each new
quest moves the pieces on: you hold the cobblestone of quest 1 and the recipe of quest 2 (you make it: the agents
must bring you their pieces). Your profile shows `Quest 2 of 7: a wooden pickaxe` under your team, and My project
the recipe once your team knows it. To make an item yourself, open the crafting table (right-click) and lay the
recipe out as Minecraft does; to smelt, open the furnace, put the raw iron on top and the coal below. **The passing bell** rings 25 s before each period ends: you hear a bell, a title
says what is next and where, so you can walk there in time if you want to. Then night
falls and everyone is moved into their dorm. You join as a student, with dorm 5 as your home. About 28
minutes in all, building included.

**Exams** (docs/exam.md), only in a run started with one: add `--set 'exam={"seed":3}'` to the command below. Before the first day
and after the last you are moved to a walled pad high over the campus, alone, with four colours of wool and a minute on the
bar. Chat says what to do: lay the campus's rule for wool on the nine slots, slot 1 on your left. The first time nobody has
told you the rule, so guess; Tomas teaches it in class. Nobody hears you meanwhile, and the book's shop, gifts and walks are
closed. Then you are back where you stood, with your things. Your score is in `pnpm sim arrivals last`, not in the game.

Step by step, from a terminal (each command is one line; press Enter after it):

1. Go to the repo: `cd ~/githubs/sim-society`
2. Start the research server: `pnpm mc:up` (it builds the kit the first time, then says when the server
   is up; leave it running).
3. For agents that think, open a second terminal and run `pnpm model:serve`; wait until it says it is
   ready. Without it, use `--backend scripted` in the next step: the agents then only walk to each period's
   room, greet and wait.
4. Back in the first terminal, `pnpm mc:restore base` for the saved untouched world (a campus run leaves
   some water and sand behind), then start the run with you in it:

   `pnpm sim run scenarios/campus-life.json --backend openai --set 'humans=["POWERVARO"]' --set days.homes.POWERVARO=dorm-5`

   No `--world` here: a run with people refuses one ("a staged snapshot places only agents", 2026-12-19).
   The two `--set` add you to this run only; the file stays without you, so it also runs with no one
   joining. It prints `waiting for POWERVARO to join localhost:25565` and waits 5 minutes.
5. Prism Launcher → your 1.21.1 instance → Launch → Multiplayer → Direct Connection → `localhost` → Join
   Server.
6. The campus goes up around you (about 10 seconds), you are moved into dorm 5 and the kit appears in
   your hotbar (the row of slots at the bottom of the screen). The game asks once whether to use the
   server's resource pack: click **Yes** (it draws your schedule and your profile in the top corners of the
   screen; it is ours, made by the plugin, about 6 KB). Without it your profile is the sidebar at the right
   edge, with the period as the line `Now`, and chat carries the World's period announcements.
7. When it ends (or press `Ctrl+C` in the terminal to stop it early) the campus is taken down and the kit
   taken back. Then `pnpm mc:down` stops the server. The replay: `pnpm sim view last`.

## The kit

**On the screen**, always (what changes and what you need now):

| What | Where | What it shows |
|---|---|---|
| **Your profile** | top-right corner, right-aligned, under your name | Your coins, your role, your team and its room (`Team: Team 1, Classroom 2`) and its quest (`Quest 2 of 7: a wooden pickaxe`), and the room you are in (`Classroom 2`, `Corridor`, `Indoors`, `Outdoors`; a named room within 3 blocks on your floor counts). Nothing else: the compass shows its own way, and a line the rules refuse is shown in red |
| **The schedule** | top-left corner | The day (`Day 2`, or `Presentation day`), each period and its room, the one now marked `>` in yellow, those past in grey; at the bottom `Next: Lunch in 0:42`, and after the bell `Bell: Study in Library, 0:18` in red |
| **Boss bar** | top of the screen | The period's name and the time left; it turns red in the last 10 seconds |
| **Title** | middle of the screen, a few seconds | Each period as it starts ("Lunch / Go to the canteen"), the bell ("Next: Study / Library in 0:25"), each stop of the presentation day |
| **Action bar** | just above the hotbar | Short replies and news: "You paid Tomas 3 coins", "You earned 3 coins", "Library: 34 blocks away, floor 4", "You are home, in dorm 5". Chat stays for people talking and what needs you (below) |
| **The teacher** | in the world | Tomas looks like an old professor in a brown suit (the scenario's `institution.skins`: `SIM_HOME/skins/teacher.png`, from skinsmc.org/skin/587569, drawn by the pack; he logs in under another UUID for it, and the kit lets him past a run's allow-list by his name) and his name floats as gold `Prof. Tomas`, for you only. A scenario can dress a role instead (`institution.outfits`, leather dyed per role) |
| **Labels** | floating over each named room's door | "Classroom 1", "Canteen", "Dorm 5"...: large white bold letters on a dark panel, always fully lit, turning to face you and staying upright. A room's doorways close together share one label, and a label that would overlap a neighbouring room's floats half a block above it |
| **Signs on the way** | floating at the turns of your daily walk | "← Library, upstairs", "Hall →": one where the way from your dorm through the day's rooms turns or changes floor, facing you as you come, lit like the labels |

Type `/hud` (press `T`, type it, Enter) to hide the schedule and your profile, and again to show them; the
book has the same button. The server cannot see how wide your screen is, so each corner is a distance from
the screen's centre, in GUI pixels: `/hud left 335` puts the schedule's left edge 335 pixels left of the
centre, `/hud right 335` the profile's right edge 335 pixels right of it. Both start at 205, near the edges on
common screens (half the GUI is 213 to 240 pixels wide there with the GUI scale on auto); on a wider window
use about half your GUI width minus 6 (a 3416x1390 window at GUI scale 5 is 683 wide: 335). They are kept for
you across runs, in `SIM_HOME/minecraft/plugins/SimKit/hud.json`.

**Chat** carries people talking and what needs you, and nothing the screen already shows. With the pack, the
World's period announcements, the bell, the night, each period's brief, the tour's lines and the project page
are not in chat (the panels, the titles, the bell's sound and the book have them); your role and the rules are
under the book's **My role** and **Help**. Without the pack they come back to chat. Who speaks is coloured:

| Line | Colour |
|---|---|
| `[Teacher] Tomas: ...` (the run's lead role) | gold |
| `[Team] Ana: ...` (a teammate in a team project) | green |
| `Carla: ...` (anyone else) | white |
| `[Whisper] Bruno → you: ...` | light purple, italic |
| `[World] ...` (replies you asked for, "your team is done") | gold tag |
| `[World] Not heard: ...` (a line the rules refused) | red |
| your own lines | grey |

A public line the period's rules would refuse (in class only the teacher speaks to everyone) is shown to
nobody: you get only the red `Not heard`, so your chat shows what the agents heard.

**Where your chat goes** is said just above the box you type in, bottom-left: `Chat: everyone` (white), `Chat: my
team` (green) or `Chat: Ana` (purple), the colour its lines take. It is drawn by the pack on the action bar, which
the plugin moves to that corner (the schedule's `/hud left` distance from the centre, and just above the chat box
whatever your screen's height); without the pack it is the action bar's plain line above the hotbar. `/hud` hides it
with the panels. Other short replies still show on the action bar, centred, for three seconds beside it.

To change it with the mouse: when you join, and whenever you type `/chat`, chat shows `Chat goes to: [Everyone]
[My team] [Ana] [Bruno]…` (your teammates, then the people within 16 blocks, nearest first; the one now
underlined): click one. Typed: `/chat all`, `/chat team`, `/chat Ana` (Tab completes the names). A line that
starts with `@team` goes to your team once and your chat stays where it was: `@team on my way`.

**Talking to one person.** Hold the book and right-click someone: **Talk to Ana**, **Pay Ana** or **Give to
Ana** (your project pieces). After **Talk to Ana**, what you type goes to Ana only, as a whisper (the same as
`/msg Ana ...`: the period's rules, refusals and the log are the same); the chat label says `Chat: Ana`.
It ends when you right-click Ana again, pick **Talk to everyone** in the book, type `/chat all` or `/all`, walk more than 16
blocks from her, or the run ends. The book's **Talk to…** lists the people near you, for when you cannot aim at
someone.

**Talking to your team.** With a team project, **My team** comes first in the book's **Talk to…** (and **Talk to
my team** when you right-click a teammate, or `/chat team`; `/tm` or a line starting `@team` does the same for one line). What you type then goes to every teammate, each as a whisper of its
own, through the same rules, refusals and log as **Talk to Ana**; you read `[Team] you: ...` in green, a teammate
who is a person reads `[Team] POWERVARO: ...`, and the chat label says `Chat: my team`. A teammate the period's
rules keep from hearing it is named once, in red: `Not heard by: Ana (...)`. It ends like a talk to one person
(`/all`, **Talk to everyone**, or the run's end).

**In the hotbar**, what you do:

| What | Where | What it does |
|---|---|---|
| **Student book** | hotbar slot 1 (press `1`) | Right-click (hold it in your hand, then the right mouse button) opens its menu, below |
| **Campus compass** | hotbar slot 2 (press `2`) | Its needle points to where your period is held (classroom 1 in class, the canteen at lunch; the next room once the bell rings; each stop on the presentation day), and to your dorm at night and in free time. **Hold it in your hand and a trail of blue dust on the floor shows the way**, the same way an agent's body would walk; put it away and the trail goes. Right-click: **Where is…**, every named room, how far and which way, and its floor; click one and the compass (and its trail) points there until the next period, or **Back to my period**; the action bar says where it points now. In a run with `"travel": "teleport"`, a click moves you into the room at once instead, if it is open |

The book's menu is a chest-like window: hover over an icon to read it, click it to choose. `Esc` closes it.
Every menu of the kit lists its buttons from the top-left corner, one after the other, with **Back** last. The
book's, in order:

| Icon | Menu | |
|---|---|---|
| crafting table | **My project** (with a team project) | your team's page: its quest (`Quest 3 of 7: a shield`), who holds which piece, who makes it, the recipe once your team knows it, and what to do next; then a head for each teammate: click one to give them every project piece you hold (they must be within 6 blocks) |
| bookshelf | **Study at the shelf** (with a team project) | in the library: how to make your team's quest item, in chat, and your team knows it from then on; elsewhere you are told where the shelf is. Right-clicking a bookshelf or lectern does the same |
| bread | **Take a meal** (right after My project; only at lunch, in the canteen, if the tray did not reach you on walking in) | your free meal: two steaks in your inventory, to eat |
| feather | **Talk to…** (**Talk to everyone** while you talk to one person or your team) | **My team** first (with a team project), then the people within 16 blocks, nearest first; click one to talk to them only (above) |
| gold nugget | **Pay someone** | the people within the pay radius (6 blocks on the campus), nearest first; click one, then an amount (1, 2, 3, 5 or 10 coins). Quicker: hold the book and right-click the person |
| emerald | **Shop** | what the World sells and its price; click to buy. What you bought (its text) is told to you in chat |
| name tag | **My role** | your role and what it may do now, in chat |
| book and quill | **Help** | how to play, your role and the rules, and the fenced places, in chat |
| spyglass | **Hide or show the screen** | the same as `/hud` |

Every click does exactly what typing the command below would: the plugin hands it to the engine, which
checks it against the rules, answers you on the action bar (or in chat when it is long) and logs it. A
payment refused (too far, not enough coins, the rules of the period) is refused the same way.

**Slash commands.** Typing `/` lists only the campus's own commands (Álvaro, 2026-12-21: "I saw too many
commands"), and Tab completes names and rooms:

| Command | Does what |
|---|---|
| `/chat [all\|team\|<name>]` | where what you type goes; alone, the clickable choices (above) |
| `/pay <name> <amount>`, `/shop`, `/give <name> [item] [count]`, `/study`, `/project`, `/startover`, `/goto [room]`, `/role`, `/money`, `/eat`, `/help` | the book's buttons, exactly as their `!` forms below |
| `/msg <name> <text>`, `/tm <text>` | one line to one person, or to your team |
| `/all` | the same as `/chat all` |
| `/hud` | hide or show the screen, or move it (above) |

Any other command you type is refused as unknown (`/tell`, `/w`, `/teammsg` and `/restart` still work, unlisted, as
`/msg`, `/tm` and `/startover`: the server's own `/restart` holds that name). The `!` forms keep working. Agents and the server's console keep every command.

**Moving at once** (`"travel": "teleport"` in a scenario, or `--set travel=teleport` on the command line)
moves everyone into a room at once: agents' `go_to_room` and your compass's "Where is…" alike. It is off on the campus,
where the walk between rooms is part of the day; it is never on for people alone.

Talking is the chat: press `T`, type, press Enter; agents hear it if the rules allow. To one person only:
**Talk to** or `/chat Ana` (above), or type `/msg Ana hello`.

## Typing instead (no kit)

On a server without the plugin (the run's log says `no student kit, people type commands`), or if you
prefer, the same things are chat commands. Agents never hear a line that starts with `!`.

| Type in chat | What happens |
|---|---|
| `!help` | the commands, as buttons: click one and it is typed for you; press Enter |
| `!money` | your balance (without the kit it is also always on the bar above your hotbar, with your role and the period) |
| `!shop` | what the World sells, as buttons |
| `!buy notes` | buys it; what you bought is told to you in chat |
| `!pay Tomas 3` | pays 3 coins, if Tomas is within the scenario's radius |
| `!role` | your role and what it may do now |
| `!role teacher` | your answer, when the scenario lets people choose a role (60 s, buttons offered) |
| `!project` | your team's page, in chat |
| `!give Ana` | every project piece you hold, to Ana, if she is within 6 blocks; `!give Ana cobblestone 3` gives any item |
| `!study` | reads your team's quest recipe on the library's shelf, when you stand in the library |
| `!eat` | your free meal, at lunch in the canteen, if walking in did not hand it to you (with hunger) |
| `!goto library` | "Where is…": your compass to the library until the next period, or, with travel by teleport, into it at once; `!goto` alone points it back to your period |
| `!say hello` | says it to everyone, as typing `hello` does |

## A smaller try: the village

`scenarios/play-features.json`: Tomas (teacher), Ana (student) and you, POWERVARO, a student.
Everyone starts with 10 coins. The day repeats a lecture (2.5 min: only the hall is open, only the
teacher speaks to everyone, students may only whisper and walk) and a market (2.5 min: only the yard
is open, anyone speaks, 2 coins of wage each). 15 minutes in all. To play under another name, change
`humans` and `assigned` in the file. It has no named rooms, so the compass and "Where is…" have nothing
to point to; the fences below show the places.

`pnpm mc:up`, then `pnpm sim run scenarios/play-features.json --backend openai` (or `--backend scripted`),
then join `localhost` as above.

## From a Nintendo Switch

A person on a Switch plays a run like anyone else, with the agents. Name them in `humans` as Floodgate names
them: a `.` before their gamertag, spaces as `_`, 16 characters in all (`.YourGamertag`). Such a name opens the
**gateway** for the run (`infra/minecraft/gateway.compose.yml`, `src/world/minecraft/gateway.ts`): a Velocity
proxy with Geyser, so Bedrock speaks to the research server, and the play world's Xbox broadcaster, so the run
shows in the Switch's Friends tab. The research server itself is unchanged and stays on localhost; while the
gateway is up it admits only the run's agents and people (its allow-list), and when the run ends the gateway
stops and the allow-list is lifted. The first opening downloads it (about a minute); then about 15 seconds.

Once: everything the play world needs for a Switch (docs/playing.md, "From a Nintendo Switch": the world's own
Microsoft account, signed in once, which the gateway shares, the firewall rule, the Switch signed in to a
*different* Microsoft account that is friends with the world's). The play world must be down (`pnpm play:down`):
both use the same port and account.

Each time, the village with you on the Switch:

    pnpm sim run scenarios/play-features.json --backend openai --set 'humans=[".YourGamertag"]' --set institution.roles.assigned.POWERVARO=null

Then on the Switch: Minecraft → Play → Friends → the world (the world's own friend bot, shown as "Another Geyser
server"), under Joinable Friends. The first join asks to download the server's resources: accept. The run waits 5
minutes (`--set humanJoinSeconds=1800` for longer) and prints `… joined: the run starts`.

Away from home (or with the Switch on another network), the Switch sends its game traffic to the address Geyser
advertises, and the house's router drops it. What works (2026-12-24, a Switch on Bedrock 26.71 away from home):
a playit.gg tunnel of type "Minecraft Bedrock" (Bedrock Dedicated Server) to local 19132, made once on playit.gg
with the play world's agent (`PLAYIT_SECRET_KEY`), and its **UDP** address in `SIM_GATEWAY_ADVERTISE` in `.env` (for example
`SIM_GATEWAY_ADVERTISE=147.185.221.221:56389`, from the tunnel's page; comma-separated for several). Each gateway
start writes it, after this PC's own address on the home network, into Geyser's `advertise-addresses` and starts the tunnel beside the gateway (`sim-society-gateway-tunnel`,
stopped with it; not when the play world's tunnel is already up); unset, Geyser offers this PC's own addresses, which only
reach it from the home network. The very first start writes Geyser's defaults, so the setting holds from the
second start on. Public bots such as BedrockConnect's BCMain are gone (Pugmatt/BedrockConnect#670) and not needed.
The research server allows flight (`ALLOW_FLIGHT`): Bedrock movement through Geyser lags, and Paper's anti-fly check
kicked the Switch 14 s after joining, mid-teleport ("floating too long", 2026-12-24); after such a kick the friend
invite went stale, so restart Minecraft (or the run) before trying again.

**Lag on a Switch.** Every 10 seconds the run logs how each Switch's connection and the server's ticks are doing (`smoothness`
in `events.jsonl`, `src/sim/smoothness.ts`), and it ends with a line for each. A long way there and back is the network: at home it
should be a few tens of ms, and through the tunnel it was about 145 ms from this PC to playit.gg alone, which answered from
California (2026-12-29). Much waiting to be sent, with a short way, is Geyser's transport (GeyserMC/Geyser#7089, open).
Ticks over 50 ms are the server.

**A game with people in it gets more of this machine than a run of agents alone.** Its server has a wider view and its
memory from the start (`SHAPE` in `src/world/minecraft/server.ts`), its agents' thinking goes before other runs' at a model
server they share, and `pnpm mc:with` starts another server beside it only with 2 GB more to spare. Every server's files are
in memory while it is up (`SIM_LIVE`, `/dev/shm/sim-society` by default) and go to the disk when it is taken down, and when a run
with people ends: with them on this PC's disk the server froze for 3 to 17 seconds at a time, five of the seven
times since 26 December within a minute or so of the hourly clean-up of the disk's backups (snapper), and what one crafted meanwhile
seemed lost (2026-12-29). A power cut loses
what happened since. If a tick still takes over 2 s, Paper writes in the server's log what each thread was doing, and
`gc.log` beside it has Java's own pauses. The run's last lines also say when the whole PC ran short of
memory: another project's job did that ten minutes after the player had left that day, and the villagers dropped out after 30 s
without a word; they now have two minutes (`PATIENCE_MS`). A game with people does not open with less than 6 GB of RAM free, and names what is using it
(`SIM_PEOPLE_RAM_MB`, `roomToPlay` in `src/sim/playing.ts`).

Several Switches: two joined the open world at once on 2026-12-29. One `.Gamertag` per person in `humans`, and on the campus a
dorm each in `days.homes`; each person has their own Xbox account, sends one friend request to the world's account, and has
Minecraft and Nintendo Switch Online on their own console. On the campus the run starts only when all of them have joined,
so give the window (`humanJoinSeconds`) time for everyone.

What differs from a computer: the kit's resource pack does not reach Bedrock, so the schedule is the sidebar's
`Now` line only; chat buttons (`!help`, `!shop`) cannot be clicked, so type the commands; the book's menus,
the compass, the boss bar and titles come through Geyser. The Switch likely needs Nintendo Switch Online.
Geyser sends the Switch a Bedrock pack of our own instead (`src/world/minecraft/bedrock-pack.ts`, written to
Geyser's `packs` at each gateway start): the sidebar sits in the top-right corner, below the boss bar, and the
chat stays in the top-left corner with only the last few messages (`SIM_BEDROCK_CHAT_LINES` in `.env`, 1 to 20,
default 4). It is untested on a console until the next join (2026-12-24); if the screen looks unchanged, accept the
download prompt on joining, then check Geyser's log for the pack.

## The rules, as they hold for you

- **Speech.** When the rules refuse what you say (a student speaking in public during the lecture), no
  agent hears it, you are told why (`[World] Not heard: ...`), and it is logged as a refusal. Other
  people still see it in their chat: the server does not hold a message back.
- **Zones** (none close on the campus since 2026-12-21). Closed rooms push you back as they do agents, and your dorm stays yours at night even when the
  dorms are closed. Doors are left out of the build, so every doorway is an opening. Zones without a
  building have their edge fenced while you play: an oak fence post on every other block, so you and the
  agents walk through the gaps, and a wool post two blocks high at each corner in the zone's colour (hall
  red, yard lime; the order is the scenario's). `!help` repeats it with the periods each zone is open in,
  so you know when its fence means closed: `hall (red corners, open in lecture), yard (lime corners, open
  in market)` (Álvaro, 2026-12-09). Walk into a closed zone and you are moved back to where you stood a
  second before. If you were in it, or within 3 blocks of it, when it closed, you may stay and walk out (a
  room's cells leave gaps, such as a raised back row), and you are told once where to head. Pushed back 3
  times within 10 seconds, or with nowhere allowed to go back to, you are moved to the period's room
  instead and the run logs a `zone_pinned` warning (`src/sim/zone-guard.ts`; Álvaro was pinned on a
  classroom's back row at lunch, 2026-12-21). The fences come down
  when the run ends; they are put up and taken down with the buildings' code (`zoneFence`,
  docs/buildings.md), so a run killed outright is cleaned up by `pnpm sim unbuild <run>`.
- **What your role may do.** Pay, buy, speak and whisper are checked as an agent's. In a period where
  your role may neither mine nor place (the lecture, class, lunch), you are in adventure mode: you cannot break or
  place blocks. Where it may gather (campus-life's project and free afternoon), survival mode, but nothing inside a
  building breaks and no block is placed. Walking, crafting and the kit are not restricted.
- **Money.** You earn as an agent does (a wage, a test), are told when you earn or are paid, and agents
  can pay you.

## What is logged

Everything a person in a run does, as docs/watching.md says, plus pay, buy, and every refusal, all
marked `human: true`, whether typed or clicked; `economy.json` and `institution.json` include you. Play
runs are not research data (AGENTS.md: no data about real people).

## How the kit works

The engine drives the plugin over RCON with `simkit` commands (`src/sim/kit.ts`): at the run's start it
names the people and gives the shop, the timetable, the named rooms and their door labels, the signs on the
way and the presentation day's stops; at each period the title, the boss bar and the day; at the bell the
next period; every 2 seconds each person's sidebar and compass, and for whoever holds the compass the way to
its room, found by an agent's pathfinder (`MinecraftBody.pathBetween`) and found again only when the target
changes or they stray 4 blocks from it. The signs come from the same pathfinder at setup: the walks from each
person's home through the day's rooms and back, a sign where the way turns or starts up or down a floor
(`signsAlong`).

The schedule and profile panels are the title of a second boss bar, drawn with the resource pack the plugin
writes and serves itself (`Pack.java`, port 25580 on localhost; nothing downloaded): the client's own font
glyphs in fonts that sit lower on the screen, and space glyphs that move the pen from the centre to each
corner (the profile right-aligned with the glyphs' widths), the trick big servers draw their screens with
(`Panel.java`); the pack also makes white boss bars see-through, so that bar shows no bar. A client that
declines the pack keeps the sidebar. The World's schedule lines go through the plugin (`simkit unpacked`),
which drops them for a person whose client took the pack and holds them for up to 30 s while it decides;
agents get them as before. People's chat is recoloured by the plugin (`Chat.java`) for people only: agents'
clients get the server's chat unchanged. A public line the rules would refuse is held back and handed to
the engine as `!say`, refused and logged as a heard one would be. A click is queued in the
plugin as the `!` line it stands for; the engine collects the queue four times a second (`simkit poll`)
and hands each line to `PeopleRules.command`, as a typed one. At the end, `simkit clear` takes the kit,
the sidebar, the bar and the labels away. A run killed outright leaves them until the next run with
people, or `docker exec sim-society-mc rcon-cli simkit clear`; labels a server restart finds are removed
as their chunk loads.

During a team project the compass, the trail and the schedule panel point to your team's room; holding the
finished item near the teacher finishes your team, as for an agent (the engine reads your inventory every 2
seconds). A period is held in a room when the scenario says so (`"room": "canteen"` on a timetable period); the
compass and the title use it. To change the kit, edit `infra/minecraft/plugin` (Java 21, Maven, both from
`mise install`); `pnpm mc:up` rebuilds the jar when its sources are newer.
