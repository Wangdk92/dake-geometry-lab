export type SomaCell = [number, number, number];

export const SOMA_PIECE_IDS = ['V', 'L', 'T', 'Z', 'A', 'B', 'P'] as const;
export type SomaPieceId = (typeof SOMA_PIECE_IDS)[number];

export interface SomaPieceState {
  id: SomaPieceId;
  cells: SomaCell[];
  color: string;
}

export interface SomaState {
  pieces: SomaPieceState[];
  solutionIndex: number | null;
}

export const SOMA_PIECE_DEFINITIONS: Record<SomaPieceId, {
  label: string;
  hint: string;
  color: string;
  cells: SomaCell[];
}> = {
  V: { label: 'V 三方块', hint: '唯一的 3 格块', color: '#2563eb', cells: [[0, 0, 0], [0, 0, 1], [0, 1, 0]] },
  L: { label: 'L 长钩', hint: '三格直线带一角', color: '#ef4444', cells: [[0, 0, 0], [0, 0, 1], [0, 0, 2], [0, 1, 0]] },
  T: { label: 'T 横叉', hint: '中间伸出一格', color: '#f59e0b', cells: [[0, 0, 0], [0, 0, 1], [0, 0, 2], [0, 1, 1]] },
  Z: { label: 'Z 折线', hint: '平面错开两格', color: '#10b981', cells: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 2]] },
  A: { label: 'A 左扭', hint: '左向立体转折', color: '#8b5cf6', cells: [[0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 1]] },
  B: { label: 'B 右扭', hint: '右向立体转折', color: '#ec4899', cells: [[0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 1, 0]] },
  P: { label: 'P 立角', hint: '从一点伸出三臂', color: '#06b6d4', cells: [[0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0]] },
};

