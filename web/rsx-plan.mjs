// Already-decoded synthetic method/value pairs. Not a FIFO parser.
const BEGIN_END = 0x1808, DRAW_INDEX = 0x1824, TRIANGLES = 5;

export function indexedPlan(commands, indexCount) {
  const draws = [];
  let active = false;
  if (!Number.isSafeInteger(indexCount) || indexCount < 0) throw Error('invalid index count');
  for (const [method, word] of commands) {
    if (!Number.isInteger(word) || word < 0 || word > 0xffffffff) throw Error('invalid word');
    if (method === BEGIN_END) {
      if (!active && word === TRIANGLES) active = true;
      else if (active && word === 0) active = false;
      else throw Error('invalid primitive transition');
    } else if (method === DRAW_INDEX && active) {
      const first = word & 0xffffff;
      const count = (word >>> 24) + 1;
      if (count % 3 || first + count > indexCount) throw Error('invalid triangle range');
      draws.push({ first, count });
    } else throw Error('unsupported command or state');
  }
  if (active || !draws.length) throw Error('incomplete stream');
  return draws;
}

export function sceneCommands() {
  return [[BEGIN_END, TRIANGLES], [DRAW_INDEX, 0x02000000],
    [DRAW_INDEX, 0x05000003], [BEGIN_END, 0]];
}
