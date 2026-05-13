
import React from 'react';
import { ProcessingStatus } from '../types';

interface LoadingSectionProps {
    status?: ProcessingStatus
}

const LoadingSection: React.FC<LoadingSectionProps> = ({ status }) => {
    return (
        <div className="text-center my-8">
            <div className="loader inline-block"></div>
            {status && status.total > 0 ? (
                 <>
                    <p className="mt-4 text-lg" style={{color: 'var(--color-primary)'}}>
                        Procesando en lote... ({status.currentIndex + 1} de {status.total})
                    </p>
                    <p style={{color: 'var(--color-text-secondary)'}}>
                        Analizando: <span className="font-semibold">{status.currentFile}</span>
                        {status.knowledgeBaseSize && status.knowledgeBaseSize > 0 
                            ? ` (usando ${status.knowledgeBaseSize.toLocaleString()} registros de conocimiento)` 
                            : ''
                        }
                        {status.nomencladorCount && status.nomencladorCount > 0
                            ? ` | Nomenclador: ${status.nomencladorCount.toLocaleString()} registros`
                            : ''
                        }
                    </p>
                 </>
            ) : (
                <>
                    <p className="mt-4 text-lg" style={{color: 'var(--color-primary)'}}>Analizando factura con IA... Esto puede tardar unos segundos.</p>
                    <p style={{color: 'var(--color-text-secondary)'}}>Extrayendo datos generales y lineas de items.</p>
                </>
            )}
        </div>
    );
};

export default LoadingSection;