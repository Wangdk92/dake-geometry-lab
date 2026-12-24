type MatchstickView = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export function paddedMatchstickView(
  view: MatchstickView,
  padding: number,
): MatchstickView {
  const width = Math.max(view.width + 2 * padding, 6 * padding);
  const height = Math.max(view.height + 2 * padding, 4 * padding);
  return {
    x: view.x - (width - view.width) / 2,
    y: view.y - (height - view.height) / 2,
    width,
    height,
  };
}
