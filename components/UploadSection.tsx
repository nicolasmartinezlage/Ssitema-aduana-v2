
import React, { useCallback, useState, useMemo } from 'react';
import { UploadIcon, HistoryIcon, ChevronDownIcon, TrashIcon, EditIcon, MagicWandIcon, CopyIcon, ExternalLinkIcon, WarningIcon } from './Icons';
import type { ManagedKnowledgeBase, ProcessingHistoryBatch, UploadSectionProps } from '../types';
import { downloadKnowledgeBaseTemplate, exportKnowledgeBaseToExcel, exportKnowledgeBaseToCsv, exportKnowledgeBaseToTxt, exportKnowledgeBaseToJson } from '../services/excelService';
import NomencladorManager from './NomencladorManager';

const DropZone: React.FC<React.PropsWithChildren<{
    onFiles: (files: FileList) => void;
    title: React.ReactNode;
    subtitle: string;
    acceptedFiles: string;
    idPrefix: string;
    disabled?: boolean;
}>> = ({ onFiles, title, subtitle, acceptedFiles, idPrefix, disabled, children }) => {
    const [isDragOver, setIsDragOver] = useState(false);
    const fileInputRef = React.useRef<HTMLInputElement>(null);
    const handleFile = useCallback((files: FileList | null) => {
        if (!disabled && files && files.length > 0) {
            onFiles(files);
            if (fileInputRef.current) {
                fileInputRef.current.value = '';
            }
        }
    }, [onFiles, disabled]);
    const preventDefaults = (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); };
    const handleDragEnter = (e: React.DragEvent) => { if (!disabled) { preventDefaults(e); setIsDragOver(true); }};
    const handleDragLeave = (e: React.DragEvent) => { if (!disabled) { preventDefaults(e); setIsDragOver(false); }};
    const handleDrop = (e: React.DragEvent) => { if (!disabled) { preventDefaults(e); setIsDragOver(false); handleFile(e.dataTransfer.files); }};
    const handleClick = () => { if (!disabled) fileInputRef.current?.click(); };

    return (
        <div
            className={`w-full rounded-lg p-8 text-center shadow-md border-2 border-dashed transition-colors duration-200 ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} ${isDragOver ? 'opacity-80' : ''}`}
            style={{ backgroundColor: 'var(--color-field)', borderColor: isDragOver ? 'var(--color-text-secondary)' : 'var(--color-primary)' }}
            onClick={handleClick}
            onDragEnter={handleDragEnter} onDragOver={handleDragEnter} onDragLeave={handleDragLeave} onDrop={handleDrop}
        >
            <input type="file" className="hidden" accept={acceptedFiles} ref={fileInputRef} onChange={(e) => handleFile(e.target.files)} multiple disabled={disabled}/>
            {children}
            <p className="mt-4 text-lg" style={{ color: 'var(--color-text-primary)' }}>{title}</p>
            <p className="text-sm mt-1" style={{ color: 'var(--color-text-secondary)' }}>{subtitle}</p>
        </div>
    );
};

