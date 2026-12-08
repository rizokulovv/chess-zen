/** Saves text as a file via a temporary object URL (no server round-trip). */
export function downloadText(text: string, filename: string, type = 'application/x-chess-pgn'): void {
  const blob = new Blob([text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function pgnFilename(id: string, date: string | Date = new Date()): string {
  const d = new Date(date);
  const day = Number.isNaN(d.getTime()) ? 'game' : d.toISOString().slice(0, 10);
  return `chess-zen-${day}-${id.slice(0, 8)}.pgn`;
}
