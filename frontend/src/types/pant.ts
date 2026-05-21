export type PantFasteningStyle =
  | 'centered'
  | 'no-button'
  | 'off-centered'
  | 'off-centered-buttonless';

export type PantPleatStyle =
  | 'none'
  | 'single-pleated'
  | 'double-pleated';

export interface PantConfig {
  fasteningStyle: PantFasteningStyle;
  pleatStyle: PantPleatStyle;
  fabricKey: string;
  fabricLabel: string;
}

export const DEFAULT_PANT_CONFIG: PantConfig = {
  fasteningStyle: 'centered',
  pleatStyle: 'none',
  fabricKey: '2191',
  fabricLabel: 'Karels',
};