const KnowledgeBaseListItem: React.FC<{
    kb: ManagedKnowledgeBase;
    status?: 'valid' | 'invalid' | 'validating';
    onToggle: (id: string) => void;
    onDelete: (id: string) => void;
    onRename: (id: string, newName: string) => void;
    onClear: (id: string) => void;
}> = ({ kb, status, onToggle, onDelete, onRename, onClear }) => {
    const [isEditing, setIsEditing] = useState(false);
    const [name, setName] = useState(kb.name);
    const isDefaultKb = kb.id === 'kb-default-builtin';

    const handleRename = () => {
        if (name.trim() && name.trim() !== kb.name) {
            onRename(kb.id, name.trim());
        }
        setIsEditing(false);
    };

    const handleExport = (format: 'xlsx' | 'csv' | 'txt' | 'json') => {
        if (format === 'xlsx') {
            exportKnowledgeBaseToExcel(kb);
        } else if (format === 'csv') {
            exportKnowledgeBaseToCsv(kb);
        } else if (format === 'txt') {
            exportKnowledgeBaseToTxt(kb);
        } else {
            exportKnowledgeBaseToJson(kb);
        }
    };

    return (
        <li className="flex items-center justify-between p-3 rounded-md" style={{ backgroundColor: '#2a2a2a' }}>
            <div className="flex items-center gap-4 flex-grow">
                <input type="checkbox" checked={kb.active} onChange={() => onToggle(kb.id)} className="form-checkbox h-5 w-5 rounded" style={{accentColor: 'var(--color-primary)'}} />
                <div className="flex-grow">
                    {isEditing && !isDefaultKb ? (
                        <input
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            onBlur={handleRename}
                            onKeyDown={(e) => e.key === 'Enter' && handleRename()}
                            className="bg-gray-800 text-white p-1 rounded-md w-full"
                            autoFocus
                        />
                    ) : (
                        <p className="font-semibold" style={{ color: kb.active ? 'var(--color-text-primary)' : '#888' }}>{kb.name}</p>
                    )}
                    <div className="flex items-center gap-2 text-xs" style={{ color: '#aaa' }}>
                        <span>{kb.recordCount.toLocaleString()} registros</span>
                        <span>|</span>
                        <span>Creado: {new Date(kb.createdAt).toLocaleDateString()}</span>
                        {!isDefaultKb && status === 'validating' && (
                            <div className="loader !w-3 !h-3 !border-2" title="Validando NCMs en el Nomenclador..."></div>
                        )}
                        {!isDefaultKb && status === 'invalid' && (
                            <div className="flex items-center gap-1 text-red-500 font-semibold" title="Esta base contiene NCMs no encontradas en el Nomenclador Oficial.">
                                <WarningIcon className="w-4 h-4" />
                                <span>NCMs inválidas</span>
                            </div>
                        )}
                    </div>
                </div>
            </div>
            <div className="flex items-center gap-2">
                {!isDefaultKb && (
                     <button onClick={() => setIsEditing(!isEditing)} title="Renombrar" className="p-1.5 hover:bg-gray-700 rounded-full">
                        <EditIcon className="w-5 h-5" style={{ color: 'var(--color-text-secondary)' }} />
                    </button>
                )}
                
                <button onClick={() => handleExport('xlsx')} title="Exportar a Excel" className="text-lg p-1 hover:bg-gray-700 rounded-full">📤</button>
                <button onClick={() => handleExport('csv')} title="Exportar a CSV" className="text-lg p-1 hover:bg-gray-700 rounded-full">📄</button>
                <button onClick={() => handleExport('txt')} title="Exportar a TXT" className="text-lg p-1 hover:bg-gray-700 rounded-full">📝</button>
                <button onClick={() => handleExport('json')} title="Exportar a JSON" className="text-lg p-1 hover:bg-gray-700 rounded-full">{}</button>
                
                {!isDefaultKb && (
                    <>
                        <button onClick={() => onClear(kb.id)} title="Vaciar Base de Conocimiento" className="text-lg p-1 hover:bg-gray-700 rounded-full">🧹</button>
                        <button onClick={() => onDelete(kb.id)} title="Eliminar" className="p-1.5 hover:bg-gray-700 rounded-full">
                            <TrashIcon className="w-5 h-5" style={{ color: 'var(--color-text-secondary)' }} />
                        </button>
                    </>
                )}
            </div>
        </li>
    );
};

