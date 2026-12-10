# Content sources

Every work in the app is in the public domain or openly licensed, and its
origin is recorded here.

## The Library: the Classics

Plain-text editions transcribed by Project Gutenberg volunteers, fetched from
the GITenberg mirror on GitHub (`github.com/GITenberg/<repo>`). The works are
in the public domain. `scripts/build-books.mjs` strips the transcriber's
header, footer and licence, splits chapters and writes `public/books/`.

| Book | Author / translator | First published | Source repo (eBook #) |
| --- | --- | --- | --- |
| Grimms' Fairy Tales | Jacob & Wilhelm Grimm; tr. Edgar Taylor, Marian Edwardes | 1812 | Grimms-Fairy-Tales_2591 |
| Andersen's Fairy Tales | Hans Christian Andersen; tr. H. P. Paull and others | 1835– | Andersen-s-Fairy-Tales_1597 |
| Le Morte d'Arthur, vol. I (Books I–IX) | Sir Thomas Malory | 1485 | Le-Morte-d-Arthur--Volume-1_1251 |
| Beowulf | Anonymous; tr. Francis B. Gummere | 1910 (translation) | Beowulf_981 |
| The Arabian Nights Entertainments | ed. Andrew Lang | 1898 | The-Arabian-Nights-Entertainments_128 |
| The Wood Beyond the World | William Morris | 1894 | The-Wood-Beyond-the-World_3055 |
| The Princess and the Goblin | George MacDonald | 1872 | The-Princess-and-the-Goblin_708 |
| Alice's Adventures in Wonderland | Lewis Carroll | 1865 | Alice-s-Adventures-in-Wonderland_11 |

To rebuild: put the `.txt` files (named `<repo>.txt`) in `assets-src/books/`
and run `npm run books:build`.

Not included, because they are still under copyright: *The Lord of the
Rings*, *The Hobbit* (Tolkien estate), *A Song of Ice and Fire*.

## Typefaces

EB Garamond and IM Fell English (SIL Open Font License), via `@fontsource`.

## Sounds

All CC0 (public domain; no attribution required). The downloads sit in
`assets-src/audio/` (not committed); `npm run audio:build` (needs ffmpeg)
turns them into `public/audio/*.ogg` and `*.m4a`.

| Sound | Source |
| --- | --- |
| Footsteps (grass, stone, wood, rug) | Kenney, [Impact Sounds](https://kenney.nl/assets/impact-sounds) |
| Footsteps (dirt), books, cloth, doors | Kenney, [RPG Audio](https://kenney.nl/assets/rpg-audio) |
| Daytime forest bed | TinyWorlds, [Forest Ambience](https://opengameart.org/content/forest-ambience) |
| Birdsong | isaiah658, [Ambient Bird Sounds](https://opengameart.org/content/ambient-bird-sounds) |
| Night crickets | Wolfgang_, [Crickets Ambient Noise](https://opengameart.org/content/crickets-ambient-noise-loopable) |
| Library fire | [Fireplace sound loop](https://opengameart.org/content/fireplace-sound-loop); pops from AntumDeluge, [Fire Crackling](https://opengameart.org/content/fire-crackling) |
| Library hall tone | JaggedStone, [Loopable Dungeon Ambience](https://opengameart.org/content/loopable-dungeon-ambience) |

The dragon's chimes are synthesised in the browser (no file).

## Characters

The tavern gnome: "Low poly Gnome" by Trekkerac (CC0),
https://happykeys.itch.io/low-poly-gnome. Source files in
`assets-src/fantasy/gnome.*`; the game uses `public/assets/worlds/fantasy/gnome.glb`
and its palette (`gnome-palette.png`), recoloured per gnome.
