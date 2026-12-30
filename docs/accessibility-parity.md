# BC18 — accessibility parity audit (initial inventory)
Status: in progress. Source inspected on main, 29 December 2026. This is not physical sign-off or a complete engine-command inventory.

Legend: I = implemented in shared switch UI (both modes intended); P = partial; M = missing; U = unverified. Physical hardware: U for every row. Scan cost unknown unless explicitly measured in PR26. Speech/visual feedback generally shared via PR27, but individual action coverage remains U unless stated. Engine command names must be traced before marking audit complete.

| Action | Status | Evidence / engine binding | Scan cost / tests | Follow-up |
|---|---|---|---|---|
| New game, sail, land, found colony | I | switch-game.ts; order-buildColony | both modes early-game script | BC37/38 |
| Move, repeat, skip, end turn | I | switch-game.ts; move-unit, keep-going, end | PR26: 2/1/2/1 steps respectively (basic cardinal movement, completed turn) | BC22–26 |
| Fortify, sentry | I | PR26 | 6/7 steps | BC25 |
| Camera/compass | I | PR31; switch-game.ts asserts follow and direction | two-switch reported | BC24 |
| Named destination | I | switch-questions.ts choice with onlyMine; PR26 | U | BC24 |
| Worker assignment | I | switch-game.ts worker-open/pick/confirm | early-game script | BC29 |
| Production and construction | I | PR13 | focused tests reported | BC29 |
| Colony cargo | I | PR15 | focused tests reported | BC30 |
| Boarding/disembarking | I | PR16/17 | focused tests reported | BC37/38 |
| Europe market, quantities, destinations | I | switch-trade.ts; PR14/18 | focused tests reported | BC30 |
| Attack confirmation | I | switch-questions.ts preCombat, done(boolean) | PR22 battle test | BC31 |
| Founding fathers | I | switch-questions.ts father, done(index/null) | PR22 unit tests reported | BC37/38 |
| Capture/discard goods | I | switch-questions.ts goods, done(indices/null) | PR22 unit tests reported | BC19 |
| End-turn warning | I | switch-questions.ts endTurn | U | BC26 |
| Default nation names | P | switch-questions.ts names accepts supplied values only | U | BC19 |
| Diplomacy | P | switch-questions.ts negotiation; PR23 exact gold unavailable | treaty browser test; counteroffer unit only | BC19/31 |
| Declaration response | P | switch-questions.ts declaration, done(true) | victory not verified | BC37/38 |
| Warehouse levels | M | switch-questions.ts warehouse only closes unchanged | source confirmed | BC19 |
| Tile/settlement/work production info | P | switch-questions.ts told() reads selected fields | U | BC20 |
| Colopedia/high scores | P | switch-questions.ts told() reads description/text | U | BC20 |
| Turn messages | I | switch-questions.ts messages paginates individual messages | U for long text | BC20 |
| Find settlement | P | switch-questions.ts findSettlement only title/close | source confirmed | BC24 |
| Trade routes | M | switch-questions.ts tradeRoutes only title/close | source confirmed | BC30 |
| Options | M | switch-questions.ts options only title/close; menu entry may pause | source/PR22 | BC19 |
| Reports | P | switch-questions.ts report only title/close | source confirmed | BC20 |
| Other choice/confirm/input/event/info/error | P | delegated to switch-colony.ts; manually opened text fields not covered | PR19/22 | BC19 |
| Save/load/continue/exit | I | PR20/21/24; switch-game.ts exit/continue | early-game script | BC41 |
| Delete/rename/import/export saves | M | PR20 explicitly excluded | U | BC19 |
| Hub profiles and settings | P | PR24/27/28; stand-in Hub test | real Hub unverified | BC41 |
| Download retry | I | PR29/30; switch-game.ts cut data/server requests | early-game script | BC40 |
| Full independence/victory | U | switch-game.ts ends one turn after resuming first colony | no continuous campaign proof | BC37/38 |

## Next audit steps
1. Enumerate engine Commands and UI action dispatch, map each to exact switch action and callback; include map, colony, Europe, reports, diplomacy and menus.
2. Inspect both scanner modes and measure scan steps, actual presses and wait independently, including neutral state and speech.
3. Link individual unit/browser tests and mark actual run results, not merely test existence.
4. Record exclusions with justification and physical device results. Do not mark BC18 complete until inventory is exhaustive.

## Confirmed priority gaps
Warehouse editing, report contents, trade route editing, options, custom text/numeric entry and save administration. Coordinate BC19/20/30 with Claude before editing shared dialog code. Existing early-game test is not a victory test.

## Engine dispatch inventory at 2fa9271

Scope is the public method names in `engine/src/main/java/browsercol/web/Commands.java` (overloads grouped) and its string dispatch tables. This is a source trace, not evidence of a successful campaign. Both modes use the same actions in `ui/src/switch-panel.tsx`. I means a scanner path exists under the right game conditions. M means no equivalent found in the audited scanner menus. P means a narrower action or a reply without an entry point. Tests, actual timings and hardware remain unverified here.

### Public commands

Trace from `ui/src/main.tsx` through `switchContext`, `unitPageActions`, `playWith`, `colonyMoves` and `europeButtons`. In particular, a conventional button's callback does not prove a scanner can call it.

