
import React from 'react';
import { UploadIcon, TrashIcon } from './Icons';

interface NomencladorManagerProps {
    onNomencladorSelect: (file: File) => void;
    onClearNomenclador: () => void;
    nomencladorRecordCount: number;
}

const NomencladorManager: React.FC<NomencladorManagerProps> = ({ onNomencladorSelect, onClearNomenclador, nomencladorRecordCount }) => {
    const [isDragOver, setIsDragOver] = React.useState(false);
    const [isClearing, setIsClearing] = React.useState(false);
    const [isUploading, setIsUploading] = React.useState(false);
    const fileInputRef = React.useRef<HTMLInputElement>(null);

    const handleFile = async (files: FileList | null) => {
        if (!files || files.length === 0) return;
        setIsUploading(true);
        try {
            await onNomencladorSelect(files[0]);
        } finally {
            setIsUploading(false);
            if (fileInputRef.current) {
                fileInputRef.current.value = '';
            }
        }
    };

    const handleClear = async () => {
        console.log("handleClear clicked");
        setIsClearing(true);
        try {
            await onClearNomenclador();
        } catch (e) {
            console.error("Error in handleClear:", e);
        } finally {
            setIsClearing(false);
        }
    };

    const preventDefaults = (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); };
    const handleDragEnter = (e: React.DragEvent) => { preventDefaults(e); setIsDragOver(true); };
    const handleDragLeave = (e: React.DragEvent) => { preventDefaults(e); setIsDragOver(false); };
    const handleDrop = (e: React.DragEvent) => { preventDefaults(e); setIsDragOver(false); handleFile(e.dataTransfer.files); };
    const handleClick = () => { fileInputRef.current?.click(); };

    return (
        <div className="p-4 rounded-lg shadow-inner flex flex-col" style={{ backgroundColor: 'rgba(0,0,0,0.2)' }}>
            <h3 className="font-semibold mb-3 text-lg text-center" style={{ color: 'var(--color-text-secondary)' }}>Nomenclador Oficial</h3>

            {nomencladorRecordCount > 0 ? (
                <div className="text-center my-4 flex-grow flex flex-col justify-center items-center">
                    <p className="text-4xl font-bold" style={{ color: 'var(--color-primary)' }}>✅</p>
                    <p className="text-lg mt-2" style={{ color: 'var(--color-text-secondary)' }}>Nomenclador Cargado</p>
                    <p className="text-sm mt-2 font-semibold" style={{ color: 'var(--color-success)' }}>
                        {nomencladorRecordCount.toLocaleString('es-ES')} registros disponibles.
                    </p>
                    <button
                        type="button"
                        onClick={handleClear}
                        disabled={isClearing}
                        className="mt-4 text-xs font-semibold py-1 px-3 rounded-md flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
                        style={{ backgroundColor: 'var(--color-error)', color: 'var(--color-text-secondary)' }}
                    >
                        {isClearing ? (
                            <div className="loader !w-3 !h-3 !border-2"></div>
                        ) : (
                            <TrashIcon className="w-4 h-4" />
                        )}
                        {isClearing ? 'Borrando...' : 'Limpiar y Recargar'}
                    </button>
                </div>
            ) : (
                <div
                    className={`flex-grow rounded-lg p-6 text-center shadow-md border-2 border-dashed transition-colors duration-200 cursor-pointer ${isDragOver ? 'opacity-80' : ''}`}
                    style={{ backgroundColor: 'var(--color-field)', borderColor: isDragOver ? 'var(--color-text-secondary)' : 'var(--color-primary)' }}
                    onClick={handleClick}
                    onDragEnter={handleDragEnter} onDragOver={handleDragEnter} onDragLeave={handleDragLeave} onDrop={handleDrop}
                >
                    <input type="file" className="hidden" accept=".xlsx, .xls, .csv, .json, .txt" ref={fileInputRef} onChange={(e) => handleFile(e.target.files)} disabled={isUploading} />
                    <UploadIcon className="mx-auto h-12 w-12" style={{ color: 'var(--color-primary)' }} />
                    <p className="mt-4 text-lg" style={{ color: 'var(--color-text-primary)' }}><span className="font-semibold" style={{ color: 'var(--color-text-secondary)' }}>{isUploading ? 'Cargando...' : 'Cargar Nomenclador'}</span></p>
                    <p className="text-sm mt-1" style={{ color: 'var(--color-text-secondary)' }}>
                        {isUploading ? 'Por favor, espera...' : 'Arrastra un archivo .xlsx, .csv, .json o .txt'}
                    </p>
                </div>
            )}
        </div>
    );
};

export default NomencladorManager;
