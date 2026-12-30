# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **The actions can be read without picking a card.** "See the actions", by the
  hand, opens the menu at any time, whether or not it is your turn, with the
  rule for whichever action you choose. Asked for after Session 14, so a player
  can think about their options while they wait.
- **Everybody at a card table has a mark**: two letters from their name in a
  ring, on their seat, in the zone list and on the cards they play. Yours is
  filled. Nothing is uploaded.

### Changed

- **Card values sit level with their suit.** The numerals were in IM Fell, which
  has only old-style figures: 3, 4, 5, 7 and 9 hang below the line, 6 and 8
  stand above it, and the face has no lining set to switch to. Beside a suit
  glyph every card sat at a different height. The value is now set in EB
  Garamond 500, whose figures are all one height, and the glyph is centred on
  the figure itself. The owner's mark on a face-down card follows. One new
  self-hosted font file (EB Garamond 500, OFL, already a dependency).
- **The card table is laid out as three bands on a wide screen.** A bar at the
  top holds the table's name, the mode, the round and initiative number, and
  under them the guide and its button. The fight is in the middle, with a panel beside it for
  who is in which zone and for the decks and their discards. Your hand is docked
  at the foot with the buttons that play it. Only the fight scrolls, so your
  hand, the zones and the discard piles are always on screen. Every control is
  still one left click; nothing needs a right click or a drag. A narrow screen
  keeps one column. `docs/card-table-design.md` has the reasoning.
  - Picking a card on your turn opens the menu of actions above your hand, and
    putting the card down shuts it. The menu's four suits are columns, and the
    chosen action's rule and its targets sit beside it.
  - Adventurers are on one line and enemies on the next, with the GM's seat at
    the end of the enemies' line.
  - Your own seat is always first, then whoever is in your zone, then the rest
    zone by zone.
  - "Out of turn" is a button by the hand; it was a fold under "Your move".
  - An enemy group of four or fewer starts open, with its creatures side by
    side. A larger group starts folded, as before.
  - Decks mode has the same bar and the same panel, with seats across the
    table.
  - The round state, a seat request and "End the round" each appear once. The
    second "Waiting" list in a Challenge is gone; the request is in the bar.
- **The card table fills the window at 1400px and wider.** The rules
  reference's column cap reached this page too, and left a white band down the
  right.

- **The four suit glyphs are redrawn as one set.** They were built from basic
  shapes in different weights, and at card size the wand read as a slash and the
  sword as a dagger. The new ones are solid silhouettes after Pamela Colman
  Smith's aces: a stemmed cup, a coin with the star cut out, an upright sword
  and a leafed wand. Same files, same single ink colour, so the card table and
  the suit tables in the rules pick them up with no other change.
