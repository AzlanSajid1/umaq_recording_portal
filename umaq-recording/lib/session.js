export function normalizeSession(data) {
  if (data?.version !== 2 || !Array.isArray(data.prompts) || !Array.isArray(data.completed) || !Array.isArray(data.sets)) {
    throw new Error('The website needs the v2 Google backend. Your saved speaker ID and recordings are retained. Ask the team to finish the upgrade.');
  }
  const allowed = new Set(data.prompts.map(p => p.id));
  return { ...data, completed: [...new Set(data.completed.filter(id => allowed.has(id)))] };
}
export function selectSet(data, preferred = '') {
  if (data.sets.some(s => s.id === preferred)) return preferred;
  return data.sets.find(s => s.total > s.completed)?.id || data.sets.find(s => s.total > 0)?.id || data.sets[0]?.id || '';
}
export function visibleProgress(prompts, completed) {
  const done = new Set(completed);
  const count = prompts.filter(p => done.has(p.id)).length;
  return { count, total: prompts.length, percent: prompts.length ? Math.round(count / prompts.length * 100) : 0 };
}
export function minutes(seconds = 0) { return `${Math.floor(seconds / 60)}m ${Math.floor(seconds % 60)}s`; }