const HistorySection: React.FC<{
    history: ProcessingHistoryBatch[];
    onView: (id: string) => void;
    onDelete: (id: string) => void;
    onClear: () => void;
}> = ({ history, onView, onDelete, onClear }) => {
    const [isExpanded, setIsExpanded] = useState(true);

    if (history.length === 0) return null;

    return (
        <div className="p-4 rounded-lg shadow-inner" style={{backgroundColor: 'rgba(0,0,0,0.2)'}}>
            <div className="flex justify-between items-center cursor-pointer mb-3" onClick={() => setIsExpanded(!isExpanded)}>
                <h3 className="font-semibold text-lg flex items-center gap-2" style={{color: 'var(--color-text-secondary)'}}>
                    <HistoryIcon className="w-6 h-6" />
                    Historial de Procesamiento
                </h3>
                <ChevronDownIcon className={`w-6 h-6 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
            </div>
            {isExpanded && (
                 <>
                    <ul className="space-y-2 max-h-60 overflow-y-auto custom-scrollbar pr-2">
                        {history.map(batch => (
                            <li key={batch.id} className="flex items-center justify-between p-3 rounded-md text-sm" style={{ backgroundColor: '#2a2a2a' }}>
                                <div>
                                    <p className="font-semibold" style={{ color: 'var(--color-text-primary)' }}>
                                        {new Date(batch.date).toLocaleString()}
                                    </p>
                                    <p className="text-xs mt-1" style={{ color: '#aaa' }}>
                                        {batch.internalNumber && <span className="mr-2">Interno: <strong>{batch.internalNumber}</strong> |</span>}
                                        {batch.clientOrder && <span className="mr-2">Orden: <strong>{batch.clientOrder}</strong> |</span>}
                                        <span className="text-green-400">Exitosos: {batch.processedInvoices.length}</span> | <span className="text-red-400">Fallidos: {batch.failedFiles.length}</span>
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                     <button 
                                        onClick={() => onView(batch.id)} 
                                        className="font-bold py-1.5 px-3 rounded-md text-xs"
                                        style={{ backgroundColor: 'var(--color-primary)', color: 'var(--color-button-text)' }}
                                    >
                                        Revisar Lote
                                    </button>
                                    <button onClick={() => onDelete(batch.id)} title="Eliminar entrada" className="p-1.5 hover:bg-gray-700 rounded-full">
                                        <TrashIcon className="w-5 h-5" style={{ color: 'var(--color-text-secondary)' }}/>
                                    </button>
                                </div>
                            </li>
                        ))}
                    </ul>
                    <div className="flex justify-end mt-4">
                        <button 
                            onClick={onClear} 
                            className="text-xs font-semibold py-1 px-3 rounded-md"
                            style={{ backgroundColor: 'var(--color-error)', color: 'var(--color-text-secondary)' }}
                        >
                            Limpiar Historial
                        </button>
                    </div>
                 </>
            )}
        </div>
    );
};

const UploadSection: React.FC<UploadSectionProps> = ({ 
    onFileSelect, 
    onKnowledgeBaseSelect, 
    onNomencladorSelect,
    onClearNomenclador,
    onManualEntry,
    knowledgeBases, 
    isKnowledgeBaseLoading, 
    kbUploadProgress,
    onToggle, 
    onDelete, 
    onRename, 
    onClear,
    processingHistory,
    onViewHistory,
    onDeleteHistory,
    onClearHistory,
    showToast,
    nomencladorRecordCount,
    kbValidationStatus
}) => {
    const activeRecordsCount = knowledgeBases.filter(kb => kb.active).reduce((sum, kb) => sum + kb.recordCount, 0);
    const [internalNumber, setInternalNumber] = useState('');
    const [clientOrder, setClientOrder] = useState('');
    const [shouldGroupItems, setShouldGroupItems] = useState(true);

    const handleInvoiceFiles = (files: FileList) => {
        onFileSelect(files, internalNumber, clientOrder, shouldGroupItems);
    };
    
    const handleManualClick = () => {
        onManualEntry(internalNumber, clientOrder);
    };

    const isUploadingKb = isKnowledgeBaseLoading && kbUploadProgress.total > 0;

    return (
        <div className="max-w-5xl mx-auto space-y-8">
            <div>
                <h2 className="text-2xl font-bold mb-2 text-center" style={{color: 'var(--color-text-primary)'}}>
                    Paso 1: Configura tus Datos
                </h2>
                <p className="text-center text-sm mb-4" style={{color: 'var(--color-text-secondary)'}}>
                    Primero, carga el Nomenclador Oficial. Luego, gestiona tus Bases de Conocimiento para máxima precisión.
                </p>

                <div className="grid md:grid-cols-2 gap-6">
                    {/* Knowledge Base Manager */}
                    <div className="p-4 rounded-lg shadow-inner flex flex-col" style={{backgroundColor: 'rgba(0,0,0,0.2)'}}>
                         <h3 className="font-semibold mb-3 text-lg text-center" style={{color: 'var(--color-text-secondary)'}}>Bases de Conocimiento (Historial)</h3>
                        {knowledgeBases.length > 0 ? (
                            <>
                                <ul className="space-y-2 mb-3">
                                    {knowledgeBases.map(kb => (
                                        <KnowledgeBaseListItem 
                                            key={kb.id} 
                                            kb={kb} 
                                            onToggle={onToggle} 
                                            onDelete={onDelete} 
                                            onRename={onRename} 
                                            onClear={onClear}
                                            status={kbValidationStatus[kb.id]}
                                        />
                                    ))}
                                </ul>
                                <p className="text-center font-semibold" style={{color: 'var(--color-success)'}}>
                                    {activeRecordsCount} registros activos para el proximo analisis.
                                </p>
                            </>
                        ) : (
                            <p className="text-center text-sm my-4" style={{color: 'var(--color-text-secondary)'}}>Sube tus historiales para empezar.</p>
                        )}
                        <div className="mt-auto">
                            <DropZone 
                                onFiles={onKnowledgeBaseSelect}
                                title={
                                    isUploadingKb 
                                        ? `Procesando archivos... (${kbUploadProgress.current} de ${kbUploadProgress.total})`
                                        : <><span className="font-semibold" style={{color: 'var(--color-text-secondary)'}}>Cargar Historial</span></>
                                }
                                subtitle={
                                    isUploadingKb
                                        ? 'Esto puede tardar con archivos grandes.'
                                        : 'Soporta Excel (.xlsx) y JSON.'
                                }
                                acceptedFiles=".xlsx, .xls, .json"
                                idPrefix="kb"
                                disabled={isKnowledgeBaseLoading}
                            >
                                <div className="mx-auto h-12 w-12 flex items-center justify-center">
                                    {isKnowledgeBaseLoading ? <div className="loader"></div> : <UploadIcon style={{color: 'var(--color-primary)'}} />}
                                </div>
                            </DropZone>
                            <div className="text-center mt-2">
                                <button
                                    onClick={downloadKnowledgeBaseTemplate}
                                    className="text-xs font-semibold py-1 px-3 rounded-md"
                                    style={{ backgroundColor: 'transparent', color: 'var(--color-primary)', border: '1px solid var(--color-primary)' }}
                                >
                                    Descargar Plantilla de Excel
                                </button>
                            </div>
                        </div>
                    </div>

                    <NomencladorManager 
                        onNomencladorSelect={onNomencladorSelect}
                        onClearNomenclador={onClearNomenclador}
                        nomencladorRecordCount={nomencladorRecordCount}
                    />
                </div>
            </div>

            <HistorySection 
                history={processingHistory}
                onView={onViewHistory}
                onDelete={onDeleteHistory}
                onClear={onClearHistory}
            />
            
            <div>
                <h2 className="text-2xl font-bold mb-4 text-center" style={{color: 'var(--color-primary)'}}>
                    Paso 2: Carga tus Facturas a Procesar
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4 p-4 rounded-lg" style={{backgroundColor: 'rgba(0,0,0,0.2)'}}>
                    <div>
                        <label htmlFor="internalNumber" className="block text-sm font-medium mb-1" style={{color: 'var(--color-text-secondary)'}}>Numero de Interno (Opcional)</label>
                        <input id="internalNumber" type="text" value={internalNumber} onChange={e => setInternalNumber(e.target.value)} placeholder="Ej: 12345/24" className="header-input w-full p-2 rounded-md" />
                    </div>
                    <div>
                        <label htmlFor="clientOrder" className="block text-sm font-medium mb-1" style={{color: 'var(--color-text-secondary)'}}>Orden Cliente (Opcional)</label>
                        <input id="clientOrder" type="text" value={clientOrder} onChange={e => setClientOrder(e.target.value)} placeholder="Ej: Orden 55-B" className="header-input w-full p-2 rounded-md" />
                    </div>
                </div>
                <div className="flex items-center gap-2 mb-4">
                    <input 
                        type="checkbox" 
                        id="shouldGroupItems" 
                        checked={shouldGroupItems} 
                        onChange={e => setShouldGroupItems(e.target.checked)} 
                        className="form-checkbox h-5 w-5 rounded" 
                        style={{accentColor: 'var(--color-primary)'}} 
                    />
                    <label htmlFor="shouldGroupItems" className="text-sm font-medium" style={{color: 'var(--color-text-secondary)'}}>
                        Agrupar items idénticos (Recomendado para archivos grandes)
                    </label>
                </div>
                <DropZone
                    onFiles={handleInvoiceFiles}
                    title={<><span className="font-semibold" style={{color: 'var(--color-text-secondary)'}}>Haz clic para subir</span> o arrastra los archivos</>}
                    subtitle="Soporta PDF, imágenes, hojas de cálculo (Excel, CSV) y archivos de texto."
                    acceptedFiles=".pdf, .png, .jpg, .jpeg, .webp, .xlsx, .xls, .csv, .txt"
                    idPrefix="invoice"
                    disabled={nomencladorRecordCount === 0}
                >
                    <UploadIcon className="mx-auto h-12 w-12" style={{color: 'var(--color-primary)'}} />
                </DropZone>
                
                <div className="mt-8 pt-6 border-t border-gray-700">
                    <div className="text-center">
                        <h3 className="text-lg font-semibold mb-3" style={{color: 'var(--color-text-secondary)'}}>¿No tienes el archivo?</h3>
                        <button
                            onClick={handleManualClick}
                            disabled={nomencladorRecordCount === 0}
                            className="flex items-center gap-2 mx-auto font-bold py-3 px-6 rounded-lg transition-transform hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed"
                            style={{ backgroundColor: '#374151', color: '#fff', border: '1px solid var(--color-primary)' }}
                        >
                            <EditIcon className="w-5 h-5" />
                            Crear Factura Manualmente
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default UploadSection;