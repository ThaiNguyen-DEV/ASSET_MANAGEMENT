const tones = ['sage', 'blue', 'amber', 'violet', 'teal', 'rose', 'slate', 'orange'] as const;

export function categoryColorClass(category: string): string {
  let hash = 0;
  for (const character of category.trim().toLocaleLowerCase()) {
    hash = (hash * 31 + character.charCodeAt(0)) | 0;
  }
  return `category-${tones[Math.abs(hash) % tones.length]}`;
}
