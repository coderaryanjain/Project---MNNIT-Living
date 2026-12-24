// Where people hand things over. Names and colours are changed here and nowhere else.
const WHITE = '#FFFFFF';
const INK = '#0E1F1B';

export const SPOTS = [
  { key: 'tagore', tag: 'Tagore', name: 'R.N. Tagore Hostel', paint: '#0B6B4F', ink: WHITE },
  { key: 'raman', tag: 'Raman', name: 'C.V. Raman Hostel', paint: '#1F5FBF', ink: WHITE },
  { key: 'tandon', tag: 'Tandon', name: 'P.D. Tandon Hostel', paint: '#8F3A22', ink: WHITE },
  { key: 'malaviya', tag: 'Malaviya', name: 'M.M. Malaviya Hostel', paint: '#F2B705', ink: INK },
  { key: 'tilak', tag: 'Tilak', name: 'B.G. Tilak Hostel', paint: '#D32A1A', ink: WHITE },
  { key: 'patel', tag: 'Patel', name: 'S.V. Patel Hostel', paint: '#56666E', ink: WHITE },
  { key: 'svbh', tag: 'SVBH', name: 'Swami Vivekananda Boys Hostel', paint: '#F58220', ink: INK },
  { key: 'azad', tag: 'Azad', name: 'Chandrashekhar Azad Hostel', paint: '#5C6A1C', ink: WHITE },
  { key: 'kngh', tag: 'KNGH', name: 'Kamla Nehru Girls Hostel', paint: '#1D2F6F', ink: WHITE },
  { key: 'sngh', tag: 'SNGH', name: 'Sarojini Naidu Girls Hostel', paint: '#7CC4F0', ink: INK },
  {
    key: 'ih',
    tag: 'IH Block',
    name: 'IH-A, IH-B and Bachelor Flats',
    paint: '#5B2A86',
    ink: WHITE,
  },
  { key: 'pggh', tag: 'PGGH', name: 'P.G. Girls Hostel', paint: '#B4DB8F', ink: INK },
  { key: 'djgh', tag: 'DJGH', name: 'Diamond Jubilee Girls Hostel', paint: '#EADDB8', ink: INK },
  { key: 'gate', tag: 'Main Gate', name: 'Main gate', paint: INK, ink: WHITE },
  { key: 'library', tag: 'Library', name: 'Library', paint: INK, ink: WHITE },
  { key: 'canteen', tag: 'Canteen', name: 'Canteen', paint: INK, ink: WHITE },
].map((spot) => ({ ...spot, hostel: !['gate', 'library', 'canteen'].includes(spot.key) }));

const byKey = new Map(SPOTS.map((spot) => [spot.key, spot]));

export const findSpot = (key) => byKey.get(key);
export const spotName = (key) => byKey.get(key)?.tag ?? '';
