# BrowserCol Switch Edition — BC00

## Verified baseline
- README: React/PixiJS UI, TeaVM FreeCol client/server, relative static build in dist/play, IndexedDB saves.
- ui/package.json: existing UI and browser test infrastructure.
- .github/workflows/suite.yml: every pull request to main, by hand, or a ci/** branch; its jobs run side by side.
- .github/workflows/pages.yml: release tag workflow smoke checks upstream browsercol.com; do not use unchanged for fork deployment.
- CLAUDE.md: full suite required before landing; fast-forward only.

## Fork deployment
Inspect site.yml for upstream domains, analytics and release assumptions. Configure Pages Actions source. Use a fork-only manual deployment from main with release build, artifact upload and Pages deployment; verify actual deployment URL and game asset paths. Keep feedback relay unset unless explicitly configured. Verify loading, offline cache scope and save persistence. Do not register in hub yet.

## Interaction inventory (README-derived; source-level verification pending)
Start/setup, map camera and tile selection, unit cycling, directional movement, destination pathfinding, colony founding, worker assignment, production, construction, cargo, Europe trade, diplomacy, combat, turn messages, preferences, save/load/import/export, help and exit. Audit all dialogs and drag/drop interactions in ui/src and map each to a command or accessible alternative. Never require pointer precision.

## Implementation sequence
BC01 scanner; BC02 hub preferences; BC03 setup; BC04 map; BC05 unit selection/movement; BC06 orders; BC07 founding; BC08 workers; BC09 production; BC10 trade; BC11 diplomacy/combat; BC12 speech/status; BC13 layout; BC14 saves; BC15 achievements; BC16 help; BC17 regression tests; BC18 physical switches and hub registration.

## Acceptance
Follow https://github.com/southernadd-cmyk/switch/blob/main/accessibility.md and docs/PROTOCOL.md in that repository. Enter selects; Space advances manual scan or brakes automatic scan. Neutral stops, parking, input filtering, speech wait, short labels, Back context, explicit exit. Prevent existing Space skip and Enter end-turn shortcuts from firing in switch mode. Preserve ordinary standalone controls. Use hierarchical map selection rather than scanning every tile. Keep all core controls visible, provide text alternatives to canvas state and support larger text, contrast and reduced motion. Validate same-origin profile context and isolate IndexedDB records including clearing semantics; do not advertise profileSaves until verified. Emit achievements only for completed milestones. Test setup through colony founding, trade, diplomacy, combat, save/reload and exit with each switch mode, then physical devices.

## Remaining BC00 gates
- [ ] Source-level component and command inventory
- [ ] Fork-safe Pages workflow and enabled Pages settings
- [ ] PR CI trigger and successful baseline suite
- [ ] Verify deployed game in browser
- [ ] Record baseline load and layout measurements

No build, deployment or gameplay verification has been performed by this documentation change.

## BC01c scope
View → Switch controls enables an opt-in, two-second automatic scanner during gameplay. Enter selects, Space toggles the brake; scan to Use two switches for manual mode, or Switch controls off to restore conventional controls. A focus loss parks the scanner (Enter resumes). The first group uses real engine commands: Next unit, Centre on unit, and End turn (only when the engine reports no unit left to move). Disabled actions remain visible but are skipped. Changing game context resets to neutral. Map commands are disabled while a dialog or destination picker is open; dialogs still require conventional controls in this milestone.

This is an initial gameplay panel only, not a switch-accessible campaign or Hub-ready build. Setup, dialog navigation, hub preferences (including press filtering, speech, automatic/chosen parking and scan interval), map movement, orders, saves and exit-to-Hub remain subsequent work. Physical devices, real speech and viewport acceptance need separate verification.

## BC02 — shared preferences
When launched by the same-origin Switch Game Hub at /switch/ or /switch/index.html, the gameplay panel automatically enables and reads the profile's scan and voice managers plus requested scan, voice and display messages. Only updates from that exact parent and origin are accepted; invalid fields and duplicates are ignored. Standalone controls remain opt-in and unchanged. The panel follows scan mode/interval, input sensitivity, Space Brake, speech wait, parking, and loop count. Speech labels use the hub speech bridge when available or the chosen native voice with bounded completion; visual labels remain available. High contrast, large text, highlight colour and reduced motion apply to the scanner panel only. Full-game display/accessibility, setup, dialogs and profile saves are later milestones. No hub registration or manifest opt-in is claimed.

## BC03 — accessible new game
The title offers Switch controls (enabled automatically in a trusted Hub embed). New Game opens a hierarchical, paged setup using the same state and StartChoice as the conventional form. Scan to choose nation, difficulty, map, advantages, rival participation, rules and sound, then review and explicitly start. The standalone scan mode survives title, setup and gameplay transitions. Back keeps setup choices; standard controls remain available, including detailed option editors, import and colour pickers. Existing saves, advanced editors and in-game dialogs are not yet switch-accessible; no Hub registration. Automated coverage exercises both switch modes, neutral stops and a real start from the built browser UI; physical switches and audible speech remain separate verification.

## BC04 scope
Explore map opens a view-only inspection cursor, initially on the selected/active tile. Nearby tiles offers four cardinal directions and a diagonal submenu; invalid edge moves remain disabled. Choose map area recursively divides the actual map bounds into at most four non-overlapping rectangles, shows the current area, and ends on a single tile. Back returns to the previous area and cancelling restores the originating tile. Zoom uses the game's existing levels. Inspection describes the player-visible terrain, region, owner, settlement and visible unit count without reading hidden engine state; it does not issue gameplay orders or change the active unit. Back/disable restores the normal cursor, and real engine selection or a new turn cancels inspection. Unit selection and movement are BC05; fuller speech/status and hardware verification remain later gates.

## BC05 scope
The switch panel shows the active unit and its remaining moves. Move unit offers the four cardinal directions and a diagonal group, labelled from the player-facing map; off-map directions and units without moves are unavailable. FreeCol's existing MoveAction performs the real move, terrain checks and interactions. Explore map → Units and routes here uses the actual tile menu to list enabled player-owned stack/cargo units (four per page), never unseen units. Plan route draws the existing engine path and estimated arrival turn; cancellation removes the preview and confirmation rechecks that the same unit and destination still have the same valid path before issuing Go To. Switch-issued commands wait for the engine's final map and movement animation before accepting another selection; dialogs still require conventional interaction until later milestones. Back restores the group, and real changes of active unit or turn cancel obsolete menus. Existing pointer and keyboard controls remain available. Orders and exploration interactions, founding, trade, speech and physical-device verification remain separate gates.

## BC06 — unit orders
Unit orders offers Skip this turn, Fortify, Stand guard and Clear orders. Work on tile groups Build road, Plough field and Clear forest. The game supplies the available orders; Clear orders follows the ordinary active-unit menu. Each order opens a review with Back first. Confirmation rechecks the unit, tile and availability before using the normal command handler. Back returns to the previous group without issuing a command. Exploration encounters and any resulting game dialogs still need separate switch support. Founding, cargo, disbanding, physical switch verification and hub registration are not part of this change.

## BC07 — founding a colony
Unit orders → Found colony previews the current site and puts Back before confirmation. The engine must offer the order both times, on the same active unit and unoccupied tile. Existing settlements are excluded because the same command can join one. Site warnings, land choices and the proposed colony name use the game's own answers. A player can accept the suggested name or cancel. Custom text uses the ordinary dialog. Return to map requests a normal colony panel close. Worker assignment and the rest of the colony controls are BC08 and later. Physical switches and Hub registration remain outstanding.

## BC08 — colony workers
Workers lists colonists on tiles, in buildings and outside. Choose a worker, then an open tile, a building with room or Move outside. Back cancels before Confirm move. The game checks eligibility and land claims just as for dragging. A refreshed colony resets the choices. Read-only colonies have no worker commands. Changing goods, production planning, build queues and cargo are separate tasks. No physical-device or Hub sign-off yet.

## BC09 — production and construction
Production shows net changes per turn, four goods at a time. Build queue lists the current project first. Select a row to move it earlier or later, or remove it. Add building and Add unit offer only options the game allows, and append to the queue. Workers → Change goods shows alternative outputs for the selected worker with estimated amounts. Back comes before confirmation; refreshing the colony cancels the review. These controls use the same game commands as the colony panel. Buying construction, cargo, physical switch testing and Hub registration are out of scope.

## BC10a — Europe market
From the map, choose Europe and trade. Market prices works without a ship. Ships in port lists only docked ships.
Choose Buy goods or Sell cargo, check the ship, goods and unit price, then Choose amount. Sale prices are before tax.
The engine handles limits and supplies the quantity question. Scan the suggested amounts, one or the maximum;
Back returns to the list and Cancel sends no quantity. Confirm is a separate choice. Four entries appear at a time.
Boycotts, passengers and missing quotes are excluded from trades. A refreshed panel invalidates a pending selection.
This slice covers the Europe market, not cargo handling at colonies, boarding, sailing, arrears or trade routes.
No Hub registration or physical-device sign-off.

## BC10b — Colony cargo
At a colony you control, choose Cargo and passengers, then a ship in port. Load goods lists positive warehouse stock.
Unload goods lists individual cargo stacks, not passengers. Numbered rows distinguish ships with the same name
and repeated goods. More cycles through four entries at a time. Back returns to the previous page.
Review the direction, ship and available stock. Choose amount uses the normal Shift-drag command and the
game's quantity limits. Cancel sends no quantity. A panel refresh or change of turn clears the selection.
This does not add boarding, ship-to-ship transfers, sailing, trade routes or Hub registration.
Physical switches still need testing.

## BC10c — Colony passengers
Choose Cargo and passengers, then a ship in port. Board ship lists people outside the colony.
Go ashore lists passengers on that ship. Numbered rows distinguish repeated names. More cycles
through four choices at a time. Check the passenger, ship and direction, then confirm or choose Back.
Back returns to the same list page without moving anyone. A refreshed panel cancels the review.
The engine checks whether boarding is possible. To board a working colonist, move them outside first.
This does not add direct ship-to-ship transfers, sailing, Hub registration or device sign-off.

## BC10d — Europe passengers
Choose Europe and trade → Ships in port, then select a ship. Board ship lists units on the docks.
Go ashore lists only passengers on the selected ship, never goods or passengers on other ships.
Four names appear at a time. Numbered rows distinguish repeated names. More cycles through pages.
The confirmation button names the action, person and ship so the scanner can read the full choice aloud.
Back returns to the same page without moving anyone. A panel refresh cancels the review.
The engine checks boarding limits. This does not add sailing, recruitment, transfers between ships,
Hub registration or physical switch sign-off.

## BC10e — Sailing from Europe
Choose Europe and trade → Ships in port, select a ship that is not under repair and choose Sail.
Check the ship before asking the game for a destination. If the game asks to clear a trade route,
accepting that change can remove the route even if you later cancel the destination.
Cancel is first on the list. Scan up to four enabled destinations per page, with travel time when
available. Show all destinations includes foreign ports. Review the destination, then confirm or
go Back to the same page. The game still asks about leaving people on the docks when applicable.
This does not add mid-voyage redirection, trade route editing, Hub registration or device sign-off.

## BC10f — Questions on the map
Questions and notices the game raises on the map now use the switch panel, as they do over a colony or Europe:
choosing who goes ashore, yes or no questions, event pictures, notices and turn messages. A name the game
offers, such as for new land, can be accepted. The refusing answer comes first when the
game offers one. Text fields opened by hand still use the ordinary dialog.
Wait for speech holds only the next automatic step. A press during a spoken label now counts at once.
Attacks, founding fathers and picking goods to dump or capture came with BC11a.

## BC14a — Continue, load and save
The switch title menu starts with Continue, naming the nation and turn, then New game and Load game. Saved games
are listed newest first, four at a time. During play, Game menu saves to the browser under the nation and turn, or
saves and returns to the title. It says when the game is saved. If saving fails the player stays in the game and
can choose to leave without saving. Loading a game or returning to the title is a new page: outside the Hub the
switch controls and scan mode now carry over to it. The Loading Save game window is skipped in switch mode, as it
has one choice. Deleting, renaming, importing and exporting saves use the ordinary menus. Separate saves for each
Hub player came with BC14b.
A switch save replaces the switch save made earlier in the same turn of the same playthrough, once the new one is
stored. Each save records its playthrough, so another game of the same nation and turn is never replaced; going
back to an earlier turn starts a new playthrough. Autosaves, renamed saves and saves from the ordinary menus stay.

## BC11a — Every question has an answer
The switch panel answers every question the game asks and closes every panel: attacks (both strengths, Back first),
founding fathers one at a time, goods to capture or throw away, amounts, tribute, the end of a turn, the names of a
new nation and the Go To list. Another nation's offer is put in words, to accept or refuse as it stands. The
warehouse levels are typed, so there the panel offers only to close it unchanged. A text field somebody opened, such
as renaming a colony, stays with the ordinary dialog. switch-questions.ts lists every kind of dialog, so a new one
does not compile until it is given an answer.

## BC11b — Changing and making offers
An offer can be changed before it is answered, and our scouts can make one: what we give, what they give, relations,
and taking something out, one item at a time. The whole treaty is read through before it is sent, and going back to
their offer leaves it as it was. A first meeting keeps its peace. Gold is offered in round amounts, or all of a
treasury that is known. What can be added, and what cannot be sent, are the ordinary dialog's own rules.

## BC14b — Exit to hub and separate saves
Inside the Hub, Exit to hub takes the place of Switch controls off on every switch page, and of Quit on the title. It
asks once, with Back first. Play that no save holds is saved before the game closes; if it cannot be saved, or it is
not the player's turn, the player can stay, try again or leave without saving. Outside the Hub nothing changes.
The Hub names its player in the address (hubProfile). Saves then live in that player's own database,
`switch-hub-save-v1:<player>:browsercol:files`, which the page and its Worker both open, and settings, start options
and window places under the same prefix. There is no fallback to the shared ones, which stay as they were. The game's
own reloads keep the player. Both sides close the database when the Hub clears the player. An address that names a
player but was not opened by the Hub keeps nothing and says so.
The Hub sends a player only to games whose manifest has `profileSaves: 1`, under the game id `browsercol`: both belong
to the Hub registration (BC18). Until then every Hub player shares the ordinary saves.

## BC05b and BC06b — Faster turns
The first page of a turn has what the active unit most likely does next: Move, Skip this unit, Go to, More orders and
End turn. Next unit, the map, Europe, centring and the Game menu are behind Menu. After a move, Keep going comes first
and repeats it while the same unit can go on. Skip, fortify and stand guard go at once, as they do no harm; clearing
orders, work on a tile and founding a colony are still confirmed. Go to is the game's own list of places. Menu also
offers the last place a unit was sent by the map, through the route preview. End turn is always there: with units
waiting the game says how many and asks once.

## BC12 and BC13 — Hear and see what is happening
With the hub's speech on, the panel says the question of each page once, at the neutral stop before its choices, and
again for Say it again. Automatic scanning waits for a question to finish whatever Wait for speech says, as the first
highlight would cut it off; a press always counts. After an order it says what came of it (switch-news.ts): moved to,
arrived at, did not move, a new turn, no units left. The game's own messages are dialogs whose text is said; several at
once are read one at a time. The hub's large text, high contrast and reduced motion apply to the whole page (applyLook
in main.tsx), not only the panel, and the game's windows stop above the panel (--switch-h).

## BC15, BC16 and BC17 — Ready for the hub
- Help is a guide of nine short pages (switch-help.ts), from the title and from Menu, and is spoken like any page.
- Six milestones (hub-awards.ts) are sent to the hub as they happen in play, never for what a loaded save holds. The
  founding father is known by the game's English words.
- site/hub.config.json and its cover are put at the root of the site by tools/site.sh. The game's id is `browsercol`.
  Both hub flags are false until it has been played with real switches.
- The source link and credits name this repository, with BrowserCol and FreeCol credited.
- switch-game.ts plays a new game in a stand-in hub with one switch and with two: set up, sail, land, found, give the
  founder work, leave with the game saved, come back and go on. europe.ts buys and sells by switch.

The map comes to the active unit after every move, not only when it has left the view. A compass at the map's top right names
the eight directions, slanted as the map is, and lights the one the scan is on.
