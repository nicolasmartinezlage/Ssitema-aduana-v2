
import React, { useEffect, useState, useRef, useCallback } from 'react';

// Since pdf.js is loaded from a CDN, we declare it to satisfy TypeScript
declare const pdfjsLib: any;

interface InlineFileViewerProps {
    file: { fileBase64?: string | null; mimeType: string; } | null;
}

// Helper function for robust base64 decoding of Unicode strings
function base64DecodeUnicode(str: string) {
    try {
        return decodeURIComponent(atob(str).split('').map(function(c) {
            return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
        }).join(''));
    } catch(e) {
        console.error("UTF-8 decoding failed, falling back to simple atob", e);
        return atob(str); // Fallback for non-unicode strings
    }
}

export const InlineFileViewer: React.FC<InlineFileViewerProps> = ({ file }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [pdfDoc, setPdfDoc] = useState<any>(null);
    const [currentPage, setCurrentPage] = useState(1);
    const [totalPages, setTotalPages] = useState(0);
    const [isLoading, setIsLoading] = useState(false);
    const [isRendering, setIsRendering] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const renderPage = useCallback(async (pageNumber: number) => {
        if (!pdfDoc || !canvasRef.current) return;
        setIsRendering(true);
        try {
            const page = await pdfDoc.getPage(pageNumber);
            const canvas = canvasRef.current;
            const context = canvas.getContext('2d');
            if (!context) return;
            
            // Adjust scale to fit container width roughly
            const viewport = page.getViewport({ scale: 1.2 });
            canvas.height = viewport.height;
            canvas.width = viewport.width;

            await page.render({ canvasContext: context, viewport: viewport }).promise;
        } catch (err) {
            console.error('Error rendering page:', err);
            setError('No se pudo renderizar la pagina del PDF.');
        } finally {
            setIsRendering(false);
        }
    }, [pdfDoc]);

    useEffect(() => {
        setError(null);
        if (!file) return;
        
        if (!file.fileBase64) {
            setIsLoading(false);
            setPdfDoc(null);
            return;
        }
        
        if (file.mimeType === 'application/pdf') {
            setIsLoading(true);
            setCurrentPage(1);
            setTotalPages(0);
            setPdfDoc(null);

            if (typeof pdfjsLib === 'undefined' || !pdfjsLib.GlobalWorkerOptions.workerSrc) {
                setError("La libreria PDF.js no se cargo correctamente.");
                setIsLoading(false);
                return;
            }
            try {
                const pdfData = atob(file.fileBase64);
                const pdfBytes = new Uint8Array(pdfData.length);
                for (let i = 0; i < pdfData.length; i++) {
                    pdfBytes[i] = pdfData.charCodeAt(i);
                }
                const loadingTask = pdfjsLib.getDocument({ data: pdfBytes });
                loadingTask.promise.then((doc: any) => {
                    setPdfDoc(doc);
                    setTotalPages(doc.numPages);
                    setIsLoading(false);
                }).catch((err: any) => {
                    console.error('Error loading PDF:', err);
                    setError('No se pudo cargar el PDF. Puede estar corrupto.');
                    setIsLoading(false);
                });
            } catch (err) {
                console.error('Error decoding base64 PDF data:', err);
                setError('El formato de datos del PDF es invalido.');
                setIsLoading(false);
            }
        }
    }, [file]);


    useEffect(() => {
        if (file?.mimeType === 'application/pdf' && pdfDoc && !isLoading) {
            renderPage(currentPage);
        }
    }, [pdfDoc, currentPage, renderPage, isLoading, file]);

    const goToPrevPage = () => {
        setCurrentPage(prev => Math.max(1, prev - 1));
    };

    const goToNextPage = () => {
        setCurrentPage(prev => Math.min(totalPages, prev + 1));
    };

    const showLoader = isLoading || isRendering;

    const renderContent = () => {
        if (error) {
            return <div className="text-red-400 text-center text-sm p-4" role="alert">{error}</div>;
        }
        if (!file) {
             return <div className="text-gray-400 text-center text-sm p-4">No archivo seleccionado.</div>;
        }
        if (!file.fileBase64) {
            return <div className="text-gray-400 text-center text-sm p-4">Contenido no disponible en historial.</div>;
        }

        if (file.mimeType === 'application/pdf') {
            return <canvas ref={canvasRef} className="max-w-full h-auto shadow-md mx-auto"></canvas>;
        }
        
        if (file.mimeType.startsWith('image/')) {
            const imageUrl = `data:${file.mimeType};base64,${file.fileBase64}`;
            return <img src={imageUrl} alt="Vista previa" className="max-w-full h-auto object-contain mx-auto" />;
        }

        const isTextBased = file.mimeType.startsWith('text/') || file.mimeType.includes('spreadsheet') || file.mimeType.includes('excel');
        if (isTextBased) {
            try {
                const textContent = base64DecodeUnicode(file.fileBase64);
                return (
                    <div className="w-full h-full bg-gray-100 text-black rounded p-2 overflow-auto text-xs font-mono whitespace-pre-wrap">
                        {textContent}
                    </div>
                );
            } catch (e) {
                return <div role="alert">Error al decodificar texto.</div>;
            }
        }
        
        return <div role="alert">Visualización no disponible: {file.mimeType}</div>;
    };

    return (
        <div className="flex flex-col h-full bg-gray-900 rounded-lg overflow-hidden border border-gray-700">
             <div className="flex items-center justify-between p-2 bg-gray-800 border-b border-gray-700">
                <span className="text-xs font-bold text-gray-300 truncate max-w-[200px]" title={file?.fileName || ''}>{file?.fileName || 'Visor'}</span>
                 {totalPages > 0 && file?.mimeType === 'application/pdf' && (
                    <div className="flex items-center gap-2">
                        <button onClick={goToPrevPage} disabled={currentPage <= 1} className="px-2 py-0.5 bg-gray-700 rounded text-xs disabled:opacity-50">&lt;</button>
                        <span className="text-xs text-gray-400">{currentPage}/{totalPages}</span>
                        <button onClick={goToNextPage} disabled={currentPage >= totalPages} className="px-2 py-0.5 bg-gray-700 rounded text-xs disabled:opacity-50">&gt;</button>
                    </div>
                 )}
            </div>
            <div className="flex-grow overflow-auto p-2 relative flex items-start justify-center bg-gray-800">
                {showLoader && (
                    <div className="absolute inset-0 flex items-center justify-center bg-gray-900 bg-opacity-50 z-10">
                        <div className="loader !w-6 !h-6" role="status"></div>
                    </div>
                )}
                {renderContent()}
            </div>
        </div>
    );
};
