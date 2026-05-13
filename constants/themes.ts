
export type ThemeKey = 'gold' | 'corporate' | 'forest' | 'purple';

export interface ThemeColors {
    name: string;
    colors: {
        '--color-primary': string;
        '--color-secondary': string;
        '--color-background': string;
        '--color-text-primary': string;
        '--color-text-secondary': string;
        '--color-button-text': string;
        '--color-field': string;
        '--color-success': string;
        '--color-error': string;
    }
}

export const THEMES: Record<ThemeKey, ThemeColors> = {
    gold: {
        name: "Gold Standard",
        colors: {
            '--color-primary': '#FFD700',
            '--color-secondary': '#000000',
            '--color-background': '#000000',
            '--color-text-primary': '#FFD700',
            '--color-text-secondary': '#FFF8DC',
            '--color-button-text': '#000000',
            '--color-field': '#1A1A1A',
            '--color-success': '#00AA00',
            '--color-error': '#CC0000',
        }
    },
    corporate: {
        name: "Corporate Light",
        colors: {
            '--color-primary': '#2563EB', // Royal Blue
            '--color-secondary': '#FFFFFF',
            '--color-background': '#F3F4F6', // Light Gray
            '--color-text-primary': '#1F2937', // Dark Gray
            '--color-text-secondary': '#4B5563', // Gray
            '--color-button-text': '#FFFFFF',
            '--color-field': '#FFFFFF',
            '--color-success': '#059669', // Emerald
            '--color-error': '#DC2626', // Red
        }
    },
    forest: {
        name: "Forest Dark",
        colors: {
            '--color-primary': '#4ADE80', // Bright Green
            '--color-secondary': '#064E3B', // Dark Green
            '--color-background': '#022C22', // Very Dark Green
            '--color-text-primary': '#ECFDF5', // Light Mint
            '--color-text-secondary': '#A7F3D0', // Mint
            '--color-button-text': '#064E3B',
            '--color-field': '#064E3B',
            '--color-success': '#22C55E',
            '--color-error': '#EF4444',
        }
    },
    purple: {
        name: "Cyber Purple",
        colors: {
            '--color-primary': '#D8B4FE', // Lavender
            '--color-secondary': '#2E1065', // Dark Purple
            '--color-background': '#0F0720', // Deep Black/Purple
            '--color-text-primary': '#E9D5FF', // Light Purple
            '--color-text-secondary': '#A855F7', // Vivid Purple
            '--color-button-text': '#0F0720',
            '--color-field': '#1E1B4B', // Indigo
            '--color-success': '#34D399',
            '--color-error': '#F87171',
        }
    }
};
