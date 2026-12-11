// When I last opened each group, on this device, so the list can put recent groups first.
const KEY = 'splitezy-recent';

function read(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
}

export function markVisited(gid: string) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [gid]: Date.now() })); } catch { /* storage full or blocked */ }
}

/** Most recently opened first; never-opened groups after, by name. */
export function byRecent<T extends { id: string; name: string }>(items: T[]): T[] {
  const r = read();
  return [...items].sort((a, b) => (r[b.id] ?? 0) - (r[a.id] ?? 0) || a.name.localeCompare(b.name));
}
