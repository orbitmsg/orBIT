const GROUP_PEER_COLORS = [
  '#FF5C5C',
  '#FAA774',
  '#A695E7',
  '#7BC862',
  '#6EC9CB',
  '#65AADD',
  '#EE7AAE',
];

export function getGroupSenderColor(identifier?: string | null): string {
  const clean = String(identifier || '').trim();
  if (!clean) return 'var(--accent-text, var(--accent-color, #65AADD))';
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = ((hash << 5) - hash + clean.charCodeAt(i)) | 0;
  }
  return GROUP_PEER_COLORS[Math.abs(hash) % GROUP_PEER_COLORS.length];
}
