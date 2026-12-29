# OpenCol Switch Edition — development roadmap (BC18–BC43)
29 December 2026. Proposed work packages, not PR numbers. Baseline: merged PRs through #31; reconcile against main before implementation.

## Goal and constraints
Independent, enjoyable play from title to victory with one automatic-scanning switch or two manual-scanning switches. Follow Hub input/brake/neutral conventions; no mandatory mouse, extra keys, scrolling or time pressure. Speak choices, consequences and events; stable Back/Cancel, safe confirmations, no accidental selection. Preserve FreeCol rules and conventional controls. Respect Hub profiles, achievements, speech, contrast, text size and reduced motion. Small PRs with regression tests and green CI before merge; coordinate shared scanner and engine contracts with Claude.

## Phase 1 — accessibility completeness (15%)
- [ ] BC18 (ChatGPT): inventory every player action, engine command, both scan modes, scan cost, speech/visual feedback, automated and physical coverage; classify accessible/partial/missing/excluded with reasons in accessibility-parity.md.
- [ ] BC19 (Claude): remaining dialogs: rename, warehouse levels, preferences, save management, exact numeric inputs, long reports. Reusable number selector with increments; no trapped scanner.
- [ ] BC20 (Claude): paginated strategic reports: colonies, military, economy, Europe, diplomacy, founding fathers, victory progress; summaries and detail, open/read/close independently.
- [ ] BC21 (ChatGPT): safety tests for rapid/held presses, speech, AI turns, loading, modal transitions, stale selections and failed commands; no lost deliberate presses or accidental commands.

## Phase 2 — faster turns (20%)
- [ ] BC22 (ChatGPT): stable context-sensitive action ordering for colonists, ships, military and other units; prioritize useful legal actions; never default destructive actions.
- [ ] BC23 (ChatGPT): units needing attention, idle ships, military, pioneers, scouts, unassigned colonists; find category without cycling 30 units.
- [ ] BC24 (Claude): named destinations, nearby settlements, unexplored areas, resources, reachable locations; inspect without moving; preview travel time and known risks where engine provides them.
- [ ] BC25 (Claude): expose repeat movement, sentry, fortify, destination movement and repeated tile work; inspect/cancel standing orders.
- [ ] BC26 (ChatGPT): optional end-turn review of unresolved decisions, food shortages, idle ships and completed construction; skip review when desired.

## Phase 3 — empire management (25%)
- [ ] BC27 (ChatGPT): empire overview with settlements, population, gold, military, production, trade, rebel support; jump directly to colony.
- [ ] BC28 (ChatGPT): engine-derived alerts for food, warehouses, idle workers, construction, missing inputs, defence and ships; explain consequences and options.
- [ ] BC29 (Claude): faster worker assignment, food priorities, shortages, move outside, construction; preview suggested assignments and permit overrides.
- [ ] BC30 (Claude): audit existing trade route engine; create/edit/inspect/assign/suspend/delete routes via switches, preview stops/cargo and repeat trade without manual ship orders.
- [ ] BC31 (Claude): military filters, settlement defence, reinforcement destinations and combat previews; preserve engine combat and explicit confirmation.
- [ ] BC32 (ChatGPT): stress fixtures: 1 colony/5 units, 3/15, 8/40, 15/80, 30/150+. Measure presses, scan steps, waiting, menu depth, responsiveness, AI time and event discovery.

## Phase 4 — enjoyment and presentation (15%)
- [ ] BC33 (ChatGPT): optional guided campaign: discover, land, found, assign, produce, construct, trade, expand, prepare independence; skip guidance.
- [ ] BC34 (ChatGPT): First Colony, Relaxed Colonization, Classic, Empire Builder, Road to Independence presets using existing options or compatible saves.
- [ ] BC35 (Claude): preserve original art and map prominence; large predictable controls, no duplicated status or compulsory scrolling; desktop/tablet/small display layouts.
- [ ] BC36 (Claude): discovery, colony, construction, trade, diplomacy and independence feedback; audit six achievements; licensed audio, separate volume, speech priority.

## Phase 5 — campaign verification (15%)
- [ ] BC37 (ChatGPT): continuous one-switch campaign through victory; prepared saves for rare events in addition, not replacement.
- [ ] BC38 (Claude): equivalent two-switch campaign; compare presses, waiting, confirmations and repeated actions.
- [ ] BC39 (owner): physical switches, both modes, slow/held presses; start, explore, found, work, trade, manage, save, settings, recovery, exit. Seek actual switch-user feedback.
- [ ] BC40 (Claude): loading, download retry, memory, AI turns, save/recovery; responsive controls, visible progress, no indefinite loading.

## Phase 6 — Hub and release (10%)
- [ ] BC41 (ChatGPT): actual live Hub integration, profile isolation/clearing, preferences, achievements, descriptions, cover, return, Benny compatibility.
- [ ] BC42 (ChatGPT): README, controls, limitations, accessibility evidence, GPL and asset attribution; no unsupported compliance claims.
- [ ] BC43 (ChatGPT): final regression, release blockers resolved, publish candidate; beta until physical and full campaign verification.

## Usability targets
Scan steps (measure presses and wait separately): repeat 1; skip 2; move 2–3; end completed turn 1–2; next alert/idle unit 2–3; colony 3–5; assign worker/trade goods 5–8; named destination 4–6; save/exit 3–5. Targets, not proven results.

## Release gates
- [ ] Complete campaigns to victory in both modes
- [ ] No mandatory extra input, trapped critical dialogs or compulsory control scrolling
- [ ] Trade routes manageable; large empires practical
- [ ] Essential information spoken; accessibility settings respected
- [ ] Physical switches verified and positive switch-user feedback
- [ ] Real Hub profile isolation, save/resume and exit verified
- [ ] All CI green; licensing and attribution complete

## Indicative schedule
Days 1–2 accessibility; 3–4 navigation; 5–6 empire; 7 polish; 8–9 campaign; 10 release candidate. Parallel work where safe. Estimates only; physical testing and full campaigns may extend this substantially. Prioritize empire management, trade automation and campaign testing over cosmetic work.
