// ============================================================================
// TOAST — Notifications non-bloquantes
// ============================================================================

export function showToast(icon: string, text: string, durationMs = 3300): void {
  const wrap = document.getElementById('toastWrap');
  if (!wrap) return;
  const div = document.createElement('div');
  div.className = 'toast';
  div.textContent = `${icon} ${text}`;
  wrap.appendChild(div);
  window.setTimeout(() => div.remove(), durationMs);
}
