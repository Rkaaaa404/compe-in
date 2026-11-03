export function formatTeamSize(
  min: number | null | undefined,
  max: number | null | undefined
): string | null {
  const minVal = min ?? null;
  const maxVal = max ?? null;

  if (minVal === null && maxVal === null) return null;
  if (minVal === 1 && maxVal === 1) return 'Individu';
  if (minVal !== null && maxVal !== null) {
    return minVal === maxVal ? `${minVal} orang/tim` : `${minVal}–${maxVal} orang/tim`;
  }
  if (minVal !== null) return `Minimal ${minVal} orang/tim`;
  if (maxVal !== null) return `Maksimal ${maxVal} orang/tim`;
  return null;
}

export function formatPreLineText(text: string | null | undefined): string {
  if (!text) return '';
  return text.replace(/\\r/g, '').replace(/\r/g, '').replace(/\\n/g, '\n');
}
