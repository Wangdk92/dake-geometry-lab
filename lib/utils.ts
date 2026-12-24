import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const mergeClasses = extendTailwindMerge({
  extend: { theme: { text: ['caption', 'small', 'body', 'lead', 'title-s', 'title-m', 'title-l', 'page', 'stat'] } },
});

export function readThemeColor(property: `--${string}`) {
  if (typeof document === 'undefined') return undefined;
  return getComputedStyle(document.documentElement).getPropertyValue(property).trim() || undefined;
}

export function cn(...inputs: ClassValue[]) {
  return mergeClasses(clsx(inputs));
}
