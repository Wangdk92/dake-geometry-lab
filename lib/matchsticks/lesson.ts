import { makeSquareGrid, type MatchStick } from './geometry';

const occupiedRows = ['00100', '01110', '11111', '01110', '00100'];

export const previousMatchstickRemovalIds = [
  'h-2-2',
  'h-1-2',
  'h-2-3',
] as const;

export function makePreviousMatchstickPuzzle(): MatchStick[] {
  const occupied = (x: number, y: number) => occupiedRows[y]?.[x] === '1';
  return makeSquareGrid(occupiedRows[0].length, occupiedRows.length).filter(
    ({ start, end }) => {
      const { x, y } = start;
      return (
        occupied(x, y) ||
        (y === end.y ? occupied(x, y - 1) : occupied(x - 1, y))
      );
    },
  );
}
