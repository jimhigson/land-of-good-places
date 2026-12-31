# Secrets

Every secret in the game, and exactly how to find each one. This page is for
grown-ups. In the game nobody tells her exactly what to do: all she gets is a
short hint.

A secret is something she *does*, not something she buys. Each one is a card on
the Cute-o-dex's **Secrets** page. The card shows a silhouette and `???` until
she does the thing, then it shows what she did. Choosing a card she has not
found brings its picture up big and grey, with the hint over it. Secrets count towards the
Cute-o-dex total and its completion prize, and they are saved with her game.

**The list lives in `src/state/secrets.ts`.** If this page and that file ever
disagree, the file is right, and this page needs fixing (see CLAUDE.md,
"Secrets").

There are **14** secrets.

| | Secret | Card says, once found | Where |
|---|---|---|---|
| 🏆 | Race winner | You beat the other cart on the rails! | The Rail Race |
| 🔑 | Keyring collector | You collected your first keychain! | The keychain stall |
| 🦎 | Reptile friend | You said hi to every animal in the house! | The Reptile House |
| 🐍 | Snake spotter | You found all five hiding baby snakes! | The Reptile House |
| 📖 | Story listener | You sat and listened to a whole story! | The Library |
| 📚 | Big reader | You read every chapter book! | The Library |
| 🐉 | Dragon friend | You found the baby dragon in the den! | The Library's secret den |
| 🦎 | Axolotl fan | You watched the whole axolotl film! | The hotel suite's telly |
| 🛝 | Water slider | You slid down the log flume with no log! | The Log Flume |
| 🐧 | Honorary penguin | You slid down the penguins’ own ice slide! | The Penguin House (listed once it stands in the park) |
| 🌶️ | Hot stuff | You took a selfie with a bright red face! | Anywhere, after the chips stall |
| 🎆 | Sparkly selfie | You took a selfie with fireworks in the sky! | The fireworks |
| 🎨 | Troublemaker | You kicked every single ball out of the ball pit! | The ball pit |
| ❄️ | Snowball fight | You hit somebody with a snowball! | Anywhere, in the snow |
| 💗 | Keeb-Kerb's best friend | You watched all of Keeb-Kerb's stories! | Keeb-Kerb's house |

The hint for each, until it is found. It names the place or the kind of thing to
do, never the exact action:

| Secret | Hint |
|---|---|
| Race winner | Somebody on the rails wants to race you. |
| Keyring collector | Your backpack would love something dangly. |
| Reptile friend | Everybody in the Reptile House likes a hello. |
| Snake spotter | Tiny tails are hiding in the Reptile House. |
| Story listener | Listen out for the owl in the Library. |
| Big reader | One Library shelf is for very good readers. |
| Dragon friend | One Library bookcase is not like the others. |
| Axolotl fan | Something good is on the telly in the hotel. |
| Water slider | Who says you need a log? |
| Honorary penguin | Penguins know how to have fun. Do as they do. |
| Hot stuff | Some faces are worth a photo. |
| Sparkly selfie | The night sky can look good in a photo. |
| Troublemaker | Does the ball pit have to be so full? |
| Snowball fight | Snow is good for more than walking on. |
| Keeb-Kerb's best friend | Keeb-Kerb always has something going on at home. |

Links below go to the live park, `https://landofgoodplaces.blockstack.ing`.

---

## 🏆 Race winner

**Win a Rail Race**: cross the line before the other cart.

- Board the Rail Race at its station:
  https://landofgoodplaces.blockstack.ing/rail-race
- Press **jump** over and over to go faster: **Space** on a keyboard, **A** on a
  controller, or the **on-screen button** on a touch screen. Her presses count
  for about twice as much as the other cart's.
- **Duck** under the low bars when they come.

If she loses, the card says "so close!" and offers another go.

## 🔑 Keyring collector

**Get her first keychain.**

- Go to the keychain stall:
  https://landofgoodplaces.blockstack.ing/keychain-stall
