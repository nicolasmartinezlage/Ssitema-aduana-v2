import React from 'react';

interface ValidationSummaryModalProps {
    isOpen: boolean;
    onClose: () => void;
    errors: Record<string, string | undefined>;
}

const ValidationSummaryModal: React.FC<ValidationSummaryModalProps> = ({ isOpen, onClose, errors }) => {
    if (!isOpen) return null;

    const errorMessages = Object.values(errors).filter((msg): msg is string => !!msg);

    return (
        <div 
            className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4 backdrop-blur-sm"
            onClick={onClose}
            role="dialog"
            aria-modal="true"
            aria-labelledby="validation-summary-title"
        >
            <div 
                className="bg-gray-900 border-2 rounded-lg shadow-xl flex flex-col w-full max-w-2xl text-white max-h-[80vh]"
                style={{backgroundColor: 'var(--color-field)', borderColor: 'var(--color-error)'}}
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between p-4 border-b" style={{borderColor: 'var(--color-error)'}}>
                    <h2 id="validation-summary-title" className="text-xl font-bold" style={{color: 'var(--color-error)'}}>
                        Resumen de Errores de Validación ({errorMessages.length})
                    </h2>
                    <button 
                        onClick={onClose} 
                        className="text-3xl font-bold leading-none p-1 rounded-full w-8 h-8 flex items-center justify-center hover:bg-gray-700"
                        aria-label="Cerrar"
                    >
                        &times;
                    </button>
                </div>

                <div className="flex-grow p-4 sm:p-6 overflow-auto custom-scrollbar">
                    <p className="mb-4" style={{color: 'var(--color-text-secondary)'}}>
                        Se encontraron los siguientes problemas. Por favor, corrija los campos resaltados en rojo en el formulario.
                    </p>
                    <ul className="space-y-2 list-disc list-inside">
                        {errorMessages.map((error, index) => (
                            <li key={index} className="text-red-300">{error}</li>
                        ))}
                    </ul>
                </div>

                <div className="p-4 border-t flex justify-end" style={{borderColor: 'var(--color-error)'}}>
                    <button 
                        onClick={onClose}
                        className="font-bold py-2 px-6 rounded-md"
                        style={{backgroundColor: 'var(--color-primary)', color: 'var(--color-button-text)'}}
                    >
                        Cerrar
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ValidationSummaryModal;