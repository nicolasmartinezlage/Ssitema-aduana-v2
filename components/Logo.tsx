import React from 'react';

const Logo: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
    <svg 
        xmlns="http://www.w3.org/2000/svg" 
        viewBox="0 0 100 100" 
        width="80" 
        height="80"
        aria-label="Logo del Sistema de Gestion de Aduana"
        {...props}
    >
        <defs>
            <linearGradient id="shieldGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" style={{ stopColor: 'var(--color-primary)', stopOpacity: 0.8 }} />
                <stop offset="100%" style={{ stopColor: 'var(--color-primary)', stopOpacity: 1 }} />
            </linearGradient>
            <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="2" result="coloredBlur"/>
                <feMerge>
                    <feMergeNode in="coloredBlur"/>
                    <feMergeNode in="SourceGraphic"/>
                </feMerge>
            </filter>
        </defs>
        
        {/* Shield outline */}
        <path 
            d="M50 2 C 20 10, 10 40, 10 55 C 10 80, 50 98, 50 98 C 50 98, 90 80, 90 55 C 90 40, 80 10, 50 2 Z" 
            fill="var(--color-field)"
            stroke="url(#shieldGradient)" 
            strokeWidth="3"
        />

        {/* Globe */}
        <circle cx="50" cy="50" r="22" stroke="var(--color-primary)" strokeWidth="1.5" fill="none" opacity="0.6"/>
        <path d="M28 50 A 22 22 0 0 1 72 50" stroke="var(--color-primary)" strokeWidth="1.5" fill="none" opacity="0.6"/>
        <path d="M50 28 A 22 10 0 0 0 50 72" stroke="var(--color-primary)" strokeWidth="1" fill="none" opacity="0.5"/>
        <path d="M50 28 A 22 10 0 0 1 50 72" stroke="var(--color-primary)" strokeWidth="1" fill="none" opacity="0.5"/>
        <path d="M36 32 a 20 20 0 0 1 28 36" stroke="var(--color-primary)" strokeWidth="1" fill="none" opacity="0.4"/>
        <path d="M36 68 a 20 20 0 0 0 28 -36" stroke="var(--color-primary)" strokeWidth="1" fill="none" opacity="0.4"/>


        {/* Document Icon */}
        <g transform="translate(42, 38) scale(0.4)">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" fill="var(--color-background)" stroke="var(--color-text-secondary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            <polyline points="14 2 14 8 20 8" fill="none" stroke="var(--color-text-secondary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            <line x1="16" y1="13" x2="8" y2="13" stroke="var(--color-text-secondary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            <line x1="16" y1="17" x2="8" y2="17" stroke="var(--color-text-secondary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </g>
        
        {/* AI accents - glowing dots */}
        <circle cx="30" cy="35" r="2" fill="var(--color-primary)" filter="url(#glow)" />
        <circle cx="70" cy="35" r="2" fill="var(--color-primary)" filter="url(#glow)" />
        <circle cx="35" cy="65" r="2" fill="var(--color-primary)" filter="url(#glow)" />
        <circle cx="65" cy="65" r="2" fill="var(--color-primary)" filter="url(#glow)" />
        <circle cx="50" cy="25" r="1.5" fill="var(--color-primary)" filter="url(#glow)" />

    </svg>
);

export default Logo;
