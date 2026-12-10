import type { Genre, Song } from '@/engine/audio/troupeMusic';
import type { GnomeLook, Role } from './gnome';

/** A band of gnomes, one per genre, each with its own corner of the tavern. */
export interface Troupe {
  genre: Genre;
  name: string;
  /** What they play, for the songbook. */
  style: string;
  blurb: string;
  /** Banner and stage-light colour. */
  colour: string;
  members: { role: Role; look: GnomeLook }[];
  songs: Song[];
}

export const TROUPES: Troupe[] = [
  {
    genre: 'ballad',
    name: 'The Mossbank Minstrels',
    style: 'Folk ballads',
    blurb: 'Old songs of hills, harvests and long roads home, sung to a lute.',
    colour: '#c8862f',
    members: [
      { role: 'lute', look: { hat: '#b8452e', shirt: '#4f7a3a' } },
      { role: 'pipe', look: { hat: '#d9a12b', shirt: '#7a4a2a', beard: '#cfc8bc' } },
      { role: 'handdrum', look: { hat: '#5a7a3a', shirt: '#b0703a' } },
    ],
    songs: [
      { title: 'The Lantern-Keeper’s Lament', seed: 101 },
      { title: 'Over the Barley Hill', seed: 102 },
      { title: 'Song of the Old Oak', seed: 103 },
      { title: 'The Wandering Tinker', seed: 104 },
      { title: 'Moonlight on the Millpond', seed: 105 },
    ],
  },
  {
    genre: 'jig',
    name: 'The Thistledown Fiddlers',
    style: 'Jigs and reels',
    blurb: 'Quick feet, quicker bows. Nobody sits still for long.',
    colour: '#c63b32',
    members: [
      { role: 'fiddle', look: { hat: '#c63b32', shirt: '#3a6fb0' } },
      { role: 'fiddle', look: { hat: '#e06a2a', shirt: '#2f5a3a' } },
      { role: 'handdrum', look: { hat: '#8a2f2a', shirt: '#d9b25a', beard: '#e8e2d6' } },
    ],
    songs: [
      { title: 'The Hopping Toad', seed: 201 },
      { title: 'Mushroom Cap Reel', seed: 202 },
      { title: 'The Tipsy Tankard', seed: 203 },
      { title: 'The Chimney Sweep’s Kick', seed: 204 },
      { title: 'Barrel Roll', seed: 205 },
    ],
  },
  {
    genre: 'choir',
    name: 'The Candlewick Choir',
    style: 'Hymns and carols',
    blurb: 'Three small voices that somehow fill the whole room.',
    colour: '#6f7fd0',
    members: [
      { role: 'sing', look: { hat: '#3a4fa8', shirt: '#e8e2d6', beard: '#e8e2d6' } },
      { role: 'sing', look: { hat: '#5a3a8a', shirt: '#e8e2d6' } },
      { role: 'sing', look: { hat: '#2f6f8a', shirt: '#e8e2d6', beard: '#9a5a2a' } },
    ],
    songs: [
      { title: 'Evensong of the Hollow Hill', seed: 301 },
      { title: 'Hymn to the First Snow', seed: 302 },
      { title: 'The Lamplighters’ Carol', seed: 303 },
      { title: 'Deep Roots', seed: 304 },
      { title: 'Starlit Vespers', seed: 305 },
    ],
  },
  {
    genre: 'lullaby',
    name: 'Old Mother Bramble',
    style: 'Lullabies',
    blurb: 'A harp and two hummers. Mind you don’t nod off by the fire.',
    colour: '#8a5ac0',
    members: [
      { role: 'harp', look: { hat: '#8a4fa8', shirt: '#d8a8c8', beard: '#efeae2' } },
      { role: 'sing', look: { hat: '#c89ad8', shirt: '#6a5a9a' } },
      { role: 'sing', look: { hat: '#6a8ac8', shirt: '#9a7ab8' } },
    ],
    songs: [
      { title: 'Hush, Little Acorn', seed: 401 },
      { title: 'The Dreaming Willow', seed: 402 },
      { title: 'Feather and Fern', seed: 403 },
      { title: 'Slow Moon Rising', seed: 404 },
      { title: 'Sleepy Hearth', seed: 405 },
    ],
  },
  {
    genre: 'march',
    name: 'The Brassbuckle Pipes & Drums',
    style: 'Marches and festival tunes',
    blurb: 'The loudest band in Lanternhollow, and proud of it.',
    colour: '#3d8a4a',
    members: [
      { role: 'bagpipe', look: { hat: '#3d8a4a', shirt: '#a83a2a' } },
      { role: 'drum', look: { hat: '#2f6a3a', shirt: '#c8a03a' } },
      { role: 'drum', look: { hat: '#4a9a5a', shirt: '#a83a2a', beard: '#c8c0b0' } },
    ],
    songs: [
      { title: 'March of the Mushroom Guard', seed: 501 },
      { title: 'The Harvest Parade', seed: 502 },
      { title: 'Copper Kettle Quickstep', seed: 503 },
      { title: 'The Gate at Dawn', seed: 504 },
      { title: 'Banners over Lanternhollow', seed: 505 },
    ],
  },
];