export const SOMA_SOLUTIONS = [
  'AABABBLLLPVVABVLZZPPTPTTZZT',
  'AABABBLLTPVVABVLTTPPZPZZLZT',
  'AABABBLLZPVVABVLZZPPTPTTLZT',
  'AABABBTLLPVVABVTTLPPZPZZTZL',
  'AABABBTTTLLLABVPTVZZLPZZPPV',
  'AABABBTTTVVLABLPTLVZLPZZPPZ',
  'AABABBVVTLLLABTPVTZZLPZZPPT',
  'AABATBTTTLBBAPPVVPLLLZZPVZZ',
  'AABATBTTTLBBAPPZZPLLLVVPVZZ',
  'AABATBTTTLBBAPPZZPLVVLVPLZZ',
  'AABATBTTTLBBAZZVVPLLLZZPVPP',
  'AABATBTTTLBBAZZZZPLLLVVPVPP',
  'AABATBTTTLBBAZZZZPLVVLVPLPP',
  'AABATBTTTPBBAVZLVZPPZPVZLLL',
  'AABATBTTTPBBAZZZZLPPLPVLVVL',
  'AABATBTTTPBBAZZZZLPPVPVVLLL',
  'AABAVBLLLPBBAVVLZZPPTPTTZZT',
  'AABAVBLLLPBBAVZLVZPPZPTZTTT',
  'AABAVBLLTPBBAVTLVTPPZPZZLZT',
  'AABAVBLLTPBBAVVLTTPPZPZZLZT',
  'AABAVBLLZPBBAVVLZZPPTPTTLZT',
  'AABAVBTLLPBBAVVTTLPPZPZZTZL',
  'AABAVBTVVLBBAPPTTPLLLZZPTZZ',
  'AABAVBTVVLBBAZZTTPLLLZZPTPP',
  'AABAZBLLTPBBAZTLZTPPVPVVLZT',
  'AABAZBLLVPBBAZVLZVPPTPTTLZT',
  'AABLABLLLABBPPTPZZVVTPVTZZT',
  'AABLABLLLABBPPVPZZTTTPTVZZV',
  'AABLABLLLABBPPZPTZVVZPVZTTT',
  'AABLABLLLABBTPPZZPTVVTVPTZZ',
  'AABLABLLLABBTZZZZPTVVTVPTPP',
  'AABLABLLLABBVPPZZPTTTVTPVZZ',
  'AABLABLLLABBVZZZZPTTTVTPVPP',
  'AABLABLLLABBZPPZTPZVVZVPTTT',
  'AABLABLLLABBZZTPZZVVTPVTPPT',
  'AABLABLLLABBZZVPZZTTTPTVPPV',
  'AABLAPZPPATBLBBZZPTTTLVVLZV',
  'AABLAPZPPAVBLBBZZPVVTLTTLZT',
  'AABPABPPLABBTZVPZLTZVTZVTLL',
  'AABPABPPTABBVVTPVTLLLLZZZZT',
  'AABPABPPTABBVVTPVTLLZLZZLZT',
  'AABPABPPTABBZZTPVTLLLLZZVVT',
  'AABPABPPVABBTZVPZVTZLTZLTLL',
  'AABPABPPVABBZZVPTVLLLLZZTTT',
  'AABPABPPZABBTVVPZZTLLTVLTZL',
  'AABPABPPZABBVVTPZZLLTLVTLZT',
  'AABPABPPZABBVVZPTZLLLLVZTTT',
  'AABPABPPZABBVVZPVZLLLLTZTTT',
  'AABPABPPZABBVVZPVZTTTLTZLLL',
  'AABPABTTTABBPPVPTVLLLLZZZZV',
  'AABPABTTTABBPPVPTVLLZLZZLZV',
  'AABPABTTTABBPPZPTZLLZLVZLVV',
  'AABPABTTTABBPPZPTZVVZLVZLLL',
  'AABPABVVTABBPPTPVTLLLLZZZZT',
  'AABPABVVTABBPPTPVTLLZLZZLZT',
  'AABPABVVZABBPPZPVZLLLLTZTTT',
  'AABPABVVZABBPPZPVZTTTLTZLLL',
  'AABVABVPTABBVPTPPTLLLLZZZZT',
  'AABVABVPTABBVPTPPTLLZLZZLZT',
  'AABVABVPZABBVPZPPZLLLLTZTTT',
  'AABVABVPZABBVPZPPZTTTLTZLLL',
  'AABVABVZTABBVPTZZTLLLLPPZPT',
  'AABVABVZTABBVPTZZTLLLPPLZPT',
  'AABVABVZTABBVZTPZTLLLPZLPPT',
  'AABVABVZZABBVPPZZPLLLLTPTTT',
  'AABVABVZZABBVPPZZPTTTLTPLLL',
  'AABVAPVPPATBVBBZZPTTTLLLLZZ',
  'AABZABTTTABBZPPZTPLLLLVPZVV',
  'AABZABTTTABBZPVZTVLLLLPPZPV',
  'AABZABTTTABBZPVZTVLLLPPLZPV',
  'AABZABTTTABBZVVZTPLLLLVPZPP',
  'AABZABTTTABBZZVPTVLLLPZLPPV',
  'AABZABVVTABBZPTZVTLLLLPPZPT',
  'AABZABVVTABBZPTZVTLLLPPLZPT',
  'AABZABVVTABBZZTPVTLLLPZLPPT',
  'AALABLTLLPBBABVTTVPPZPZZTZV',
  'AALABLTLLPBBABZTTZPPZPVZTVV',
  'AALABLTLLVVPABBTTBVPPZZPTZZ',
  'AALABLTTTVVLABBPTBVZLPZZPPZ',
  'AALABLVLLPBBABZVVZPPZPTZTTT',
  'AALATLTTTZZLAZZPBBVVLPVBPPB',
  'AALATZTTTVVLAZZPBBVLLPZBPPB',
  'AALAVLVVLZZLAZZPBBTTTPTBPPB',
  'AALAZVTZVPZLAZVTTBPPLPBLTBB',
  'AALAZZZZBLLLABTPBBVVTPVTPPT',
  'AALAZZZZBLLLABVPBBTTTPTVPPV',
  'AALAZZZZTLLLABBPTTVVBPVBPPT',
  'AALBBLTBLPALTAVTBVPPZPZZTZV',
  'AALBBLTBLPALTAZTBZPPZPVZTVV',
  'AALBBLTBZPALTAZTBZPPLPVZTVV',
  'AALBBLTTTPALBAVBTVPPLPZZZZV',
  'AALBBLVBLPALVAZVBZPPZPTZTTT',
  'AALBBLVBTPALVATVBTPPLPZZZZT',
  'AALBBLVBZPALVAZVBZPPLPTZTTT',
  'AALBBLVVLPALBAZBVZPPZPTZTTT',
  'AALBBLVVTPALBATBVTPPLPZZZZT',
  'AALBBLVVZPALBAZBVZPPLPTZTTT',
  'AALBBLZZLPALBATBZZPPTPVTVVT',
  'AALBBLZZLPALBAVBZZPPVPTVTTT',
  'AALBBVZZVPALBAVBZZPPLPTLTTT',
  'AALBBZTTTPALBAZBTZPPLPVLVVZ',
  'AALLLLTBBVAPVABTTBVPPZZPTZZ',
  'AALPABPPTABLVBBPTTVLLVZZZZT',
  'AALPABPPZABLTBBPZZTLLTVVTZV',
  'AALPALPPLABLBBTPZZVVTBVTZZT',
  'AALPALPPLABLBBVPZZTTTBTVZZV',
  'AALPALPPLABLBBZPTZVVZBVZTTT',
  'AALPALPPLABLTBBPVVTBZTZZTZV',
  'AALPALPPLABLVBBPZZVBTVTTZZT',
  'AALPALPPLABVBBVPTLZZVBZZTTT',
  'AALPALPPLABZBBZPVLTTTBTZVVZ',
  'AALPALPPLABZTZZPZLTBBTVBTVV',
  'AALPALPPLABZVZZPZLVBBVTBTTT',
  'AALPALPPLATLZZBPZZTTTVVBVBB',
  'AALPALPPLATLZZVPBVTTTBZZBBV',
  'AALPALPPLATZBBZPBLTTTVVZVBZ',
  'AALPALPPLATZBBZPVLTTTBVZBVZ',
  'AALPALPPLATZVVZPBLTTTBVZBBZ',
  'AALPALPPLAVLTBZPBZTVZTVZTBB',
  'AALPALPPLAVLZZBPZZTVVTTBTBB',
  'AALPALPPLAVVTZBPZLTZVTZBTBB',
  'AALPALPPLAVZBBZPBLTVVTTZTBZ',
  'AALPALPPLAVZVVZPBLTTTBTZBBZ',
  'AALPALPPLAZZBBTPBLZZTVVTVBT',
  'AALPALPPLAZZBBTPVLZZTBVTBVT',
  'AALPALPPLAZZVBBPTLZZBVVBTTT',
  'AALPALPPLAZZVVTPBLZZTBVTBBT',
  'AALPALPPLAZZZZTPBLVVTBVTBBT',
  'AALPALPPLAZZZZVPBLTTTBTVBBV',
  'AALPALPPTABLBBTPVTZZLBZZVVT',
  'AALPALPPTABLVBBPTTVBLVZZZZT',
  'AALPALPPTAVLVVTPBTZZLBZZBBT',
  'AALPALPPTAVLZZTPBTVVLBZZBBT',
  'AALPALPPVABLBBVPTVZZLBZZTTT',
  'AALPALPPZABLBBZPTZVVLBVZTTT',
  'AALPALPPZABLTBBPZZTBLTVVTZV',
  'AALPALPPZAVLTBZPBZTVLTVZTBB',
  'AALPALZZLATLPPBPZZTTTVVBVBB',
  'AALPALZZLAVLPPBPZZTVVTTBTBB',
  'AALVABVZZABLVBBZZPTLLTTPTPP',
  'AALVALVBLAZZVBBPBLZZTPTTPPT',
  'AALVALVLLATZVBZPBBTTTPBZPPZ',
  'AALVALVLLATZVPZBPPTTTBBZBPZ',
  'AALVALVLLATZVZZBZPTTTBBPBPP',
  'AALVALVLLAZZVBTPBBZZTPBTPPT',
  'AALVALVLLAZZVPTBPPZZTBBTBPT',
  'AALVALVZZABLVBBZZPTBLTTPTPP',
  'AALVAPVPPABLVBBZZPTBLTTLTZZ',
  'AALVVLVBLPALBAZBBZPPZPTZTTT',
  'AALVVLVBTPALBATBBTPPLPZZZZT',
  'AALVVLVBZPALBAZBBZPPLPTZTTT',
  'AALZABTTTABLZBBZTPVLLVVPZPP',
  'AALZALTTTABLZBBZTPVBLVVPZPP',
  'AALZBBZBTZALZABPTTVVLPVLPPT',
  'AALZBLZBLZALZATPBBVVTPVTPPT',
  'AALZBLZBLZALZAVPBBTTTPTVPPV',
  'AALZTBTTTPALZABZBBPPLPVLZVV',
  'AALZTBTTTZALZABPBBZLLPVVPPV',
  'AALZTLTTTPALZABZBBPPLPVVZBV',
  'AALZTLTTTPALZABZVBPPLPBBZVV',
  'AALZTLTTTPALZAVZBVPPLPBBZBV',
  'AALZTLTTTZALZABPVVZBLPBBPPV',
  'AALZVLVVLPALZABZBBPPTPTTZBT',
  'AALZVLVVTPALZATZBTPPLPBBZBT',
  'AALZVLVVTZALZABPTTZBLPBBPPT',
  'AALZVVTTTPALZAVZTBPPLPBLZBB',
  'AALZVVTTTZALZAVBTPZLLBBPBPP',
  'AALZZBTZZPALTABTBBPPLPVLTVV',
  'AALZZBVZZPALVABVBBPPLPTLTTT',
  'AALZZLTZZPALTABTBBPPLPVVTBV',
  'AALZZLTZZPALTABTVBPPLPBBTVV',
  'AALZZLTZZPALTAVTBVPPLPBBTBV',
  'AALZZLVZZPALVABVTBPPLPBBTTT',
  'AATABTZZTLBBABTPZZLLLPVVPPV',
  'AATABTZZTPBBABTLZZPPVPVVLLL',
  'AATATTVVTLLLABBPVBZZLPZZPPB',
  'AATATTVVTZZBABBLVPLZZLBPLPP',
  'AATATTZZTBBLABVPZZLLLPBVPPV',
  'AATATTZZTPBBABVLZZPPBPVVLLL',
  'AATATTZZTPBVABVLZZPPVPBBLLL',
  'AATATTZZTVVBABBPZZVLLPBLPPL',
  'AATAVBVVBPTTABBLLLPPTPZZZZL',
  'AATAVTVVTLLLABTBBPLZZZZPBPP',
  'AATAVTVVTPBBABTLLLPPBPZZZZL',
  'AATAVVZZVPBTABTLZZPPTPBBLLL',
  'AATAZZZZLPBTABTVVLPPTPBBVLL',
  'AATAZZZZLPTTABBVVLPPTPBLVBL',
  'AATAZZZZLPTTABVBBLPPTPVVBLL',
  'AATAZZZZLPTTABVLLLPPTPBVBBV',
  'AATAZZZZVPBTABTLVVPPTPBBLLL',
  'AATBALLLLATTBBVPBVZZTPZZPPV',
  'AATBBLLLLPATBATBVVPPTPZZZZV',
  'AATBBLLLLPATBATBZZPPTPVVZZV',
  'AATBBLVBLPATVATVBLPPTPZZZZL',
  'AATBBLVVLPATBATBVLPPTPZZZZL',
  'AATBBTZZTLAPBATBZZLPPLVPLVV',
  'AATBBTZZTPALBATBZZPPLPVLVVL',
  'AATLABLZBATTLBBZZPVVTLVPZPP',
  'AATLAPLPPABTBBTLVPZZTBZZLVV',
  'AATLAPZPPAVTLBTZZPVVTLBBLZB',
  'AATLATLZTABBLBTZZPVVBLVPZPP',
  'AATLBTLBTVAPVATLBBVPPZZPLZZ',
  'AATLLLZZLPATBATBZZPPTPVVBBV',
  'AATPALLLLATTPPVPBVZZTBZZBBV',
  'AATPALPPLABTBBTPVLZZTBZZVVL',
  'AATPALPPZATTBBLPZZVVTBVLBZL',
  'AATPATPPTABLBBTPZZVVLBVLZZL',
  'AATPATPPTAZZBBTPBLZZLVVLVBL',
  'AATPATPPTAZZBBTPVLZZLBVLBVL',
  'AATPATPPTAZZVBTPBBZZLVBLVLL',
  'AATPTTPPTBALBAVPZZLLLBBVZZV',
  'AATPTTPPTVALVABPBBVZLZZLZBL',
  'AATPTTPPTVALVALPBLVZLBZZBBZ',
  'AATPTTPPTZALZABPBBLLLZVVZBV',
  'AATPTTPPTZALZABPBBVVLZVLZBL',
  'AATPTTPPTZALZABPVBLLLZBBZVV',
  'AATPTTPPTZALZAVPBVLLLZBBZBV',
  'AATVALVBLATTVBBPBLZZTPZZPPL',
  'AATVATVPTAZZVPTBPPZZLBBLBLL',
  'AATVVLVBLPATBATBBLPPTPZZZZL',
  'AATVVTVZTBALBATZZPLLLBBPZPP',
  'AATZALLLLAVTZBTZBPVVTBBPZPP',
  'AATZBTLBTZAPZATLBBZPPLVPLVV',
  'AATZBTZBTZALZATPBBLLLPVVPPV',
  'AATZBTZBTZALZATPBBVVLPVLPPL',
  'AATZBTZBTZAPZATLBBLPPLVPLVV',
  'AATZBTZBTZAPZATLBBVPPVVPLLL',
  'AATZVLVVLPATZATZBLPPTPBBZBL',
  'AAVAZZZZTBBVABVPTTLLLPBLPPT',
  'AAVAZZZZTLBVABVPTTLLLPBBPPT',
  'AAVBAVLLLAZZBBVPBLZZTPTTPPT',
  'AAVBBLLLLPAVBAVBZZPPTPTTZZT',
  'AAVBBLTBLPAVTAVTBLPPZPZZTZL',
  'AAVPVVPPTZALZATPBTLLLZBBZBT',
  'AAVPVVPPZBALBAZPTZLLLBBZTTT',
  'AAVZZVTZZBALBAVTTPLLLBBPTPP',
  'AAZBBZTTTLAPBAZBTZLPPLVPLVV',
  'AAZBBZTTTPALBAZBTZPPLPVLVVL',
  'AAZVVPVPPLAZBAZBBPLLLBTZTTT',
  'AAZVZZVZTLAPVATBBTLPPLBPLBT',
] as const;

