export function getStudentPhotoUrl(key?: string | null): string | null {
  if (!key) return null;
  const trimmed = key.trim();
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('/api/')
  ) {
    return trimmed;
  }
  return null;
}