- **A card-table command does less database work**
  ([#2](https://github.com/blockbeard/splatbook/issues/2)). Commands were
  usually 11 ms of CPU on Cloudflare against Workers Free's 10 ms, and close to
  half of that was the database layer: eight queries, with the table's state
  parsed three times. Now:
  - a command reduces from the table the request has already loaded, when the
    client is up to date, instead of reading and migrating it a second time;
  - saving the new state no longer hands the whole state back to be parsed
    again;
  - the reply carries the event the command just wrote, instead of reading it
    back from the log;
  - the table, its seats and whether the request has run before are read in
    one trip to D1 (`readTogether`, after guild-book's `readIndependently`),
    not three. A table page and a picture upload load their table the same way.

  - the event and the new state are written together, as one transaction in
    one trip (`runAtomic`, also after guild-book), instead of as three writes
    with a claim row held between them. The statements are plain SQL sent to
    the driver, so drizzle builds and maps nothing for them. A command that
    loses a race, or whose table has expired or reached its ceiling, now
    writes nothing at all; before, it wrote a claim and deleted it.

  That is two trips to the database for a command, down from eight.
  `src/lib/server/card-tables/d1.test.ts` runs the table against a real local
  D1 and holds the count as a budget; set `NO_WORKERD=1` to skip it where
  workerd cannot run.

- **A fresh Worker's first request is light enough for Workers Free.** Session
  14's 1102 was most likely a new isolate's first request: Wrangler's bundle
  loads each module the first time a request needs it, and the first request of
  any kind loaded the whole game registry. Measured in node (`tools/cold-start.ts`),
  the first card-table request went from about 62 ms of CPU to 5 ms signed out
  and 10 ms signed in, against Free's 10 ms. Three changes make that up:
  - the app no longer loads any pack schema (about 750 zod schemas). Only the
    tooling reads them, and it registers them through `src/lib/games/schemas.ts`;
    `GameModule.packSchemas` is gone;
  - the `[game=game]` URL matcher reads a plain list of ids instead of the
    registry, so a request that isn't for a game no longer loads every game;
  - the card table builds its command schema the first time a command arrives,
    and the game registry loads in a server `init` hook, during startup.

  `cpu-sim.test.ts` (`CPU_SIM=1`) plays hundreds of simulated rounds through the
  real service and times each kind of request; the steady state is about
  twenty times under budget.

- **A card table that is sitting still costs one database query a poll, down
  from five.** Every client at a table asks whether anything has changed about
  once a second, and nearly every time the answer is no. That answer used to
  load, migrate, project and send the whole table regardless. Now the client
  hands back a fingerprint of the roster it last saw; if neither that nor the
  version has moved, the server answers `204` from a single statement and the
  table's state is never read. A poll with something to deliver takes three
  queries. Three changes make that up:
  - saved preferences are no longer loaded for `/api` requests, none of which
    read them;
  - the viewer's seat is found among the seats already loaded, on every
    card-table request, instead of by a query of its own;
  - the sync endpoint asks for the version and roster first, in one statement
    (`peekTableByToken`), and fetches the table only on a change.

- **A Challenge on the card table runs one step at a time.** It used to be
  played by hand — the GM stepped the count, opened and closed minor actions and
  swept the table — and in the first live test nobody could tell what was going
  on. Now the round walks the book's steps, and "Your move" offers each person
  exactly what the step allows:
  - **Initiative.** Pick a card and press Play as initiative; the GM plays one
    for each group of enemies. The last card down starts the count.
  - **The count** jumps to the lowest initiative still to act, and those cards
    turn face up. Only the person whose turn it is is told so.
  - **Your turn.** Choose an action — grouped by suit, with "any suit" its own
    group — a card, and who it is aimed at, then Play it. Dodge, Riposte, Aid
    Another and Vigilance are readied face down and kept; Guard makes the card
    your new initiative. Or skip. Naming someone as a target turns their
    initiative face up, and anyone can show theirs.
  - **Minor actions.** Everyone else puts one down face down, readies one, or
    passes. When the last person answers, they all turn over together.
  - **In play.** Every card played shows in the open with who played it and
    what for. The GM presses Next to clear them away to the right discards and
    move on.
  - The Fool and interrupts can be played out of turn, a readied card can be
    used on anyone's turn, and what nobody has answered yet can be taken back.
  - The GM can move the round on at any step, for somebody who has gone quiet.

  From the second live test: a minor action can say who it is aimed at, and
  their initiative turns face up when it is revealed; "Ready it" leads for
  Dodge, Riposte, Aid Another and Vigilance and is not offered for the rest;
  "Show my initiative" waits for the count to start; and the GM's Next is a
  filled button, under the cards in play as well as in the top line. A player
  who asks for a seat while a Challenge is running sees their hand without
  reloading.

  The count buttons, "Guide the round", the minor-action window and the Sweep
  are gone. Pressing at the same moment as somebody else no longer bounces: the
  table tries again. And a refused press says what happened, rather than that
  the table was no longer taking cards.

- **On the card table, your cards are yours and the GM runs the table.** Anyone
  could move any card, which in the first live test made it impossible to tell
  what was going on. Now you move your own cards, initiative, facedown card and
  place in the scene; the GM can move anyone's except what is in a hand, which
  stays private even from the GM. Anyone can still give an inspiration card,
  draw, turn a card over or pick one from a discard. Dealing, the count, minor
  actions, the Sweep, shuffling, the enemies and the scene are the GM's.
  Nothing you could not do is offered. With nobody in the GM seat, everyone
  can do what the GM can.
- **Groups of enemies no longer split.** A group plays one initiative card and
  acts together wherever its creatures stand, as the book has it; each creature
  already has its own zone and Health. A creature that starts acting on its own
  is added as a new enemy. A table saved with a split group rejoins it.

### Added

- **Naming a creature.** The GM can give a creature a name, with Name beside
  each one in a group. It reads "Red Cloak (A)": the letter stays, for the count
  and for anyone who knew it as Zombie A, and the log, the scene, targets and
  Health all follow it. In Session 14 the letters A to F were hard to keep
  track of. (Card table schema v21.)
- **Any legal action: "A talent, or something else".** Type a talent's name, or
  whatever the table ruled, and choose how the card is played: face up on your
  turn, readied, as a minor action, out of turn, discarded for a miscellaneous
  action, or handed to someone. Only what the moment allows is offered, to the
  GM for each enemy group as to players. The table never knows what a talent
  does, only where its card goes. Discarding puts the card face up on its own
  discard and says what for, so the GM can discard a greater doom to trigger an
  ability.
- **Handing a card over (Counsel).** A card goes from your hand to another
  adventurer's, with the advice and whether a Resolve was spent so it may
  interrupt. The receiver sees "From Eldritch: Recover" under it, and picking it
  up picks that action; everyone else sees only that a card was handed over and
  what for. (Card table schema v19.)
- **Talents by path.** "Show talents for" a path, none by default and
  remembered on the device, puts that path's Challenge talents beside the
  actions: Doom Eye, Heavy Metal Machine and Two-handed Focus; Fight Dirty and
  Quick!; Counsel; Counter-spell and Gramarye. Picking one fills in its name and
  how it is played, with a line on what it does and a link to the rule.
- **More than one target.** "At" is a list: any number of people, or everyone in
  a zone, which the table works out when the card is played. Every target's
  initiative turns face up, and In play names them all. (Card table schema v20.)
- **Tests of Fate in a Challenge.** A "Test of Fate" button beside the decks,
  for anyone seated, turns the top player card onto the table, where the
  turned-over cards show with their total and "Into the discard". The end of a
  round discards them before the Fool's reshuffle; in Session 14 two of them
  never went back, and the deck came back 54 cards, not 57.
- **Which plays add your attribute.** In play says "+ attribute" or "face value"
  under each card, as the book has it: a turn and an out-of-turn play (the Fool
  included) add the attribute, a minor action is face value, and a readied card
  goes by where it was put down. A readied card says which while it is still
  face down. The table adds nothing itself. (Card table schema v17.)
- **The button by the hand.** Once a card is picked, a bar pinned to the bottom
  of the screen shows the card, the chosen action and the button that plays it.
  It is the same button as in Your move, in one place at a time, and the page
  keeps the hand clear of it. In Session 14 everyone forgot to press it.
- **Play the Fool.** Holding the Fool mid-round, Your move leads with it: it
  picks the Fool up, waits for its partner and opens Out of turn.
- **The GM turns over an enemy's initiative**, with "Turn over" on each group's
  face-down card, for when a player acts against it.
- **Guard as a minor action, and taking a minor action back.** A minor Guard
  becomes the holder's initiative when the minors turn over, and a new
  initiative at or below the number being counted loses that round's turn. A
  minor action, or a card readied as one, can be taken back until the minors
  turn over. (Card table schema v18.)
- **The GM can hide enemy Health from the players.** "Players see enemy Health"
  is on by default, and anyone can change Health and Down while it is. Off,
  players see no numbers and only the GM changes them. Each creature's Health
  now shows beside its name in "Where everyone is".

- **A picture of the scene.** The GM can put up one picture above "Where
  everyone is" — a Miro drawing screenshotted, or one of the zone pictures that
  come with an adventure — and everyone at the table sees it, with "Look closer"
  for full size. The browser shrinks and re-encodes it before it leaves, which
  keeps it small and strips whatever a camera wrote into the file. A table holds
  one picture: putting up another, taking it down, starting a new scene,
  resetting the table, or the table's six weeks running out all delete it, and
  the privacy policy and terms say so.

- **What an action does, under the action menu.** Point at an action, or tab to
  it, and one line underneath says what it does in a sentence or two — Riposte,
  Aid Another, Vigilance and the other twenty-two — written against ch.7 rather
  than cut from it. Choosing an action keeps its line up and adds "Read the
  rule", which opens the rules reference at that action in a new tab, so the
  table keeps its place. On a touch screen, where there is no pointing, choosing
  an action is how you read it. A screen reader hears the same words as each
  button's description. Talents and spells are not covered; they live on
  character sheets.

- **The end-of-round check, said every round.** Ch.7 ends each round with a
  quick look at the fight — surrender if the guild has clearly won, ask whether
  they want to retreat if they are in a bad way — and it is the step most easily
  skipped. Once everybody who put an initiative down has had their turn, the
  table now says so, asks the book's question, offers the GM "End the round",
  and links to the rules for Retreating. It shows whether or not guiding is on.

- **Lettered creatures, each with its own Health and Defense.** "Add an
  enemy" now takes how many and, once for the type, their Health and Defense:
  three zombies at 1/0 arrive as Zombie A, B and C. Each creature has its own
  zone, its own −/+ for Health and Defense, and a Down button; a creature that
  is down keeps its letter, crossed out, so "Zombie B" never means two zombies.
  Reinforcements carry on at D. A lone enemy is just "King of Swords", no letter.

  The group still takes one turn with one initiative card, as the mob rule has
  it — creatures in different zones do not need splitting. A larger group folds
  to one line ("3 of 4 up · Arena 2, King's Pillar 1") and opens to edit. When
  some of a group start acting on their own, the GM ticks them and splits them
  off with their own initiative slot, letters and places intact; "Rejoin the
  rest" puts them back.

  Health and Defense are on show to everyone and anyone can change them, which
  is how a player catches a miscount. Each change says what it changes from, so
  two people pressing the same button at once apply the hit once.

- **Where everyone is.** A Challenge now has a scene: the GM names its zones
  — the Arena and the King's Pillar, the chapel's Door, Nave, Niches and Altar
  — and every adventurer has a drop-down for the zone they are standing in.
  Above the fight, one short list says who is where, which is also ch.7's
  "restate where every character is" at the start of each round, read off the
  screen instead of off a whiteboard in another window.

  Anyone can move anyone, as anyone can move a card. A renamed zone keeps the
  people in it; removing a zone somebody is standing in asks first, because they
  become unplaced and re-adding the zone does not put them back. The scene
  survives leaving the Challenge — one fight can run for three sessions — and
  goes only when the GM starts a new one, or resets the table.

- **The privacy policy covers playing without an account.** A card table is the
  one part of Splatbook you can use signed out, and it stores a name you typed —
  so the policy now says what that is, that a table and its seats are deleted six
  weeks after the table was last used, and that the practical way for a guest to
  be forgotten sooner is the person who started the table deleting it. A seat is
  not an account, and there is nothing for an erasure request to name you by.

  The cookie section was also out of date, and counted by reading the code
  rather than by loading the site — which missed that Auth.js sets a
  callback-url cookie on arrival, to visitors who never sign in. There are three
  at most and never all three at once: that one, your sign-in session once you
  have signed in, and — only if you take a seat _without_ an account — the secret
  that proves the seat is yours, so closing the tab does not lose your hand.

- **Credits for the card art and the prior art.** Pamela Colman Smith's 1911
  plates and where they came from, the Adherent of the Worm under the book's own
  grant, and Crawlspace, which worked out most of what a virtual table for this
  game should do before this one existed.

- **The cards have pictures.** Pamela Colman Smith's seventy-eight designs, as
  printed in the 1911 first edition of A. E. Waite's _The Pictorial Key to the
  Tarot_ — the black-and-white plates, not the colour deck. The book is black
  ink on white paper and this table's dark mode inverts the room while the cards
  keep their ink, so the 1911 plates are not a compromise on the colour set;
  they are the same decision the book already made, and they are the only
  version that survives being 68 pixels wide.

  Under each picture sits the value and the suit — the two things ch.7 asks of a
  card, one for the total and one for which action it pays for. Not the rank: on
  a minor the rank is the value in Roman numerals, and on a court card the
  picture says "knight" better than the word does.

  The provenance is proved per plate rather than claimed. `art-manifest.json`
  records every plate's source file, its Wikimedia licence tag, the crop taken
  and the hash of what shipped, and the import re-checks all seventy-eight tags
  on every run and refuses to build if one of them is not public domain.

- **The card table says what just happened.** Everything on this table moves
  because somebody else moved it; sighted players catch that from the corner of
  an eye, and without it you were sitting at a table that silently rearranged
  itself. A polite live region now reads the last thing worth saying — the deal,
  a card played, a card laid face down and what it was declared for, the sweep,
  and above all the count, which is how the table says your turn has come. It is
  built from the public event log, so it cannot say anything the log does not
  already make public.

- **Card tables age out, and the mechanism now matches the promise.** A table
  nobody has come back to for six weeks goes, and takes its seats with it —
  which is what matters, because a seat holds a name a guest typed. Retention
  rides on the pages people open rather than on a scheduler: following a stale
  link retires that table then and there, and both the table page and the
  owner's own listing sweep a few more on the way past. An expired table no
  longer appears in that listing, so every way of asking about one now gives the
  same answer.

- **Put that card back.** Any card on the table can be moved by anyone sitting
  at it, and the last move can be reversed by whoever notices — the misplayer or
  the neighbour. That is the whole of the undo, and deliberately so: it is what
  a physical table does, and it is the reason nothing here refuses a play in the
  first place. It steps aside when the last move touched a hand that is not
  yours, because reaching into a hand is the one thing the table does not allow,
  and it stops offering once anything else could have disturbed the pile, since
  by then "that card" would be the wrong one.

  A Challenge now shows the decks and discards as real piles rather than counts,
  so a card can go where a card can go — discard one for a Favour, or take back
  one you played by mistake — without leaving the Challenge to do it.

  Two people reaching for the same card is ordinary rather than an error, and
  now reads that way: the table catches up, says who got there first, and clears
  the note after a moment.

- **The Challenge, played by hand.** Deal a round, place initiative, play cards
  face up or lay one face down with a declared action, sweep, count the
  initiative up, and end the round. The table shows you where everything is and
  moves what you tell it to; it does not run the round and never refuses a play.

  The GM's draw is a checklist rather than a number box — ch.7's three cards
  plus six cumulative reasons, rechecked every round — and it suggests a number
  the GM can overrule. Hands sort by value, because the book's own worked
  example has the GM do exactly that, and the GM's hand also splits lesser dooms
  from greater, because the mulligan is offered for a hand that is "mostly
  greater dooms" and grouping is the interface answering the only question that
  rule asks.

  Both modes share one pair of decks, which was the point of having modes at
  all. Leaving a Challenge sweeps the table to the discards — Crawlspace's
  answer, and the book's — sparing inspiration cards, which last until used or
  until the session ends rather than until the fight does. It confirms first,
  since it is the one control here that destroys work.

- **Decks mode — a shared card table you can actually play at.** Two decks and
  their discards, a card turned over into the discard, a shuffle, and the Fool
  prompting both decks to be shuffled when it comes out. Seats join by link
  with a character's name and no account; the GM lets them in, and a vacant GM
  chair can be taken by anyone already at the table.

  The discard is a _source_ as well as a destination, which is the one
  non-obvious thing here: ch.5's High Chant picks inspiration cards out of the
  minor arcana discard and hands them round, so you look through the pile, take
  a named card, and drop it into a seat's slot. It is also the only pile a
  command may name a card in, because it is the only one whose faces everyone
  can already see.

  This is most of a Crawl session on its own — a Test of Fate is a card off the
  top of the player deck — which is why it ships before any of the Challenge
  machinery exists.

- **Action menus, in both directions.** Pick up a card and the actions it pays
  for lift; pick an action and the cards that pay for it lift in your hand.
  Neither filters the other — everything stays selectable, because a menu that
  lists only legal choices refuses a play exactly as a rule would, and the GM
  rules on things the book never anticipated. There is always a "something
  else" line to type in whatever was just ruled.

  What lifts depends on who is holding the card. A player reads from the suit,
  per ch.7's suit-matching rule. The GM reads from the doom tier instead,
  because majors have no suits: a lesser doom pays for any Challenge Action, a
  greater doom for a creature's greater doom abilities, for any miscellaneous
  action _except_ Vigilance, or discarded for favour. Those last two are game
  strings, so they live in the pack rather than in the code.

- **Guided mode — the table walks the round, if you want it to.** The GM turns
  it on and the table says what is happening and offers the obvious next thing:
  who is still to place initiative, when everything is down, whose number the
  count has reached, when to ask for minor actions and when to reveal them.

  It is a prompter and never a gate. Every control stays exactly as available
  with it on as with it off, and the suggestions are derived from the state
  rather than stored beside it, so a table played entirely by hand leaves the
  guide correct rather than confused. The one place it declines to help is the
  opening deal: that needs the GM's own draw count, and a button that guessed it
  would be the guide making a ruling.

  Whose number the count has reached is worked out on the server, because it
  reads facedown cards. It discloses exactly what calling a number out loud
  discloses and nothing more — and while nobody is counting it says nothing at
  all, so a prompt can never run ahead of the call.

- **A shuffle only takes back its own cards.** You can still drop a card on the
  wrong discard — a physical table lets you, and picking it up again is how a
  mistake gets fixed — but shuffling no longer buries it in a deck it does not
  belong to, where nobody could find it and every later draw would be wrong.
  Strays are sent to the discard they belong to, so the mistake stays visible
  and sorts itself out at the next shuffle.

- **Chapter 7's worked example runs through the table.** The Steel-Clad Snakes,
  six goblins and the pendulum blade, played end to end as a test: the GM's
  draw coming to seven the way the book counts it, the hand splitting into the
  lesser and greater dooms it names, initiative down facedown and hidden from
  everyone but its owner, the count reaching four, Justice played for the
  goblins, three initiative cards turning over at 14, 11 and 5, three minor
  actions, the pendulum's VII revealed, and the count going on to seven — with
  every card the book leaves in each hand still there at the end.

- **A pass over everything the first real session found.** The decks were dealt
  in pack order, because creating a table never shuffled them. Turning over the
  Fool raised no prompt, since only a Challenge deal was watching for it. Any
  player could switch the table into a Challenge, which sweeps everyone's hands
  — that is the GM's. The GM had an initiative slot and an inspiration slot,
  and has neither: ch.7 gives them no adventurer, they play initiative for each
  _enemy_.

  Being let in needed a page refresh, because the client read its own seat from
  the page load while the roster came from the poll. Waiting players could not
  be admitted during a Challenge at all. And the combatants reflowed whenever a
  control appeared, so names slid under the cursor and an initiative card went
  to the wrong seat — they sit on a fixed grid now, and the space controls
  occupy is reserved whether they are there or not.

  Turned-over cards no longer vanish into the discard. They gather in front of
  you with their values added up, so a Test of Fate can be pushed and read —
  labelled as the cards' value, since your attribute and favour are yours to
  add and this table holds no character. The Challenge shows both deck counts,
  so "the decks did not reset" is visible rather than a promise. Inspiration
  slots hold more than one card: "no more than one" is the table's rule to
  keep, and a slot that physically refuses a second card is enforcement in
  disguise. And the GM has a reset button.

- **Three things wrong with getting to a table.** The card table existed and
  nothing linked to it — it now sits beside Rules reference on the game's front
  door. Starting a table then asked you to fill in a join form and wait for a
  GM's approval, when you _are_ the GM: the creator is seated as GM straight
  away. And the name field carried "Thursday game" as ghost text, which read as
  a table that already existed rather than as a prompt to type; the example
  moved beside the label, where it is plainly an example.

- **The card table looks like the book now.** The first pass invented a palette
  — dark green, grey, gold, brown backs — and read as machine-made because of
  it. This one uses the palette the book already has: black ink, and a room that
  inverts. Grey table and white cards in light mode, near-black table and bone
  cards in dark, with the ink unchanged in both, because paper is paper and what
  inverts is the room rather than the objects on it.

  No accent colour at all, per the reference's own reasoning that in a
  monochrome interior the accent _is_ the ink. The one exception is the book's
  single red, for greater dooms. Card backs are the Adherent of the Worm — the
  mark the book's terms call "allowed and encouraged" for third-party work,
  already in the pack — printed on the card stock, so a facedown card still
  reads as a card.

- **The card table has a design.** Dark ground, paper cards: the reference is a
  book and this is a surface you put things on, so the relationship inverts and
  the cards become the brightest objects on screen. The ground is wet stone
  rather than black, because a void behind a card reads as nothing; the single
  colour is a dim lantern amber from the game's own light mechanic, meaning
  exactly one thing — _this is yours_.

  The hard part was the facedown card, which must tell three people three
  different things at once. Showing its owner the face is the obvious answer and
  the wrong one: they would no longer be able to tell whether the table can see
  it too. So the back stays a back for everybody, and its owner gets the value
  as a mark _on_ the back — unmistakably an annotation, never a face. The
  declared action hangs outside the card on a public tag, because public
  information does not belong printed on a hidden object.

  Every action is reachable by click-to-place and by drag, neither a fallback
  for the other, and nothing is reachable only by right-click — with ctrl-click
  on macOS checked explicitly rather than left to the browser.

- **A game can contribute a card table.** `GameModule` grows a `cardTable`
  slot, and HMtW fills it: six functions covering what a card means, against a
  shell that supplies room-token URLs, seats with or without accounts, versioned
  commands, the public log and the polling loop. Two endpoints join them — a
  read-only poll that hands back the table as your seat may see it, and a
  command post that only an admitted seat may make.

  The slot is named for what it is rather than generalised into a "live shared
  surface", because no second game is coming: Stonetop has no cards. A narrow
  slot for one consumer is a small reversible cost; a universal abstraction for
  one consumer is the thing the architecture rules exist to prevent.
  `docs/architecture.md` and `docs/adding-a-game.md` say so, in the same commit
  as the boundary moved.

- **Commands, a public log, and the sync loop.** Applying a command to a table
  is now one guarded operation: a retried command lands once, a command that
  lost a race changes nothing at all, and each accepted one appends an event
  numbered with the version it produced — so a client's cursor is simply the
  version it already holds, one counter rather than two.

  The plan had clients replaying a stream of commands, which meant every command
  needing its own per-seat projection and a table of per-recipient secrets: a
  second way out of the building, guarded separately from the first. Syncing
  projected _state_ instead removed the problem rather than defending it. A
  player learns their new cards because their hand is in their own projection,
  so nothing private is left for an event to carry, and the log holds public
  facts alone — "seat 3 drew four cards", never which four.

  The client loop sits behind a seam so the polling decision stays cheap to
  revisit. It never has two requests in flight, measures quiet from the last
  _change_ rather than the last poll, and a hidden tab asks the server nothing
  while still waking promptly when you come back to it.

- **Bounds on a table.** Six seats, ten people waiting, a hundred thousand
  commands in a table's life, twenty-five live tables per account, and a name
  that has to be a name. The one that matters is the queue: asking for a seat is
  the single unauthenticated write in the feature — deliberately, since that is
  how someone without an account sits down — so it is the one place rows could
  otherwise pile up.

  Expired tables stop counting against an account, so the cap is on tables in
  play rather than on a lifetime of them. And the seat cap is checked again at
  the door as well as at the request, because a queue can outlive the space it
  was queuing for.

  The polling policy lives beside them, because it is the same problem seen from
  the client: a hidden tab asks nothing, a Challenge is asked about every
  second, everything else every three, and a table nobody has touched backs off
  by doubling to a fifteen-second ceiling. D1 bills per query rather than per
  byte, so how _often_ a client asks is the only lever that exists.

- **Seats without accounts.** A player can hold a seat at a card table with no
  sign-up at all: they give a character's name and the table issues a ticket
  their browser keeps. The seat is the identity and the ticket is only proof of
  it, so somebody who clears their cookies has not lost their hand — the GM
  re-seats them, the same row comes back with the same cards, and the old
  ticket stops working.

  Arriving is gated on the GM's approval, except when there is no GM, because a
  table whose first arrival had to wait would have nobody able to grant it. For
  the same reason a vacant GM seat may be claimed by anyone at the table: a GM
  who loses their cookie would otherwise lock out everybody including
  themselves.

  Secrets are stored as hashes and never in the URL, since people share their
  screen mid-game and a capability in the address bar is a capability everyone
  on the call can read.

- **Card tables persist.** Two new tables: a card table (its game, its owner,
  the token that goes in its URL, the game's opaque state blob and the version
  that guards writes to it) and the seats at it. Creating one requires an
  account; sitting at one does not, which is the whole abuse story — it removes
  the only unbounded anonymous write endpoint, and what remains is bounded by
  the seats a table holds.

  Retention is six weeks and is kept by the act of asking: a table nobody has
  touched reads as gone and is deleted on the way past, with a bounded sweep
  riding along so tables nobody ever revisits do not live forever. No
  scheduler, because there is nowhere good in this deployment to put one.

  Writes are guarded by a version rather than a read-then-write, so two
  commands landing together cannot both win: the second is refused, which is
  the "someone got there first" that is the only refusal this design has.

- **Fixed: cards could be duplicated, and one seat could empty another's hand.**
  Moving a card into the zone it already occupied produced a second copy of it,
  because the two zone assignments collided on a single key. It is now a
  reorder, which is a useful operation in its own right — bringing a card to the
  top of its pile.

  And _seeing_ a zone had been conflated with _reaching_ into it. Those are
  different questions: any card lying on the table may be moved or flipped by
  any seat, which is what lets someone turn over the initiative card of a
  player who has wandered off, while a hand is reached into by nobody but its
  owner. Zones now carry both properties, and a hand is the only thing whose
  reach is restricted.

  Both survived six commits because nothing checked the most basic invariant of
  a card game: that cards are conserved. There is now a test that plays a whole
  round — dealing, a mulligan, a facedown card replaced and revealed, a sweep,
  the end of the round, two reshuffles — and counts after every step.

- **Per-seat projection, and the leak tests that hold it to account.** A client
  is never handed the table; it is handed the part of it that its seat may see.
  Zones whose faces a viewer is entitled to read come with their card ids; the
  rest come with a count alone, which is not a secret — everyone at a real table
  can see how thick a hand is.

  The test that matters serialises a whole projection and searches it for every
  card the viewer should not know, rather than checking the fields anyone
  happened to think of, so a leak through a field added later fails without
  anyone remembering to look for it.

  Two things stay public on purpose. A facedown card's declared action, because
  ch.7 has the player state the action while only they know the value. And that
  the Fool is in play, because the end-of-round reshuffle is required and one
  nobody knows to perform is worse than a hand that is slightly less secret —
  _whose_ hand holds it, the part that would change how anyone plays, stays
  hidden.

- **The exceptions that give the round its shape.** A facedown card is now one
  slot per holder rather than a pile, because the book allows one facedown
  action at a time and answers a second by replacing the first — so the table
  replaces and discards rather than refusing. Which side of the initiative card
  it sits on is remembered, because that is what decides whether the card gains
  an attribute when it turns over or counts its face value alone.

  A facedown card also carries a **public label**. That is the rule rather than
  a nicety: ch.7 has the player state what action they are taking while only
  they know the card's value, so intent is table knowledge and the number is
  not.

  The Fool goes down with a partner in a single move, never alone, and it goes
  first, owes its player a second turn, and brings no minor actions with it.
  Interrupts are general rather than a Fool special case — a polearm's riposte
  before the charging goblin's attack resolves. Skipping a turn _closes_ the
  minor-action window rather than merely not opening it.

- **The round.** Ch.7's five steps as table state: a round number, the
  initiative currently being called, whether the minor-action window is open,
  and whether the Fool has come out. Beginning a round deals four to each
  player from the minors and the GM's own number from the majors, reshuffling
  the discard back in if a pile runs dry mid-hand — which the book does not
  cover, because at a physical table you shuffle and carry on.

  The GM's draw is a suggestion, not a total. The six cumulative reasons from
  ch.7 compute what the ticked boxes come to — and the tests check that sum
  against the book's own worked examples, including the imps who dwindle from
  twelve to seven and take the GM's hand from six cards down to five. The
  mulligan is a button: the book's condition is "mostly greater dooms" with no
  threshold, so there is nothing to test for and the judgement stays the GM's.

  The count is not capped at the king. That is the _players'_ range; the GM
  plays initiative from the majors, so an enemy can sit at a greater doom's 17
  and still has to be called.

  Ending a round discards unused hands and initiative cards to the right piles,
  and **leaves facedown cards in play** — a readied Dodge survives into the next
  round, which is most of what facedown actions are for. If the Fool was drawn,
  both decks shuffle, the major arcana included even though nobody drew from
  it.

- **Opponents at the card table.** The GM's enemies are now part of the table
  state: named entries with an initiative slot, a played pile and a facedown
  slot, added when the scene is set and equally addable mid-fight, because
  reinforcements arrive. They have no hand — ch.7 has the GM draw one hand of
  majors and play from it for everything they control, since "it's not
  practical to draw four cards per opponent".

  A group carries how many creatures it stands for, and can be split: five
  unwolves become three and two when they stop being on the same adventurer,
  and the mob rules count per target. The original keeps its cards; the new
  entry starts empty.

  An opponent's hidden cards belong to the GM _role_ rather than to a person,
  so the seat can change hands — which it must, since a vacant GM seat is
  claimable and joins need GM approval — without rewriting a single zone.

- **A card-table engine for HMtW.** Pure TypeScript — no UI, no database, no
  ambient randomness — modelling the table as zones of cards with a visibility
  and a capacity. That one idea does a lot of work: flipping the top of a deck
  into the discard and revealing a facedown card are the _same_ operation, a
  move between zones, because a card's face is visible on account of where it
  is rather than a flag it carries.

  Shuffles take a seeded generator the caller supplies, so the deck order
  belongs to the server and a test can assert an exact deal. A command names a
  _slot_, and may name a specific card only where that card is already public —
  the discard, which is where a High Chant's inspiration cards get chosen from.
  Asking for a named card in a hidden pile or someone else's hand is refused,
  because being able to ask means already knowing.

  What it will not do is referee. It refuses the impossible and the unsafe and
  has no opinion about the merely illegal: play a Cups card for a Swords action
  and it will move the card, because the people at the table have the book open
  and this is a card table, not an umpire.

- **The HMtW pack learns the deck and the Challenge Phase.** A new
  `data/` section of the pack (hand-authored, tracked in both `content/` and
  `static/`, with its own `SCHEMA.md`) holds what the coming card table needs:
  the two decks and how the book splits them — fifty-six minors plus the Fool
  borrowed into the player deck, the majors I–XXI without it — every card's
  value from ch.7's sidebar, the lesser and greater doom bands, the four suit
  glyphs the pack already served, and the Challenge Actions grouped by the suit
  that pays for them. Hand sizes come with it: four for a player, and for the GM
  a base of three plus the book's six cumulative reasons to draw more, as a
  checklist rather than a number.

  It is all data because none of it may live in app code, and it is deliberately
  short of one thing: any way to compute a total. An action's value is a card
  plus an attribute, and this pack holds no character at all. The catalogues fill
  menus and suggest counts; the table never rules on a play.

### Fixed

- **Signing in with Discord works again.** Discord began naming itself in its
  sign-in reply, and the sign-in library turned down any reply it didn't
  expect. Google was never affected.
- **Tests of Fate appear sooner.** Outside a Challenge the table was asked
  about every three seconds, so each card of a Test of Fate reached everyone
  else up to three seconds late. Now any change keeps the table on the
  one-second cadence for two minutes, in the decks as in a Challenge.
- **A seat request can't be missed.** For the GM, the line pinned to the top of
  a Challenge says who is asking for a seat, with Let in and Turn away. On a
  narrow window the list further down was below the bottom of the screen.
- **Out of turn stays usable all through a turn**, its minor actions and working
  it out, for the GM's enemies as for players. It needed an action, and the
  action picker only came with a turn or a minor action of your own.
- **Only the GM hands out inspiration.** Every player was offered "Give <name>
  an inspiration card" on their own seat mid-fight, and the server let anyone
  fill anyone's slot. Now the slot shows only to whoever runs the table, and the
  server agrees.
- **A player holding only the Fool isn't asked for a minor action**, and the
  count moves past them, as past an empty hand.
- **Small things from Session 14.** Your own face-down card shows its value
  ("2") rather than its rank ("II", which read as 11); "Where everyone is"
  labels a creature's numbers, "Health 3/3 · Defense 0/3"; the hand says it is
  sorted by value; and clicking a seat's readied card uses it, where it sent a
  command that doesn't exist.
- **A server hiccup no longer reads as a closed table.** Any reply that wasn't
  the table's own, Cloudflare's error page included, said "This table is no
  longer taking cards", and a failed request could leave the page ignoring every
  press until a reload. Now only a real 404 or 410 says the table has gone; a
  command that gets no answer is sent once more with the same key (safe, since a
  repeat is replayed, not run twice) and then says "The table didn't answer. Try
  again."
- **A tie on the card table says so, and Skip is never taken for Next.** When
  two people share a number and one has gone, the line at the top says who, and
  a screen reader tells the other it's their turn too. The GM's Skip names who it
  skips and is a quiet button, as are the other overrides, and the button ignores
  presses for a moment after it changes what it does. Next carries the round it
  was pressed on, and the server refuses it if the round has moved since.
- **Five fixes to the card table from a design review of a live table.**
  - **"Your move" on a phone lands on your hand.** The link in the pinned guide
    used to jump to the heading below the hand, which left the cards hidden
    behind the guide itself.
  - **The table says a round is over.** After a round ends the deal panel opens
    by itself, the strip reads "Round 1 over", and the guide asks the GM to deal
    round 2 while telling players who they are waiting for. Players used to be
    shown the GM's instruction, and every round after the first began with a
    closed panel.
  - **A picked-up card looks picked up.** It lifts out of the row in a heavy
    ring. Selected, lit and keyboard-focused cards used to share one outline.
  - **Passing notices appear where you are.** "Someone got there first" is
    pinned to the foot of the screen, not printed under the title two screens
    above the hand.
  - **"Look closer" is no longer covered by the guide line**, and nor is the
    pane for looking through a pile.

These came out of the card table's first live test, a GM and three players on
25 November 2026.

- **GM cards no longer end up in the Player discard.** Clearing a Test of Fate,
  the Sweep, the end of a round and leaving a Challenge all chose a discard by
  whose spot a card was in, so a GM card turned over or played in front of a
  player went to the wrong pile. Every card now goes to its own deck's discard.
  Removing a player or an enemy that still held cards used to take those cards
  out of the game; they go to the discards now too.
- **"The Fool is out" is no longer shown to everyone.** It told the whole table
  that somebody was holding the Fool. Only whoever can see the Fool is told; the
  end of the round shuffles both decks as before, and now says so.
- **Only the player whose turn it is is told so.** The turn line said "…that is
  you" on every screen. Now the acting player reads "your turn" and everyone
  else reads whose turn it is, and a screen reader hears "Your turn" only on the
  right screen.
- **The GM's draw fills itself in.** The number of enemy types still standing,
  and whether they outnumber or double the adventurers, are ticked from the
  table, and the GM can still change any line. The test drew 7 cards where the
  book gave 6, because each enemy had been counted as a type. The Castle
  Automatic's house rule — one card fewer with only three adventurers — is on
  the list, labelled as a house rule, and ticks itself at three.
- **A Challenge's discard piles can be opened** and looked through, as Decks
  mode's always could.
- **Look closer shows the scene picture at full size.** It opened a box barely
  wider than its Close button.
- **Drawing from an empty deck shuffles its discard back in first**, as dealing
  already did, instead of failing.
- **The end-of-round check always comes.** It only appeared after "Close minor
  actions"; counting on past the last card or sweeping instead now brings it
  too. Until then, the turn line names who is still to act.
- **A chosen Challenge Action was invisible in dark mode.** It was filled with
  the mark and lettered in the card's colour, and in the dark room those are the
  same value — bone on bone, at a contrast ratio of 1:1. It is lettered in the
  room's colour now, like every other filled control.

### Changed

- **The front page lists everything a game has.** It named three of the six
  things a game can offer, by a rule nobody had written down, and the rule went
  stale twice without anyone noticing — Stonetop's Moves & Gear was missing from
  the day it shipped, and so was the card table. His Majesty the Worm's card had
  one button on it, and it was not the interactive thing.

  It reads the registry now, so a new kind of page appears there on its own. To
  keep two games' worth of tools a front door rather than a wall of twelve equal
  buttons, each game leads with the one thing it most wants a stranger to do —
  build a character, or open the book — and everything else is a quiet link
  beside it.

- **The table is the room now, not a rectangle in the middle of one.** It sat
  inside the shell's reading column with white either side, and scrolling
  detached it from the header — it read as an embedded widget rather than a
  place. Pages can now ask the shell for the whole window, which the card table
  does; nothing in the shell knows whose page it is.

  The empty band under a fight closed with it. Every combatant was reserving
  room for the two "Play facedown" buttons and their note — a block only _one_
  of them could ever show, since a facedown card goes in front of its holder and
  you are the only holder you can be. Those moved down to the hand, beside the
  card they are about, and a combatant now reserves a heading and one row of
  cards.

  Fields got one scale between them. "Imps" was twice the width of "4", which
  was twice "3", sized by the words inside them rather than by what they hold.
  There are two things a field on this table holds — a small number or a name —
  so there are two widths.

- **A seat reads as the same person in both modes.** Decks mode drew a seat as
  a rail entry and the Challenge drew it again as a section heading, from two
  sets of rules that had drifted: the Challenge never said which combatant was
  _yours_, and never said how many cards anyone was holding, though both are
  public and both matter in a fight. One block does it now, and both modes use
  it. The layouts still differ, and should — a rail is 12rem wide and a
  Challenge seat carries an initiative card, a facedown slot and a played row
  that grows without limit, so no rail was ever going to hold one. What is
  shared is the person, not the space around them.

  Inspiration cards show in a Challenge now too. Ch.5's cards are held
  publicly and survive both the Sweep and the end of a Challenge on purpose, so
  the one place they were invisible was the one place you would reach for one.

  The discards took a name change with it. They read "Minor arcana discard" and
  "Major arcana discard" in Decks mode while the deck beside them said "Player
  deck", and "Player discard" in a Challenge — the same pair labelled by what is
  in it in one place and by whose it is in another. They are all named for whose
  pile it is now; what a pile holds is on the card facing up.

- **Buttons have three weights now, and the destructive one stopped shouting.**
  Every button on the table was the same border, size and weight, so "Deal the
  round", "Sweep" and "Reset the table" were indistinguishable — and on a phone
  the last of those wrapped onto its own row and became the most prominent
  control on screen. Monochrome has no accent to reach for, so the weights are
  fill, ink and type: the action a region exists for is filled with the ink and
  lettered in the room's own colour, ordinary controls keep the outline the
  table already had, and bookkeeping drops to the label step in quiet ink.

  Destructive is not a fourth weight. "Reset the table" takes the quiet one and
  gets its safety from sitting apart from the controls a thumb is aiming for and
  from asking before it acts — a destructive control nobody can find is its own
  kind of failure.

- **The round now says where it is, loudly.** "Round 3, Initiative 7" is the
  only question anybody asks mid-fight — it is how a player knows their turn has
  come — and it was set in the smallest type on the page while six equal-weight
  buttons shouted over it. It leads the strip now, at a type step the table did
  not previously have, and the count's − and + sit inside the number they move
  rather than floating among wordy buttons with nothing to do with it. Guide,
  minor actions, Sweep and End the round are once-a-round bookkeeping and are
  sized like it.

- **Dealing a round got out of the way of playing one.** The GM's draw
  checklist, the two hand-size fields and Deal took the whole first screen of
  every Challenge — on a phone, some 1,700 pixels of setup before a single card
  was visible, every round, for the life of the table. They fold into one
  control that says what it leads to, opens on a table that has never dealt, and
  closes once it has.

  The Mulligan does not go with them. It is judged holding the hand — "discard
  and draw again when it is mostly greater dooms" — so it now sits beside the
  GM's hand, next to the lesser and greater grouping that answers the question,
  rather than behind a panel that has closed by the time anyone can decide.
  Adding an enemy moved to the combatants, where the enemies are; it read as a
  pair with Deal only because the two had been put side by side.

- **The card table's quiet greys were too quiet.** An audit against WCAG 2.1 AA
  found the light room failing 1.4.3 wherever it spoke softly: labels, counts,
  hints and seat lines were 55% ink on a grey table, which is 3.35:1 against a
  required 4.5. The values are now set by measurement rather than by eye —
  quiet text at 5.60:1, and the edge of every button and field at 3.35:1 for
  1.4.11, which asks 3. The quiet value is measured against the _recessed_
  ground rather than the table, since that is the darkest surface it ever lands
  on.

  A leftover from the rejected palette turned up in the same pass: the mode
  buttons were a bone-coloured literal that came out at 1.36:1 on the light
  table — very nearly invisible, and the clearest sign that rule had never been
  seen in both rooms. The narrow-screen layout also stopped pushing 23 pixels
  past a 320px viewport, and the controls that were a pixel under a 44px target
  are no longer.

  Looking through a discard now takes the keyboard with it. The panel is
  appended after everything else, so focus used to stay on the pile behind it
  and a keyboard user had to tab through the whole table to reach the cards they
  had just asked to see.

- **A game's front door says whose it is.** `/hmtw` was titled with the game's
  name and nothing else — which is how the publisher would title it — so a
  visitor had no way to tell a fan-made reference from the official site. The
  page now opens with a plate line above the name ("Unofficial rules
  reference", set in the book's own small-caps display cut) and closes with a
  colophon: the compatibility statement the book's license requires, verbatim,
  plus links to the game-text license and to the book's own credits page. All
  of it comes from the pack — `manifest.attribution` and `manifest.license`,
  the same two fields `/credits` builds from — so Stonetop's front door gained
  its own attribution and CC BY-SA link at the same time, and a new game gets
  one for free.

- **Licensing links go somewhere readable.** The HMtW pack license pointed at
  its served `/content-packs/hmtw/LICENSE.md` — raw markdown, which browsers
  show as plain text or offer to download. Both `/hmtw` and `/credits` now link
  the file on GitHub, which renders it and shows its history. The README also
  documents HMtW's licensing, the second vault in the content pipeline, and the
  two hand-authored parts of its pack; all three sections had been written when
  Stonetop was the only game.

- **The affiliate disclosure drops its attribution window.** It said "within a
  couple of weeks"; DriveThruRPG's published figure is 15 days, but the credit
  is last-click and lapses the moment a reader follows anyone else's affiliate
  link — so any window short enough to state needs a sentence of conditions to
  be true, and goes stale when they change it. It now says "if you buy
  something through my affiliate link", which is accurate under all of them.

- **The HMtW logo is visible in dark mode.** The "Adherent of His Majesty the
  Worm" third-party logo is the book's ink line-art — every opaque pixel is
  pure black — so on the dark page it was black on near-black and simply gone.
  Its theme inverts it there, as it already did for the book's diagrams.

- **The Gamemaster opt-in is something a reader can find and understand.** The
  note explaining the gate was itself gated, so the only reader who could reach
  it was one who had already opted in. Everyone else met the gate as a lone
  checkbox in the contents — and on a phone the contents is a drawer, so a
  player browsing the book would never meet it at all. The note
  (`/hmtw/reference/gamemaster-content`, formerly
  `…/for-the-gamemaster-s-eyes`) is now a player-visible page: it lists in the
  contents, answers a search, and carries its own Opt in / Opt out control. The
  checkbox keeps its label and gains a "What's this?" link to it, for both
  games.

  The interstitial button said "Include this — take me back", which named two
  actions and left the reader to guess which one it did. It does both, in that
  order, and now says so: "Opt in and continue".

### Fixed

- **The reference no longer loads a whole book to render one section.** A
  section page fetched every rules document its game ships — 1.26 MB for HMtW,
  3.2 MB for Stonetop's two books — which was enough work per request to trip
  Cloudflare's Worker CPU limits (intermittent 1102 / HTTP 503, 2026-08-08).
  Memoising the parse cleared the 503s but not the cause, and measurement
  showed the cause was worse than filed: because these loads are _universal_,
  a cold isolate inlined the entire corpus into the HTML for hydration to
  replay (one section page weighed 1.43 MB, on about 1 request in 12), and a
  warm one simply moved that download to the browser instead. Every reader was
  getting the whole book either way.

  A new pipeline stage (`npm run build:pages`) now emits a nav spine and one
  file per section, so a page fetches its own body plus a contents tree and
  nothing else. Per-render bytes drop from 1.26 MB to ~120 KB (HMtW) and from
  3.2 MB to ~250 KB (Stonetop); the inlined payload for a warm render is
  1.3 KB. Sections below a game's page depth keep their URLs, redirecting to
  their host page's anchor as before.

  Two behaviour notes. Wikilinks now resolve against the pack's prebuilt link
  index, which is unfiltered — for a game shipping no spoiler interstitial,
  links into gated sections used to degrade to plain labels and are now live
  links that land on a 404; both live games ship an interstitial and are
  unaffected. And the `/g/<game>/reference/…` legacy routes, which have
  redirected since commit 95, had kept whole-book loaders alive behind the
  redirect; those are gone.

- **Post-deploy checks now render a page.** `npm run smoke` fetches a real
  section page from each game and asserts 200, the section's own title, and a
  sane page weight, sampling repeatedly to catch a cold isolate. `/api/health`
  and the static pack JSON both answered `ok` throughout the incident above,
  which is why it reached production at all.

- **The mobile drawer's label and the sidebar's open chapter** were resolved by
  searching the contents data for the active section, which only worked while
  that data held every heading in the book. On Stonetop, where every heading is
  its own page, deeper sections would have fallen back to "Contents" with the
  whole tree collapsed; both now read the section page's own data.

### Changed

- **HMtW content reimported.** The Introduction is restructured upstream in the
  vault: it opens on the introduction itself rather than a copyright page, with
  the credits moved to the end under their own heading, the Calvino passage set
  as verse, and the Underworld definition promoted to a lede. Chapter 1's
  four-phases summary moved above the heading it belongs to. The duplicated
  William Blake epigraph credit in Chapter 4 is gone — the vault carries it both
  inside the callout and again as a bare line, so it always rendered twice;
  dropping the epigraphs left the orphan standing alone with nothing to credit.
  (Fixed upstream in the vault; the importer rule that had stood in for it is
  gone, and the rebuild is byte-identical either way.)

### Added

- **The importer can rewrite text the vault spells wrong for the web**
  (`textReplacements`). Its first use: the book prints the four tarot suits as
  pip icons, which the vault stores as the literal words SWORDS / DISKS / CUPS /
  BATONS beside each suit's own name — so the app read "SWORDS **Swords:**", and
  for Pentacles named the same suit twice under two different names. The vault
  is shared with other importers and read-only, so the fix belongs in the
  config. HMtW reimported; the diff is those nine tokens and nothing else.

- **The reference has its own error page.** A stale deep link used to fall
  through to SvelteKit's default — "404: No such rules section" as bare text on
  an empty page, with no contents, no search and no way back — on a product
  whose pitch is shareable deep links, and where every heading being its own
  page makes a renamed heading a routine source of them. The reference's error
  page renders inside its own layout, so both recovery paths are already on
  screen.
- **A chapter page with no rules on it now reads as a contents page.** Openers
  like "The Omphalic Market" are a lead-in and a list of what's inside; they
  used to wear exactly the same clothes as a page that answers a question, so a
  reader mid-session couldn't tell whether they had arrived or were still
  navigating. Their child list is promoted from a muted "In this section"
  footnote into the contents list it actually is.

### Fixed

- **The phone pass.** The header no longer wraps to four lines: game links are
  desktop-only now, which takes the header from ~130px of an 844px viewport back
  to one 62px row — inside a game the breadcrumb names it a line down anyway.
  Sidebars fall to the end of the article instead of sitting where the importer
  hoisted them, so a reader opening "Tests of Fate" gets the rule rather than
  eleven lines about a different subsystem. And the reference landing no longer
  tells a phone reader to "use the contents on the left", where the contents is
  a button at the top.

- **Keyboard focus is drawn in the active game's ink, not Chrome's blue.** There
  was no `:focus-visible` rule anywhere, so focus fell to the browser default —
  1px blue, which on HMtW's strictly two-ink palette was the only chromatic
  thing on the page. The search field's UA cancel button is redrawn for the same
  reason. Both are shell-level, so every game gets its own ink for free.
- **A game with no character builders has a real call to action again.** The
  solid button treatment was hard-coded to the first _creator_, so on a
  reference-only game like HMtW the single door into the product — "Rules
  reference" — rendered as an 18%-opacity hairline outline. The first action in
  the row now takes it, whatever that action is. Stonetop is unchanged.

- **The HMtW reference no longer scrolls sideways on a 1440px laptop, and its
  lines are 66 characters instead of 82.** One root cause: the theme sets an
  18px root font size, so `1rem` in a declaration is 18px while `1rem` in a
  media query is always 16px. The sidebar rail engaged at `84rem` (1344px,
  media) while the main column was `79rem` wide (1422px, declaration), so
  between those widths the floated rail hung past the viewport. The rail's
  breakpoint is now written in px — the one place in the file where the two
  units genuinely differ — and derived from the columns it has to fit. The text
  measure moved to a single shared token and now applies at every width, not
  just alongside the rail.

- **HMtW no longer renders the chapter epigraphs.** The book opens chapters with
  a literary quotation — Leiber, Dante, Zork — which is lovely in a book you read
  front to back and pure toll in a reference you open mid-session with a
  question, because it sits above the fold on exactly the pages a reader lands
  on. 40 of them, median 290 characters, longest 804; on a phone the Leiber
  quotation was a full screen of centred display script between the reader and
  the rule they came for. The text stays in the content pack — this is a new
  `referenceOmitCallouts` list on the game module, so any game can drop callout
  kinds it treats as furniture without a reimport, and reverting is a one-line
  edit. Almendra Display and the `size-adjust` wrapper that normalised its
  authentic counterpart retire with it.

- **HMtW chapter titles are set in IM Fell Great Primer SC, and every reader
  gets the same one.** The h1 role used to lead with the creator-pack's
  `XiparosLombard`, so the titles Chris reviewed were a rendering nobody else
  received — and the divergence hid a real defect: Xiparos' swashes cut through
  the breadcrumb above and crossed the rule below, invisible on any machine
  without the pack installed. Display roles now name no local face. The
  replacement is the body face's own display cut rather than a new family
  (going up an optical size is how a Fell book sets a chapter title), it scans
  faster than the Uncial Antiqua it replaces, and it already shipped for table
  heads — so `@fontsource/uncial-antiqua` is gone at no payload cost. A lede
  directly under a chapter title also drops its top hairline, which had been
  reading as a second rule 40px under the h1's own.

- **The reference reader has a mobile shell.** Below `md` the contents no longer
  stack above the text as a chapter list you scroll past: a sticky bar carries a
  contents button — labelled with the section you're in, so it orients you once
  the page's own breadcrumb has scrolled away — and the search box, which now
  floats for the whole page rather than only while the old sidebar happened to be
  on screen. The tree itself opens as a drawer, at the reader's position with
  their chapter expanded, and closes itself on navigation. Deep links to headings
  past the game's page depth now clear the bar instead of landing underneath it.
  The bar is present in embed mode too, where the app header is hidden and it's
  the only navigation there is. Desktop is untouched.
- **The bar's search box searches as you type**, in a panel below it, rather than
  making you navigate to the search page first. It runs the same code the search
  route does — one component now, so the debounce, the index gating, the pinned
  index-terms strip and the snippets can't drift apart — and the Gamemaster
  opt-in sits in the panel, because opting in is what adds the GM index to the
  query. Enter still goes to the search route for its shareable `?q=`, and the
  search indexes are memoised per game, so opening the panel repeatedly doesn't
  re-fetch or re-parse a megabyte.

### Fixed

- **The suit glyphs are back.** They were being stripped with the artwork, which
  is right for the book's illustrations and wrong for these: they're the
  hand-authored marks this pack already ships and already uses on the game
  landing, and in the Gamemastering belt slots and Appendix D's district lines the
  mark is the _only_ thing identifying which suit a rule belongs to — so the line
  rendered as "- : First belt slot". Now allowlisted like the affliction clocks:
  24 references across four chapters, at text size, inverting with the theme.
- **The Morale table sits inside the Morale sidebar**, as the book prints it,
  instead of trailing it as loose body prose.
- **Sidebars sit with the section that owns them.** Audited all 84 that ship, then
  Chris reviewed every placement against the book: 36
  were attached to the wrong one, and two kinds of wrongness couldn't be
  expressed before. Some belong to the entry they _precede_ — the book prints
  them in the margin at the foot of the previous column — so "Learning the
  Challenge Phase" had pinned itself to "5. End the round", the last step of the
  sequence it introduces. Others belong to a whole section while trailing one
  item of it: "Effect names" sat on the single effect "Trip", "Sorcery" on one
  Wands talent rather than the Path, "Negative bonds" on a single Bond. Each is
  now declared in the importer config, and a heading rename that would strand one
  fails the build rather than quietly dropping it back where it fell. The upkeep
  tiers stopped being a sidebar altogether — they're a table in the book, and now
  they're a table here.
- **The type reads as a hierarchy again on a machine with the book's own fonts.**
  Every size was tuned against the OFL substitutes, so the creator-pack faces —
  whose x-heights are nothing like them — rendered wrong: subheads came out
  _smaller_ than the body they head, and chapter epigraphs became unreadable
  hairlines. The epigraph's face is now scaled to its substitute's proportions,
  and Caslon Antique is gone entirely: text set in it cannot be selected in
  Firefox, which is a worse bug than not seeing the authentic face. Headings also
  take clear space above and sit tight to the text they introduce, rather than
  floating equidistant between the two — h5 and h6 had never been given any space
  above at all.
- **HMtW reimport** — the vault's own reading pass caught two things the site
  was showing wrong: the Underworld layout steps in Appendix E were numbered
  from 1 where the book has 2–7 (the export had wrapped each step mid-sentence,
  and rejoining them restored the count), and two words were spuriously bolded
  in Chapter 4. Search indexes rebuilt to match.
- **The underfolk Doings quote keeps all seven of its verses.** Only the first
  line carried the callout marker in the vault, so every paragraph after it fell
  out of the quote box and read as body prose. Vault-wide sweep found no second
  instance, and the one broken inline wikilink it turned up — an Appendix E
  sidebar pointing at a heading that no longer exists, rendering as
  "(Optional Rules:)" mid-sentence — now reads "(Overland Travel)".
- **Sidebars stop splitting a heading from its own content**
  (`hoistMaxDepth`): the hoist anchored to the nearest preceding heading of any
  depth, so a sidebar following a `#### Label:` + list pair landed between the
  label and its list — visible on the underfolk names and on five bestiary
  entries, where a monster's sidebar sat inside its Greater dooms list. Hoists
  now ignore headings past the game's page depth. Where a margin sidebar
  belongs to the entry it precedes rather than the one it trails, membership is
  declared per title (`hoistForwardTitles`) instead of guessed: the imp and
  nymph desire tables now head their own entries rather than the Harpy's and
  the Mimic's. Stonetop declares no hoists and regenerates byte-identical.

### Security

- **Packages with published flaws updated**: Auth.js, SvelteKit 2.70.4, Vite,
  wrangler and the packages under them. What's left on `npm audit` for the live
  site is fixed only in SvelteKit 3, which Auth.js doesn't support yet. None of
  it reaches Splatbook: there are no catch-all routes, no remote functions, and
  no visitor's text in a prerendered page's cache header.

## [2.3.2] - 2026-08-07

**The reading pass** — Chris read the book in its own app and the app
grew to fit: real hierarchy, real margin sidebars, pages sized like
sections instead of headings.

### Added

- **Reference page granularity** (`referencePageDepth`): a game can declare
  that headings past a depth aren't pages — they render inline on their
  nearest page ancestor as real headings with anchors, and their old URLs
  redirect there, so search hits, wikilinks, and bookmarks keep working.
  HMtW sets 3: talents, spell components, and statblock fragments read as
  one page now instead of dozens of two-paragraph ones.
- **Pack-authored insertions and owned-art allowlists in the importer**
  (`insertions`, `stripCalloutTitles`, `keepImages`,
  `demoteHeadingsToBold`, `preserveLineBreaks`) — Splatbook-only notes
  live in config rather than the shared vault, hand-drawn diagrams survive
  the art strip, and index/spell lists keep their line breaks.

### Changed

- **HMtW reading pass** (staging findings): the book's real heading
  hierarchy survives import (cascading demotion); sidebars live in a
  true right rail on wide screens — additional width, never carved from
  the text column — top-aligned to their section heading (a new
  `hoistCallouts` import transform), no icon; callout inline titles
  render as titles; nav surfaces nest one level with disclosure toggles;
  the landing and left TOC wear the book's faces; per-game favicons
  (HMtW's is Chris's ouroboros). Verified in a Zoom Whiteboard iframe —
  the phase-22 acceptance test.

## [2.3.0] - 2026-08-07

**The second game** — His Majesty the Worm proves the framework promise:
a whole rules reference in the book’s own clothes, behind one registry
line, with the shell honest about what each game can and cannot do.

### Added

- **His Majesty the Worm — game #2** (phase 22). A rules reference and
  deliberately nothing else: the full open game text of Josh McCrowell's
  Silver-ENNIE-winning megadungeon game at `/hmtw/reference` — 17 chapters,
  searchable with 364 curated index terms pinned above the fuzzy hits, in the
  book's own look (its strict black-on-white, inverted for dark mode; the
  book's OFL Fell faces plus the substitutions audited in
  `docs/hmtw-fonts.md`). The Gamemaster's chapters
  (10, Appendices C–E) sit behind the per-game spoiler opt-in, and a link
  into them lands on a "For the Gamemaster's Eyes" interstitial with the
  toggle, never a 404. The Tomb of Golden Ghosts tutorial dungeon is omitted
  — the reference points at the official Designing
  Dungeons course instead. Text used under the book's own reuse grant; the
  landing carries the Adherent of the Worm logo and buy links (official
  site, DriveThruRPG affiliate with the usual disclosure).
- **Embed mode** (`?embed=1`): any page renders chrome-less for iframe
  embedding — built for reading the reference inside a Zoom Whiteboard. The
  attribute is stamped server-side (no header flash on first paint) and the
  reference search form keeps the param across submits and reloads.
- **Per-game spoiler opt-ins.** `reference.showSetting` is namespaced per
  game now — a Stonetop Book II opt-in no longer opens another game's GM
  chapters (and vice versa); existing opt-ins survive via a read-time
  fallback.
- **Pack-supplied landing copy** (`landing.json`): a game's front door can
  carry its own tagline, blurb, logo, and outbound links, and the shell
  stops offering builders or campaigns for games that have none (a
  reference-only game got a founder's tour of nothing before this).
- **Curated pinned search terms**: a pack can ship a hand-authored index
  (`content/<game>/index-terms.json`); the build resolves every target —
  failing on dead anchors — and splits the artifacts player/GM at build
  time, because the term labels are themselves the spoiler.

### Fixed

- **Body links into gated chapters stay live.** They used to degrade to dead
  text, so the spoiler interstitial could only ever be reached by pasting a
  URL; now (for games that ship an interstitial) they land on the
  explanation + opt-in. Benefits Stonetop's Book I → Book II links too.
- **Moves & gear stopped showing raw `[[wikilink]]` syntax.** A basic move's
  closing "see [[06 - Player Moves#^clash|Clash]]" now renders as a real
  in-app link to that rules section, resolved through the pack's new compact
  link index (fetched once, ~170 KB — not the 3 MB of rules trees). If the
  index hasn't loaded, the text shows the plain label instead; raw `[[…]]`
  never reaches the reader.
- **The play sheet's Moves tab (and level-up cards) resolve wikilinks the
  same way** — "see [[…|Clash]]" inside a move's text is a real reference
  link at the table now, not vault syntax.
- **Steading text renders its markup instead of printing it.** The steading
  moves' "see [[…]]" closers become real reference links (tracker and
  end-of-session flow alike), improvement effects resolve theirs, and the
  read-only sheet's Resources/Fortifications/Assets lines render inline
  markdown — the draft horses' _large_, _powerful_ tags emphasise instead
  of showing literal asterisks.

- **Debilities are the book's three conditions, and they roll at
  disadvantage.** The sheet had six per-stat toggles that quietly shaved 1
  off the stat — an invented rule. Now marking _weakened_, _dazed_, or
  _miserable_ (from either stat of its pair) marks the one condition, both
  linked stats show it, and rolling either stat is at disadvantage — extra
  d6, drop the highest — exactly as Harm and Healing says. A dice-panel
  advantage cancels it, per the book's stacking rule. Character blobs
  migrate (schema v4): a marked stat flag becomes its pair's condition.
- **Steading debilities do what the playbook prints, not just sit there.**
  _Diminished_ rolls Deploy, Muster, and Pull Together at disadvantage
  (the roll button says so). _Lacking_ makes every reader treat Prosperity
  as 1 lower — rolls use the reduced value, and both the tracker and the
  read-only sheet show "counts as" next to the printed number. _Malcontent_
  changes the seasonal Fortunes reset: turning the season now resets
  Fortunes to +1 (+0 while malcontent) after the Seasons Change roll,
  which the reset had been missing entirely.

- **The Book II opt-in sticks for signed-in readers.** First staging finding:
  the checkbox saved the preference but snapped back a beat later (and once
  set another way, wouldn't change). The server layout load that supplies the
  signed-in value never declared `depends('reference:showSetting')`, so the
  toggle's `invalidate` reran only the universal load — over stale server
  data. Signed-out readers (localStorage, read inside the universal load)
  never hit it, which is why dev and the signed-out e2e passed. One line
  fixes it; a new signed-in e2e pins both directions.

### Changed

- **The Book II toggle lives in the reference sidebar.** Second staging
  finding: it only rendered inside the search form, so a reader browsing the
  contents — the natural first stop — had no path to Book II without
  incidentally searching. One `SpoilerToggle` component now sits under the
  sidebar's search box on every reference page (TOC included); the search
  page's inline copy is gone rather than duplicated. Toggling mid-search
  rewrites the result list live (the results always derived from the gated
  index; now the value they watch actually updates), covered by e2e.

### Added

- **Private GM session notes.** The end-of-session flow now says plainly that
  session notes are shared ("everyone in the campaign can read these") and
  grows a second box for private notes — prep, spoilers, suspicions — stored
  on the same `campaign_sessions` row (migration
  `0010_session_private_notes`) but stripped server-side from player views:
  a player's browser never receives them. The GM sees them on the session
  log in a clearly-marked "Private notes (GM only)" block and edits both
  fields after the fact; each box keeps its own local draft while typing.

### Changed

- **Undo snapshots coalesce.** Play-mode changes closer together than 1.5s
  now form one undo step — typing fires a change per keystroke, and "undo"
  should mean "that edit", not "that letter". Discrete taps keep their own
  steps; the first change after an undo always starts fresh.

## [2.2.0] - 2026-07-17

**The binder release** — every insert playable, Book II open to the curious,
dice for everything the game rolls, a session that remembers itself, and a PDF
worth printing.

### Added

- **Booklet imposition** (commit 121). A shared imposition helper in
  `$lib/pdf/imposition`: `saddleStitchOrder` is the pure fold-order
  arithmetic (rendered page → position on sheet, blanks padded to a whole
  signature at the end), `imposeSaddleStitch` pairs a finished PDF's pages
  two-up onto landscape sheets twice the page width — A5 in, landscape A4
  out, print duplex (flip on short edge), fold, staple: the physical-playbook
  shape. Wired as `?booklet=1` on the generic PDF endpoint — imposition
  happens on the finished bytes, so a game's layout code doesn't know
  booklets exist — with a Booklet button on the sheet view. 3-up (three
  panels table-flat) stays a deliberate follow-up; the helper makes it a
  small commit when wanted.
- **Character sheet PDF, 1-up** (commit 120). A real generated document — the
  printed-playbook layout, chosen options only, from the same character blob
  the sheet renders: name in the book's Avara face, playbook · background ·
  level, instinct/origin/appearance, the six-stat row (debilities marked),
  vitals, every held move with its full text, background notes, possessions,
  carried inventory, introductions — flowed across A5 pages. Server-side in
  the shell's new generic `/[game]/[type]/pdf?id=` endpoint: owner-scoped
  entity load, then the game module's new `EntityTypeModule.pdf` slot builds
  the bytes (via dynamic import, so pdf-lib never rides into the client
  bundle; pack data and fonts arrive through the event's `fetch`, so node and
  Workers run the same code). Download PDF buttons on the sheet and play
  views; print stays as the quick path. The builder also learned to sanitise
  text per font — the 14 standard fonts encode WinAnsi only, and a stray ◇
  from pack text should degrade to a stand-in, not turn a download into a 500. Tested against the real shipped pack.
- **A pdf engine** (commit 119). `$lib/pdf` — a generic document module games
  hang layouts on: `PdfBuilder` wraps pdf-lib (+ fontkit, which embeds the
  book's Avara woff2 directly — verified by test) with font embedding,
  wrapped text with real measurement, box/checkbox/rule primitives, and page
  management in top-down coordinates (the bottom-left conversion happens in
  exactly one place). The layout _math_ — greedy word-wrap with hard-breaking
  of overlong words, block flow with pagination — is pure functions in
  `layout.ts`, unit-tested against a fixed-width measurer: tests on the
  arithmetic, not pixels. `pdfResponse` is the server-endpoint pattern
  (headers + sanitised filename). No headless browser anywhere, so it runs
  on node and Workers alike — it survives every deploy target this project
  has. First consumer: commit 120.
- **Nightly D1 export to atlas** (commit 118). Production's database is D1 —
  until now Cloudflare's copy was the only copy. `ops/d1-export.sh` runs from
  cron on atlas: `wrangler d1 export --remote` (API token scoped to D1 read
  only) into a dated, compressed dump under the directory the existing 3-2-1
  backup already sweeps, so offsite copies come for free. Simple retention
  (14 daily, 12 monthly), a refuse-to-keep-a-suspiciously-small-dump guard, a
  temp-file rename so a half-written dump never wears a trusted name, and a
  success ping to a Kuma push monitor on Argus as the _last_ step — silent
  cron death is the actual failure mode of home-grown backups. The runbook
  documents setup, and a **restore rehearsal**: import the dump into local
  sqlite, check counts, then open a character through the real code path —
  an untested backup is a hope, not a backup.
- **Production on the watchdog** (commit 117). Argus (the house watchdog, a
  dedicated Uptime Kuma box sharing no failure domain with either deployment)
  already watched staging; `docs/deployment.md` now specifies the production
  check on `https://splatbook.app/api/health` — status _and_ keyword
  `"db": "ok"`, so the half-alive state where the process serves but D1 is
  gone still pages — a notification-confirmation step (an unconfirmed channel
  is an untested backup), and the what-to-do-when-it-pages runbook for both
  environments. The push monitor row for the nightly D1 export lands with
  commit 118.

- **Feedback link + cookieless analytics** (commit 116). The footer grows a
  Feedback link to the GitHub issue tracker — feedback goes where the fix
  happens — and the shell can now render the Cloudflare Web Analytics beacon:
  free, cookieless, no consent banner, nothing stored about the visitor.
  Config, not code: it renders only when a deployment sets
  `PUBLIC_CF_BEACON_TOKEN` (documented in `.env.example`), never in dev.
  `/privacy` updates in the same commit, as its own text demands: the "no
  analytics" claim becomes an honest disclosure of the one cookieless
  measurement, and the no-consent-banner reasoning still holds. If
  event-level questions arise later, self-hosted Umami on atlas is the
  upgrade path that keeps the no-third-party-tracking claim true.
- **Moves link to their rules** (commit 115). Every extracted move card — the
  play sheet's basic moves, the steading sheet's moves, and the Moves & Gear
  page — deep-links its name to the move's full rules text in the reference.
  Possible because the reimport made each move its own section (commit 89's
  `kind: "move"`): `tools/build_moves.ts` now records a `sectionId` alongside
  each extracted move, preferring the full write-up chapters (Player Moves
  for a character's moves, Homefront for the steading's) over the summary
  chapter the text is lifted from — so the link is data, not string-matching.
  The moves-file schema requires it, and the pack round-trip tests pin the
  targets.
- **Undo in play mode** (commit 114). Every play-mode edit autosaves, so every
  mistap used to persist. The engine being pure functions over opaque blobs
  makes undo nearly free: the play route keeps a short stack (10) of the blobs
  each change replaced, and a toast after each change offers Undo for a few
  seconds — writing the previous blob back through the same persist path, so
  HP, XP, trackers, inventory, even a fat-fingered level-up all restore
  without the shell knowing what any of them mean. Repeated Undo unwinds the
  stack one step at a time. Also fixes the e2e-triage nit parked with this
  commit: the autosave-adopt-id `replaceState` passed `{}` and rebuilt the
  query as bare `?id=`, dropping `page.state.tab` and `?tab=` — an
  unsaved-draft session snapped back to the Sheet tab on its first autosave;
  it now carries the existing query and `page.state` through. New e2e covers
  the undo surviving a reload (the server's copy is the restored one).

- **Moves & gear, handed out** (commit 113). The app's equivalent of the
  printed Moves & Gear handout, for a player at the table without a character
  open: the basic moves, the special moves, and the gear / small items /
  prosperity lists the inventory insert already carries — read-only, at
  `/stonetop/table`. `tools/build_moves.ts` now also emits
  `special-moves.json` (Advantage/Disadvantage, Burn Brightly, End of Session
  from the playing-the-game run, plus Death's Door lifted callout-only from
  the Player Moves chapter — the "discussed in detail…" trailer stays in the
  reference). The shell side is a new `GameModule.tableReference` slot
  (label + component, mirroring how the session component fetches its own
  pack data) and a generic `/[game=game]/table` route; the game landing and
  the play view link to it.
- **The session log on the dashboard** (commit 112). The campaign page grows
  the history phase 17's table holds: each recorded session — number, date,
  XP handed out (total and per character), notes — newest first, visible to
  every member. The GM can edit a record's notes after the fact
  (`updateCampaignSessionNotes`, GM-gated against the session's own campaign;
  the number, triggers and awards deliberately don't take edits — they're
  what happened). The end-of-session e2e now asserts the record too: the log
  shows the numbered session, the award lines and the notes, and the
  after-the-fact edit sticks.
- **The session ledger** (commit 111). End of session already marked everyone's
  XP; now it remembers. A `campaign_sessions` table (migration
  `0009_campaign_sessions`) holds one row per run: the campaign's own session
  `number` (assigned by the service, 1, 2, 3… per campaign), the date, the
  checked `triggers` (the game's answer shape, stored opaquely — same
  discipline as `entities.data`), per-character `awards` (`{ entityId, name,
xp }`, denormalised like `rolls.characterName` so history survives renames
  and deletions), and the GM's `notes`. `recordCampaignSession` /
  `listCampaignSessions` (`campaign-sessions.ts`) are GM-gated and
  roster-style respectively. `SessionProps` grows an optional `record(run)`;
  Stonetop's end-of-session flow calls it after every sheet takes its award,
  and the notes textarea still seeds once from the old localStorage key — so
  anything jotted under the browser-only scheme lands in the first recorded
  session instead of being lost — then clears it on a successful record.

- **The steading has editors** (commit 110). The GM can now delegate edit on
  the shared campaign steading, per member. A `steadingEditor` flag on
  `campaign_members` (migration `0008_steading_editor`) carries the grant;
  the campaign dashboard grows a "Can edit the steading" toggle next to each
  player, gated to the GM. The grant is enforced server-side, not just in the
  UI: `getCampaignSteadingForEditor` / `updateCampaignSteadingData`
  (`entities.ts`) allow a read and a blob write on a `steading` attached to a
  campaign where the caller is GM or holds the flag, and the entity endpoints
  fall through to them when the owner-scoped path misses — so a delegate's
  play sheet loads and autosaves the shared tracker rather than 404-ing or
  forking a private draft. Ownership is untouched (the GM still owns the
  entity); the write is narrow (only the one steading a campaign shares, blob
  only). The campaign steading page's "Open tracker" link now appears for the
  owner, the GM, or a delegate, matching what the write path will actually
  permit. `setSteadingEditor` on the campaigns service is the GM-gated grant.
- **A miss marks XP** (commit 109). A stat roll that totals 6 or less now
  offers a "Mark XP" button on the roll surface — Stonetop's "on a miss, mark
  experience," reached without the shell ever knowing what marking XP means.
  `ResolvedRoll` grows an optional `onMiss: { label, apply: (entity) =>
entity }` — a pure update function the game computes ahead of the roll,
  since only the game holds the character's shape. `stonetopDice.resolve`
  and `rollForStat` (`dice.ts`) always arm one (`markXp`, +1 XP);
  `rollForSteadingStat` deliberately never does, so a steading roll can never
  qualify, and `rollDamage` never reaches `rollForStat` at all, so damage
  rolls can't either. `PlayMode.svelte` bridges the pure `apply` into an
  imperative `{ label, action }` closure over `onChange` (`asRollOpts`) —
  the one place with both the character and the save path in scope — before
  handing it to the shell's `roll()`, whose own `PlayProps.roll` signature
  grows a matching third `opts?: { onMiss? }` parameter. The shell
  (`+page.svelte`, both routes) only arms the follow-up on the `RollEntry`
  when the total actually came in at 6 or less, and only ever runs the
  closure it was handed — it still never reads the character. `RollSurface`
  holds a pending follow-up open instead of fading it on the usual 6s timer,
  shows a brief "✓ Marked." confirmation once run, and then closes on a
  shorter 3s timer. `e2e/miss-marks-xp.spec.ts` drives a guaranteed miss via
  the bonus box (commit 107) at -20 and asserts the button, the confirmation,
  the XP tally updating on the sheet, and that a damage roll never shows the
  button even at the same total.

- **Damage rolls** (commit 108). The playbook's `base.damage` (the Heavy's
  d10) is now a "Damage (dX)" button on the play sheet's header, always
  available, and on any move card tagged `rollsDamage` — moves whose own
  resolution says "deal your damage" rather than spelling out a roll: Clash
  and Let Fly (basic moves, curated by id in `tools/build_moves.ts` rather
  than text-matched, since the same phrase also shows up as one option among
  several on moves that aren't fundamentally about dealing damage — Defend's
  "strike back... deal your damage, with disadvantage" is a Readiness spend,
  not a trigger), plus the Fox's Ambush, the Judge's The Hammer and the
  Book, and the Ranger's Call the Shot (hand-tagged in their playbook data).
  A rider on top of another roll's damage (e.g. "+1d4") isn't tagged — it
  rides commit 107's bonus box instead, dialled in before the triggering
  roll. New `pack-schemas.ts` field `rollsDamage: boolean?` on both
  `moveSchema` and the shared basic/steading-moves shape; `pack.test.ts`
  asserts the exact tagged set and that nothing else across the 9 playbooks
  picked up the tag by accident. `e2e/damage-rolls.spec.ts` covers both the
  header button and a move card's button end to end.

- **Full dice panel + custom bonus** (commit 107). The dice panel now always
  offers the whole standard polyhedral set — d4, d6, d8, d10, d12, d20, 2d6 —
  regardless of what a game's own presets cover, so it's useful for a damage
  roll, a percentile check, or anything ad hoc, not just a game's named rolls.
  These base buttons are shell-generic (`DiceRoller.svelte`), not a
  `DiceModule` contribution — Stonetop's redundant plain "Roll 2d6" preset is
  retired in favor of the panel's own 2d6 button, leaving `stonetopDice` with
  just its six stat rolls.

  Alongside it, a small signed bonus box: dial in a situational modifier and
  it applies once, to whatever rolls next — a base die, a game preset, or a
  stat tapped straight on the sheet, since all three funnel through the play
  page's `makeRoll`. The engine tracks it as `RollResult.bonus`, kept apart
  from `modifier` (which comes from the notation itself) so the log can show
  where each part of a total came from: "2d6+1 (bonus +2)" reads as stat +1,
  situational +2, rather than folding both into one number. Consumed (reset
  to 0) the instant a roll uses it — "applies to the next roll" is a
  one-shot, not a sticky setting. `rollResultSchema` and the `rolls` table's
  stored blob grow the field; the roll surface, the campaign roll log, and
  the panel's own recent list all render it distinctly from the base
  modifier.

- **Inserts land at creation** (commit 106). Closes the gap Phase 14 opened
  back at commit 99: `autoAttachedInsertIds` only ever ran inside
  `migrateCharacter`'s v2→v3 upgrade, so a freshly-built Lightbearer,
  Marshal, Blessed+Initiate, or Ranger-who-picked-Animal-Companion had to
  reload the sheet once before their insert appeared. The wizard's
  `ExtrasStep` now runs the same commit-99 rule live: it's late enough in
  the flow that playbookId, backgroundId, and chosen moves are all settled,
  and it's already fetching the playbook, so attaching there needs no new
  fetch except Crew's (which still needs `insert-crew.json` to seed the
  right number of write-in lines). The effect is idempotent and keyed off
  the draft, so it's a no-op once everything qualifying is already attached
  — safe to leave running for as long as the step is mounted, including a
  player bouncing back to it.

  The same effect seeds the Seeker's major arcanum as an Arcana card: the
  Seeker's three backgrounds (Patriot, Antiquarian, Witch Hunter) each carry
  an `arcanum` background choice naming the item acquired (e.g. "◇ The Staff
  of the Lidless Orb" — the leading ◇/◇◇ is a Stock/slot cost, stripped
  before it becomes the card's name), and `ExtrasStep` is where the pack
  also surfaces the "Collection" section prompting the player to pick which
  major-arcana questions they'll answer at the table — the natural place for
  that item to show up as a real card, ready for the GM to author mysteries
  onto later.

  `e2e/playbook-golden-paths.spec.ts` (commit 98's matrix) now closes the
  loop it was written to eventually catch: the five insert-bearing playbooks
  each drive the specific wizard choice their insert needs (Initiate
  background for Blessed, an arcanum pick for Seeker, the Animal Companion
  move for Ranger — Lightbearer and Marshal need nothing extra, their rule
  keys off playbookId alone) and then visit the play sheet to assert the
  tab actually attached, no reload required.

- **Arcana insert — free-form cards** (commit 105). Matches the paper ritual
  where the GM hands you a card: write-in name and notes, a configurable row
  of mark boxes, and _mysteries_ (sections) that unlock as marks accumulate.
  Structured Minor/Major Arcana data (Hearthfire's transcription, CC BY-SA
  4.0) stays a planned fast-follow, exactly as the plan allowed — this commit
  ships the free-form shape any GM can use today without waiting on that
  import. Attaches through a "+" tab like Followers/Ghost/Revenant/Thrall,
  needing no pack data either.

  The genuinely new piece: a card's mysteries are edited by two different
  parties. The player marks boxes as they play; the GM authors and reveals
  the mystery text through `/campaigns/[id]/arcana`, a new shell route that
  mirrors end-of-session's shape exactly (`requireGm`, a `save` action that
  goes through `updateCampaignEntityData`, which re-checks GM-of-this-table
  server-side) — the game contributes an `arcanaGmComponent` the same way it
  contributes a `sessionComponent`. Both parties' edits run through the same
  pure `engine/arcana.ts` functions; only the caller differs.

  Whether a not-yet-unlocked mystery's text is visible to the player at all —
  "some tables like the anticipation, some don't" — is the app's first
  **per-campaign setting**: a `campaigns.settings` JSON column (migration
  `0007`), opaque to the shell the same way `entities.data` is, plus a new
  generic `GameModule.campaignSettingsFields` extension point the campaign
  dashboard renders as plain checkboxes — the shell never hard-codes what a
  setting means, mirroring how `referenceSpoilers` already keeps game words
  out of app code. Stonetop registers one field, `showLockedArcana`, default
  off. `updateCampaignSettings` merges rather than replaces, GM-gated the
  same way `rotateInviteToken` is.

  21 new unit tests (16 engine, 5 campaign-settings service) plus two new e2e
  specs: the player's attach/add/mark/reload-persists path, and a full
  GM-authors → player-can't-see-it-yet → GM-flips-the-setting →
  player-can-see-it-now round trip exercising the whole write-and-gate
  pipeline in one flow. 547/547 unit tests passing, tsc/eslint/prettier
  clean, `drizzle-kit generate` produced and applied the migration cleanly.

- **Undead inserts** (commit 104): Ghost, Revenant, and Thrall — gained by
  dying a particular way, not by playbook, so none has an
  `autoAttachedInsertIds` rule. All three get a "+" tab-bar button like
  Followers, but simpler: attaching needs no pack data (blank state, nothing
  to seed from), so unlike Followers' fetch-gated button, these are always
  clickable.

  Ghost and Revenant validate against one shared pack schema
  (`undeadInsertSchema`, commit 100) and now share one engine module
  (`engine/undead.ts`) and one UI component (`UndeadInsert.svelte`,
  parametrized by insert id and fetcher) rather than duplicating both twice
  for what's structurally the same insert with different book content.
  Consequences can gate on an earlier pick (Ghost's `unstable` requires
  `breakdown` already marked) — `toggleUndeadConsequence` checks that against
  the pack's `requires.consequences`, and unmarking a prerequisite cascades
  to unmark whatever it gated, so state can't point at a gate that no longer
  holds.

  Thrall gets its own engine module and component: a write-in master and
  impulse, an Instinct pick, and a Favor track (0-3) that lives on the
  insert's own state rather than `character.trackers`, since Thrall's
  granted moves never enter `character.moves` and so never reach the
  playbook move-tracker sync that regular moves get.

  34 new unit tests. Unlike commit 103's class inserts, these attach through
  a real "+" button today, so they get full e2e coverage now rather than
  waiting on commit 106: Ghost's attach → pick an Instinct → reload-persists
  path, plus a lighter check that Revenant's and Thrall's own "+" buttons
  each produce their own tab. 526/526 unit tests passing, tsc/eslint/prettier
  clean.

- **Class inserts** (commit 103): Invocations, Animal Companion, Initiates of
  Danu, and Crew — the four playbook-specific inserts that auto-attach per
  commit 99's rules rather than getting a "+" button like Followers. Each
  gets its own engine module, UI component, and tab that simply appears once
  attached:

  Invocations (Lightbearer) tracks which spells are known and which single
  _ongoing_ one is active — activating a second ends the first, matching the
  book's "only one Invocation at a time" rule; instant (non-ongoing)
  Invocations are just a known/unknown checklist, no activation needed.

  Animal Companion (Ranger, gated behind the `animal-companion` move — an
  envelope-level `requires` beyond `appliesTo`, the first insert to use it)
  seeds HP/armor/damage/damage-tags from the chosen type's printed base;
  re-picking a type resets type-specific traits but keeps the name, instinct,
  cost, and Loyalty the player already set. Beast of Legend (a repeatable
  advancement pick) logs each pick made rather than just a count, since the
  book's three options differ in effect.

  Initiates of Danu (Blessed/Initiate background) is the first insert whose
  roster is fixed book content rather than blank write-ins: five named NPCs
  the player picks 2-3 of. State is keyed by catalogue id rather than an
  array index — natural once the roster is a fixed set rather than freely
  added-to — and tracks only what changes in play (current HP, Loyalty, and
  the catalogue entry's flavor prompts like pronouns/manner), leaving name/
  tags/damage/moves/cost in the pack.

  Crew (Marshal) is a single group-follower, not a roster: pick-driven tags
  (fixed + chosen + write-in + a move-gated _exceptional_ special tag),
  instinct/cost with a Loyalty track, a few write-in gear lines against a
  fixed equipment table, and an "individuals" list (crew members who stand
  out) capped at the pack's `portraitBoxes`.

  45 new unit tests across the four engine modules. No new e2e coverage yet —
  none of these attach on a freshly-built character today (only the v2→v3
  migration path runs `autoAttachedInsertIds`); commit 106 wires the wizard
  to attach them at creation and adds the e2e matrix asserting each tab
  appears for its playbook. 505/505 unit tests passing, tsc/eslint/prettier
  clean.

- **Followers insert** (commit 102). The first of the "+" tabs commit 101 set
  up for: any character can attach the generic Followers roster from a play
  sheet button, and get its own tab. `engine/followers.ts` edits the roster
  by array index rather than a generated id — the same convention as the
  steading's `ResidentsTable`/`NeighborsTable` (phase 6): nothing outside the
  roster ever refers to a follower by id, so an index is simpler than minting
  and threading one through. State lives at `character.inserts['insert-followers']`
  per commit 99's attachment model; `addFollower` attaches (if not already)
  and appends a blank follower shaped by the pack's own `moveLines`/`gearLines`
  counts, so the UI never hardcodes them.

  `Followers.svelte` renders the roster as free-text cards — name, tags,
  HP/armor/damage, instinct, move/gear write-ins, flags, cost, and a
  tap-to-set Loyalty track — each edit a pure engine call passed back through
  `onChange`. `PlayMode.svelte`'s tab bar goes from the static `TABS` of
  commit 101 to a `$derived` one that adds "Followers" once attached, plus a
  "+" button (visible only while unattached) that attaches and jumps straight
  to the new tab in one action — this is the general shape commits 103-105
  reuse for their own inserts, though only Followers is player-optional in
  this way (Crew/Invocations/etc. auto-attach at creation per commit 99's
  rules; Ghost/Revenant/Thrall are narrative-triggered, not a player button).

  `pack/inserts.ts`'s one-off `fetchInventory` becomes `cachedInsertFetcher<T>`,
  a factory producing an independently-memoised fetcher per insert file — used
  for both `fetchInventory` and the new `fetchFollowersInsert`, and the shape
  the rest of Phase 14's inserts will reuse.

  A real ARIA bug turned up writing the e2e coverage: the "+" button used
  `title="Add Followers"`, but its visible text content ("+") wins the
  accessible-name computation over `title` — `aria-label` was the fix.
  12 new unit tests (`engine/followers.test.ts`) plus a new e2e spec
  (`play-followers.spec.ts`: attach, add, edit, reload-persists, add a
  second, dismiss the first) exercising the debounced-autosave path end to
  end. 460/460 unit tests passing, tsc/eslint/prettier clean.

- **Tabbed play sheet** (commit 101, opening Phase 14's UI work). PlayMode
  restructures into a Sheet · Moves · Inventory tab bar — Sheet keeps
  vitals/stats/XP/trackers/advancement; Moves and Inventory moved whole into
  their own tabs. `?tab=` makes the active tab shareable and survives a
  reload: reading `page.url` on load picks it up (no `onMount` needed,
  works identically through SSR and hydration) and `replaceState` keeps it
  in sync on every tap without adding history entries. The Inventory tab
  carries an attention badge when overloaded, loaded independently of the
  tab's own component so it renders even when that tab isn't active —
  `fetchInventory` memoises, so this doesn't cost a second request. This is
  the three-tab base the rest of Phase 14 builds onto: commits 102-106 add
  one tab per attached insert plus a "+" tab to attach more.

  New e2e coverage (`play-tabs.spec.ts`) — the play route had none before
  this: switching tabs updates the URL, and a reload lands back on the tab
  that was open. 448/448 unit tests still passing (no engine changes),
  tsc/eslint/prettier clean.

- **Typed insert schemas** (commit 100). The seven inserts commits 102-105
  build UI against — Followers, Crew, Animal Companion, Initiates of Danu,
  Invocations, Ghost, Revenant, Thrall — get real Zod shapes in
  `pack-schemas.ts`, replacing the loose envelope-only `insertSchema` for
  those files (it stays as the fallback for any future unmodeled insert).
  Ghost and Revenant validate against one shared `undeadInsertSchema`: both
  replace the playbook Instinct, grant a fixed move set, pick a Terrible
  Purpose, and track Consequences toward a shared Final Consequence — same
  structure, different book content. Small shapes repeat across the
  follower-like inserts (Followers/Crew/Animal Companion/Initiates all print
  "Order Followers"/"Strengthen Your Bond") and are shared rather than
  copied per file.

  Two real vocabulary gaps turned up reading the actual pack JSON, both
  filled: the ghost/revenant consequence lists gate some entries on an
  earlier pick (`Unstable` requires `Breakdown` already chosen) — the same
  `childOf`/prerequisite shape moves already use, now generalized to
  `requires: { consequences: [...] }` since the gated pool differs; and
  cross-checking our move vocabulary (`requires`/`replaces`/`maxTakes`)
  against Hearthfire's (`requires`, `requiresLevel`, `requiresConsequences`,
  `requiresMarks`, `excludes`) found one real gap — mutual exclusion — added
  to `moveSchema` as `excludes` even though no current Book I move uses it
  yet, so the day one does it's a data change, not a schema change mid-UI.
  `requiresConsequences`/`requiresMarks` are Major Arcana-specific
  (commit 105's problem, not this one) and weren't spliced in speculatively.

  `pack.test.ts`'s existing round-trip test (every manifest file resolves to
  a schema and parses) now exercises all seven at full strictness for free;
  a new snapshot captures each insert's meaningful interior ids (invocation
  names, initiate ids, consequence ids…), and a new test confirms every
  ghost/revenant consequence's `childOf`/`requires` reference resolves
  within its own list — the same dangling-reference check playbooks already
  get. 448/448 tests passing (2 new), tsc/eslint/prettier/validate:packs
  clean.

- **Insert attachment model** (commit 99). `StonetopCharacter.inserts` — a
  map from insert id (`insert-crew`, `insert-followers`…) to that insert's
  own state blob, present in the map means attached — plus pure
  `attachInsert`/`detachInsert` and `autoAttachedInsertIds`, the rule table
  behind "class inserts attach themselves" (phase 14 intro): Invocations to
  the Lightbearer, Crew to the Marshal, and Initiates of Danu to a Blessed
  with the Initiate background all key off `playbookId`/`backgroundId`
  directly since those grants are guaranteed; Animal Companion keys off
  actually holding the `animal-companion` move, since not every Ranger
  picks it. All four rules run against the raw blob only — no pack fetch
  — so they work equally inside the engine, `migrateCharacter`, and (commit 106) the wizard.

  `SCHEMA_VERSION` bumps to 3. `migrateCharacter` treats a genuinely missing
  `inserts` field (the v2 shape) as a one-time migration and seeds it with
  whatever the character already auto-qualifies for — a saved Lightbearer
  wakes up with Invocations attached without a re-save. A blob that already
  has an `inserts` field, even `{}`, is left exactly as saved: a player who
  detached an auto-attach insert stays detached on reload, same as any
  other edit — the rules run once, on the version bump, not on every load.
  `insert-inventory` was deliberately left out of this map; the Outfit
  keeps its own dedicated `inventory` field and always-present tab, unlike
  the "+"-tab inserts this commit tracks.

  15 new tests (`character.test.ts`, `advancement.test.ts`) cover all four
  auto-attach rules (including the "same background id, wrong playbook"
  and "gained via advancement, not just at creation" edge cases),
  attach/detach idempotency, and the v2→v3 migration fixture. 446/446
  passing.

- **Per-playbook e2e golden paths** (commit 98, opening Phase 14). One
  data-driven Playwright spec (`e2e/playbook-golden-paths.spec.ts`) builds a
  character for all nine playbooks through the wizard and asserts each
  sheet shows a fixed starting move unique to that playbook — fixed moves
  render on the sheet with no wizard interaction required, unlike fixed
  possessions (gated behind the player picking at least one optional item).
  The Fox is the one playbook with no fixed starting moves, so its case
  picks the first `pickOne` option before continuing. The playbook loop
  reads the pack's own list, so a tenth playbook is covered for free; this
  is the safety net for the rest of Phase 14, which reworks both the wizard
  and the play sheet.

- **Spoiler opt-in replaces the GM gate** (commit 97, closing Phase 13). The
  book itself says players may read Book II if they want to, so "you may see
  it if you run a table" was the wrong shape — this replaces campaign-GM
  membership with a reader's own opt-in preference
  (`REFERENCE_SHOW_SETTING`, commit 96), persisted once and remembered.

  A new `GameModule.referenceSpoilers` config slot (`badge`, `toggleLabel`,
  optional `interstitialSectionId`) keeps Stonetop's vocabulary — "Setting"
  instead of "GM", the checkbox copy — out of shell code; Stonetop's own
  entry points its interstitial at Book II's own "Should the players read
  this?" passage. The reference layout resolves `showSetting` from
  `locals.prefs` when signed in, or `localStorage` when signed out
  (reconciled on mount via `invalidate('reference:showSetting')` if the
  two disagree); the search page's checkbox writes through
  `savePreference` and immediately reflects the change via a writable
  `$derived`, no round-trip lag. A gated section a reader hasn't opted into
  no longer 404s: `[section]/+page.ts` renders the configured interstitial
  passage in its place, with an inline "Include this — take me back" button
  that opts in and reloads the same load in place, same URL.

  `isGmOfAnyCampaign` (`$lib/server/db/campaigns.ts`) and the GM
  index-gating it drove are gone from the live `[game=game]` reference
  routes; the function itself stays only because the legacy `/g/[game]`
  redirect tree (unreachable — every route there 301s before rendering,
  commit 95) still imports it and this sandbox can't delete files. New e2e
  coverage in `reference-spoilers.spec.ts`: toggle on the search page reveals
  a Book II hit and survives a reload signed out; the interstitial shows
  and clears on opt-in. `campaigns.spec.ts`'s old "GMing reveals Book II"
  assertion is removed — that's no longer how it works.

- **User preferences** (commit 96, opening Phase 13). A small generic
  `preferences` table (`userId`, `key`, `value`, composite primary key) —
  `$lib/server/db/preferences`'s `getPreferences`/`setPreference`/
  `clearPreference` — plus a `preferences` handle in `hooks.server.ts` that
  loads a signed-in viewer's whole map onto `locals.prefs` once per request
  (after `auth`, before route handling), so a server-rendered page can read
  a preference without its own round trip. `PUT /api/preferences` is the
  write path. A signed-out reader gets the same key/value shape in
  `localStorage` instead (`$lib/preferences/client`, namespaced
  `splatbook:pref:<key>`) — deliberately with no migrate-on-sign-in the way
  drafts get: a preference set while signed out is a browser default, not a
  server intent, so switching accounts on a shared machine can't leak one
  account's preference into another's row. `$lib/preferences`'s
  `REFERENCE_SHOW_SETTING` constant is the first key, ready for commit 97's
  spoiler opt-in to consume; this commit only builds the plumbing.

  Also: this sandbox's `better-sqlite3` mac-arm64 binary now has a real
  fix, not just a workaround-the-workaround. `bindings.js` always resolves
  the native addon from a fixed path
  (`node_modules/better-sqlite3/build/Release/better_sqlite3.node`), so a
  second copy elsewhere never helped — but `$HOME` (unlike the project
  mount) supports normal file operations, so building a real Linux binary
  there (`npm pack` + `npm install --ignore-scripts` + `npm run
build-release`, using the sandbox's gcc/g++/make/python3) and
  bind-mounting its `build/` directory over the broken one, inside the same
  `unshare --mount` session already used for `.svelte-kit`/`node_modules/
.vite`, took the full suite from 46 failing (every `db/*.test.ts` file)
  to **431/431 passing**. Documented in `CLAUDE.md` for the rest of this
  phase, which touches the database heavily.

- **Games at the root — `/stonetop`, "Ringwall" retired** (commit 95,
  closing Phase 12). Game routes move from `/g/[game]` to `/[game=game]`:
  `src/params/game.ts` is a new matcher accepting only a registered game id
  (`listGames()`), so a static route (`/campaigns`, `/dashboard`, `/privacy`,
  …) can never be shadowed by a game segment — SvelteKit already gives
  static path segments priority over dynamic ones, but the matcher makes
  that contract explicit and turns an unknown "game" segment into a clean
  404 instead of a route that renders and fails deeper in its own `load`.
  Every `resolve('/g/[game]…')` call site updates to `resolve('/[game=game]…')`
  (mechanical, caught by `tsc`); one real bug turned up doing it —
  `render.ts`'s wikilink-resolution built its reference deep-links by
  hand-concatenating `${base}/g/${gameId}/reference/${id}` rather than going
  through `resolve()`, so it had silently kept pointing at the old prefix.
  Fixed, with `render.test.ts`'s three link-resolution assertions updated to
  match.

  The old `/g/[game]/…` tree's nine leaf routes each keep a
  `+page.server.ts` (`$lib/server/legacy-routes.ts`'s `legacyRedirect()`
  helper) that 301s to the new address, params and query string intact, so
  bookmarks and shared links survive. The rest of each old route directory
  (`+page.svelte`, `+page.ts`) is now dead — unreachable, since the redirect
  load throws before they'd ever run — but couldn't be deleted in this
  sandbox (see the environment note below); **Chris: `git rm -r
src/routes/g` once you're back on the real filesystem**, same as the two
  stray files flagged in commit 91. `eslint.config.js`'s
  `svelte/no-navigation-without-resolve` exemption (pages that append a
  `?id=` query to a resolved path) keeps a glob for the dead tree alongside
  the new one, for the same reason.

  The "Ringwall" codename this deployment used for the Stonetop module
  (`/g/stonetop`, served as its own identity rather than descriptively) is
  retired: a name nobody searches for was an indirection tax, and the
  disclaimer already does the legal work `/credits` needs. Every place that
  named it — the game module's doc comment, `README.md`, `docs/
architecture.md`, `docs/adding-a-game.md`, this repo's `CLAUDE.md` — now
  presents the module descriptively ("a Stonetop companion," served at
  `/stonetop`), never as "Stonetop" the product's own brand: the CC BY-SA
  license covers Jeremy Strandberg's text, not a name for the app to claim.

  Verified with `tsc --noEmit`, `eslint`, `prettier`, and — for the first
  time this phase — a genuinely working `vitest` and `vite build` in this
  sandbox: mounting a tmpfs over `.svelte-kit/` and `node_modules/.vite/`
  inside an unprivileged `unshare --mount` namespace routes around the
  mount's inability to unlink existing files (the same limitation that
  blocked `svelte-kit sync` for commits 91–94), without touching the real
  files underneath. `vite build` completes end to end (the adapter's final
  output-directory cleanup still trips the same unlink limit on a stray
  `.DS_Store`, unrelated to this change); the full suite runs, 372 of 418
  tests passing — the other 46, across four `db/*.test.ts` files, fail on
  `better-sqlite3`'s mac-arm64 binary not loading on this Linux sandbox
  (`invalid ELF header`), a pre-existing environment gap this workaround
  doesn't reach, not a regression.

- **Book theme refresh** (commit 94). Stonetop's skin trades EB Garamond for
  the vault's own book theme: **Avara** (Raphaël Bastide / Velvetyne Type
  Foundry) for H1–H4 — the book's actual display face, 900-weight chapter
  titles — **Libre Caslon Text** for body (the free stand-in for the book's
  Adobe Caslon), **IM Fell English** as the fallback accent face. All SIL
  OFL. Libre Caslon Text and IM Fell English ship as `@fontsource` packages
  (same pattern as the outgoing EB Garamond); Avara has no such package, so
  `tools/extract_avara_font.py` pulls its three `@font-face` rules out of
  the vault snippet's embedded base64 and writes them back out as real
  `static/fonts/*.woff2` files plus `fonts-avara.css` — a one-off, run once
  against the mounted vault, not part of the regular content pipeline (the
  font doesn't change when the rules text does).

  The reference body (headings, links, the ornamental `hr`, book-ruled
  tables, italic blockquotes) picks up the vault theme's look, scoped under
  `[data-game="stonetop"] .reference-body` so it never touches another
  game's typography. Commit 93's generic `.sb-callout` box gets its ink-on-
  paper skin via the `--sb-callout-*` hooks it already exposed, plus two
  kind-specific touches: `[!move]` gets a heavier box rule so a page of
  moves reads as a sequence of entries, and `[!monster]` gets a small
  swords mark by its label (Lucide's `swords` icon, ISC license — not one
  of the icons derived from Feather, so this is its ISC term alone). This
  is the one trade-dress-adjacent icon this commit ships; Strandberg's
  confirmed permission (via the Hearthfire project's README) covers the
  actual playbook/Seasons-Change/monster icon set for a later pass, once
  there's a traced set to ship.

  Checked with `tsc --noEmit`, `eslint`, `prettier`, and a `postcss.parse`
  syntax check of the new CSS (a full `vite build` isn't possible in this
  sandbox — see the environment note below); every referenced font and
  icon file's presence and woff2 magic bytes verified by hand.

- **Callout rendering** (commit 93). Obsidian callouts (`> [!move] …`,
  `[!box]`, `[!monster]`, …) now render as styled `<aside>` boxes — a
  small kind-labelled header plus the de-quoted, re-parsed body — instead
  of a plain `<blockquote>` with literal `[!type]` text leaking through.
  A dedicated `marked` block extension (`$lib/reference/render.ts`'s
  `calloutExtension`, on its own `Marked` instance so it doesn't touch the
  app's other markdown) recognizes an embedded callout inline; a
  kind-tagged section (its _heading_ opened the callout — commit 90's
  `kind` field) boxes its own leading quoted run the same way via
  `leadingQuotedRun()`/`renderCalloutBox()`, without ever synthesizing a
  fake `[!type]` opener into the body. Wikilinks that target a note's
  named block id (`[[Note#^blockId|Label]]` — the vault's newer, stable
  cross-reference form, replacing fragile heading-text anchors) now
  resolve too: `LinkIndex` grew a `byBlockId` map alongside `byTitle`.
  `[section]/+page.ts` passes the section's `kind` through to
  `renderMarkdown`; the reference page picked up `.sb-callout`/
  `.sb-callout-label` CSS, generic and kind-neutral for now (a game theme
  skins a specific kind via `--sb-callout-*`, or `.sb-callout-<kind>`
  directly — commit 94).

  Four real-data bugs found and fixed along the way, each with a
  regression test: a greedy `\s?`/`\s*` around a `>` marker matches a
  newline too, so a naive de-quote merged a callout's own blank-line
  paragraph breaks into one paragraph (every such pattern in this file
  and `search-fields.ts` now says `[ \t]`, never `\s`, where it means
  "space within a line"); a consecutive run of callouts with no blank
  line between them (`09 - Threats`' one `[!box]` per threat type) had
  the first one's greedy `>`-continuation swallow every sibling whole,
  de-quoting their own `[!type]` openers into literal text — fixed with
  a negative lookahead (`CALLOUT_OPEN`) in both `CALLOUT_BLOCK`'s
  continuation group and `leadingQuotedRun`; and stripping a block id
  down to nothing (rather than to a bare `>`) broke that same unbroken
  `>`-line run for a callout sitting right after one, so marked's
  _default_ blockquote tokenizer (which doesn't know about
  `CALLOUT_OPEN`) grabbed the next callout first — caught by a synthetic
  regression test after a full real-data sweep had already gone clean,
  which is its own lesson: real data covers what the vault happens to
  contain, not every shape the code allows.

  Verified against all 3,073 sections across both books (0 render
  errors, 0 unstyled `[!type]`/block-id leaks); 307 of 309 kind-tagged
  sections box cleanly, the other 2 fall through to plain, unleaked text
  because the vault drops the callout's own `>` mid-paragraph before any
  real content follows it (`03 - Playing the Game`'s DEFEND, `02 -
Getting Started`'s "Making corrections") — flagging for Chris rather
  than papering over with a heuristic. This sandbox's `vitest` remains
  unrunnable (see the environment note below); checked with `tsc
--noEmit`, `eslint`, `prettier`, and the same kind of sed-stubbed
  `tsx` scripts used for commit 91, run against every test case in
  `render.test.ts`/`search.test.ts` by hand.

- **Chapters are the reference's spine** (commit 92). The rules landing page
  now lists each book's actual chapters (commit 90's `chapters` list, in
  reading order — a card per source file, like the book's own contents page)
  instead of a filtered slice of level-1 sections, which broke down before
  the vault cleanup once OCR turned every stray `#` into a spurious "chapter."
  The sidebar's disclosure tree is now chapter-shaped too: one collapsible
  entry per chapter, capped at its own h2 children — a section's `chapter` id
  (commit 90) picks which chapter owns it and which one auto-expands, no more
  ancestor-walking `level`/`path`. Deeper headings (h3+) stay reachable from
  the section page itself (its existing "In this section" child list), not
  listed in the sidebar — a nav that lists every h5 is a list, not a map.
  `TocSection`/`TocDocument` (`$lib/reference/load`) grow `chapter`/`chapters`
  to carry this through from the trees.

- **Book I & II reimported from the cleaned vault** (commit 91). `rules/book-i.json`
  goes from 1421 to 1309 sections (29 chapters), `book-ii.json` from 2003 to 1764
  (58 chapters) — the drop is moves and monsters consolidating into their own
  callout-tagged sections rather than being smeared across stray sub-headings.
  Page anchors are gone from every section (`pages` was already optional; the
  vault links headings directly now, so the `^pNNN` remap is a no-op). Search
  index and both derived move files rebuilt to match.

  `tools/build_moves.ts` broke on the new content and needed a real fix, not
  just a rerun: a move's body now lives inside a `[!move]` callout, which
  `build_srd.py` deliberately leaves as raw blockquote markdown (`> text`,
  trailing `^move-id`) for the reference renderer (commit 93) to style. This
  script wants the plain text underneath for play-sheet data, so it now
  de-quotes each callout body before extracting it. Diffed against the
  pre-reimport shipped JSON: byte-identical except the wikilink anchors
  (`#AID` → `#^aid`, matching the vault's new stable block-id links) — one
  case (`muster`) legitimately lost a second cross-reference the vault cleanup
  itself removed. Spot-verified `movesRollStats` and the basic/steading move
  ids by hand (this sandbox's vitest is currently unrunnable — see the
  environment note below); all matched what the existing tests assert.

  Two stray output files with no vault source anymore (`20 - Index.md`,
  `59 - Index.md` — already excluded from both books' document trees) were
  flooding `build_rules.py`'s link verifier with hundreds of false positives
  from their pre-cleanup content. Emptied rather than deleted: this sandbox's
  mount can't unlink existing files. **Chris: `git rm` both once you're back
  on the real filesystem.** One pre-existing gap remains out of scope, same as
  commit 89 — `11 - Sites` still links a `.canvas` embed `build_rules.py`
  doesn't resolve.

- **Chapters in the document tree** (commit 90). `build_srd.py` now emits a
  document-ordered `chapters` list — one node per source file, `id` (the
  file-slug prefix its section ids are built from), `title`, and an optional
  `number`, both parsed from the filename (`03 - Playing the Game.md` →
  number 3, title "Playing the Game"; an unnumbered file, e.g. a
  `Playbooks/*.md` entry, is still its own chapter). Every emitted section now
  carries a matching `chapter` id. `documentTreeSchema` grows both fields —
  `chapters` on the tree, `chapter` on each section, both optional so
  yesterday's committed trees (regenerated in commit 91) still validate — plus
  a cross-check that a section's `chapter` names a chapter that actually
  exists. Previously file identity was smeared into section-id prefixes and
  lost to the UI; this makes it a first-class node the reference browser can
  key its chapter list off (commit 92).

- **Callout-aware rules pipeline** (commit 89). `build_rules.py` and
  `build_srd.py` now recognize an Obsidian callout that opens with a heading
  (`> [!move] ## **CLASH**`) as a section, the same as a plain `#…` heading —
  it's linkable, and its callout type travels onto the section as
  `documentSectionSchema`'s new optional `kind` field (`"move"`, `"monster"`,
  `"box"`, …) for future styling/filtering. Same-note links (`[[#CLASH|…]]`,
  no filename prefix) now resolve too, in both the page-anchor remap and the
  verifier — previously only `[[File#Heading]]` was checked. Verified
  end-to-end against the cleaned Stonetop vault: 0 callout/heading-related
  link problems (2 pre-existing, unrelated gaps remain — a missing `20 -
Index` note and a `.canvas` embed, neither in scope here).

### Fixed

- **The reference search page crashed kit's client on any visit with `?q=`
  in the URL.** The effect that keeps `?q=` shareable compared rebuilt-URL
  hrefs against `page.url`, and the two can disagree over encoding alone
  (`%20` in the incoming URL vs the `+` URLSearchParams serialises) — so on
  a direct visit to a search URL the effect called `replaceState` _during
  hydration_, before kit's router had initialised. In dev that's the
  "Cannot call replaceState(...) before router is initialized" guard; in
  prod the guard is compiled out and the call crashed mid-start
  (`root.$set` on undefined), wedging every later shallow-routing and
  `invalidate` call on the page — which is why opting into Book II spoilers
  from such a URL saved the preference, re-ran the load, updated the TOC,
  and still never refreshed the page's own data or loaded the GM index
  (`reference-spoilers.spec.ts`, diagnosed from the CI trace's pageError
  events). The effect now compares decoded param values against `location`
  (always current, unlike `page.url`, which never updates on shallow
  routing) and simply doesn't write when the query hasn't changed — which
  is also the only case that could fire before interactivity.

- **Play-sheet tabs never switched in the browser.** `activeTab` was derived
  from `page.url.searchParams`, but SvelteKit's `replaceState` (shallow
  routing) updates `page.state` reactively while deliberately leaving
  `page.url` at its load-time value — so `selectTab` changed the address bar
  and nothing else; every tab click was a silent no-op (verified against
  kit 2.69.2's client source: `replaceState` assigns `page.state` and
  re-notifies, never touches `page.url`). Caught by the e2e suite's first
  ever run against a real browser — seven specs failing on "heading not
  found" right after a tab click, plus the Seeker golden path. The live tab
  now rides in `page.state.tab` (typed via `App.PageState` in `app.d.ts`);
  the URL write stays, but only for a shareable, reload-surviving `?tab=`.

- **Finishing the character wizard duplicated the character on the next
  page load.** `finish()` saved the entity and navigated to the sheet
  without clearing the wizard's localStorage autosave; the root layout's
  `migrateLocalDrafts` — whose once-per-account guard (`migratedFor`) is
  component state, reset by any full page load — then pushed the leftover
  draft up as a second character row. Surfaced as
  `campaign-arcana-gm.spec.ts`'s strict-mode failure: two identical "Attach"
  buttons, because the campaign page listed two copies of the character.
  The builder (both route trees) now clears the draft immediately after a
  successful save; the signed-out path still keeps it, deliberately — the
  local sheet reads it.

- **e2e triage after the suite's first real-browser run** (15/24 failing).
  Beyond the two app bugs above: `smoke.spec.ts` still used the pre-commit-95
  `/g/` URLs; `dice-panel.spec.ts` asserted text that legitimately renders
  twice (roll surface + recent-rolls list — the surface now carries
  `aria-label="Roll result"` and the assertion scopes to it);
  `playbook-golden-paths.spec.ts` registered the Marshal's `waitForResponse`
  after the click that triggers the fetch (now `Promise.all`) and matched the
  Ranger's Animal Companion with an unanchored regex that also hit a disabled
  button naming it as a prerequisite; `miss-marks-xp.spec.ts` built its
  character blind-Next, which leaves `stats` empty — and the play sheet only
  renders a "Roll +STAT" button for an assigned stat, so the spec now spends
  the stat array on the way through; `reference-spoilers.spec.ts` asserted
  absence against the SSR shell (the result list only exists client-side) and
  could click the opt-in checkbox before hydration, a click Svelte silently
  undoes when it claims the DOM — it now waits for the results line first.

- **Vault: `[!monster]` callouts weren't linkable.** Today's statblock-boxing
  pass (vault-side, not this repo) opened each with `> [!monster] **Name**` —
  bold, no heading marker — which broke every existing anchor link that
  targeted a monster by name. Added `## ` to match `[!move]`'s convention.

- **Privacy policy and terms of service** (`/privacy`, `/terms`, linked from the
  footer). Google's OAuth consent screen will not leave Testing mode without both
  URLs, and it fetches them to check they resolve — so the public site could not
  admit anyone beyond a hand-listed set of test users until these existed. Written
  to be true rather than boilerplate: they claim no analytics and no third-party
  tracking, which is currently the case. **If a migration ever adds a table holding
  personal data, or a tracking script lands, `/privacy` must change with it.**
- **The Cloudflare/D1 deployment path.** The database is now resolved **per
  request** (`event.locals.db`) — D1 through `platform.env.DB` on Cloudflare, the
  SQLite file on node/atlas — because the Workers runtime has no long-lived
  process to hold a connection and cannot bundle `better-sqlite3` at all. Auth.js
  is likewise built per request, since its Drizzle adapter needs a database that
  doesn't exist until a request arrives. No module imports a `db` singleton any
  more. Verified end to end against a real Workers runtime with local D1.

## [2.1.0] - 2026-07-11

Table-ready polish, drafted from a round of play-testing after v2.0. No new
phases of the framework promise — this is Ringwall becoming pleasant to actually
sit down and run: themed, self-explanatory front to back, with a character and a
steading you can roll from and a session you can close.

### Added

- **Tri-state theme (commit 70).** The theme control cycles system → light →
  dark instead of a sticky binary. "System" is the default and stays live,
  tracking the OS through a `matchMedia` listener; the pre-paint script honours
  the same stored value.
- **A real landing page (commit 71).** Home is a front door rather than an
  "under construction" notice: what Splatbook is, a card per registered game
  (build / reference / run) generated from the registry, and a sign-in prompt
  that says what an account buys you.
- **Stonetop's own skin (commit 72).** EB Garamond (self-hosted, OFL),
  uncoated-paper backgrounds, near-black ink, a Great Wood green, and a dark
  variant for the table at night. The game themes itself under
  `html[data-game="stonetop"]`; the shell's only contribution is stamping the
  attribute (server-side, so it's right on the first paint).
- **Campaigns on the game landing (commit 73).**
- **The wizard's choices-so-far rail (commits 74–75).** A summary panel beside
  every step — sticky on desktop, a drawer on mobile — that updates as you
  choose and links each row back to the step that owns it. Fed by a generic
  `summary(draft)` hook on the entity type; Stonetop resolves ids to the names on
  the page by reading its pack.
- **Review jumps to its sections (commit 76).** Every row and every validation
  error on the review screen is a link back to the step that fixes it.
- **Stat taps roll; debilities get their own control (commit 77).** Tapping a
  stat rolls +that stat — the thing you do a hundred times a session — and the
  debility moves to its own toggle, labelled with its name from the pack.
- **Solo rolling and a result surface (commit 78).** Rolling no longer depends on
  being in a campaign, and the result floats over the sheet instead of hiding in
  a panel you've scrolled past. Fronted by the character's name.
- **Rolls fronted by the character (commit 79).** The roll surface and the shared
  log lead with the character; the account name is small print. Stored with the
  roll, so the log still reads right after a rename.
- **XP banks past the level threshold (commit 80).** You earn the point that
  levels you mid-session and keep playing; there is now somewhere to put it, and
  the surplus carries over the level-up.
- **Overload warning at load 10+ (commit 81).** Past the heaviest band the sheet
  says so, instead of showing a dash.
- **Moves on the sheet (commit 82).** Your moves first, then the basic ones, each
  rollable where its text says what it rolls. Adds `data/basic-moves.json` to the
  pack, lifted out of the rules prose by `tools/build_moves.ts`.
- **Character sheet PDF export (commit 83).** Completes the export deferred in
  commit 34: a print stylesheet that _is_ the PDF's design, with a button on the
  sheet and play views. No headless browser, so it works on every deploy target.
- **The steading is named Stonetop (commit 84),** and is still editable.
- **A steading play sheet with steading rolls (commit 85).** Tap its stats, turn
  the season, mark its debilities, and roll its own moves — the change of seasons
  (+Fortunes) first. Adds `data/steading-moves.json`.
- **End of session (commits 86–87).** The GM runs the move: the table answers the
  two personal prompts per character and the four group questions, and the XP is
  marked on every sheet at once. Notable events are kept, and if the season
  turned, the steading rolls its Fortunes and advances. Engine is pure and
  tested; an e2e test drives the whole loop and asserts the XP that lands on the
  sheet.

### Changed

- **Dice moved from the game to the entity type.** A roll belongs to the thing
  being played: a character rolls its stats, a steading rolls its own moves and
  no longer offers "Roll +STR".
- **`registerGame` replaces a repeat id rather than throwing,** the same contract
  `registerPackSchemas` already had — the dev server re-evaluates SSR modules and
  must survive it. Two different games claiming one id is still a bug, now caught
  where it can originate (`BUILT_IN_GAMES`, asserted unique).
- The campaign's steading link says "Open tracker", not "Edit steading".

### Fixed

- **The dev server served every page as a client-side 500.** Game modules call
  `registerPackSchemas` on import, which dragged the node-only pack `fs-loader`
  into the client bundle, where Vite externalises `node:fs/promises` and
  hydration died. Production builds tree-shook it away, which is why only `npm
run dev` showed it. The loader is now imported lazily, inside the one function
  that needs it and never runs in a browser.
- **"Roll +DEX" rolled a flat `2d6`,** silently throwing the stat away: the
  modifier lives inside the character, which the shell holds opaquely and could
  not read. The dice module gained a `resolve` hook; Stonetop resolves against
  `effectiveStat`, so a marked debility is priced in and the dice can't disagree
  with the sheet.
- **Printing hid the character's name.** The print rule hid `header` by element,
  which matched the _sheet's_ header too.
- Session notes said "yours to keep" and kept nothing.

## [2.0.0] - 2026-07-11

Shared play — **campaigns and dice**. A GM starts a campaign and invites players
by link; characters attach to it, the party sees each other at a glance, and a
GM-owned steading and the reference GM gate come with the seat. On top of that, a
generic dice engine with per-game presets, a roller on the play sheet, and a live
shared roll log the whole table watches.

### Added

- **Campaigns — tables & membership (phase 9, commit 58).** Two new shell tables,
  generic like `entities`: `campaigns` (a game-tagged table a group gathers
  around, with an `ownerId` and a rotatable, unguessable `inviteToken`) and
  `campaign_members` (one seat per (campaign, user) with a `gm`/`player` role,
  enforced by a composite primary key). Both foreign keys cascade on account
  deletion. Migration `0002` and round-trip schema tests included.
- **Campaign create + invite (phase 9, commit 59).** A `/campaigns` area: list
  the campaigns you're seated in (with your GM/player role) and start a new one
  (which seats you as GM). Each campaign page carries a copyable invite link
  built from an unguessable token; the GM can rotate the token to revoke
  outstanding invites. Campaign access is membership-gated in the service layer —
  a non-member gets a 404, not a peek. New `campaigns` service (create, lookups,
  per-user listing, token rotation) with unit tests, plus a Campaigns nav link.
- **Join flow + attach characters (phase 9, commit 60).** Opening an invite link
  (`/campaigns/join/<token>`) shows a join confirmation and seats you as a
  player; it's idempotent (the GM opening their own link isn't demoted) and
  prompts sign-in first when needed, returning to the same link. Entities gained
  an optional `campaign_id` (migration `0003`, `set null` on campaign delete), so
  a character belongs to at most one campaign by construction — the campaign page
  lists your characters for that game with attach / move-here / remove controls.
  New service functions (`joinCampaign`, `setEntityCampaign`, `listCampaignEntities`)
  with unit tests.
- **Campaign dashboard (phase 9, commit 61).** The campaign page now leads with
  party-at-a-glance: every member (GM-first) with the characters they've attached
  to the campaign, plus a campaign-steading slot. Your own characters link to
  their sheets; teammates' show as read-only names (sheets stay owner-scoped).
  New `listCampaignMembers` roster query with a test.
- **Reference GM gate (phase 9, commit 62).** The phase-2 hardcoded
  `GM_CONTENT_VISIBLE = false` is now a real permission: GM-only rules (Book II)
  appear in the table of contents, section pages, and search **only** for a
  viewer who GMs a campaign in that game (`isGmOfAnyCampaign`, computed
  server-side and threaded to the reference loads as `gmContentVisible`). Search
  gained a separate GM-only index (`search-index-gm.json`), built alongside the
  player index and loaded only when the gate is open; GM hits are tagged in
  results. `isVisible` now fails closed (hidden unless explicitly granted).
- **Campaign-owned steading (phase 9, commit 63).** A GM can create a steading
  the whole party shares; it's an ordinary steading entity attached to the
  campaign, so it also appears on the GM's dashboard. Every member sees it at
  `/campaigns/<id>/steading` — read-only, rendered by the game's own steading
  sheet — while the owner gets an Edit link to the normal editor. The shell
  creates it game-agnostically via the module's `newDraft`/`entityMeta`.
- **Invite/join e2e + polish (phase 9, commit 64).** A Playwright spec drives the
  whole loop across two accounts: a GM creates a campaign, a second person opens
  the invite link, signs in, joins as a player, and then appears in the GM's
  party roster — plus a check that running a campaign opens the reference GM gate.
- **Dice engine (phase 10, commit 65).** A generic, game-agnostic dice core in
  the shell (`$lib/dice`): a notation parser for `XdY±mod` (multiple dice terms,
  signed flat modifiers, whitespace/case tolerant, malformed input rejected) and a
  `roll` function with an injectable rng — so every result is deterministically
  testable — that also does advantage/disadvantage the way that generalises the
  d20 rule: roll one extra die per term and drop the lowest (advantage) or highest
  (disadvantage), keeping dropped dice in the result for display. No game
  vocabulary lives in the core. Games contribute only **presets** through a new
  optional `GameModule.dice` slot — named, ready-to-roll expressions
  (`{ id, label, notation, mode?, meta? }`) the shell can list and roll without
  learning the game's rules; the game-specific bits (which stat a roll adds) ride
  in an opaque `meta` bag. Stonetop registers its PbtA move rolls — a plain `2d6`
  and one `Roll +STAT` per stat, the stats drawn from the engine's `STAT_KEYS` so
  they can't drift. Pure and unit-tested; the per-campaign roll log and the sheet's
  roll UI (commits 66–68) build on this core. `docs/architecture.md` and
  `docs/content-packs.md` document the slot.
- **Roll log (phase 10, commit 66).** A new shell table, `rolls`, records every
  dice roll made in a campaign as shared history: keyed by campaign (not by
  roller), with the roller (`actorId`), the game-supplied `label` (e.g.
  `Roll +DEX`), and the dice engine's `RollResult` stored whole — a shape the
  shell owns and reads back, unlike a game's opaque entity `data`. Both foreign
  keys cascade (a roll dies with its campaign or its roller's account). The new
  `rolls` service appends (member-guarded — you can only add to a table you sit
  at) and lists a campaign's log newest-first with each roller's name, breaking
  same-millisecond ties on the monotonic rowid so insertion order is preserved.
  Migration `0004`, with service and cascade tests. The roll UI (commit 67) and
  the live polling view (commit 68) build on this.
- **Dice UI on the sheet (phase 10, commit 67).** Play mode now carries a dice
  roller: a generic shell component (`DiceRoller`) driven by the game's `dice`
  presets — so it holds no game vocabulary, the labels and notation come from the
  module. It rolls with the shell engine, has a normal / advantage / disadvantage
  switch, and shows recent results inline (dropped dice struck through). Rolling
  always shows a local result; when the character is attached to a campaign the
  roll is also POSTed to the shared log (`/api/campaigns/[id]/rolls`, session- and
  membership-guarded, with the browser-supplied `RollResult` validated by
  `rollResultSchema` before storage), while a character in no campaign just rolls
  locally. No `PlayProps` change — the roller is shell furniture beside the game's
  play component. The live shared-log view lands in commit 68.
- **Live roll log (phase 10, commit 68).** The campaign page now shows the shared
  roll log — every member's rolls, newest first, with the roller, the label, the
  dice (dropped ones struck through) and total, and a relative timestamp. It's
  seeded server-side from the page load and kept live by a small `RollLog`
  component that polls a session- and membership-guarded `GET` endpoint
  (`/api/campaigns/[id]/rolls`) every few seconds; polling pauses while the tab is
  hidden and never overlaps a slow response. A short poll is deliberate — plenty
  for a table, with SSE/Durable Objects reserved for if it ever feels laggy. The
  wire shape (`RollLogEntry`) is shared by the endpoint and the page load.

## [1.0.0] - 2026-07-11

Public **v1.0.0** — the Stonetop companion, complete: build a character through
the wizard and print the sheet; play, mark trackers, and level up with the rules
enforced; run a steading across the seasons; read and roll the GM guide and track
threats; sign in to save everything. Plus a searchable rules reference, a
credits/licensing page, and a deployment that runs on atlas (adapter-node) today
and Cloudflare Pages + D1 when it goes public. Built inside the framework boundary
from day one, so game #2 is "write a module and a pack," not a refactor.

### Added

- **Credits & licensing page (phase 8, commit 53).** A public `/credits` page,
  linked from the footer (alongside a Support link). Three parts: the
  application's own licence (GPL-3.0-or-later) with a link to the source and
  credits to the prior art it's modelled on (guild-book, the Registrar); each
  game's _text_ licence and attribution, pulled live from the pack manifests
  (`license` / `attribution`), so a new game appears automatically with its
  CC BY-SA share-alike notice and "independent production" disclaimer; and this
  deployment's support links — a Ko-fi tip jar and a DriveThruRPG affiliate link
  with a plain-spoken disclosure (costs the buyer nothing extra, creators are
  paid in full). The SPDX→label/link/share-alike mapping is a small unit-tested
  helper (`$lib/credits`); operator links live in `$lib/support`.
- **GM guide (phase 7).** Stonetop's GM playbook is now an in-app reference
  guide at `/g/stonetop/gm` — read-only, so it's not an entity type. The GM pack
  schema (`the-gm.json`) is now fully validated (typed `GmPlaybook`) rather than
  a loose envelope, and the guide renders from it across nine sections: the
  agenda/principles/core loop, GM moves & harm, threats and their type move
  lists, expeditions & travel (with the Die-of-Fate and weather tables), sites &
  discoveries, monster & follower build procedures, NPCs, home/downtime/
  aftermath, and the flow of play (commit 49). A game opts in through one
  optional `gmGuide` slot on its `GameModule` (`packFile` + `sections` +
  `component`); the shell serves and navigates it generically without inspecting
  the pack shape. `docs/content-packs.md` documents the slot.
- GM guide **interactive tables** (commit 50): the Die-of-Fate tables (When the
  Way is Perilous, Make Camp) and the six seasonal weather tables are rollable —
  tap to roll a d6 and the matching row lights up. The eight threat types are a
  picker with a "Suggest a move" random-portent button, and travel times gained
  a live place filter. The range-parsing and die-roll logic is a small pure
  module (`gm/roll.ts`) with unit tests; the components are thin shells over it.
- GM guide **flow diagrams** (commit 51): the flow of play renders as a node/edge
  diagram — the six campaign phases on a ring with curved, labelled, arrowed
  transitions — and the core loop as a numbered cycle with a "repeat" arc. Both
  are dependency-free SVG built from the pack's nodes/edges (and step) data; the
  ring layout and edge routing are a pure, unit-tested geometry module
  (`gm/diagram.ts`). The labelled transition list and step text remain beneath
  each diagram as the text-equivalent.
- **Threat worksheets (phase 7, commit 52).** Stonetop's _third_ entity type — a
  GM worksheet for a lingering threat: its type, tracker (Homefront / Nearby /
  Distant), instinct, description, impending doom with markable grim portents,
  and optional stakes and moves. Editor-first like a steading (no wizard); a
  chosen type offers its GM-move list to drop into the worksheet, and there's a
  read-only print sheet. Threats save to the database and appear in the dashboard
  alongside characters and steadings — the entity-type map absorbed the third
  type with no shell changes, only a new `threat` entry and its pure engine
  model (`engine/threat.ts`, unit-tested). Reachable from the game home, the
  dashboard, and a link in the GM guide's Threats section.

- **Steading builder (phase 6).** Stonetop's second entity type. A
  steading has no build wizard — it's an editable tracker sheet from creation,
  reached via "Create a steading" on the game home or a fresh draft in the
  editor. The engine model covers the five numeric stats
  (Fortunes/Surplus/Population/Prosperity/Defenses) with their printed ranges,
  the Size ladder, the four-season cycle, and the three debilities, all as pure
  clamped functions. The editor (commit 44) steps stats, walks Size, picks the
  season, and toggles debilities, autosaving as you go. The steading pack schema
  (`the-steading.json`) is now fully validated rather than a loose envelope.
  Improvements (commit 45) render as collapsible cards: the engine normalises
  each Improvement's `requires` tree — `all`, choose-N, either-or, nested
  "establish" picks, sequenced follow-ups, and multi-box "Pull Together"
  requirements — into checklist groups, decides when requirements are met, and
  drives a Mark-complete toggle. Ticking a requirement is a pure engine op; the
  stat bumps an Improvement grants stay manual on the tracker.
- Steading **lists** (commit 46): editable Resources, Fortifications, Assets
  (with silver/gold treasure tallies) and Places of Interest (marker + name,
  suggesting the next map marker). A fresh steading is seeded once from the
  pack's printed starting entries and marked `seeded`, so lists you empty aren't
  refilled. Write-ins are just added rows.
- Steading **residents & neighbours** (commit 47): NPC tables. Residents are
  name / occupation / notes rows with `<datalist>` pickers drawn from the pack's
  Welsh name list, prefilled occupations, and NPC trait list; neighbours add a
  home select over the pack's places, with each place's own name list offered
  for the name field.
- Steading **print sheet & dashboard** (commit 48): a read-only, print-friendly
  steading sheet (stats, marked debilities, lists, completed Improvements,
  rosters) in the `sheetComponent` slot. Signed-in steadings now save to the
  database and appear in the dashboard alongside characters — an editor-first
  type creates its DB row on first edit and adopts the id, so there's no
  "Finish" step. The dashboard is now entity-type-agnostic (each row shows its
  type) and titled "Your sheets".

### Changed

- **`GameModule` now carries an `entityTypes` map** instead of a single flat set
  of character slots. Each entity type (`character`, `steading`, …) is keyed by
  its persisted `entityType` and owns its own optional
  `label` / `newDraft` / `entityMeta` / `wizardSteps` / `sheetComponent` /
  `playComponent`. The shell iterates the map rather than hard-coding
  `character`: routes moved from `/g/[game]/{build,play,sheet}` to
  `/g/[game]/[type]/{build,play,sheet}`, and the landing page, dashboard, and
  save/load read the type from the map key. Editor-first types (no wizard) route
  their "create" action straight to the editor (`playComponent`) and seed a fresh
  draft there. This is the phase-6 boundary generalization — the second entity
  type (steading) forced it; `entityMeta` no longer self-reports `entityType`
  (it's the map key). `docs/architecture.md` and `docs/content-packs.md` updated
  to match.

### Fixed

- `validate:packs` runs again: pack-schema registration moved to a UI-free
  module (`src/lib/games/schemas.ts`) so the tool no longer drags Svelte
  components through tsx. `registerGame` still wires schemas for the app shell;
  new games must register in both places.
- Playwright smoke: the fresh-database reset now runs inside the
  `webServer.command` chain (`e2e/reset-db.ts`) instead of `globalSetup`, which
  fired after the server had already opened (and kept a handle to) the old
  database file — every CI run failed with "no such table: users".
- CI workflow: `actions/checkout` and `actions/setup-node` bumped to v5,
  clearing the Node 20 runner deprecation warning.

## [0.2.0] - 2026-07-10

A character survives a whole campaign arc — the phase-5 milestone. Everything
since v0.1.0: accounts and persistence (phase 4), then play mode, advancement,
and the inventory sheet (phase 5).

### Added

- Inventory / Outfit view in play mode, driven by `insert-inventory.json` (whose
  insert schema is now firmed up from the loose envelope). Mark the gear and
  small items you're carrying; the total ◇ load shows your band (light / normal
  / heavy) and its tags. "Undefined" ◇ pools model marks reserved during Outfit
  but not yet assigned, and a per-item "← assign" action implements _Have What
  You Need_ — spending undefined marks onto a specific item. Inventory state
  lives on the character model (filled by the migration); all the load maths and
  transfers are pure engine functions with unit tests.
- Advancement log: the character sheet and play mode now show, in order, when
  each move (and stat bump) was gained — "Level N: <Move>", annotated with the
  raised stat or the move it replaced. The sheet's move list now reflects the
  character's current holdings (creation moves plus advancement, minus retired
  moves) and shows the character's level in the header.
- Advancement special cases (rules-as-data + engine + play UI):
  - **Improved / Superior Stat** now raise a stat. Both moves carry a
    data-driven `statBump` cap (Improved +2, Superior +3); the level-up flow
    prompts for which stat, offers only stats below the cap, and the engine
    applies the capped +1 and records which stat was raised.
  - **Potential for Greatness → Superior Stat gate.** The Would-be Hero's
    Potential for Greatness is now a 6-box tracker, and its Superior Stat is
    gated (via a new `requires.tracker` in the pack) on all 6 marks rather than
    a level — enforced in the legal-choices engine.
  - **Would-be Hero's asterisk rule.** Once the character holds an asterisk move
    (the level-6 replacements), play mode offers a "cross off Would-be" action;
    doing so flags the character a Hero (a new generic `flags` map on the model,
    filled by the migration).
- Level-up flow in play mode: once banked XP clears the threshold, a "Level Up"
  button opens a panel of only the legal moves (per the engine's gates,
  prerequisites, caps, and replacements), each shown with its rules text. Pick
  one and confirm; the engine spends the XP, raises the level, records the pick,
  and the change autosaves. Cancel backs out. Multiple level-ups in a row are
  supported — the button reappears while enough XP remains.
- Level-up legality in the engine (pure, heavily unit-tested): given a character
  and its playbook, which moves are legal to take on Level Up, and applying the
  chosen one. Level gates (a `requires.level` move opens as you reach that
  level), prerequisite moves (`requires.moves` / `childOf` must be held),
  repeat caps (`maxTakes` — Improved Stat ×3, etc.), and replacements (a move
  with `replaces` retires the named move and is only offered while it's still
  held). `applyLevelUp` spends the XP cost (6 + twice the current level), gains
  a level, records the pick in an advancement log, and re-syncs move-trackers so
  a newly-gained tracker move appears. The character model gains an
  `advancement[]` log (schema v2) with a tolerant `migrateCharacter` that
  upgrades older blobs on load.
- Play mode: an editable, at-the-table view of a finished character at
  `/g/<game>/play`, reached from the character sheet. Tap-to-mark HP, XP, and
  move-trackers; tap a stat to toggle its debility (which shows the reduced
  effective value and the playbook's debility name). A "Ready to Level Up" cue
  appears once banked XP clears the threshold (the level-up flow itself lands
  next). Every edit runs a pure engine function and autosaves — to the database
  when playing a saved entity, else to the same local draft slot the sheet
  reads. The shell gained a generic `playComponent` slot alongside the sheet
  slot; the route stays game-agnostic and persists whatever the game returns.
- Play-mode state model (engine, pure + unit-tested): the rules over a character
  _in play_. Vitals seed from the playbook the first time a finished character
  enters play (HP fills to max, base damage recorded; re-entry preserves current
  HP, only re-clamping). Move-trackers (Boon, Resolve, Piety…) reconcile against
  the moves a character currently holds — a tracker appears when its move is
  gained and vanishes when it's retired, marks preserved and re-clamped.
  XP/level helpers implement Stonetop's threshold (Level Up at XP ≥ 6 + twice
  your level); stat debilities drop a stat's effective value by 1 until treated.
  `enterPlay` seeds vitals + trackers idempotently, so characters built before
  play mode gain them without a migration.
- Playwright end-to-end smoke: sign in with dev-login, build a character in the
  wizard, finish (saving it), reload the saved sheet from the database, and
  confirm the print view drops the app chrome. Runs against the production build
  on a freshly-migrated throwaway SQLite database; kept in `e2e/` (separate from
  the vitest suite) as `npm run test:e2e`, with a dedicated CI job that installs
  the browser and runs it.
- Stonetop character export to JSON and Obsidian-flavoured Markdown, from the
  sheet (screen-only buttons, hidden when printing). JSON wraps the character in
  an identifying, re-importable envelope; Markdown emits YAML frontmatter
  (name, playbook, stats, tags) plus sectioned body (stats, moves with text,
  background notes, possessions, introductions), rendering by name/text when the
  playbook is loaded and falling back to ids otherwise. Serializers are pure and
  unit-tested; PDF export stays deferred until the sheet design settles.
- Dashboard at `/dashboard` — the signed-in user's saved characters grouped by
  game, each row opening its saved sheet or offering duplicate, archive/
  unarchive, and delete. A "Characters" header link appears when signed in; an
  archived-toggle reveals archived entries; signed-out shows a sign-in prompt.
  Backed by new item endpoints (`PATCH`/`DELETE /api/entities/<id>` and
  `POST /api/entities/<id>/duplicate`) over the existing ownership-scoped
  service; the grouping/formatting helpers are unit-tested.
- Save and load characters to the database. A `userId`-scoped entity service
  (create/update/get/list/status/delete/duplicate — ownership enforced in every
  query) backs a REST endpoint: `GET/POST /api/entities` and
  `GET /api/entities/<id>`, both session-guarded. Finishing the builder while
  signed in persists the character and opens its saved sheet (`?id=`); the sheet
  loads a saved entity by id, else the local autosave. Drafts built while logged
  out migrate to the database on sign-in (best-effort, once per account). The
  shell never parses the blob — a new `GameModule.entityMeta` hook has the game
  supply name/entityType/schemaVersion. Service, client helpers, and migration
  logic are unit-tested; ownership isolation is covered explicitly.
- Authentication via Auth.js (`@auth/sveltekit` + Drizzle adapter). A zero-config
  **dev-login** provider is on by default so local work needs no OAuth setup;
  Google and Discord switch on automatically when their id/secret env vars are
  set (and `AUTH_DEV_LOGIN=false` retires dev-login for production). Credentials
  forces the JWT session strategy, so the user id is threaded token → session
  (`session.user.id` typed via augmentation); the adapter still persists
  users/accounts. Added the adapter tables (accounts/sessions/verification
  tokens, second migration), the server hooks handle, a root layout load
  exposing the session, and a header sign-in/out control. Provider gating and
  the id plumbing are unit-tested.
- Database schema for accounts and saved entities (phase 4). `users` carries the
  Auth.js Drizzle-adapter column shape so the coming auth wiring drops straight
  onto it. `entities` is the one universal persistence model: a saved
  character/steading is a single opaque JSON `data` blob per row, tagged with
  `gameId` / `entityType` / `schemaVersion` and a `draft`/`ready`/`archived`
  status, owned by a user (cascade delete), indexed for the dashboard's
  by-owner/by-game queries. The shell never parses `data`; the owning game
  module does. First generated migration under `drizzle/`; round-trip tests run
  it against in-memory SQLite (blob survives write/read, defaults populate, FK
  cascade and enforcement hold).

## [0.1.0] - 2026-07-10

Build any Stonetop character end to end and print it — the phase-3 milestone.

### Added

- Character sheet and print view: `/g/<game>/sheet` renders the finished
  character (chosen options only, laid out like the printed playbook — header,
  stats, moves with text, background notes, possessions, introductions) from the
  autosaved draft, via the game module's new `sheetComponent` slot (typed
  `SheetProps`; wired with the same contained cast as wizard steps). A toolbar
  offers Print and a link back to the builder; print CSS drops the app chrome so
  the sheet prints clean. The builder's Finish now opens the sheet.
- Introductions and review wizard steps. Introductions renders the playbook's
  numbered round-the-table ritual with optional free-text notes per step. Review
  summarizes every choice (name, playbook, background, instinct, origin,
  appearance, stats, moves, possessions) and runs the full validator, listing
  anything still missing so the player can jump back — or confirming the
  character is ready to finish.
- Extras wizard step: the playbook-specific back-page sections (sacred pouch,
  tall tales, war stories, fear & anger, collection…), fully data-driven from
  the pack — intro text, pick-one-per-line lists, nested choices, and free-text
  prompts. New typed `ExtrasSectionState` on the character model; the validator
  requires each line and nested pick (prompts stay optional). Playbooks with no
  extras skip the step cleanly.
- Possessions wizard step: fixed gear is listed, then the player picks the
  allowed number from the options — some carrying sub-choices (rendered with the
  shared `ChoiceGroup`) or a free-text write-in slot. The engine validator
  enforces the exact pick count, filled write-ins, and each item's own nested
  picks (shared `possessionChoiceKey`/`isWriteInPossession` helpers).
- Starting-moves wizard step — the rules-lawyer core. Shows what the playbook
  and background grant, resolves each "choose one" group, and gates free picks
  to the count allowed, with level-2+ moves excluded and prerequisite/`childOf`
  moves disabled until their parent is taken. Engine gains pure, test-first move
  logic (`startingMovesPlan`, `pickOneSelections`, `freeChosenMoves`,
  `fullMoveSet`, `isStartable`, `prerequisitesMet`, `choosableMoves`) and a moves
  validator enforcing one-per-group, the exact choose count, and legality of
  every chosen move.
- Stats wizard step: distribute the playbook's fixed six-number array across
  STR/DEX/CON/INT/WIS/CHA, each value used once, with values disabling as they're
  spent and live "all assigned" feedback. Engine gains pure, test-first stat
  helpers (`assignStat`, `clearStat`, `assignedValues`, `remainingValues` with
  multiset arithmetic, `isStatArrayComplete` permutation check) and a stats
  validator gating on a complete assignment.
- Instinct, appearance, and origin/name wizard steps. Instinct picks one of the
  playbook's drives, with a write-in option that reveals a text field (new
  `instinctWriteIn` on the character model). Appearance picks one descriptor per
  printed line. Origin chooses where you're from and names the character, with
  suggested names from the chosen origin as one-tap fills. Engine validators for
  all three replace their stubs (instinct chosen + write-in text when needed,
  one pick per appearance line, origin chosen and character named).
- Background wizard step: choose a background, see what it grants (moves, notes,
  a tracker), and resolve any nested "choose N" picks (e.g. the Blessed's
  initiates, with a free-text write-in). Adds shared wizard components —
  `Markdown` (trusted pack markdown), `OptionButton` (selectable card), and
  `ChoiceGroup` (a controlled sub-choice picker) — and a memoised
  `fetchPlaybook` so every step downstream of playbook-select shares one fetch.
  Engine gains pure, unit-tested sub-choice logic (`selectionCount`,
  `isSelectionValid`, `canPickMore`, `toggleOption`) and real validators for the
  playbook and background steps (replacing their stubs): a character now needs a
  playbook, a background, and each background pick within range.
- Playbook-select step and the character builder route: `/g/<game>/build`
  renders a game's wizard from the registry (steps + a `newDraft` factory, the
  new generic `GameModule` slot for seeding a draft) without importing game
  code, so any game that registers a wizard gets a builder for free. Stonetop's
  first step lists the nine playbooks with their flavor text (fetched from the
  pack via `fetchPlaybookSummaries`, which projects id/name/flavor and skips the
  steading/GM sheets); picking one records it on the draft and the shell
  autosaves. A "Build a character" link joins "Rules reference" on the game
  landing page. Loader unit-tested (file filtering, projection, fetch-error).
- Generic wizard shell (`src/lib/wizard/`): a game-agnostic step runner that
  renders a game module's ordered `WizardStep`s one at a time with a progress
  bar and Back/Next, and autosaves the working draft to localStorage so a
  half-built character survives a reload. The shell never inspects the draft's
  shape — steps read the content pack, the shell just navigates. Pure,
  unit-tested logic (`navigation`: index clamping, next/prev, progress fraction;
  `autosave`: namespaced `draftKey`, save/load round-trip over an injected
  storage, corrupt-JSON tolerance) sits behind a thin `Wizard.svelte`. Steps are
  registered with `defineWizardStep` (the single contained cast around Svelte's
  contravariant component props); `GameModule.wizardSteps` is now typed
  `readonly WizardStep[]`. Stonetop registers no steps yet — those land next.
- Stonetop engine skeleton (`src/lib/games/stonetop/engine/`): the game's pure
  rules layer, attached to the module's `engine` slot and opaque to the shell. A
  Stonetop-specific character model (playbook/background/instinct/appearance/
  origin/stats/moves/possessions/extras/introductions plus box trackers, HP, and
  advancement), stamped with a `SCHEMA_VERSION` the module will migrate against.
  Pure helpers (`createCharacter`, `setTrackerMarks` clamping to `[0, boxes]`,
  `statValue`) and a validation framework: one `Validator` per wizard step keyed
  by `StepId`, composed by `validateCharacter` into severity-tagged `Issue`s with
  `isComplete` gating on errors. Only the schema-version check has teeth today;
  the per-step validators are empty stubs that firm up as their steps land
  (21–28). No UI/DB/SvelteKit imports; unit-tested.
- GM-only visibility flag and Book II ingest: Stonetop's Book II (The Wider World,
  2,003 sections) is now built into the pack as `rules/book-ii.json`, flagged
  `gm`. A single gate (`GM_CONTENT_VISIBLE` in `$lib/reference/load`, `false` for
  now) drops GM content from the table of contents, returns 404 for GM sections
  addressed directly, resolves wikilinks only against visible content, and
  excludes GM text from the public search index. `build_srd.py` now writes an
  explicit `visibility` on every section. This is an application-level hide, not
  access control — phase 9 (campaigns) makes it a real GM gate.
- Expandable search snippets (`$lib/reference/snippet`): each result now shows the
  first sentence that mentions a query term with the terms highlighted (`<mark>`,
  apostrophe-flexible), a "more" control that expands the snippet in place to its
  surrounding sentences, and the title still links to the full section — the
  snippet → context → full-section progression lifted from Chris's Obsidian rules
  tool. Keystrokes are debounced. The search index now stores each section's
  plain-text body so snippets work offline; unit tests cover tokenizing,
  highlighting (with HTML escaping), and snippet windowing.
- Client-side rules search (`/g/<game>/reference/search`): a MiniSearch index is
  built at build time from the document trees (`tools/build_search.ts`, `npm run
build:search`) and served as a static `search-index.json`, so search runs
  entirely in the browser — no server cost, works offline once cached. Live
  prefix + fuzzy matching over titles, breadcrumbs, and body text with title
  boosting; results link to sections; a search box sits in the reference sidebar
  and the query syncs to a shareable `?q=`. Shared index config and markdown→text
  prep (`$lib/reference/search-fields`) keep the builder and client in agreement;
  unit-tested including a serialize→load round-trip. Adds `minisearch`.
- Rules reference section browser (`/g/<game>/reference`): a table-of-contents
  sidebar (nested from heading levels, auto-expanding the active branch), section
  pages with breadcrumb ancestors, in-section child lists, and document-order
  prev/next. Every heading is its own page with a shareable deep link. Section
  bodies render from markdown via `marked`, with Obsidian wikilinks resolved to
  in-app reference links where their target is identifiable and falling back to
  plain label text otherwise. Loading/navigation helpers (`$lib/reference/load`)
  and the renderer (`$lib/reference/render`) are unit-tested; `buildSectionTree`
  is now generic so the lightweight TOC nests the same way full sections do.
  Adds `marked` as a dependency.
- SRD build script (`tools/build_srd.py` + `tools/srd.config.json`): the second
  stage of the content pipeline, turning the generated rules markdown into
  document-tree JSON in the pack (`rules/*.json`). Each heading becomes a section;
  over-long OCR-artifact headings are demoted to body text; back-matter (index,
  acknowledgements) is excluded via config. Book I ingested as `rules/book-i.json`
  (1,421 sections), wired into the Stonetop manifest and `schemaFor` resolver, and
  validated by `npm run validate:packs`. Regenerate with `python3 tools/build_srd.py`.
- Document-tree format (`$lib/reference/document-tree`): the generic shape any
  game's rules/SRD text takes in a content pack. A flat, document-ordered list of
  sections (stable `id`, `title`, heading `level`, ancestor `path`, `body`
  markdown, optional print `pages`, `player`/`gm` `visibility`); hierarchy is
  rebuilt from `level` by `buildSectionTree` while search stays linear. Section
  ids are validated unique within a tree. Round-trip tests cover defaults, strict
  keys, level bounds, tree-building, and duplicate detection.
- `docs/content-packs.md`: pack format reference (envelope, validation, strictness
  policy) and the first draft of the "adding a new game" walkthrough. Kept current
  with any commit touching the pack boundary.
- Round-trip tests for the Stonetop pack: every manifest file parses into its typed
  structure through the harness; playbook/background/instinct/move/insert ids are
  snapshotted so accidental renames fail CI; move references (starting, grants,
  requires, childOf, replaces) are checked to resolve within their playbook.
- Stonetop content pack (`static/content-packs/stonetop/`): 9 character playbooks,
  9 inserts, the steading, and the GM playbook (2nd printing text, CC BY-SA 4.0,
  attribution Jeremy Strandberg / Lampblack & Brimstone; pack-level LICENSE note).
  Stonetop Zod schemas written from the pack's SCHEMA.md — playbooks validate
  strictly; insert/steading/GM interiors stay loose until their phases consume
  them. First registered game module: `/g/stonetop` resolves.
- `GameModule` interface and registry — the only door between shell and game code
  (`id`, `name`, `packSchemas` now; engine/wizard/sheet slots firm up in phase 3).
  Registering a game wires its pack schemas into the validation harness. Game routes
  live under `/g/[game]`; header nav links registered games (no picker until game #2).
- Pack validation harness: Zod schemas for the generic envelope (manifest, document
  tree); game modules register per-file schemas via `registerPackSchemas()`, and
  `npm run validate:packs` checks every pack on disk — unregistered games and
  unrecognised files are errors, not warnings. CI-friendly (non-zero exit).
- Content-pack envelope: `PackManifest` type (`id`, `name`, `version`, `license`,
  `attribution`, `files`) and a node-side loader (`$lib/packs/fs-loader`) that checks
  the envelope contract — id matches folder, listed files exist — for build tooling
  and validation. Packs live under `static/content-packs/<gameId>/`.
- SvelteKit 2 scaffold: Svelte 5 (runes forced), TypeScript strict, Vitest.
- GPL-3.0-or-later license for the application source.
- Tailwind CSS v4 with semantic theme tokens (`--sb-*` custom properties) that game
  modules can override per `data-game` scope; light/dark mode with pre-paint script.
- App shell layout: header, nav placeholder, footer, theme toggle.
- ESLint (flat config, typescript-eslint + eslint-plugin-svelte), Prettier with svelte
  and tailwind plugins, and a GitHub Actions CI running lint/check/test/build.
- Drizzle ORM + better-sqlite3 with an (intentionally) empty schema, `db:push` /
  `db:generate` / `db:migrate` / `db:studio` scripts, and a `/api/health` endpoint
  that pings the database.
- Multi-stage Dockerfile (adapter-node) and docker-compose with a SQLite volume
  for the atlas deployment; container healthcheck hits `/api/health`.
- `docs/architecture.md`: the three layers, the GameModule boundary rules, the
  entity blob model, theming and naming conventions.