export const SOMA_SOLUTION_COUNT = SOMA_SOLUTIONS.length;

const INITIAL_ORIGINS: Record<SomaPieceId, SomaCell> = {
  V: [-6, 0, -2],
  L: [-3, 0, -4],
  T: [1, 0, -4],
  Z: [5, 0, -3],
  A: [-4, 0, 2],
  B: [0, 0, 3],
  P: [4, 0, 2],
};

const cellKey = (cell: SomaCell) => cell.join(',');

function addCells(a: SomaCell, b: SomaCell): SomaCell {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function cloneCells(cells: SomaCell[]): SomaCell[] {
  return cells.map((cell) => [...cell] as SomaCell);
}

function rotateAtOrigin(cell: SomaCell, axis: 'x' | 'y' | 'z'): SomaCell {
  if (axis === 'x') return [cell[0], -cell[2], cell[1]];
  if (axis === 'y') return [cell[2], cell[1], -cell[0]];
  return [-cell[1], cell[0], cell[2]];
}

function normalizeCells(cells: SomaCell[]): SomaCell[] {
  const min: SomaCell = [
    Math.min(...cells.map((cell) => cell[0])),
    Math.min(...cells.map((cell) => cell[1])),
    Math.min(...cells.map((cell) => cell[2])),
  ];
  return cells
    .map((cell) => [cell[0] - min[0], cell[1] - min[1], cell[2] - min[2]] as SomaCell)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
}

function shapeKey(cells: SomaCell[]) {
  return normalizeCells(cells).map(cellKey).join(';');
}

function rotationKeys(cells: SomaCell[]) {
  const first = normalizeCells(cells);
  const queue = [first];
  const seen = new Set([shapeKey(first)]);
  while (queue.length) {
    const current = queue.shift()!;
    for (const axis of ['x', 'y', 'z'] as const) {
      const next = normalizeCells(current.map((cell) => rotateAtOrigin(cell, axis)));
      const key = shapeKey(next);
      if (!seen.has(key)) {
        seen.add(key);
        queue.push(next);
      }
    }
  }
  return seen;
}

const VALID_ROTATIONS = Object.fromEntries(
  SOMA_PIECE_IDS.map((id) => [id, rotationKeys(SOMA_PIECE_DEFINITIONS[id].cells)]),
) as Record<SomaPieceId, Set<string>>;

export function isSomaPieceShape(id: SomaPieceId, cells: SomaCell[]) {
  return VALID_ROTATIONS[id].has(shapeKey(cells));
}

export function createInitialSomaState(): SomaState {
  return {
    pieces: SOMA_PIECE_IDS.map((id) => ({
      id,
      color: SOMA_PIECE_DEFINITIONS[id].color,
      cells: SOMA_PIECE_DEFINITIONS[id].cells.map((cell) => addCells(cell, INITIAL_ORIGINS[id])),
    })),
    solutionIndex: null,
  };
}

export function wrapSomaSolutionIndex(index: number) {
  if (!Number.isFinite(index)) return 0;
  return ((Math.round(index) % SOMA_SOLUTION_COUNT) + SOMA_SOLUTION_COUNT) % SOMA_SOLUTION_COUNT;
}

export function createSomaSolutionState(index: number): SomaState {
  const solutionIndex = wrapSomaSolutionIndex(index);
  const encoded = SOMA_SOLUTIONS[solutionIndex];
  const grouped = Object.fromEntries(SOMA_PIECE_IDS.map((id) => [id, [] as SomaCell[]])) as Record<SomaPieceId, SomaCell[]>;
  for (let cellIndex = 0; cellIndex < encoded.length; cellIndex += 1) {
    const id = encoded[cellIndex] as SomaPieceId;
    const x = cellIndex % 3;
    const y = Math.floor(cellIndex / 3) % 3;
    const z = Math.floor(cellIndex / 9);
    grouped[id].push([x - 1, y, z - 1]);
  }
  return {
    pieces: SOMA_PIECE_IDS.map((id) => ({
      id,
      color: SOMA_PIECE_DEFINITIONS[id].color,
      cells: grouped[id],
    })),
    solutionIndex,
  };
}

export function translateSomaCells(cells: SomaCell[], delta: SomaCell): SomaCell[] {
  return cells.map((cell) => addCells(cell, delta));
}

export function rotateSomaCells(cells: SomaCell[], axis: 'x' | 'y' | 'z'): SomaCell[] {
  if (!cells.length) return [];
  const anchor = cells[0];
  return cells.map((cell) => {
    const relative: SomaCell = [cell[0] - anchor[0], cell[1] - anchor[1], cell[2] - anchor[2]];
    return addCells(rotateAtOrigin(relative, axis), anchor);
  });
}

export function somaPlacementIssue(pieces: SomaPieceState[], movingId: SomaPieceId, cells: SomaCell[]): string | null {
  if (cells.some((cell) => cell.some((value) => !Number.isInteger(value)))) return '拼块坐标必须为整数。';
  if (!isSomaPieceShape(movingId, cells)) return '拼块形状发生了变化。';
  if (new Set(cells.map(cellKey)).size !== cells.length) return '拼块内部发生重叠。';
  if (cells.some(([x, y, z]) => x < -12 || x > 12 || z < -12 || z > 12 || y < 0 || y > 12)) {
    return cells.some(([, y]) => y < 0) ? '拼块不能放到地面以下。' : '拼块超出了工作区。';
  }
  const occupied = new Set(pieces.filter((piece) => piece.id !== movingId).flatMap((piece) => piece.cells.map(cellKey)));
  if (cells.some((cell) => occupied.has(cellKey(cell)))) return '这里已有其他拼块，请换个位置。';
  return null;
}

export interface SomaMetrics {
  pieceCount: number;
  cellCount: number;
  occupiedCount: number;
  overlapCount: number;
  cellsInTarget: number;
  complete: boolean;
  bounds: { min: SomaCell; max: SomaCell; size: SomaCell } | null;
}

export function somaMetrics(pieces: SomaPieceState[]): SomaMetrics {
  const cells = pieces.flatMap((piece) => piece.cells);
  if (!cells.length) return { pieceCount: pieces.length, cellCount: 0, occupiedCount: 0, overlapCount: 0, cellsInTarget: 0, complete: false, bounds: null };
  const counts = new Map<string, number>();
  cells.forEach((cell) => counts.set(cellKey(cell), (counts.get(cellKey(cell)) ?? 0) + 1));
  const min: SomaCell = [0, 1, 2].map((axis) => Math.min(...cells.map((cell) => cell[axis]))) as SomaCell;
  const max: SomaCell = [0, 1, 2].map((axis) => Math.max(...cells.map((cell) => cell[axis]))) as SomaCell;
  const size: SomaCell = [0, 1, 2].map((axis) => max[axis] - min[axis] + 1) as SomaCell;
  const occupiedCount = counts.size;
  const overlapCount = [...counts.values()].filter((count) => count > 1).reduce((sum, count) => sum + count - 1, 0);
  const cellsInTarget = cells.filter(([x, y, z]) => x >= -1 && x <= 1 && y >= 0 && y <= 2 && z >= -1 && z <= 1).length;
  const complete = cells.length === 27 && occupiedCount === 27 && overlapCount === 0 && size.every((value) => value === 3);
  return { pieceCount: pieces.length, cellCount: cells.length, occupiedCount, overlapCount, cellsInTarget, complete, bounds: { min, max, size } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parseCell(value: unknown): SomaCell {
  if (!Array.isArray(value) || value.length !== 3 || value.some((item, axis) => typeof item !== 'number' || !Number.isInteger(item) || item < (axis === 1 ? 0 : -12) || item > 12)) {
    throw new Error('立体七巧板坐标无效。');
  }
  return [value[0] as number, value[1] as number, value[2] as number];
}

export function validateSomaState(input: unknown): SomaState {
  if (input === undefined) return createInitialSomaState();
  if (!isRecord(input) || !Array.isArray(input.pieces) || input.pieces.length !== SOMA_PIECE_IDS.length) throw new Error('立体七巧板数据无效。');
  const ids = new Set<SomaPieceId>();
  const occupied = new Set<string>();
  const pieces = input.pieces.map((value): SomaPieceState => {
    if (!isRecord(value) || !SOMA_PIECE_IDS.includes(value.id as SomaPieceId) || ids.has(value.id as SomaPieceId)) throw new Error('立体七巧板拼块编号无效。');
    const id = value.id as SomaPieceId;
    ids.add(id);
    if (!Array.isArray(value.cells)) throw new Error('立体七巧板拼块坐标无效。');
    const cells = value.cells.map(parseCell);
    if (cells.length !== SOMA_PIECE_DEFINITIONS[id].cells.length || !isSomaPieceShape(id, cells)) throw new Error('立体七巧板拼块形状无效。');
    for (const cell of cells) {
      const key = cellKey(cell);
      if (occupied.has(key)) throw new Error('立体七巧板拼块发生重叠。');
      occupied.add(key);
    }
    if (typeof value.color !== 'string' || !/^#[\da-f]{6}$/i.test(value.color)) throw new Error('立体七巧板颜色无效。');
    return { id, cells: cloneCells(cells), color: value.color };
  });
  const solutionIndex = input.solutionIndex === null || input.solutionIndex === undefined
    ? null
    : typeof input.solutionIndex === 'number' && Number.isInteger(input.solutionIndex) && input.solutionIndex >= 0 && input.solutionIndex < SOMA_SOLUTION_COUNT
      ? input.solutionIndex
      : (() => { throw new Error('立体七巧板方案编号无效。'); })();
  return { pieces, solutionIndex };
}
