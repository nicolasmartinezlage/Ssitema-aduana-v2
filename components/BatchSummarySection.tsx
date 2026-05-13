import React from 'react';
import type { ProcessedInvoice, FailedFile } from '../types';

interface BatchSummarySectionProps {
    processedInvoices: ProcessedInvoice[];
    failedFiles: FailedFile[];
    onViewInvoice: (index: number) => void;
    onReset: () => void;
    onAddMore: () => void;
    onReanalyze: () => void;
}

const BatchSummarySection: React.FC<BatchSummarySectionProps> = ({
    processedInvoices,
    failedFiles,
    onViewInvoice,
    onReset,
    onAddMore,
    onReanalyze,
}) => {
    const hasSuccess = processedInvoices.length > 0;
    const hasFailures = failedFiles.length > 0;
    const reanalyzableCount = failedFiles.filter(f => f.fileBase64).length;

    return (
        <div className="mt-8 max-w-5xl mx-auto">
            <h2 className="text-3xl font-bold text-center mb-6" style={{ color: 'var(--color-primary)' }}>
                Resumen del Procesamiento en Lote
            </h2>

            {hasSuccess && (
                <div className="p-6 rounded-lg shadow-md mb-8 border" style={{ backgroundColor: 'var(--color-field)', borderColor: 'var(--color-primary)' }}>
                    <h3 className="text-2xl font-bold mb-4" style={{ color: 'var(--color-success)' }}>
                        ✅ {processedInvoices.length} Lote(s) Procesado(s) Exitosamente
                    </h3>
                    <ul className="space-y-3">
                        {processedInvoices.map((invoice, index) => (
                            <li key={index} className="flex justify-between items-center p-3 rounded-md" style={{ backgroundColor: '#111' }}>
                                <span className="font-medium" style={{ color: 'var(--color-text-secondary)' }}>
                                    {invoice.files.map(f => f.fileName).join(', ')}
                                </span>
                                <button 
                                    onClick={() => onViewInvoice(index)}
                                    className="font-bold py-2 px-4 rounded-lg"
                                    style={{ backgroundColor: 'var(--color-primary)', color: 'var(--color-button-text)' }}
                                >
                                    Revisar y Editar
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {hasFailures && (
                <div className="p-6 rounded-lg shadow-md mb-8 border" style={{ backgroundColor: 'var(--color-field)', borderColor: 'var(--color-error)' }}>
                    <h3 className="text-2xl font-bold mb-4" style={{ color: 'var(--color-error)' }}>
                        ❌ {failedFiles.length} Archivo(s) con Errores
                    </h3>
                    <ul className="space-y-3">
                        {failedFiles.map((file, index) => (
                            <li key={index} className="p-3 rounded-md" style={{ backgroundColor: '#111' }}>
                                <p className="font-medium" style={{ color: 'var(--color-text-secondary)' }}>{file.fileName}</p>
                                <p className="text-sm mt-1" style={{ color: '#ffbaba' }}>Error: {file.error}</p>
                            </li>
                        ))}
                    </ul>
                     {reanalyzableCount > 0 && (
                        <div className="text-center mt-4">
                            <button
                                onClick={onReanalyze}
                                className="font-bold py-2 px-6 rounded-lg"
                                style={{ backgroundColor: 'var(--color-primary)', color: 'var(--color-button-text)' }}
                            >
                                Re-analizar {reanalyzableCount} Archivo(s) Fallido(s)
                            </button>
                        </div>
                    )}
                </div>
            )}
            
            {!hasSuccess && !hasFailures && (
                 <div className="p-6 text-center rounded-lg shadow-md mb-8 border" style={{ backgroundColor: 'var(--color-field)', borderColor: 'var(--color-primary)' }}>
                    <p style={{ color: 'var(--color-text-secondary)' }}>No se procesaron archivos.</p>
                 </div>
            )}

            <div className="mt-8 flex justify-center gap-4">
                <button
                    onClick={onAddMore}
                    className="font-bold py-3 px-8 rounded-lg shadow-md"
                    style={{ backgroundColor: 'var(--color-field)', color: 'var(--color-primary)', border: '1px solid var(--color-primary)' }}
                >
                    Agregar Mas Facturas
                </button>
                <button
                    onClick={onReset}
                    className="font-bold py-3 px-8 rounded-lg shadow-md"
                    style={{ backgroundColor: 'var(--color-field)', color: 'var(--color-primary)', border: '1px solid var(--color-primary)' }}
                >
                    Nueva Operacion
                </button>
            </div>
        </div>
    );
};

export default BatchSummarySection;