- Pick any keyring off the rack ("I want that one"). Keyrings are free.

Only the very first one earns the card. She wears it straight away.

## 🦎 Reptile friend

**Greet all 15 animals in the Reptile House.** Walk up to each enclosure and
press its button. The camera swings round to show the animal each time.

The Reptile House: https://landofgoodplaces.blockstack.ing/reptile-house

| Enclosure | Button |
|---|---|
| Noodle (the big python) | Say hi! |
| Ribbon the Rainbow Boa | Shimmer! |
| The Hatchery | Shh! |
| The Stripeys (three corn snakes) | Wiggle! |
| Cammy the Chameleon | Peekaboo! |
| Gecko Wall | Hello geckos! |
| Emmy the Tree Snake | Say hi! |
| Minty the Milk Snake (hiding in her log) | Peekaboo! |
| Smudge the Skink | Say hi! |
| Snake Grove (six green snakes in the banyan) | Hiss hello! |
| Tortoise Garden (Grandpa Tock) | Say hi! |
| Snappy's Lagoon (the crocodile) | Wave! |
| Iguana Rocks | Say hi! |
| The Nursery (twelve babies on mum's tail) | Tickle tail! |
| Frog Jar (five leaf frogs) | Ribbit! |

The card comes with the fifteenth greeting.

## 🐍 Snake spotter

**Find the five baby snakes hiding in the Reptile House.** When she gets close
to a hidden baby, it bobs up and down a little. Then a **Found you!** button
appears. The camera
zooms right in on each one as she finds it; any press skips that.

The Reptile House: https://landofgoodplaces.blockstack.ing/reptile-house

1. **The foyer.** A baby is peeking over the rim of the tall banana plant's pot,
   in the foyer's south-west corner.
2. **The Hollow Log.** A baby is in the knothole on the north side of the log
   you can walk through.
3. **The Grotto.** A baby is in the pool under the waterfall, in the far
   south-west corner of the house.
4. **Tock the tortoise.** A baby is riding on Grandpa Tock's shell, in the
   Tortoise Garden. You can also see it from the Tortoise Ride.
5. **The Frog Jar.** A baby is in with the five leaf frogs, wearing a lily pad
   as a hat.

These babies are not the twelve in the Nursery, which are in plain sight and do
not count.

Once she has found one, the Snake spotter card in the Cute-o-dex shows how many
she has so far (**1/5**, **2/5** …) instead of `???`. Finds are saved, so they
still count after leaving the house or reloading. At the Frog Jar and on Tock,
**Found you!** is the only button (E, or Y on a controller) until that baby
is found; after that it is gone for good and the exhibit's own hello is the
button instead. The "N of 5 babies found!" bubble draws over any foliage or
glass in the way.

## 📖 Story listener

**Sit through a whole story time in the Library.**

- About **40 seconds** after she walks into the Library, and every **2½
  minutes** after that, the owl librarian calls *"Come and sit on the rug for
  story time!"*. Then she flies to the big armchair, and the library children
  sit on their cushions.
- She must sit on a **story cushion** on the rug **before the owl's first word
  and stay there until her last**. Getting up partway, or sitting down late,
  doesn't count.
- Leaving the Library stops the story, and the clock starts again on her next
  visit.

To start a story at once, already sitting on a cushion:
https://landofgoodplaces.blockstack.ing/library?sit=1&story=now

## 📚 Big reader

**Read every chapter book to its last page.** It doesn't matter in which order.

The chapter books are together on one tall bookcase, the **big readers'
shelf**. It's on the Library's **west wall**, the south-middle case, at the
end of the entrance hall's aisle under a wall light. There are six:

- Biscuit and the Storm
- Catch That Chicken!
- Detective Biscuit
- The Giant Footprints
- The Loudest Shush
- Duck, Sir Hopsalot!

Each one counts once she turns to its last page. The card comes with the last
of the six.

The Library: https://landofgoodplaces.blockstack.ing/library

The picture books elsewhere in the Library have their own separate prize. They
don't count for this.

## 🐉 Dragon friend

**Find the secret den behind the bookshelf, and meet the baby dragon.**

1. In the Library, go to the **west wall**. One case there has a **gold book**
   on it. It is four metres north of the big readers' shelf, with one case in
   between.
2. Stand in front of it and press **Pull the book!**. The whole shelf swings
   slowly open like a door.
3. Walk through into the **den**: book niches, stars, a moon and two glowing
   lanterns.
4. The **mint baby dragon** sits on a nest of books in the far corner. Walk up
   to the nest, or press **Say hi!**, to earn the card.

The shelf stays open until she leaves the Library.

To stand right in front of the gold book:
https://landofgoodplaces.blockstack.ing/library?at=-15.8,-4&facing=270

https://landofgoodplaces.blockstack.ing/library-den goes straight into the den
with the shelf open. It's a developer link, so it skips the finding and **does
not** award the card.

## 🦎 Axolotl fan

**Watch the axolotl documentary, "Axolotls!", from its first shot to its last.**

1. Go up to the hotel's guest suite and sit on the sofa in front of the big
   telly. The documentary is the first channel, and it is the one that comes on
   by itself:
   https://landofgoodplaces.blockstack.ing/hotel-tv
2. Stay sat and let it play. It lasts **about 1 minute 43 seconds** (102.75
   seconds), and ends on the shot of all four axolotls with the words
   *"Goodbye, axolotls!"*.
3. The card comes the moment that last line finishes. It shows up when she
   stands from the sofa.

The film **loops**, so "the end" is the end of one showing that she watched
from the start:

- Sitting down, and switching to a channel, always start the film from its
  first shot, so a showing cannot be joined in the middle.
- Changing channel partway (and coming back) starts it again from the top.
- Turning the telly off, or standing up partway, also starts it again from the
  top next time. Neither counts.
- Only the axolotl channel can earn it. The park tour and Keeb-Kerb cannot.

On the card, the picture is the **pink axolotl from the film**: a silhouette
until she has watched it, then in full colour.

This is not the axolotl in the plaza fountain. That one is a **pet** she
can invite to join her, with its own space among the Cute-o-dex's pets, and it earns no secret.

To see the ending without sitting through the whole film:
https://landofgoodplaces.blockstack.ing/hotel-tv?filmEnd=8
starts the film 8 seconds before its end (change the number to taste, or leave
`filmEnd` empty for 8). It plays out for real from there, so the card comes
after those 8 seconds.

## 🛝 Water slider

**Slide down the log flume's fall with no log.**

1. Go up onto the Log Flume's platform and step straight off its edge into the
   water. The logs wait for her: one behind her never runs into her.
2. Walk along the channel, up the lift hill and round the top.
3. Walk, run or hop onto the fall. The water takes her feet and down she slides
   into the pool. The card comes as she hits the water.

It has to be the fall from high up. Climbing in at the bottom from the pool only
slides her back out, and riding down in a log doesn't count.

---

## 🐧 Honorary penguin

**Slide down the penguins' own ice slide.** Until the Penguin House stands in the
park (`PENGUIN_HOUSE_IN_PARK`) its card is not in the book; whoever has done it has it when it is.

1. Go into the Penguin House (<https://landofgoodplaces.blockstack.ing/penguin-house>)
   and jump over the wall of ice.
2. Climb the ice steps at the back, on the left, and walk on across the top.
3. Her feet go from under her and down she slides, round and round and into the
   pool. The card comes as she hits the water.

It has to be from the top. Getting onto the ice lower down slides her in all the
same, but doesn't count.

To stand in the water just above the fall (it is ahead of her, to the left of
the screen):
https://landofgoodplaces.blockstack.ing/spawn?pos=79.09,-10.93,-79.15&facing=-40

To stand on the platform beside the water:
https://landofgoodplaces.blockstack.ing/spawn?pos=77.54,-16.38,-59.20&facing=-136

## 🌶️ Hot stuff

**Take a selfie while her face is red.**

1. At the chips stall put spicy sauce on her chips, with or without anything else:
   https://landofgoodplaces.blockstack.ing/chips
2. She eats them. Her face fills with red, a bite at a time.
3. Hold up the camera: the camera button at the top, **P** on a keyboard, or **LB** on a
   controller. Then press the round white button, or **P** or **LB** again. The card comes
   when she has closed the photo.

The red stays a minute. The Cute-o-dex, the menu and the camera itself do not use it
up. Called away before the end of the carton, half of it or more is red enough: it
is over her mouth by then. Eating them earns nothing by itself.

## 🎆 Sparkly selfie

**Take a selfie with fireworks in the sky behind her.**

1. Sit down to watch the fireworks at the picnic area, which are on at night:
   https://landofgoodplaces.blockstack.ing/fireworks
2. Take a selfie: the camera button at the top left, **P** on a keyboard, or **LB** on
   a controller. She turns her back to the show and holds the phone up for as long as you like.
3. When there is a firework behind her, press the round white button, or **P** or **LB**
   again. The card comes when she has closed the photo.

It counts only if sparks can be seen in the photo. The camera button is not there in the
last seconds of the show.

To have her holding the phone up already:
https://landofgoodplaces.blockstack.ing/fireworks?selfie=1

## 🎨 Troublemaker

**Kick every ball out of the ball pit**, all 1,100. It takes about three minutes.

- The ball pit is at the end of the giant slide, which is the quickest way in:
  https://landofgoodplaces.blockstack.ing/slide
- Walk at the balls and press **Kick balls**, over and over: they fly the way she is
  facing. The last few are the ones to hunt for, under the slide too.
- What is out stays out while she is about. Once she is 30 m away and cannot see
  them, they all go back, and so they do while she is indoors.
- A ball in the air over the pit is still in it. The other children may help, but
  she has to have kicked.

## ❄️ Snowball fight

**Hit another child with a snowball.**

1. When it snows, stand on the grass and press **Pick up snow**.
2. Face another child and press **Throw**. The card comes about two seconds after
   it hits, and the fight is still on when she closes the Cute-o-dex.

It has to be her own snowball, and it has to hit a child: a pet doesn't count, nor
does being hit, nor one child hitting another.

In the snow with children all round her:
https://landofgoodplaces.blockstack.ing/snowballs

## 💗 Keeb-Kerb's best friend

**Watch all five of Keeb-Kerb's stories, each to its end.**

1. Walk up to his house and press **Come in!**. A new child gets them in this order,
   one a visit:
   - the dinner
   - the tidy room
   - the big cake
   - hide and seek
   - the hiccups
2. Stay until the story ends by itself, about half a minute. Leaving early with the
   ✕ doesn't count. She gets the next one the next time, and the one she left
   comes round again after the others.
3. After the fifth she is back outside his door, and the card comes.

Which ones she has started, and which she has watched, are saved with her game.
Once she has had them all, any she left come first, then the one from longest ago.

Outside his door: https://landofgoodplaces.blockstack.ing/keeb-house

https://landofgoodplaces.blockstack.ing/keeb-story?story=cake shows any one of them
(`dinner`, `tidy`, `cake`, `hide`, `hiccups`). It's a developer link, so it **does
not** count towards the card.

---

## For testing

These developer links mark secrets as found without doing them:

- `/cute-o-dex?collect=secret.railRace`: any secret's id, from
  `src/state/secrets.ts`. Comma-separate several.
- `/cute-o-dex?show=secret.railRace`: that secret left unfound and brought up grey
  with its hint. Any id in the Cute-o-dex works, such as `pet.kitten`.
- `/hotel-tv?filmEnd=8`: the axolotl film starts 8 seconds from its end, for the
  Axolotl fan card (see above).
- `/cute-o-dex?all`: everything in the Cute-o-dex, every secret included.

They change the save on whatever browser opens them. Don't open them on
Eleri's.
