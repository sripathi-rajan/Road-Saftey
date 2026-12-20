import type { Config } from 'tailwindcss';
import preset from '../../packages/shared/tailwind-preset';

const config: Config = {
  presets: [preset as unknown as Config],
  content: ['./app/**/*.{ts,tsx}', '../../packages/shared/src/**/*.{ts,tsx}'],
};
export default config;
