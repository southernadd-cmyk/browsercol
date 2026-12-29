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
| Declaration | I | switch-questions.ts declaration, done(true) | victory not verified | BC37/38 |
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
