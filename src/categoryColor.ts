import type { CSSProperties } from 'react';

const tones = ['sage', 'blue', 'amber', 'violet', 'teal', 'rose', 'slate', 'orange'] as const;

export function categoryColorClass(category: string): string {
  let hash = 0;
  for (const character of category.trim().toLocaleLowerCase()) {
    hash = (hash * 31 + character.charCodeAt(0)) | 0;
  }
  return `category-${tones[Math.abs(hash) % tones.length]}`;
}

export function categoryColorStyle(category: string): CSSProperties {
  let hash = 0;
  for (const character of category.trim().toLocaleLowerCase()) {
    hash = (hash * 31 + character.charCodeAt(0)) | 0;
  }
  const hue = Math.abs(hash) % 360;
  return {
    backgroundColor: `hsl(${hue} 72% 94%)`,
    color: `hsl(${hue} 48% 32%)`,
    borderColor: `hsl(${hue} 52% 82%)`,
  };
}
