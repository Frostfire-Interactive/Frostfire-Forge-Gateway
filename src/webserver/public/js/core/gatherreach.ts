/** The nearest of the nodes that a player at this spot is in reach of, each by its own reach, or null. */
export function nearestInReach<T extends { x: number; y: number; reach: number }>(nodes: Iterable<T>, x: number, y: number): T | null {
  let best: T | null = null, bestDistance = Infinity;
  for (const node of nodes) {
    const distance = Math.hypot(node.x - x, node.y - y);
    if (distance > node.reach || distance >= bestDistance) continue;
    best = node;
    bestDistance = distance;
  }
  return best;
}

/** Of two things E could use from (x, y), the nearer, or either one when the other is null. A tie goes to the first. */
export function nearer<A extends { x: number; y: number }, B extends { x: number; y: number }>(a: A | null, b: B | null, x: number, y: number): A | B | null {
  if (!a || !b) return a ?? b;
  return Math.hypot(b.x - x, b.y - y) < Math.hypot(a.x - x, a.y - y) ? b : a;
}
