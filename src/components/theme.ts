import type { Settings } from '../core/schema';
export interface Theme {
  paper: string;
  line: string;
  soft: string;
  pattern: 'none' | 'ruled' | 'dots';
  floor: string;
}
export const THEMES: Record<Settings['style'], Theme> = {
  classic: { paper: '#FFFEFA', line: '#C3C8D2', soft: '#EEF1F6', pattern: 'none', floor: '#F4F2EC' },
  notebook: { paper: '#FFFDF3', line: '#BAC4D4', soft: '#EDF2F8', pattern: 'ruled', floor: '#F6F3E6' },
  pastel: { paper: '#FFF7F1', line: '#CDBFCB', soft: '#F8E7EC', pattern: 'none', floor: '#FBEBDD' },
  bold: { paper: '#FFF3C9', line: '#CDB977', soft: '#FFE796', pattern: 'dots', floor: '#FFE08A' },
};
/** Baloo and Kalam draw the Nepali letters, which the first font of each pair does not have. */
export const DISPLAY = 'Londrina, Baloo, "Arial Black", sans-serif';
export const HAND = 'Patrick, Kalam, "Comic Sans MS", cursive';
