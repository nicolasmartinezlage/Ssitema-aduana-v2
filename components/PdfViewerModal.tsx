
import React from 'react';
import { InlineFileViewer } from './InlineFileViewer';

interface FileViewerModalProps {
    isOpen: boolean;
    onClose: () => void;
    file: { fileBase64?: string | null; mimeType: string; } | null;
}

const FileViewerModal: React.FC<FileViewerModalProps> = ({ isOpen, onClose, file }) => {
    if (!isOpen) return null;

    return (
        <div 
            className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4 backdrop-blur-sm"
            onClick={onClose}
            role="dialog"
            aria-modal="true"
            aria-labelledby="file-viewer-title"
        >
            <div 
                className="bg-gray-900 border-2 border-primary rounded-lg shadow-xl flex flex-col w-full h-full max-w-5xl text-white overflow-hidden"
                style={{backgroundColor: 'var(--color-field)', borderColor: 'var(--color-primary)'}}
                onClick={(e) => e.stopPropagation()}
            >
                 <div className="flex items-center justify-end p-2 border-b bg-gray-800" style={{borderColor: 'var(--color-primary)'}}>
                    <button 
                        onClick={onClose} 
                        className="text-3xl font-bold leading-none p-1 rounded-full w-8 h-8 flex items-center justify-center hover:bg-gray-700"
                        aria-label="Cerrar"
                    >
                        &times;
                    </button>
                </div>
                
                <div className="flex-grow overflow-hidden relative">
                    <InlineFileViewer file={file} />
                </div>
            </div>
        </div>
    );
};

export default FileViewerModal;
