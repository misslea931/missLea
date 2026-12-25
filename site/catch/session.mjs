// The link determines the laws of every room, including replay.
export function writeSession(seed, rooms, parts, pack, version=1) {
  if (![1,2].includes(version) || !Number.isInteger(seed) || seed < 0 || seed > 4294967295 || !Array.isArray(rooms) || rooms.length > 7) throw Error('Invalid session');
  const raw = [...rooms, parts].map(room => {
    if (!Array.isArray(room) || room.length > 24) throw Error('Invalid room');
    return room.map(pack);
  });
  const hash = '#' + btoa(JSON.stringify([version, seed, raw]));
  if (hash.length > 12000) throw Error('Link too long');
  return hash;
}

export function readSession(hash, {initial, universe, unpack, finish}) {
  if (!hash.startsWith('#') || hash.length > 12000) throw Error('Invalid link');
  const data = JSON.parse(atob(hash.slice(1)));
  if (!Array.isArray(data) || data.length !== 3) throw Error('Invalid session');
  const [version, seed, raw] = data;
  if (![1,2].includes(version) || !Number.isInteger(seed) || seed < 0 || seed > 4294967295 || !Array.isArray(raw) || raw.length > 8) throw Error('Invalid session');
  const rooms = raw.map(room => {
    if (!Array.isArray(room) || room.length > 24) throw Error('Invalid room');
    return room.map(unpack);
  });
  const world = universe(seed,version);
  let start = initial();
  for (const room of rooms.slice(0, 7)) start = finish(start, room, world);
  const complete = rooms.length === 8;
  const parts = complete ? rooms.pop() : [];
  if (complete) finish({...start}, parts, world);
  return {version, seed, rooms, start, parts, complete};
}
