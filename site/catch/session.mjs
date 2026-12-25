// Version 1: a handoff has 0–7 rooms; a finished replay has 8.
export function writeSession(seed, rooms, parts, pack) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295 || !Array.isArray(rooms) || rooms.length > 7) throw Error('Invalid session');
  const raw = [...rooms, parts].map(room => {
    if (!Array.isArray(room) || room.length > 24) throw Error('Invalid room');
    return room.map(pack);
  });
  const hash = '#' + btoa(JSON.stringify([1, seed, raw]));
  if (hash.length > 12000) throw Error('Link too long');
  return hash;
}

export function readSession(hash, {initial, universe, unpack, finish}) {
  if (!hash.startsWith('#') || hash.length > 12000) throw Error('Invalid link');
  const data = JSON.parse(atob(hash.slice(1)));
  if (!Array.isArray(data) || data.length !== 3) throw Error('Invalid session');
  const [version, seed, raw] = data;
  if (version !== 1 || !Number.isInteger(seed) || seed < 0 || seed > 4294967295 || !Array.isArray(raw) || raw.length > 8) throw Error('Invalid session');
  const rooms = raw.map(room => {
    if (!Array.isArray(room) || room.length > 24) throw Error('Invalid room');
    return room.map(unpack);
  });
  const world = universe(seed);
  let start = initial();
  for (const room of rooms.slice(0, 7)) start = finish(start, room, world);
  const complete = rooms.length === 8;
  const parts = complete ? rooms.pop() : [];
  // finish mutates its argument. Preserve the entrance for replay and editing.
  if (complete) finish({...start}, parts, world);
  return {seed, rooms, start, parts, complete};
}
