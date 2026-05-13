import React from 'react';

interface ErrorSectionProps {
    message: string;
    onRetry: () => void;
}

const ErrorSection: React.FC<ErrorSectionProps> = ({ message, onRetry }) => {
    return (
        <div className="text-center my-8 bg-red-950 border border-red-800 p-4 rounded-lg max-w-3xl mx-auto">
             <p className="font-bold text-red-300 text-xl">❌ Error en el Analisis</p>
             <p className="text-red-400 mt-2 mb-4" id="error-message">{message}</p>
             <button
                onClick={onRetry}
                className="font-bold py-2 px-4 rounded-md transition-colors"
                style={{backgroundColor: 'var(--color-primary)', color: 'var(--color-button-text)'}}
             >
                Intentar con otro Archivo
            </button>
        </div>
    );
};

export default ErrorSection;
