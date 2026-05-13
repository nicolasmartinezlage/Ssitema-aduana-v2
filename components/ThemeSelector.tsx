
import React, { useState, useRef, useEffect } from 'react';
import { PaintBrushIcon, ChevronDownIcon } from './Icons';
import { THEMES, ThemeKey } from '../constants/themes';

interface ThemeSelectorProps {
    currentTheme: ThemeKey;
    onThemeChange: (theme: ThemeKey) => void;
}

const ThemeSelector: React.FC<ThemeSelectorProps> = ({ currentTheme, onThemeChange }) => {
    const [isOpen, setIsOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const selectedThemeName = THEMES[currentTheme].name;

    return (
        <div className="relative" ref={dropdownRef}>
            <button
                onClick={() => setIsOpen(!isOpen)}
                className="flex items-center gap-2 p-2 rounded-lg text-sm font-semibold transition-colors border border-transparent hover:border-current"
                style={{ color: 'var(--color-text-secondary)' }}
                title="Cambiar Tema de Color"
            >
                <PaintBrushIcon className="w-5 h-5" />
                <span className="hidden md:inline">{selectedThemeName}</span>
                <ChevronDownIcon className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>

            {isOpen && (
                <div 
                    className="absolute right-0 mt-2 w-48 rounded-lg shadow-xl z-50 border overflow-hidden"
                    style={{ backgroundColor: 'var(--color-field)', borderColor: 'var(--color-primary)' }}
                >
                    <ul className="py-1">
                        {(Object.keys(THEMES) as ThemeKey[]).map((key) => {
                            const theme = THEMES[key];
                            const isSelected = key === currentTheme;
                            
                            return (
                                <li key={key}>
                                    <button
                                        onClick={() => {
                                            onThemeChange(key);
                                            setIsOpen(false);
                                        }}
                                        className="w-full text-left px-4 py-2 text-sm flex items-center gap-3 transition-colors hover:bg-opacity-20 hover:bg-gray-500"
                                        style={{ 
                                            color: isSelected ? 'var(--color-primary)' : 'var(--color-text-primary)',
                                            fontWeight: isSelected ? 'bold' : 'normal'
                                        }}
                                    >
                                        <span 
                                            className="w-4 h-4 rounded-full border border-gray-600 shadow-sm"
                                            style={{ backgroundColor: theme.colors['--color-primary'] }}
                                        />
                                        {theme.name}
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            )}
        </div>
    );
};

export default ThemeSelector;