| Engine methods | Status | Switch path or gap |
|---|---|---|
| move | I | Move → move-N/E/S/W or Diagonal directions → move-NE/SE/SW/NW. keep-going repeats the previous direction. Terrain legality stays with the engine. |
| pathTo, goTo | I | Explore map → Units and routes here → plan-route → confirm-route. pathToUnit is rechecked before goToUnit. Last place uses the same preview. |
| click | P | Explore map provides focus and select-by-ID. No general single/double click equivalent for opening settlements or terrain view. |
| menuEntry | P | See verb table below. |
| selectDestination, nextUnit, skip, endTurn | I | go-to, Menu → next, skip and end in switch-turn.ts. End can open a warning. |
| fortify, sentry | I | More orders → order-fortify or order-sentry. |
| buildColony | P | order-buildColony → confirm-buildColony. Vacant sites only. Joining an existing colony through this command is excluded by the vacancy guard. |
| road, plow, clearForest | I | More orders → tile-work → order-* → confirm-* in switch-orders.ts. |
| executeGotoOrders, disband, renameUnit | M | Following one route does not execute all routes. No corresponding order entries. |
| showEurope, sailToNewWorld | I | Menu → Europe and trade. switch-trade.ts calls moves.sail for the chosen carrier. |
| buyGoods, sellGoods | I | Europe → buy/sell → quote → quantity. Sell passes a stack number. |
| boardShip, leaveShip | I | Board ship or Go ashore in Europe and colony cargo, then confirm. |
| recruitUnit, trainUnit, redirectShip, transferGoods | M | Conventional Europe callbacks exist. None are passed through the switch-trade.ts action subset. |
| loadGoods, unloadGoods | I | worker-cargo → carrier → worker-load/unload → goods → worker-amount. |
| load, unload, unloadEurope, dumpGoods, fillShip, payArrears | M | Individual cargo operations do not cover bulk orders, dumping or arrears. |
| work, putOutsideColony, changeWorkType | I | Workers → person → tile/building, outside or goods → worker-confirm. |
| setBuildQueue | I | Production → queue edit → worker-confirm calls setQueue. |
| closeColonyPanel | I | colony-close calls close for own colony. Read-only views use dialog.done instead. |
| showColony, stepColony, equip, payForBuilding | M | No direct open, cycle, equipment or rush purchase in workerMenu. Engine-triggered colony panels are separate. |
| warehouse, setGoodsLevels | M | Only close without changes when presented. |
| tradeRoutes, assignRoute, assignTradeRoute, saveTradeRoute, deleteTradeRoute | M | No independent editor or assignment flow. |
| showReport, showReportDetail, showTurnReport, findSettlement | P | Incoming messages or panel titles can be acknowledged. Independent opening, reading and drill-down are incomplete. |
| showGameOptions, showMapGeneratorOptions, showDifficulty | M | No corresponding in-game actions in turnMenu. |
| declareIndependence | P | switch-questions.ts answers an existing declaration. No scanner entry to initiate the command was found in turnActions, turnMenu or orderActions. Test initiation separately from accepting the dialog before claiming victory coverage. |
| retire | M | Saving and returning to the title is a different operation. |

### String dispatch

Only enabled `select:` entries survive `unitChoices` in switch-units.ts. Clear orders is emitted separately by playWith. The following groups distinguish actual verb dispatch from alternative paths.

| menuEntry verbs | Status | Evidence |
|---|---|---|
| select, clear | I | Select a visible unit by ID, or order-clearOrders → confirm-clearOrders for the active unit. |
| goto, attack, state, europe | P | Route preview, adjacent movement, selected standing orders and named destinations cover some outcomes through different commands. |
| board, leaveShip, leaveTown, work, buy, sell, load, unload | P | Direct methods above cover individual operations. Menu variants such as work with goods in one operation are not established. |
| cashin, waiting, activateAll, colony, rename, settlement, tile, production, colopedia | M | Not exposed by the tile selection filter. |
| clearSpeciality, assign, role, transfer, payArrears, unloadAll, tradeRoute, dump, fill, unloadEurope | M | No matching action found in workerMenu or tradeMenu. |

Report keys to exercise individually in BC20 are `colony`, `labour`, `compactLabour`, `military`, `naval`, `cargo`, `religion`, `education`, `exploration`, `history`, `trade`, `production`, `requirements`, `foreign`, `indian`, `congress` and `colopedia`. Detail keys are `labourDetail` and `compactLabour`.

### Reproducible scan costs

From neutral with all four cardinal directions enabled, a movable placed unit, Skip enabled, no repeat and no speech or parking, the first page starts Move, Skip, Go to, More orders for carriers and units without a preferred order. BC22 swaps More orders and Go to when tile work, a combat unit’s defensive order or founding is prioritised. Count each page from neutral. These are calculated minima at a two-second interval. Automatic presses are Select only. Manual presses include Space and Enter. No engine, speech, reaction or animation time is included.

| Target | Highlight steps by page | Manual presses | Automatic presses | Automatic wait |
|---|---|---:|---:|---:|
| North | 1 + 1 | 4 | 2 | 4 s |
| East | 1 + 2 | 5 | 2 | 6 s |
| North-east if enabled | 1 + 5 + 1 | 10 | 3 | 14 s |
| Skip | 2 | 3 | 1 | 4 s |
| Fortify for an offensive non-carrier without tile work | 3 + 1 | 6 | 2 | 8 s |
| Open Found colony review on a vacant site when prioritised | 3 + 1 | 6 | 2 | 8 s |
| Confirm founding from the front page, including review | 3 + 1 + 2 | 9 | 3 | 12 s |
| Open Work on tile for a pioneer with improvements available | 3 + 1 | 6 | 2 | 8 s |
| Europe and trade for a carrier when Europe is available | 6 + 2 | 10 | 2 | 16 s |
| Repeat on a subsequent move when available | 1 | 2 | 1 | 2 s |

An enabled repeat adds one step before Move. Disabled choices are skipped. A full wrap includes a blank step. Recheck with live speech and parking before using these numbers as playtest results.
