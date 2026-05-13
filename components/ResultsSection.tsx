
import React, { useState, useEffect, useMemo, useRef } from 'react';
import type { InvoiceData, GroupedItem, SubItem, ManagedKnowledgeBase, KnowledgeRecord, NomencladorRecord, RawGroupedItem, ActiveBatchContext, ClassificationResult, NcmSuggestion, ResultsSectionProps } from '../types';
import { exportToExcel } from '../services/excelService';
import { exportToPDF } from '../services/pdfService';
import { reclassifyItemWithAI, reclassifyItemsWithAI } from '../services/geminiService';
import { searchNomenclador, getNcmRecord, searchNcmByPrefix } from '../services/nomencladorDB';
import { 
    isValidCuitFormat, 
    VALID_PAIS_CODES, 
    VALID_UNIDAD_CODES, 
    NOMENCLADOR_ARGENTINO_RECORDS, 
    VALID_MONEDA_CODES, 
    COMPANY_DATA, 
    INCOTERMS_LIST, 
    MONEDAS_LIST, 
    REGIMENES_IMPORTACION, 
    ADUANAS_LIST, 
    PAISES_LIST, 
    isValidNcmWithCheckDigit, 
    isNcmCheckDigitValid,
    removeAccents 
} from '../constants';
import { CopyIcon, ExternalLinkIcon, PdfIcon, MagicWandIcon, ChevronDownIcon, SplitIcon, SplitQuantityIcon } from './Icons';
import FileViewerModal from './PdfViewerModal';
import { InlineFileViewer } from './InlineFileViewer';
import ValidationSummaryModal from './ValidationSummaryModal';
import { v4 as uuidv4 } from 'uuid';


const HeaderInput: React.FC<React.InputHTMLAttributes<HTMLInputElement> & { error?: string }> = ({ className, error, ...props }) => (
    <div className="w-full">
        <input 
            {...props}
            className={`header-input w-full border rounded-md p-2 text-sm focus:outline-none focus:ring-2 disabled:bg-gray-700 disabled:opacity-70 ${error ? 'border-red-500' : ''} ${className || ''}`.trim()}
        />
        {error && <p className="text-red-400 text-xs mt-1">{error}</p>}
    </div>
);

const TableInput: React.FC<React.InputHTMLAttributes<HTMLInputElement> & { error?: string }> = ({ className, error, ...props }) => (
    <div className="w-full">
        <input
            {...props}
            className={`table-input w-full border rounded-md px-2 py-1 text-sm focus:outline-none focus:ring-2 disabled:bg-gray-700 disabled:opacity-70 ${error ? 'border-red-500' : ''} ${className || ''}`.trim()}
        />
        {error && <p className="text-red-400 text-xs mt-1">{error}</p>}
    </div>
);

const ConfidenceBadge: React.FC<{ score?: number }> = ({ score }) => {
    if (score === undefined || score === null) return null;
    
    let colorClass = 'bg-gray-600 text-gray-200';
    let title = 'Confianza desconocida';

    if (score >= 90) {
        colorClass = 'bg-green-600 text-white';
        title = 'Confianza Alta: Coincidencia exacta o semántica fuerte';
    } else if (score >= 70) {
        colorClass = 'bg-yellow-600 text-white';
        title = 'Confianza Media: Inferencia de IA o Nomenclador';
    } else {
        colorClass = 'bg-red-600 text-white';
        title = 'Confianza Baja: Revisar manualmente';
    }

    return (
        <span 
            className={`text-[10px] font-bold px-1.5 py-0.5 rounded ml-2 cursor-help ${colorClass}`} 
            title={title}
        >
            {score}%
        </span>
    );
};

const ValueCalculatorModal: React.FC<{
    isOpen: boolean;
    onClose: () => void;
    onApply: (fob: number, flete: number, seguro: number, gastos: number, incoterm: string) => void;
    currentValues: { fob: number; flete: number; seguro: number; gastos: number; incoterm: string };
}> = ({ isOpen, onClose, onApply, currentValues }) => {
    const [incoterm, setIncoterm] = useState(currentValues.incoterm);
    const [invoiceTotal, setInvoiceTotal] = useState(0);
    const [flete, setFlete] = useState(currentValues.flete);
    const [seguro, setSeguro] = useState(currentValues.seguro);
    const [gastos, setGastos] = useState(currentValues.gastos);
    
    // Results
    const [merchandiseValue, setMerchandiseValue] = useState(0); // This goes to "Valor FOB Total" field
    const [adjustments, setAdjustments] = useState(0); // This goes to "Gastos hasta FOB" field

    // Determine default total based on current values and incoterm when modal opens
    useEffect(() => {
        if(isOpen) {
            setIncoterm(currentValues.incoterm);
            setFlete(currentValues.flete);
            setSeguro(currentValues.seguro);
            setGastos(currentValues.gastos);
            
            let defaultTotal = currentValues.fob;
            const cleanIncoterm = currentValues.incoterm.toUpperCase().trim();

            if (['CIF', 'CFR', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'].includes(cleanIncoterm)) {
                // If CIF, Invoice Total usually includes freight and insurance
                defaultTotal = currentValues.fob + currentValues.flete + currentValues.seguro;
            } else if (['EXW', 'FCA', 'FAS'].includes(cleanIncoterm)) {
                 // If EXW/FCA, Invoice Total might include inland freight (gastos).
                 // We want to default the "Input Total" to (Merchandise + Gastos) so the user sees the full invoice amount.
                defaultTotal = currentValues.fob + currentValues.gastos;
            }
            
            setInvoiceTotal(parseFloat(defaultTotal.toFixed(2)));
        }
    }, [isOpen, currentValues]);

    useEffect(() => {
        let calculatedMerchandiseValue = 0;
        let calculatedAdjustments = 0;
        const cleanIncoterm = incoterm.toUpperCase().trim();

        if (['CIF', 'CFR', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'].includes(cleanIncoterm)) {
            // Logic: Invoice Total includes everything. We need to strip costs to get the "FOB Value" of goods.
            // FOB Field = Total - Freight - Insurance
            calculatedMerchandiseValue = invoiceTotal - flete - seguro;
            calculatedAdjustments = 0; // Usually included in the invoice total for these incoterms, or not applicable as "Adjustment to Include" in the same way.
        } else if (['EXW', 'FCA', 'FAS'].includes(cleanIncoterm)) {
            // Logic: Invoice Total (Amount to Pay) = Merchandise + Inland Freight/Handling (Gastos).
            // FOB Field (Merchandise) = Total - Gastos
            // Adjustments Field (Gastos hasta FOB) = Gastos
            calculatedMerchandiseValue = invoiceTotal - gastos;
            calculatedAdjustments = gastos;
        } else {
            // FOB standard
            calculatedMerchandiseValue = invoiceTotal;
            calculatedAdjustments = 0;
        }
        
        setMerchandiseValue(parseFloat(Math.max(0, calculatedMerchandiseValue).toFixed(2)));
        setAdjustments(parseFloat(Math.max(0, calculatedAdjustments).toFixed(2)));

    }, [invoiceTotal, flete, seguro, gastos, incoterm]);

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4 backdrop-blur-sm" onClick={onClose}>
            <div className="bg-gray-900 border-2 rounded-lg shadow-xl w-full max-w-md flex flex-col max-h-[90vh]" style={{borderColor: 'var(--color-primary)', backgroundColor: 'var(--color-field)'}} onClick={e => e.stopPropagation()}>
                <div className="p-4 border-b" style={{borderColor: 'var(--color-primary)'}}>
                    <h3 className="text-xl font-bold text-center" style={{color: 'var(--color-primary)'}}>Asistente de Calculo de Valores</h3>
                </div>
                
                <div className="p-6 space-y-4 overflow-y-auto custom-scrollbar">
                    <p className="text-sm text-gray-400 text-center mb-2">
                        Calcula los campos <strong>FOB (Mercadería)</strong> y <strong>Ajustes</strong> según la lógica SIM.
                    </p>

                    <div>
                        <label className="block text-sm mb-1 font-medium text-gray-300">Incoterm Facturado</label>
                        <select value={incoterm} onChange={e => setIncoterm(e.target.value)} className="header-input w-full p-2 rounded text-white">
                            {INCOTERMS_LIST.map(i => <option key={i.code} value={i.code}>{i.code} - {i.description}</option>)}
                        </select>
                    </div>
                    
                    <div className="p-3 rounded bg-gray-800 border border-gray-700">
                        <label className="block text-sm mb-1 font-bold text-green-400">Total General Factura</label>
                        <input 
                            type="number" 
                            step="0.01" 
                            value={invoiceTotal} 
                            onChange={e => setInvoiceTotal(parseFloat(e.target.value)||0)} 
                            className="w-full p-2 rounded bg-gray-900 border border-green-600 text-white font-bold text-lg focus:ring-2 focus:ring-green-500 outline-none" 
                        />
                        <p className="text-xs text-gray-500 mt-1">El monto final a pagar que aparece en el documento.</p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-xs mb-1 text-gray-300">Flete Internacional</label>
                            <input type="number" step="0.01" value={flete} onChange={e => setFlete(parseFloat(e.target.value)||0)} className="header-input w-full p-2 rounded" />
                        </div>
                        <div>
                            <label className="block text-xs mb-1 text-gray-300">Seguro Internacional</label>
                            <input type="number" step="0.01" value={seguro} onChange={e => setSeguro(parseFloat(e.target.value)||0)} className="header-input w-full p-2 rounded" />
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs mb-1 text-gray-300">Gastos en Origen (Inland/Handling)</label>
                        <input type="number" step="0.01" value={gastos} onChange={e => setGastos(parseFloat(e.target.value)||0)} className="header-input w-full p-2 rounded" />
                        <p className="text-xs text-gray-500 mt-1">Gastos hasta poner a bordo (FCA/EXW).</p>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-4">
                        <div className="p-3 bg-gray-800 rounded border border-gray-600">
                            <span className="block text-xs font-bold text-gray-400">Campo: Valor FOB</span>
                            <span className="block text-xl font-bold" style={{color: 'var(--color-primary)'}}>{merchandiseValue.toLocaleString('es-ES', {minimumFractionDigits: 2})}</span>
                            <span className="text-[10px] text-gray-500">Valor neto de la mercadería.</span>
                        </div>
                        <div className="p-3 bg-gray-800 rounded border border-gray-600">
                            <span className="block text-xs font-bold text-gray-400">Campo: Ajuste a Incluir</span>
                            <span className="block text-xl font-bold text-white">{adjustments.toLocaleString('es-ES', {minimumFractionDigits: 2})}</span>
                            <span className="text-[10px] text-gray-500">Gastos a sumar a la base.</span>
                        </div>
                    </div>
                </div>

                <div className="p-4 border-t flex justify-end gap-2" style={{borderColor: 'var(--color-primary)'}}>
                    <button onClick={onClose} className="px-4 py-2 rounded bg-gray-700 hover:bg-gray-600 text-white font-semibold">Cancelar</button>
                    <button 
                        onClick={() => onApply(merchandiseValue, flete, seguro, adjustments, incoterm)}
                        className="px-4 py-2 rounded font-bold text-black transition-transform hover:scale-105"
                        style={{backgroundColor: 'var(--color-primary)'}}
                    >
                        Aplicar a la Factura
                    </button>
                </div>
            </div>
        </div>
    );
};

const NcmSourceEditor: React.FC<{
    item: GroupedItem;
    onGroupChange: (groupId: string, field: keyof Omit<GroupedItem, 'id'|'subitems'>, value: string | undefined | number) => void;
}> = ({ item, onGroupChange }) => {
    const { id, fuente_ncm: source, fuente_url } = item;

    const sourceOptions: { value: Required<GroupedItem>['fuente_ncm']; label: string; icon: string; title: string; }[] = [
        { value: 'ia', label: 'IA', icon: '✨', title: 'Sugerencia de IA' },
        { value: 'historial', label: 'Historial', icon: '📖', title: 'Clasificado desde su historial' },
        { value: 'nomenclador', label: 'Nomenclador', icon: '🏛️', title: 'Clasificado segun Nomenclador Oficial' },
        { value: 'busqueda_web', label: 'Web', icon: '🌐', title: 'Clasificado desde Busqueda Web' },
        { value: 'manual', label: 'Manual', icon: '👤', title: 'Clasificacion Manual del Usuario' }
    ];

    const currentSource = sourceOptions.find(opt => opt.value === source) || sourceOptions[0];

    const handleSourceChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        const newSource = e.target.value as Required<GroupedItem>['fuente_ncm'];
        onGroupChange(id, 'fuente_ncm', newSource);
        if (newSource !== 'busqueda_web') {
            onGroupChange(id, 'fuente_url', undefined);
        }
    };

    return (
        <div className="flex items-center gap-1">
            <div className="relative">
                <select
                    value={source || 'ia'}
                    onChange={handleSourceChange}
                    className="table-input appearance-none rounded-md py-1.5 pl-2 pr-7 text-sm cursor-pointer"
                    title={currentSource.title}
                    style={{backgroundColor: 'var(--color-field)'}}
                >
                    {sourceOptions.map(opt => (
                        <option key={opt.value} value={opt.value}>
                            {opt.icon} {opt.label}
                        </option>
                    ))}
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-gray-400">
                    <svg className="fill-current h-4 w-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z"/></svg>
                </div>
            </div>
            {source === 'busqueda_web' && fuente_url && (
                 <a href={fuente_url} target="_blank" rel="noopener noreferrer" title={`Ver fuente: ${fuente_url}`} className="p-1.5 rounded hover:bg-gray-700 flex-shrink-0">
                    <ExternalLinkIcon className="h-4 w-4" style={{color: 'var(--color-text-secondary)'}}/>
                </a>
            )}
        </div>
    );
};

const normalizeTextForSearch = (text: string): string => {
    if (!text) return '';
    return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ph/g, 'f');
};

const normalizeNcmForSearch = (ncm: string): string => {
    if (!ncm) return '';
    // Removes dots, spaces, etc., and converts to lowercase for prefix matching.
    return ncm.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
}

const ClassificationSearchBlock: React.FC<{
    onSearch: (query: string) => Promise<ClassificationResult>;
    knowledgeBases: ManagedKnowledgeBase[];
    showToast: (message: string, type?: 'success' | 'error') => void;
    nomencladorRecords: NomencladorRecord[];
}> = ({ onSearch, knowledgeBases, showToast, nomencladorRecords }) => {
    const [isExpanded, setIsExpanded] = useState(false);
    const [query, setQuery] = useState('');
    const [debouncedQuery, setDebouncedQuery] = useState(query);
    const [isLoading, setIsLoading] = useState(false);
    const [result, setResult] = useState<ClassificationResult | null>(null);
    const [error, setError] = useState('');
    const [localSuggestions, setLocalSuggestions] = useState<NcmSuggestion[]>([]);

    const activeKnowledgeBaseRecordsWithSource = useMemo(() =>
        knowledgeBases
            .filter(kb => kb.active)
            .flatMap(kb => kb.records.map(r => ({ ...r, sourceName: kb.name })))
    , [knowledgeBases]);

    useEffect(() => {
        const handler = setTimeout(() => {
            setDebouncedQuery(query);
        }, 300);

        return () => {
            clearTimeout(handler);
        };
    }, [query]);

    useEffect(() => {
        if (!debouncedQuery || debouncedQuery.trim().length < 3) {
            setLocalSuggestions([]);
            return;
        }

        const normalizedDescSearch = normalizeTextForSearch(debouncedQuery);
        const normalizedNcmSearch = normalizeNcmForSearch(debouncedQuery);
        
        const historySuggestions: NcmSuggestion[] = activeKnowledgeBaseRecordsWithSource
            .filter(record => 
                normalizeTextForSearch(record.descripcion).includes(normalizedDescSearch) ||
                (normalizedNcmSearch && normalizeNcmForSearch(record.ncm).startsWith(normalizedNcmSearch))
            )
            .map(record => ({
                type: 'historial',
                ncm: record.ncm,
                description: record.descripcion,
                sourceName: record.sourceName,
                isExactMatch: normalizeTextForSearch(record.descripcion) === normalizedDescSearch
            }));

        const nomencladorResults = searchNomenclador(debouncedQuery, nomencladorRecords);
        const nomencladorSuggestions: NcmSuggestion[] = nomencladorResults.map(record => ({
                type: 'nomenclador',
                ncm: record.ncm,
                description: record.description,
                isExactMatch: normalizeTextForSearch(record.description) === normalizedDescSearch
            }));
            
            const combined = [...historySuggestions, ...nomencladorSuggestions];
            const uniqueSuggestions = Array.from(new Map(combined.map(item => [item.ncm + item.description, item])).values());
            
            uniqueSuggestions.sort((a, b) => (b.isExactMatch ? 1 : 0) - (a.isExactMatch ? 1 : 0));
            
            setLocalSuggestions(uniqueSuggestions.slice(0, 10));
    }, [debouncedQuery, activeKnowledgeBaseRecordsWithSource, nomencladorRecords]);
    
    const handleSuggestionClick = (suggestion: NcmSuggestion) => {
        setQuery(suggestion.description || suggestion.ncm);
        setLocalSuggestions([]); // Hide suggestions after selection
    };

    const handleSearch = async (e: React.FormEvent) => {
        e.preventDefault();
        const sanitizedQuery = removeAccents(query.trim());
        if (!sanitizedQuery) return;
        setLocalSuggestions([]); // Hide local suggestions
        setIsLoading(true);
        setResult(null);
        setError('');
        try {
            const searchResult = await onSearch(sanitizedQuery);
            setResult(searchResult);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Ocurrio un error en la busqueda.');
        } finally {
            setIsLoading(false);
        }
    };

    const copyToClipboard = (text: string) => {
        navigator.clipboard.writeText(text).then(() => {
            showToast(`"${text}" copiado al portapapeles.`, 'success');
        }, () => {
            showToast('Fallo al copiar.', 'error');
        });
    };
    
    return (
        <div className="p-4 rounded-lg shadow-inner border mb-8" style={{backgroundColor: 'var(--color-field)', borderColor: 'var(--color-primary)'}}>
            <div className="flex justify-between items-center cursor-pointer" onClick={() => setIsExpanded(!isExpanded)}>
                <h3 className="font-semibold text-lg flex items-center gap-2" style={{color: 'var(--color-text-secondary)'}}>
                    <MagicWandIcon className="w-6 h-6" />
                    Consulta de Clasificacion Arancelaria
                </h3>
                <ChevronDownIcon className={`w-6 h-6 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
            </div>
            {isExpanded && (
                <div className="space-y-4 mt-4">
                    <form onSubmit={handleSearch} className="flex gap-2">
                        <div className="relative flex-grow">
                            <input
                                type="text"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                placeholder="Buscar por nombre de producto o NCM..."
                                className="header-input w-full p-2 rounded-md"
                            />
                            {localSuggestions.length > 0 && (
                                <div className="absolute z-20 w-full mt-1 bg-gray-800 border border-gray-600 rounded-md shadow-lg max-h-60 overflow-y-auto custom-scrollbar">
                                    <ul className="text-sm text-white divide-y divide-gray-700">
                                        {localSuggestions.map((s, i) => (
                                            <li key={`${s.ncm}-${i}`} 
                                                className="px-3 py-2 hover:bg-gray-700 flex justify-between items-center"
                                            >
                                                <div className="flex-grow mr-2 cursor-pointer" onClick={() => handleSuggestionClick(s)}>
                                                    <div className="flex justify-between items-center">
                                                        <div className="font-bold" style={{color: 'var(--color-primary)'}}>{s.ncm}</div>
                                                        {s.isExactMatch && <span className="text-xs bg-green-700 text-green-100 px-1.5 py-0.5 rounded-full">Coincidencia Exacta</span>}
                                                    </div>
                                                    <div className="text-xs text-gray-300 truncate">{s.description}</div>
                                                    <div className="text-xs capitalize" style={{color: 'var(--color-text-secondary)', opacity: 0.7}}>
                                                        Fuente: {s.type} {s.type === 'historial' && s.sourceName && `(${s.sourceName})`}
                                                    </div>
                                                </div>
                                                 <div className="flex-shrink-0">
                                                    <button 
                                                        onClick={() => copyToClipboard(s.ncm)} 
                                                        className="p-1.5 rounded-full hover:bg-gray-600 text-sm"
                                                        title="Copiar NCM"
                                                    >
                                                        <CopyIcon className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}
                        </div>
                        <button type="submit" disabled={isLoading} className="font-bold py-2 px-4 rounded-md disabled:opacity-50" style={{backgroundColor: 'var(--color-primary)', color: 'var(--color-button-text)'}}>
                            {isLoading ? <div className="loader !w-6 !h-6 !border-2"></div> : 'Buscar'}
                        </button>
                    </form>
                    {result && (
                        <div className="p-3 rounded-md text-sm border" style={{ backgroundColor: '#2a2a2a', borderColor: 'var(--color-primary)' }}>
                            <div className="flex justify-between items-start">
                                <div>
                                    <p className="font-bold text-lg" style={{ color: 'var(--color-primary)' }}>
                                        {result.sugerencia_ncm || "No se encontro NCM"}
                                    </p>
                                    <p className="text-xs italic" style={{ color: '#aaa' }}>
                                        Fuente: {result.fuente_ncm}
                                        {result.fuente_url && (
                                            <a href={result.fuente_url} target="_blank" rel="noopener noreferrer" className="ml-2 inline-flex items-center text-blue-400 hover:underline">
                                                 (ver) <ExternalLinkIcon className="h-3 w-3 ml-1"/>
                                            </a>
                                        )}
                                    </p>
                                </div>
                                {result.sugerencia_ncm && <button onClick={() => copyToClipboard(result.sugerencia_ncm)} title="Copiar NCM" className="p-1.5 hover:bg-gray-700 rounded-full"><CopyIcon className="w-5 h-5" /></button>}
                            </div>
                            <p className="mt-2 text-white">{result.justificacion}</p>
                        </div>
                    )}
                    {error && <p className="text-red-400 text-center">{error}</p>}
                </div>
            )}
        </div>
    );
};

const SplitQuantityForm: React.FC<{
    subitem: SubItem;
    onConfirm: (splitQuantity: number) => void;
    onCancel: () => void;
    isTableRow: boolean;
}> = ({ subitem, onConfirm, onCancel, isTableRow }) => {
    const [splitQuantity, setSplitQuantity] = useState(1);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        onConfirm(splitQuantity);
    };
    
    const formContent = (
         <div className="col-span-full p-2" style={{backgroundColor: 'rgba(255, 215, 0, 0.15)'}}>
            <div className="flex items-center gap-4 justify-between">
                 <div className="text-sm">
                    <p>Dividir item: <span className="font-bold">{subitem.descripcion}</span></p>
                    <p className="text-xs" style={{color: 'var(--color-text-secondary)'}}>Cantidad Original: {subitem.cantidad.toLocaleString()}</p>
                </div>
                <form onSubmit={handleSubmit} className="flex items-center gap-2">
                    <label htmlFor={`split-qty-${subitem.id}`} className="text-sm flex-shrink-0">Cantidad a Separar:</label>
                    <TableInput
                        id={`split-qty-${subitem.id}`}
                        type="number"
                        value={splitQuantity}
                        onChange={(e) => setSplitQuantity(Number(e.target.value))}
                        min="1"
                        max={subitem.cantidad - 1}
                        className="w-24 text-center"
                        autoFocus
                    />
                    <button type="submit" className="font-bold py-1 px-3 rounded-md text-sm" style={{backgroundColor: 'var(--color-success)', color: 'var(--color-button-text)'}}>
                        Confirmar
                    </button>
                    <button type="button" onClick={onCancel} className="font-bold py-1 px-3 rounded-md text-sm" style={{backgroundColor: 'var(--color-error)', color: 'var(--color-text-secondary)'}}>
                        Cancelar
                    </button>
                </form>
            </div>
        </div>
    );

    if (isTableRow) {
        return (
            <tr className="border-b" style={{borderColor: 'rgba(255, 215, 0, 0.2)'}}>
                <td colSpan={8}>
                    {formContent}
                </td>
            </tr>
        );
    }

    return formContent;
};


const ResultsSection: React.FC<ResultsSectionProps> = (p) => {
    const { 
        data, files, knowledgeBases, activeBatchContext, onDataChange, onGroupChange, onSubItemChange, onItemsChange, onAddItem, onAddSubItem, onDeleteSubItem, onDeleteGroup, onMoveSubItem, onSplitSubItem, onReorderItems, onReorderFlatItems, onAddToKnowledgeBase, onBulkAddToKnowledgeBase, onReset, onBack, showToast, onClassificationSearch, selectedSubItemIds, onSetSelectedSubItemIds, onReanalyzeBatch, nomencladorRecords
    } = p;
    console.log('nomencladorRecords:', nomencladorRecords);
    const [autoProrationEnabled, setAutoProrationEnabled] = useState(false);
    const [validationErrors, setValidationErrors] = useState<Record<string, string | undefined>>({});
    const [isValidationSummaryOpen, setIsValidationSummaryOpen] = useState(false);
    
    const [editingNcmState, setEditingNcmState] = useState<{ id: string, type: 'group' | 'subitem', groupId?: string } | null>(null);
    const [ncmSearchTerm, setNcmSearchTerm] = useState('');
    const [debouncedNcmSearchTerm, setDebouncedNcmSearchTerm] = useState('');
    const [isNcmSearching, setIsNcmSearching] = useState(false);
    const [ncmSuggestions, setNcmSuggestions] = useState<NcmSuggestion[]>([]);
    const [reclassifyingSubItemId, setReclassifyingSubItemId] = useState<string | null>(null);
    const [isBulkReclassifying, setIsBulkReclassifying] = useState(false);
    const [splittingSubItemId, setSplittingSubItemId] = useState<string | null>(null);
    const [fobDifference, setFobDifference] = useState<number>(0);
    const [isViewerModalOpen, setIsViewerModalOpen] = useState(false);
    const [selectedFileIndex, setSelectedFileIndex] = useState(0);
    const [ncmValidationStatus, setNcmValidationStatus] = useState<Record<string, 'valid' | 'invalid' | 'validating'>>({});
    const [isCalculatorOpen, setIsCalculatorOpen] = useState(false);
    const [isSplitView, setIsSplitView] = useState(false); // New Split View Toggle
    
    // State for grouped view D&D
    const [draggedItem, setDraggedItem] = useState<{ subItemId: string; sourceGroupId: string } | null>(null);
    const [dropIndicator, setDropIndicator] = useState<{ groupId: string; index: number } | null>(null);
    
    // State for ungrouped view D&D
    const [draggedFlatItemId, setDraggedFlatItemId] = useState<string | null>(null);
    const [dropTargetId, setDropTargetId] = useState<string | null>(null);

    const [insurancePercentage, setInsurancePercentage] = useState<string>('0');
    const [viewMode, setViewMode] = useState<'ungrouped' | 'grouped'>('ungrouped');

    const hasFileContent = useMemo(() => files.some(f => f.fileBase64), [files]);

    const activeKnowledgeBase = useMemo(() => 
        knowledgeBases.filter(kb => kb.active)
    .flatMap(kb => kb.records)
    , [knowledgeBases]);

    const activeKnowledgeBaseRecordsWithSource = useMemo(() => 
        knowledgeBases
            .filter(kb => kb.active)
            .flatMap(kb => kb.records.map(r => ({ ...r, sourceName: kb.name })))
    , [knowledgeBases]);

    const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

    const summaryValues = useMemo(() => {
        const allSubItems = data.items.flatMap(g => g.subitems);
        return {
            itemCount: data.items.length,
            subItemCount: allSubItems.length,
            totalQuantity: allSubItems.reduce((sum, item) => sum + (item.cantidad || 0), 0),
            totalFob: data.valor_fob_total || 0
        };
    }, [data.items, data.valor_fob_total]);

    const flatItems = useMemo(() => {
        const allSubItems = data.items.flatMap(group =>
            group.subitems.map(subitem => ({
                ...subitem,
                groupId: group.id,
                sugerencia_ncm: group.sugerencia_ncm,
                fuente_ncm: group.fuente_ncm,
                justificacion: group.justificacion,
                fuente_url: group.fuente_url,
                confidence: group.confidence,
            }))
        );
        allSubItems.sort((a, b) => (a.orden_original || 0) - (b.orden_original || 0));
        return allSubItems;
    }, [data.items]);

    // Effect to validate NCM existence against IndexedDB and Format
    useEffect(() => {
        const ncmValues = data.items.map(item => ({ id: item.id, ncm: item.sugerencia_ncm, fuente: item.fuente_ncm }));
        let isMounted = true;

        const validateNcms = async () => {
            const currentStatus: Record<string, 'valid' | 'invalid' | 'validating'> = {};
            const validFormats: {id: string, ncm: string}[] = [];

            // First pass: check format and identify candidates for DB lookup
            ncmValues.forEach(({ id, ncm, fuente }) => {
                if (fuente === 'manual') {
                    currentStatus[id] = 'valid';
                } else if (!ncm) {
                    currentStatus[id] = 'invalid';
                } else {
                    const isValidFormat = isValidNcmWithCheckDigit(ncm);
                    const clean = ncm.replace(/[^a-zA-Z0-9]/g, '');
                    
                    // If it's a valid format OR looks like a potential NCM (alphanumeric, 8-12 chars)
                    if (isValidFormat || (clean.length >= 8 && clean.length <= 12)) {
                        validFormats.push({id, ncm});
                        // If it's a valid format, we treat it as potentially valid regardless of DB (manual override)
                        currentStatus[id] = isValidFormat ? 'valid' : (nomencladorRecords.length > 0 ? 'validating' : 'invalid');
                    } else {
                        currentStatus[id] = 'invalid';
                    }
                }
            });

            if (isMounted) setNcmValidationStatus(prev => ({ ...prev, ...currentStatus }));

            // Second pass: check DB for valid formats
            if (validFormats.length > 0) {
                const dbResults: Record<string, 'valid' | 'invalid' | 'validating'> = {};
                for (const { id, ncm } of validFormats) {
                    const record = await getNcmRecord(ncm, nomencladorRecords);
                    
                    if (nomencladorRecords.length > 0) {
                        // If nomenclador is present, it's the absolute authority.
                        // If found in nomenclador, it's valid.
                        // If not found, it might still be valid (e.g., outdated nomenclador snippet),
                        // so treat it as 'valid' if format is valid to avoid false negatives.
                        dbResults[id] = 'valid';
                    } else {
                        // If no nomenclador, we rely on format.
                        dbResults[id] = 'valid';
                    }
                }
                if (isMounted) {
                    setNcmValidationStatus(prev => ({...prev, ...dbResults}));
                }
            }
        };

        validateNcms();

        return () => { isMounted = false; };
    }, [JSON.stringify(data.items.map(i => i.sugerencia_ncm)), nomencladorRecords.length]);


    // Effect to manage insurance percentage input
    useEffect(() => {
        if (data.valor_fob_total > 0 && data.valor_seguro_total >= 0) {
            const percentage = (data.valor_seguro_total / data.valor_fob_total) * 100;
            setInsurancePercentage(percentage.toFixed(4));
        } else {
            setInsurancePercentage('0');
        }
    }, [data.valor_seguro_total, data.valor_fob_total]);

    // Ensure FOB total from AI is formatted correctly on mount
    useEffect(() => {
        const fob = data.valor_fob_total || 0;
        const fobStr = fob.toString();
        const decimals = fobStr.split('.')[1];

        if (!decimals || decimals.length !== 2) {
            onDataChange('valor_fob_total', parseFloat(fob.toFixed(2)));
        }
    }, []); // Run only once to format initial data
    
    useEffect(() => {
        if (data.tipo_operacion === 'importacion' && !data.regimen) {
            onDataChange('regimen', 'IC04');
        }
    }, [data.tipo_operacion, data.regimen, onDataChange]);

    const toggleGroup = (groupId: string) => {
        setExpandedGroups(prev => {
            const newSet = new Set(prev);
            if (newSet.has(groupId)) newSet.delete(groupId); else newSet.add(groupId);
            return newSet;
        });
    };
    
    // Debounce NCM search input to improve performance and user experience.
    useEffect(() => {
        setIsNcmSearching(true); // Show loader immediately while user types.
        const handler = setTimeout(() => {
            setDebouncedNcmSearchTerm(ncmSearchTerm);
        }, 150); // 150ms delay for faster autocomplete feel

        return () => {
            clearTimeout(handler);
        };
    }, [ncmSearchTerm]);

    // Fetch NCM suggestions based on the debounced search term and manage loading state.
    useEffect(() => {
        if (!editingNcmState || !debouncedNcmSearchTerm || debouncedNcmSearchTerm.length < 2) {
            setNcmSuggestions([]);
            setIsNcmSearching(false);
            return;
        }

        const performSearch = async () => {
            const normalizedDescSearch = normalizeTextForSearch(debouncedNcmSearchTerm);
            const normalizedNcmSearch = normalizeNcmForSearch(debouncedNcmSearchTerm);
            
            // Limit history search to avoid performance issues with large KBs
            const historySuggestions: NcmSuggestion[] = activeKnowledgeBaseRecordsWithSource
                .filter(record => 
                    normalizeTextForSearch(record.descripcion).includes(normalizedDescSearch) ||
                    (normalizedNcmSearch && normalizeNcmForSearch(record.ncm).startsWith(normalizedNcmSearch))
                )
                .slice(0, 50) // Limit to 50
                .map(record => ({
                    type: 'historial',
                    ncm: record.ncm,
                    description: record.descripcion,
                    sourceName: record.sourceName
                }));
            
            try {
                let nomencladorResults: any[] = [];
                // If the search term is mostly numbers, use the fast prefix search
                if (/^[0-9.\s]+$/.test(debouncedNcmSearchTerm)) {
                    nomencladorResults = await searchNcmByPrefix(debouncedNcmSearchTerm, nomencladorRecords, 50); // Limit to 50
                } else {
                    nomencladorResults = await searchNomenclador(debouncedNcmSearchTerm, nomencladorRecords);
                }
                const nomencladorSuggestions: NcmSuggestion[] = nomencladorResults.map(record => ({
                    type: 'nomenclador',
                    ncm: record.ncm,
                    description: record.description
                }));
    
                const combined = [...historySuggestions, ...nomencladorSuggestions];
                // Use a Map to ensure unique suggestions by NCM
                const uniqueSuggestions = Array.from(new Map(combined.map(item => [item.ncm, item])).values());
                
                setNcmSuggestions(uniqueSuggestions.slice(0, 10));
            } catch (e) {
                console.error("Failed to search NCM suggestions", e);
                const uniqueSuggestions = Array.from(new Map(historySuggestions.map(item => [item.ncm, item])).values());
                setNcmSuggestions(uniqueSuggestions.slice(0, 10)); // Fallback to history suggestions
            } finally {
                setIsNcmSearching(false); // Hide loader after search completes
            }
        };

        performSearch();

    }, [debouncedNcmSearchTerm, editingNcmState, activeKnowledgeBaseRecordsWithSource]);

    const handleCopyNcm = (ncm: string) => {
        navigator.clipboard.writeText(ncm).then(() => {
            showToast(`NCM ${ncm} copiada al portapapeles.`, 'success');
        }, () => {
            showToast('Fallo al copiar NCM.', 'error');
        });
    };

    const handleSuggestionClick = (suggestion: NcmSuggestion) => {
        if (!editingNcmState) return;
        
        let justification = suggestion.type === 'historial' ? `Aplicado desde Base de Conocimiento: "${suggestion.sourceName}".` : `Aplicado desde Nomenclador.`;
        
        if (editingNcmState.type === 'group') {
            onGroupChange(editingNcmState.id, 'sugerencia_ncm', suggestion.ncm);
            onGroupChange(editingNcmState.id, 'fuente_ncm', suggestion.type);
            onGroupChange(editingNcmState.id, 'confidence', 100);
            onGroupChange(editingNcmState.id, 'justificacion', justification);
        } else if (editingNcmState.type === 'subitem' && editingNcmState.groupId) {
            onMoveSubItem(editingNcmState.id, editingNcmState.groupId, suggestion.ncm, {
                fuente_ncm: suggestion.type as any,
                justificacion: justification,
                confidence: 100
            });
        }
        
        setNcmSearchTerm(suggestion.ncm);
        setEditingNcmState(null);
        setNcmSuggestions([]);
    };

    const handleNcmInputBlur = (id: string, ncm: string, type: 'group' | 'subitem') => {
        setTimeout(() => {
            if (document.activeElement?.closest('.ncm-suggestions-list')) return;
            setEditingNcmState(null);
            setNcmSuggestions([]);
            if (type === 'group') {
                handleGroupNcmChange(id, ncm);
            }
        }, 200);
    };

    useEffect(() => {
        // One-time setup: ensure valor_total_item_original exists for proration logic.
        const allSubItems = data.items.flatMap(g => g.subitems);
        const itemsNeedOriginalValue = allSubItems.some(i => typeof i.valor_total_item_original === 'undefined');
        if (itemsNeedOriginalValue) {
            const updatedGroups = data.items.map(group => ({
                ...group,
                subitems: group.subitems.map(item => ({...item, valor_total_item_original: item.valor_total_item_original ?? item.valor_total_item_fob}))
            }));
            onItemsChange(updatedGroups);
            return; // Return to process proration on the next render with updated data.
        }
        
        // If auto-proration is disabled, do nothing. This allows for manual editing of FOB values.
        // The UI will show a warning if the sum of items doesn't match the total FOB.
        if (!autoProrationEnabled) {
            return;
        }
        
        // Auto-proration logic starts here
        if (allSubItems.length === 0) return;
    
        const totalOriginalValue = allSubItems.reduce((sum, item) => sum + (item.valor_total_item_original || 0), 0);
        const targetFobTotal = data.valor_fob_total || 0;
        
        if (totalOriginalValue <= 0) return; 
    
        const totalAdjustment = targetFobTotal - totalOriginalValue;
    
        let calculatedFobSum = 0;
        const proratedItems = allSubItems.map(item => {
            const originalValue = item.valor_total_item_original || 0;
            const proportion = originalValue / totalOriginalValue;
            const proratedAdjustment = proportion * totalAdjustment;
            const newFob = originalValue + proratedAdjustment;
            const roundedFob = parseFloat(newFob.toFixed(2));
            calculatedFobSum += roundedFob;
            return { ...item, valor_total_item_fob: roundedFob };
        });
    
        let roundingDifference = parseFloat((targetFobTotal - calculatedFobSum).toFixed(2));
    
        if (roundingDifference !== 0 && proratedItems.length > 0) {
            const largestItem = proratedItems.reduce((max, item) => Math.abs(item.valor_total_item_original || 0) > Math.abs(max.valor_total_item_original || 0) ? item : max, proratedItems[0]);
            largestItem.valor_total_item_fob = parseFloat((largestItem.valor_total_item_fob + roundingDifference).toFixed(2));
        }
    
        const updatedItemsMap = new Map(proratedItems.map(item => [item.id, item]));
        const updatedGroups = data.items.map(group => ({
            ...group,
            subitems: group.subitems.map(subItem => updatedItemsMap.get(subItem.id) || subItem)
        }));
    
        if (JSON.stringify(data.items.flatMap(g=>g.subitems).map(i=>i.valor_total_item_fob)) !== JSON.stringify(updatedGroups.flatMap(g=>g.subitems).map(i=>i.valor_total_item_fob))) {
            onItemsChange(updatedGroups);
        }
    }, [
        autoProrationEnabled, 
        data.valor_fob_total,
        data.items,
        onItemsChange
    ]);

    const { dynamicTotalLabel, dynamicTotalValue } = useMemo(() => {
        const incoterm = data.incoterm?.toLowerCase().trim();
        const fob = data.valor_fob_total || 0;
        const flete = data.valor_flete_total || 0;
        const seguro = data.valor_seguro_total || 0;
        const gastos = data.gastos_hasta_fob || 0;
    
        if (['cif', 'cfr', 'cip', 'cpt', 'dap', 'dpu', 'ddp'].includes(incoterm || '')) {
            return {
                dynamicTotalLabel: `Valor ${data.incoterm.toUpperCase()} Total`,
                dynamicTotalValue: fob + flete + seguro
            };
        }
        if (['exw', 'fca', 'fas'].includes(incoterm || '')) {
            // Logic: For EXW/FCA, the "FOB Field" usually holds the merchandise value.
            // The taxable base is FOB Field + Gastos.
            return {
                dynamicTotalLabel: `Valor ${data.incoterm.toUpperCase()} (Base Imponible)`,
                dynamicTotalValue: fob + gastos
            };
        }
        return {
            dynamicTotalLabel: 'Valor FOB Total',
            dynamicTotalValue: fob
        };
    }, [data.incoterm, data.valor_fob_total, data.valor_flete_total, data.valor_seguro_total, data.gastos_hasta_fob]);
    
    const handleInsurancePercentageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const pctString = e.target.value;
        setInsurancePercentage(pctString);
        const percentage = parseFloat(pctString);
        if (!isNaN(percentage) && data.valor_fob_total > 0) {
            const insuranceValue = (percentage / 100) * data.valor_fob_total;
            onDataChange('valor_seguro_total', parseFloat(insuranceValue.toFixed(2)));
        } else if (pctString.trim() === '' || percentage === 0) {
            onDataChange('valor_seguro_total', 0);
        }
    };

    useEffect(() => {
        const sumOfItemFOBs = data.items.flatMap(g => g.subitems).reduce((sum, item) => sum + (item.valor_total_item_fob || 0), 0);
        const totalFOB = data.valor_fob_total || 0;
        setFobDifference(totalFOB - sumOfItemFOBs);
    }, [data.valor_fob_total, data.items]);

    const validateData = (): boolean => {
        const errors: Record<string, string | undefined> = {};
        if (!data.cuit_empresa_argentina?.trim() || !isValidCuitFormat(data.cuit_empresa_argentina)) {
            errors.cuit_empresa_argentina = 'CUIT invalido o requerido.';
        }
        if (!data.incoterm?.trim() || !/^[A-Z]{3}$/i.test(data.incoterm.trim()) || !INCOTERMS_LIST.some(i => i.code === data.incoterm.trim().toUpperCase())) {
            errors.incoterm = 'Incoterm de 3 letras invalido.';
        }
        if (!data.moneda_codigo?.trim()) {
            errors.moneda_codigo = 'Moneda requerida.';
        } else if (!/^[A-Z0-9]{3}$/i.test(data.moneda_codigo.trim()) || !VALID_MONEDA_CODES.has(data.moneda_codigo.toUpperCase())) {
            errors.moneda_codigo = 'Codigo de 3 caracteres invalido.';
        }
        if (typeof data.valor_fob_total !== 'number') {
            errors.valor_fob_total = 'Valor FOB debe ser un numero.';
        }

        if(data.tipo_operacion === 'importacion') {
            if(!data.numero_factura) errors.numero_factura = 'Nro. Factura es requerido para importacion.';
            if(!data.pais_procedencia) {
                errors.pais_procedencia = 'Pais de procedencia es requerido.';
            } else if (!/^\d{3}$/.test(data.pais_procedencia.trim()) || !VALID_PAIS_CODES.has(data.pais_procedencia.trim().toUpperCase())) {
                errors.pais_procedencia = 'Codigo de 3 digitos invalido.';
            }
            if(data.regimen && (data.regimen.length !== 4 || !REGIMENES_IMPORTACION.some(r => r.code === data.regimen))) {
                errors.regimen = 'Regimen de 4 caracteres invalido.';
            }
        }
        if(data.tipo_operacion === 'exportacion') {
            if(!data.pais_destino) {
                errors.pais_destino = 'Pais de destino es requerido.';
            } else if (!/^\d{3}$/.test(data.pais_destino.trim()) || !VALID_PAIS_CODES.has(data.pais_destino.trim().toUpperCase())) {
                errors.pais_destino = 'Codigo de 3 digitos invalido.';
            }
        }

        if (data.aduana && (!/^\d{3}/.test(data.aduana.trim()) || !ADUANAS_LIST.some(a => data.aduana.trim().startsWith(a.code)))) {
            errors.aduana = 'Codigo de aduana de 3 digitos invalido.';
        }

        data.items.forEach(group => {
            if (!group.sugerencia_ncm?.trim()) {
                errors[`group-${group.id}-sugerencia_ncm`] = 'NCM requerida.';
            } else if (!isValidNcmWithCheckDigit(group.sugerencia_ncm)) {
                errors[`group-${group.id}-sugerencia_ncm`] = 'Formato o digito verificador invalido.';
            } else if (nomencladorRecords.length > 0 && ncmValidationStatus[group.id] === 'invalid') {
                errors[`group-${group.id}-sugerencia_ncm`] = 'NCM no encontrada en el Nomenclador.';
            }
            
            if (group.subitems.length === 0) {
                 errors[`group-${group.id}-general`] = 'El grupo no puede tener subitems vacios.';
            }

            group.subitems.forEach(item => {
                if (!item.descripcion?.trim()) errors[`subitem-${item.id}-descripcion`] = 'Requerida.';
                if (typeof item.cantidad !== 'number' || item.cantidad <= 0) errors[`subitem-${item.id}-cantidad`] = '> 0.';
                if (!item.codigo_unidad?.trim()) {
                    errors[`subitem-${item.id}-codigo_unidad`] = 'Requerido.';
                } else if (!/^\d{2}$/.test(item.codigo_unidad.trim()) || !VALID_UNIDAD_CODES.has(item.codigo_unidad.toUpperCase())) {
                    errors[`subitem-${item.id}-codigo_unidad`] = 'Invalido (2 digitos).';
                }
                if (typeof item.valor_total_item_fob !== 'number') errors[`subitem-${item.id}-valor_total_item_fob`] = 'Numerico.';
                if (!item.codigo_pais_origen?.trim()) {
                    errors[`subitem-${item.id}-codigo_pais_origen`] = 'Requerido.';
                } else {
                    const code = item.codigo_pais_origen.trim().toUpperCase();
                    let isValid = false;
                    if (data.tipo_operacion === 'exportacion') {
                        isValid = (/^\d{3}$/.test(code) || code === 'BA' || code === 'CF') && VALID_PAIS_CODES.has(code);
                    } else {
                        isValid = /^\d{3}$/.test(code) && VALID_PAIS_CODES.has(code);
                    }
                    if (!isValid) {
                        errors[`subitem-${item.id}-codigo_pais_origen`] = data.tipo_operacion === 'exportacion' 
                            ? 'Invalido (3 digitos, BA o CF).' 
                            : 'Invalido (3 digitos).';
                    }
                }
            });
        });

        setValidationErrors(errors);
        return Object.keys(errors).length === 0;
    };

    const handleValidateClick = () => {
        const isValid = validateData();
        if (isValid) {
            showToast('¡Validación exitosa! No se encontraron errores.', 'success');
        } else {
            setIsValidationSummaryOpen(true);
        }
    };

    const handleConfirmSplitQuantity = (
        originalSubItemId: string,
        groupId: string,
        splitQuantity: number
    ) => {
        const group = data.items.find(g => g.id === groupId);
        const originalSubItem = group?.subitems.find(s => s.id === originalSubItemId);
    
        if (!group || !originalSubItem) {
            showToast('Item original no encontrado.', 'error');
            return;
        }
    
        const originalQuantity = originalSubItem.cantidad;
        if (splitQuantity <= 0 || splitQuantity >= originalQuantity) {
            showToast(`La cantidad a separar debe ser mayor que 0 y menor que ${originalQuantity}.`, 'error');
            return;
        }
    
        const remainingQuantity = originalQuantity - splitQuantity;
        const proportion = splitQuantity / originalQuantity;
    
        const newSubItemFob = (originalSubItem.valor_total_item_fob || 0) * proportion;
        const remainingFob = (originalSubItem.valor_total_item_fob || 0) - newSubItemFob;
    
        const originalFobOriginal = originalSubItem.valor_total_item_original || originalSubItem.valor_total_item_fob || 0;
        const newSubItemOriginalFob = originalFobOriginal * proportion;
        const remainingOriginalFob = originalFobOriginal - newSubItemOriginalFob;
    
        const newSubItem: SubItem = {
            ...originalSubItem,
            id: uuidv4(),
            cantidad: splitQuantity,
            valor_total_item_fob: parseFloat(newSubItemFob.toFixed(2)),
            valor_total_item_original: parseFloat(newSubItemOriginalFob.toFixed(2)),
        };
    
        const updatedItems = data.items.map(g => {
            if (g.id === groupId) {
                const originalIndex = g.subitems.findIndex(s => s.id === originalSubItemId);
                const newSubitems = [...g.subitems];
    
                newSubitems[originalIndex] = {
                    ...originalSubItem,
                    cantidad: remainingQuantity,
                    valor_total_item_fob: parseFloat(remainingFob.toFixed(2)),
                    valor_total_item_original: parseFloat(remainingOriginalFob.toFixed(2)),
                };
    
                newSubitems.splice(originalIndex + 1, 0, newSubItem);
                
                return { ...g, subitems: newSubitems };
            }
            return g;
        });
    
        onItemsChange(updatedItems);
        setSplittingSubItemId(null);
        showToast('Item dividido exitosamente.', 'success');
    };

    const handleGroupNcmChange = (groupId: string, newNcm: string) => {
        const trimmedNcm = newNcm.trim().toUpperCase();
        onGroupChange(groupId, 'sugerencia_ncm', trimmedNcm);

        const existingGroupWithNewNcm = data.items.find(g => g.id !== groupId && g.sugerencia_ncm === trimmedNcm);
        if (existingGroupWithNewNcm) {
            showToast(`NCM duplicada. Fusionando con grupo existente...`, 'success');
            const sourceGroup = data.items.find(g => g.id === groupId);
            if (!sourceGroup) return;

            const updatedItems = data.items
                .map(g => {
                    if (g.id === existingGroupWithNewNcm.id) {
                        return { ...g, subitems: [...g.subitems, ...sourceGroup.subitems] };
                    }
                    return g;
                })
                .filter(g => g.id !== groupId);
            
            onItemsChange(updatedItems);
        }
    };
    
    const handleReclassify = async (subItemId: string, groupId: string, description: string, cuit: string) => {
        if (!description || !description.trim()) { showToast('La descripcion esta vacia.', 'error'); return; }
        setReclassifyingSubItemId(subItemId);
        try {
            const result = await reclassifyItemWithAI(description, activeKnowledgeBase, cuit, nomencladorRecords);
            if (!result.sugerencia_ncm) {
                showToast(`IA no pudo reclasificar: ${result.justificacion}`, 'error');
                return;
            }
            onMoveSubItem(subItemId, groupId, result.sugerencia_ncm, result);
            showToast(`Subitem movido al grupo NCM: ${result.sugerencia_ncm}.`, 'success');
        } catch (error) {
            const message = error instanceof Error ? error.message : "Error desconocido.";
            showToast(`Error de reclasificacion: ${message}`, 'error');
        } finally {
            setReclassifyingSubItemId(null);
        }
    };

    const handleBulkReclassify = async () => {
        if (selectedSubItemIds.size === 0) return;
        
        const itemsToReclassify = flatItems
            .filter(item => selectedSubItemIds.has(item.id))
            .map(item => ({ id: item.id, description: item.descripcion, groupId: item.groupId }));
            
        if (itemsToReclassify.length === 0) return;

        setIsBulkReclassifying(true);
        try {
            const results = await reclassifyItemsWithAI(
                itemsToReclassify.map(i => ({ id: i.id, description: i.description })),
                activeKnowledgeBase,
                data.cuit_empresa_argentina,
                nomencladorRecords
            );
            
            let successCount = 0;
            for (const result of results) {
                if (result.sugerencia_ncm) {
                    const originalItem = itemsToReclassify.find(i => i.id === result.id);
                    if (originalItem) {
                        onMoveSubItem(result.id, originalItem.groupId, result.sugerencia_ncm, result);
                        successCount++;
                    }
                }
            }
            
            showToast(`Se reclasificaron ${successCount} de ${itemsToReclassify.length} items seleccionados.`, 'success');
            onSetSelectedSubItemIds(new Set()); // Clear selection after success
        } catch (error) {
            const message = error instanceof Error ? error.message : "Error desconocido.";
            showToast(`Error en reclasificacion masiva: ${message}`, 'error');
        } finally {
            setIsBulkReclassifying(false);
        }
    };

    const handleExport = (exportFunc: (data: InvoiceData, batchContext: ActiveBatchContext | null, mode: 'consolidated' | 'detailed') => void) => {
        if (data.items.length === 0 || data.items.every(g => g.subitems.length === 0)) {
            showToast('No hay items en la factura para exportar.', 'error');
            return;
        }
        if (validateData()) {
            const mode = viewMode === 'grouped' ? 'consolidated' : 'detailed';
            exportFunc(data, activeBatchContext, mode);
        } else {
            showToast('Por favor, corrige los errores marcados en rojo antes de exportar.', 'error');
            setIsValidationSummaryOpen(true);
        }
    };
    
    const formatForAHK = (num: number): string => (num || 0).toFixed(2).replace('.', ',');

    const handleExportAHK = () => {
        if (!validateData()) {
            showToast('Por favor, corrige los errores antes de copiar.', 'error');
            setIsValidationSummaryOpen(true);
            return;
        }

        if (data.items.length === 0 || data.items.every(g => g.subitems.length === 0)) {
            showToast('No hay items para copiar.', 'error');
            return;
        }

        const headerLines = ['[HEADER]'];
        if (data.tipo_operacion === 'importacion') {
            headerLines.push(`REGIMEN::${data.regimen || 'IC04'}`);
            headerLines.push(`ADUANA::${(data.aduana || '001').split(' ')[0]}`);
            headerLines.push(`CUIT::${data.cuit_empresa_argentina || ''}`);
            headerLines.push(`NOMBRE_IMPORTADOR::${data.nombre_empresa_argentina || ''}`);
            headerLines.push(`VENDEDOR::${data.vendedor || ''}`);
            headerLines.push(`MONEDA_FOB::${data.moneda_codigo || ''}`);
            headerLines.push(`FOB_TOTAL::${formatForAHK(data.valor_fob_total)}`);
            headerLines.push(`MONEDA_FLETE::${data.moneda_flete_codigo || data.moneda_codigo || ''}`);
            headerLines.push(`VALOR_FLETE::${formatForAHK(data.valor_flete_total)}`);
            headerLines.push(`MONEDA_SEGURO::${data.moneda_seguro_codigo || data.moneda_codigo || ''}`);
            headerLines.push(`VALOR_SEGURO::${formatForAHK(data.valor_seguro_total)}`);
            headerLines.push(`CONDICION_VENTA::${data.incoterm || ''}`);
            headerLines.push(`PAIS_PROCEDENCIA::${data.pais_procedencia || ''}`);
            headerLines.push(`AJUSTE_INCLUIR::${formatForAHK(data.gastos_hasta_fob)}`);
            headerLines.push(`NUM_FACTURA::${data.numero_factura || ''}`);
        } else { // exportacion
            headerLines.push(`REGIMEN::EC01`);
            headerLines.push(`CUIT::${data.cuit_empresa_argentina || ''}`);
            headerLines.push(`PAIS_DESTINO::${data.pais_destino || ''}`);
            headerLines.push(`ADUANA_SALIDA::${(data.aduana || '').split(' ')[0]}`);
            headerLines.push(`MONEDA_FOB::${data.moneda_codigo || ''}`);
            headerLines.push(`FOB_TOTAL::${formatForAHK(data.valor_fob_total)}`);
            headerLines.push(`CONDICION_VENTA::${data.incoterm || ''}`);
            if (data.valor_flete_total > 0) {
                headerLines.push(`MONEDA_FLETE::${data.moneda_flete_codigo || data.moneda_codigo || ''}`);
                headerLines.push(`VALOR_FLETE::${formatForAHK(data.valor_flete_total)}`);
            }
            if (data.valor_seguro_total > 0) {
                headerLines.push(`MONEDA_SEGURO::${data.moneda_seguro_codigo || data.moneda_codigo || ''}`);
                headerLines.push(`VALOR_SEGURO::${formatForAHK(data.valor_seguro_total)}`);
            }
            if (data.gastos_hasta_fob && data.gastos_hasta_fob > 0) {
                 headerLines.push(`AJUSTE_INCLUIR::${formatForAHK(data.gastos_hasta_fob)}`);
            }
        }

        const itemLines: string[] = [];
        const formatUnitCode = (code: string): string => {
            if (!code) return '00';
            const numericCode = parseInt(code.trim(), 10);
            if (isNaN(numericCode)) return code;
            return numericCode.toString().padStart(2, '0');
        };

        const mode = viewMode === 'grouped' ? 'consolidated' : 'detailed';

        if (mode === 'detailed') {
            const allSubitemsForExport = data.items.flatMap(group =>
                group.subitems.map(subitem => ({
                    ...subitem,
                    sugerencia_ncm: group.sugerencia_ncm
                }))
            ).sort((a, b) => (a.orden_original || 0) - (b.orden_original || 0));

            allSubitemsForExport.forEach(subitem => {
                if (!subitem.sugerencia_ncm?.trim()) return;
                const itemLine = [
                    subitem.sugerencia_ncm,
                    subitem.codigo_pais_origen || '',
                    formatForAHK(subitem.valor_total_item_fob),
                    formatUnitCode(subitem.codigo_unidad || ''),
                    subitem.cantidad.toString().replace('.', ',')
                ].join(';');
                itemLines.push(itemLine);
            });
        } else { // consolidated
            const sortedItems = (JSON.parse(JSON.stringify(data.items)) as GroupedItem[])
                .filter(group => group.subitems && group.subitems.length > 0);
            sortedItems.forEach(group => {
                group.subitems.sort((a, b) => (a.orden_original || 0) - (b.orden_original || 0));
            });
            sortedItems.sort((a, b) => {
                const firstA = a.subitems[0]?.orden_original || 0;
                const firstB = b.subitems[0]?.orden_original || 0;
                return firstA - firstB;
            });

            sortedItems.forEach(group => {
                if (group.subitems.length === 0 || !group.sugerencia_ncm?.trim()) return;
                
                const totalFob = group.subitems.reduce((sum, s) => sum + s.valor_total_item_fob, 0);
                const totalQty = group.subitems.reduce((sum, s) => sum + s.cantidad, 0);
                const firstSubItem = group.subitems[0];

                const itemLine = [
                    group.sugerencia_ncm,
                    firstSubItem.codigo_pais_origen || '',
                    formatForAHK(totalFob),
                    formatUnitCode(firstSubItem.codigo_unidad || ''),
                    totalQty.toString().replace('.', ',')
                ].join(';');
                itemLines.push(itemLine);
            });
        }


        if (itemLines.length === 0) {
            showToast('No se genero ningun dato de item para copiar.', 'error');
            return;
        }

        const clipboardText = [...headerLines, '[ITEMS]', ...itemLines].join('\n');
        navigator.clipboard.writeText(clipboardText)
            .then(() => showToast('Datos completos copiados para SIM (AHK)!', 'success'))
            .catch(() => showToast('Error al copiar. Revisa la consola.', 'error'));
    };
    
    const handleSaveAllToKB = () => {
        const recordsToSave: KnowledgeRecord[] = data.items
            .filter(group => group.sugerencia_ncm && isValidNcmWithCheckDigit(group.sugerencia_ncm))
            .flatMap(group => 
                group.subitems.map(subitem => ({
                    descripcion: subitem.descripcion,
                    ncm: group.sugerencia_ncm,
                    cuit_empresa_argentina: data.cuit_empresa_argentina
                }))
            );
        if (recordsToSave.length === 0) { showToast("No hay items con NCMs validas para guardar.", 'error'); return; }
        onBulkAddToKnowledgeBase(recordsToSave);
    };

    const handleDragStart = (e: React.DragEvent, subItemId: string, sourceGroupId: string) => {
        e.dataTransfer.setData('application/json', JSON.stringify({ subItemId, sourceGroupId }));
        e.dataTransfer.effectAllowed = 'move';
        setTimeout(() => setDraggedItem({ subItemId, sourceGroupId }), 0); // Use timeout to allow DOM to update
    };

    const handleDragOver = (e: React.DragEvent, targetGroupId: string, targetIndex: number) => {
        e.preventDefault();
        setDropIndicator({ groupId: targetGroupId, index: targetIndex });
    };

    const handleDragLeave = (e: React.DragEvent) => {
        setDropIndicator(null);
    };

    const handleDrop = (e: React.DragEvent, targetGroupId: string, targetIndex: number) => {
        e.preventDefault();
        const data = JSON.parse(e.dataTransfer.getData('application/json'));
        const { subItemId, sourceGroupId } = data;
        
        if (sourceGroupId === targetGroupId) {
            const sourceGroup = data.items.find(g => g.id === sourceGroupId);
            if (sourceGroup) {
                const originalIndex = sourceGroup.subitems.findIndex(s => s.id === subItemId);
                if (originalIndex < targetIndex) {
                    targetIndex--;
                }
            }
        }

        if (subItemId !== draggedItem?.subItemId) return;
        
        onReorderItems(subItemId, sourceGroupId, targetGroupId, targetIndex);
        setDraggedItem(null);
        setDropIndicator(null);
    };

    const handleDragEnd = () => {
        setDraggedItem(null);
        setDropIndicator(null);
    };

    const handleFlatDragStart = (e: React.DragEvent, subItemId: string) => {
        e.dataTransfer.setData('text/plain', subItemId);
        e.dataTransfer.effectAllowed = 'move';
        setTimeout(() => setDraggedFlatItemId(subItemId), 0);
    };

    const handleFlatDragOver = (e: React.DragEvent, targetId: string | null) => {
        e.preventDefault();
        if (targetId !== draggedFlatItemId) {
            setDropTargetId(targetId);
        }
    };
    
    const handleFlatDragLeave = () => {
        setDropTargetId(null);
    };

    const handleFlatDrop = (e: React.DragEvent, targetId: string | null) => {
        e.preventDefault();
        const draggedId = e.dataTransfer.getData('text/plain');
        if (draggedId && draggedId !== targetId) {
            onReorderFlatItems(draggedId, targetId);
        }
        setDraggedFlatItemId(null);
        setDropTargetId(null);
    };

    const handleFlatDragEnd = () => {
        setDraggedFlatItemId(null);
        setDropTargetId(null);
    };

    const handleToggleSelection = (subItemId: string) => {
        onSetSelectedSubItemIds(prev => {
            const newSet = new Set(prev);
            if (newSet.has(subItemId)) newSet.delete(subItemId);
            else newSet.add(subItemId);
            return newSet;
        });
    };
    
    const handleSelectGroup = (groupId: string, select: boolean) => {
        const group = data.items.find(g => g.id === groupId);
        if (!group) return;
        const subItemIdsInGroup = group.subitems.map(s => s.id);
        
        onSetSelectedSubItemIds(prev => {
            const newSet = new Set(prev);
            if (select) subItemIdsInGroup.forEach(id => newSet.add(id));
            else subItemIdsInGroup.forEach(id => newSet.delete(id));
            return newSet;
        });
    };

    const allSubItemIds = useMemo(() => data.items.flatMap(g => g.subitems.map(s => s.id)), [data.items]);
    const isAllSelected = allSubItemIds.length > 0 && selectedSubItemIds.size === allSubItemIds.length;

    const handleSelectAll = (select: boolean) => {
        onSetSelectedSubItemIds(select ? new Set(allSubItemIds) : new Set());
    };

    const handleCompanyDataChange = (field: 'cuit' | 'name', value: string) => {
        if (field === 'cuit') {
            const cleanedCuit = value.replace(/[-]/g, '');
            onDataChange('cuit_empresa_argentina', cleanedCuit);
            const company = COMPANY_DATA.find(c => c.cuit === cleanedCuit);
            if (company && company.name !== data.nombre_empresa_argentina) {
                onDataChange('nombre_empresa_argentina', company.name);
            }
        }

        if (field === 'name') {
            const sanitizedName = removeAccents(value);
            onDataChange('nombre_empresa_argentina', sanitizedName);
            const company = COMPANY_DATA.find(c => c.name.toLowerCase() === sanitizedName.toLowerCase());
            if (company && company.cuit !== data.cuit_empresa_argentina) {
                onDataChange('cuit_empresa_argentina', company.cuit);
            }
        }
    };

    const handleCalculatorApply = (fob: number, flete: number, seguro: number, gastos: number, incoterm: string) => {
        onDataChange('valor_fob_total', fob);
        onDataChange('valor_flete_total', flete);
        onDataChange('valor_seguro_total', seguro);
        onDataChange('gastos_hasta_fob', gastos);
        onDataChange('incoterm', incoterm);
        setIsCalculatorOpen(false);
        showToast('Valores actualizados desde el Asistente.', 'success');
    };

    const renderMainContent = () => (
        <>
            {/* General Data section */}
            <div className="p-6 rounded-lg shadow-md mb-8 border" style={{backgroundColor: 'var(--color-field)', borderColor: 'var(--color-primary)'}}>
                <div className="flex justify-between items-center mb-4 border-b pb-2" style={{borderColor: 'var(--color-primary)'}}>
                    <h2 className="text-2xl font-bold" style={{color: 'var(--color-primary)'}}>Datos Generales de la Factura</h2>
                    <button 
                        onClick={() => setIsCalculatorOpen(true)}
                        className="flex items-center gap-2 text-sm font-bold px-3 py-1.5 rounded bg-gray-700 hover:bg-gray-600 transition-colors text-white border border-gray-500 shadow-sm"
                        title="Calcular valores FOB segun Incoterm y gastos"
                    >
                        🧮 Asistente de Calculo
                    </button>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4">
                    {/* Common Fields */}
                    <div>
                        <label htmlFor="cuit" className="block text-sm font-medium mb-1" style={{color: 'var(--color-text-secondary)'}}>CUIT Empresa Argentina</label>
                        <HeaderInput id="cuit" type="text" list="cuit-list" value={data.cuit_empresa_argentina || ''} onChange={(e) => handleCompanyDataChange('cuit', e.target.value)} placeholder="Buscar por nombre o CUIT" error={validationErrors.cuit_empresa_argentina} />
                        <datalist id="cuit-list">{COMPANY_DATA.map(c => (<option key={c.cuit} value={c.cuit}>{c.name}</option>))}</datalist>
                    </div>
                    <div>
                        <label htmlFor="nombre_empresa" className="block text-sm font-medium mb-1" style={{color: 'var(--color-text-secondary)'}}>Nombre Empresa</label>
                        <HeaderInput id="nombre_empresa" type="text" list="company-name-list" value={data.nombre_empresa_argentina || ''} onChange={(e) => handleCompanyDataChange('name', e.target.value)} placeholder="Nombre de la empresa" />
                        <datalist id="company-name-list">{COMPANY_DATA.map(c => (<option key={c.cuit} value={c.name} />))}</datalist>
                    </div>
                     <div>
                        <label htmlFor="tipo_operacion" className="block text-sm font-medium mb-1" style={{color: 'var(--color-text-secondary)'}}>Tipo Operacion</label>
                        <select id="tipo_operacion" value={data.tipo_operacion} onChange={(e) => onDataChange('tipo_operacion', e.target.value as 'importacion' | 'exportacion')} className="header-input w-full border rounded-md p-2 text-sm focus:outline-none focus:ring-2">
                            <option value="importacion">Importacion</option>
                            <option value="exportacion">Exportacion</option>
                        </select>
                    </div>

                    {/* Import Specific Fields */}
                    {data.tipo_operacion === 'importacion' && (
                        <>
                            <div>
                                <label htmlFor="vendedor" className="block text-sm font-medium mb-1" style={{color: 'var(--color-text-secondary)'}}>Vendedor</label>
                                <HeaderInput id="vendedor" type="text" value={data.vendedor || ''} onChange={(e) => onDataChange('vendedor', removeAccents(e.target.value))} placeholder="Nombre del vendedor extranjero" />
                            </div>
                             <div>
                                <label htmlFor="numero_factura" className="block text-sm font-medium mb-1" style={{color: 'var(--color-text-secondary)'}}>Numero de Factura</label>
                                <HeaderInput id="numero_factura" type="text" value={data.numero_factura || ''} onChange={(e) => onDataChange('numero_factura', e.target.value)} placeholder="Nro de Factura" error={validationErrors.numero_factura} />
                            </div>
                            <div>
                                <label htmlFor="regimen" className="block text-sm font-medium mb-1" style={{color: 'var(--color-text-secondary)'}}>Regimen</label>
                                <select id="regimen" value={data.regimen || ''} onChange={(e) => onDataChange('regimen', e.target.value)} className="header-input w-full border rounded-md p-2 text-sm focus:outline-none focus:ring-2" >
                                    {REGIMENES_IMPORTACION.map(r => <option key={r.code} value={r.code}>{r.code} - {r.description}</option>)}
                                </select>
                            </div>
                            <div>
                                <label htmlFor="pais_procedencia" className="block text-sm font-medium mb-1" style={{color: 'var(--color-text-secondary)'}}>Pais Procedencia</label>
                                <HeaderInput id="pais_procedencia" type="text" list="pais-list" value={data.pais_procedencia || ''} onChange={(e) => onDataChange('pais_procedencia', e.target.value)} placeholder="Codigo de 3 digitos" error={validationErrors.pais_procedencia} />
                            </div>
                        </>
                    )}

                    {/* Export Specific Fields */}
                    {data.tipo_operacion === 'exportacion' && (
                        <div>
                            <label htmlFor="pais_destino" className="block text-sm font-medium mb-1" style={{color: 'var(--color-text-secondary)'}}>Pais Destino</label>
                            <HeaderInput id="pais_destino" type="text" list="pais-list" value={data.pais_destino || ''} onChange={(e) => onDataChange('pais_destino', e.target.value)} placeholder="Codigo de 3 digitos" error={validationErrors.pais_destino}/>
                        </div>
                    )}
                    
                    {/* Common Fields Continued */}
                     <div>
                        <label htmlFor="aduana" className="block text-sm font-medium mb-1" style={{color: 'var(--color-text-secondary)'}}>{data.tipo_operacion === 'importacion' ? 'Aduana' : 'Aduana de Salida'}</label>
                        <HeaderInput id="aduana" type="text" list="aduana-list" value={data.aduana || ''} onChange={(e) => onDataChange('aduana', e.target.value)} placeholder="Codigo de 3 digitos" error={validationErrors.aduana}/>
                        <datalist id="aduana-list">{ADUANAS_LIST.map(a => (<option key={a.code} value={`${a.code} ${a.description}`}>{a.description}</option>))}</datalist>
                    </div>

                    <datalist id="pais-list">{PAISES_LIST.map((p, i) => (<option key={`${p.code}-${i}`} value={p.code}>{p.description}</option>))}</datalist>

                    <div>
                        <label htmlFor="incoterm" className="block text-sm font-medium mb-1" style={{color: 'var(--color-text-secondary)'}}>Incoterm</label>
                        <HeaderInput id="incoterm" type="text" list="incoterm-list" value={data.incoterm || ''} onChange={(e) => onDataChange('incoterm', e.target.value.toUpperCase())} placeholder="Ej: FOB (3 letras)" error={validationErrors.incoterm}/>
                        <datalist id="incoterm-list">{INCOTERMS_LIST.map(i => (<option key={i.code} value={i.code}>{i.description}</option>))}</datalist>
                    </div>
                    <div>
                        <label htmlFor="moneda" className="block text-sm font-medium mb-1" style={{color: 'var(--color-text-secondary)'}}>Moneda (Codigo)</label>
                        <HeaderInput id="moneda" type="text" list="moneda-list" value={data.moneda_codigo || ''} onChange={(e) => onDataChange('moneda_codigo', e.target.value.toUpperCase())} placeholder="Ej: DOL (3 caracteres)" error={validationErrors.moneda_codigo}/>
                        <datalist id="moneda-list">{MONEDAS_LIST.map((m, i) => (<option key={`${m.code}-${i}`} value={m.code}>{m.description}</option>))}</datalist>
                    </div>
                    <div>
                        <label htmlFor="fob" className="block text-sm font-medium mb-1 font-bold text-green-400">Valor FOB Total</label>
                        <HeaderInput id="fob" type="number" step="0.01" value={data.valor_fob_total ?? ''} onChange={(e) => onDataChange('valor_fob_total', Number(Number(e.target.value).toFixed(2)) || 0)} error={validationErrors.valor_fob_total} className="border-green-600 bg-gray-800 font-bold" />
                    </div>
                    <div>
                        <label htmlFor="flete" className="block text-sm font-medium mb-1" style={{color: 'var(--color-text-secondary)'}}>Valor Flete Total</label>
                        <HeaderInput id="flete" type="number" step="0.01" value={data.valor_flete_total ?? ''} onChange={(e) => onDataChange('valor_flete_total', Number(Number(e.target.value).toFixed(2)) || 0)} />
                    </div>
                     <div>
                        <label htmlFor="moneda_flete" className="block text-sm font-medium mb-1" style={{color: 'var(--color-text-secondary)'}}>Moneda Flete</label>
                        <HeaderInput id="moneda_flete" type="text" list="moneda-list" value={data.moneda_flete_codigo || ''} onChange={(e) => onDataChange('moneda_flete_codigo', e.target.value.toUpperCase())} placeholder="Default: FOB" />
                    </div>
                    <div>
                        <label htmlFor="seguro" className="block text-sm font-medium mb-1" style={{color: 'var(--color-text-secondary)'}}>Valor Seguro Total (en %)</label>
                        <HeaderInput id="seguro" type="number" step="0.01" value={insurancePercentage} onChange={handleInsurancePercentageChange} />
                    </div>
                     <div>
                        <label htmlFor="moneda_seguro" className="block text-sm font-medium mb-1" style={{color: 'var(--color-text-secondary)'}}>Moneda Seguro</label>
                        <HeaderInput id="moneda_seguro" type="text" list="moneda-list" value={data.moneda_seguro_codigo || ''} onChange={(e) => onDataChange('moneda_seguro_codigo', e.target.value.toUpperCase())} placeholder="Default: FOB" />
                    </div>
                    <div>
                        <label htmlFor="gastos_fob" className="block text-sm font-medium mb-1" style={{color: 'var(--color-text-secondary)'}}>Ajuste a Incluir / Gastos</label>
                        <HeaderInput id="gastos_fob" type="number" step="0.01" value={data.gastos_hasta_fob ?? ''} onChange={(e) => onDataChange('gastos_hasta_fob', Number(Number(e.target.value).toFixed(2)) || 0)} />
                    </div>
                </div>
                 <div className="mt-4 pt-4 border-t col-span-1 md:col-span-2 lg:col-span-4 flex justify-end items-center" style={{borderColor: 'rgba(255, 215, 0, 0.3)'}}>
                    <span className="text-lg font-bold" style={{color: 'var(--color-text-secondary)'}}>{dynamicTotalLabel}:</span>
                    <span className="text-xl font-bold ml-3 p-2 rounded items-baseline flex" style={{backgroundColor: 'rgba(255, 215, 0, 0.1)'}}>
                        <span className="text-base mr-2" style={{color: 'var(--color-text-secondary)'}}>{data.moneda_codigo || '$'}</span>
                        <span style={{color: 'var(--color-primary)'}}>{dynamicTotalValue.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </span>
                </div>
            </div>

            <ClassificationSearchBlock onSearch={onClassificationSearch} knowledgeBases={knowledgeBases} showToast={showToast} nomencladorRecords={nomencladorRecords} />

            <div className="p-6 rounded-lg shadow-md border mb-8" style={{backgroundColor: 'var(--color-field)', borderColor: 'var(--color-primary)'}}>
                <div className="flex justify-between items-center mb-4 flex-wrap gap-4">
                    <div className="flex items-center gap-4">
                        <h2 className="text-2xl font-bold" style={{color: 'var(--color-primary)'}}>Items de la Factura</h2>
                        <div className="flex items-center pt-1">
                            <input
                                type="checkbox"
                                id="autoProration"
                                checked={autoProrationEnabled}
                                onChange={(e) => setAutoProrationEnabled(e.target.checked)}
                                className="h-4 w-4 rounded form-checkbox"
                                style={{accentColor: 'var(--color-primary)'}}
                            />
                            <label htmlFor="autoProration" className="ml-2 text-sm" style={{color: 'var(--color-text-secondary)'}}>
                                Prorrateo Automatico
                            </label>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        {selectedSubItemIds.size === 0 && (
                            <button 
                                onClick={() => handleSelectAll(true)} 
                                className="text-sm font-bold py-2 px-4 rounded-md transition-colors border border-gray-600 hover:bg-gray-700 text-gray-300"
                            >
                                Seleccionar Todos
                            </button>
                        )}
                        {viewMode === 'grouped' ? (
                            <button onClick={() => setViewMode('ungrouped')} className="font-bold py-2 px-4 rounded-md transition-colors" style={{backgroundColor: 'var(--color-primary)', color: 'var(--color-button-text)'}}>Mostrar Items Individuales</button>
                        ) : (
                            <button onClick={() => setViewMode('grouped')} className="font-bold py-2 px-4 rounded-md transition-colors" style={{backgroundColor: 'var(--color-primary)', color: 'var(--color-button-text)'}}>Mostrar Vista Agrupada</button>
                        )}
                    </div>
                </div>
                
                {selectedSubItemIds.size > 0 && (
                    <div className="bg-purple-900/20 border border-purple-500/30 rounded-lg p-3 mb-4 flex items-center justify-between shadow-sm animate-in fade-in slide-in-from-top-2">
                        <div className="flex items-center gap-3">
                            <span className="text-purple-200 font-medium bg-purple-900/40 px-3 py-1 rounded-full text-sm border border-purple-500/20">
                                {selectedSubItemIds.size} {selectedSubItemIds.size === 1 ? 'item seleccionado' : 'items seleccionados'}
                            </span>
                            <button 
                                onClick={() => onSetSelectedSubItemIds(new Set())}
                                className="text-xs text-purple-300 hover:text-white underline underline-offset-2"
                            >
                                Deseleccionar todo
                            </button>
                        </div>
                        <button
                            onClick={handleBulkReclassify}
                            disabled={isBulkReclassifying}
                            className="flex items-center gap-2 bg-purple-600 hover:bg-purple-700 text-white px-6 py-2 rounded-md font-bold transition-all disabled:opacity-50 disabled:bg-gray-700 shadow-lg transform hover:scale-105 active:scale-95"
                        >
                            {isBulkReclassifying ? <div className="loader !w-4 !h-4 !border-2"></div> : <MagicWandIcon className="w-5 h-5" />}
                            Reclasificar Seleccionados ({selectedSubItemIds.size})
                        </button>
                    </div>
                )}

                 {viewMode === 'grouped' && (
                    <div className="space-y-2">
                        {data.items.map((group) => {
                            const totalGroupFob = group.subitems.reduce((sum, item) => sum + (item.valor_total_item_fob || 0), 0);
                            const totalGroupQty = group.subitems.reduce((sum, item) => sum + (item.cantidad || 0), 0);
                            const isExpanded = expandedGroups.has(group.id);
                            const subItemIdsInGroup = group.subitems.map(s => s.id);
                            const selectedInGroupCount = subItemIdsInGroup.filter(id => selectedSubItemIds.has(id)).length;
                            const areAllInGroupSelected = subItemIdsInGroup.length > 0 && selectedInGroupCount === subItemIdsInGroup.length;
                            
                            const ncmStatus = ncmValidationStatus[group.id];
                            let ncmError = validationErrors[`group-${group.id}-sugerencia_ncm`];
                            
                            if (!ncmError) {
                                if (group.sugerencia_ncm && !isValidNcmWithCheckDigit(group.sugerencia_ncm)) {
                                     ncmError = 'Formato inválido (XXXX.XX.XX.XXXA)';
                                } else if (nomencladorRecords.length > 0 && ncmStatus === 'invalid') {
                                     ncmError = 'NCM NO ENCONTRADA en el Nomenclador Oficial cargado.';
                                } else if (nomencladorRecords.length === 0 && ncmStatus === 'invalid') {
                                     ncmError = 'Dígito de control inválido según el algoritmo estándar.';
                                }
                            }
                            
                            const ncmInputClass = ncmStatus === 'valid' ? '!border-green-500' : (ncmStatus === 'invalid' || ncmError ? '!border-red-500' : '');

                            return (
                            <div key={group.id} className="border rounded-md overflow-hidden" style={{borderColor: 'var(--color-primary)'}}>
                                <div className="grid grid-cols-12 gap-4 p-3" style={{backgroundColor: 'rgba(255, 215, 0, 0.1)'}}>
                                    <div className="col-span-4 flex items-center gap-2">
                                        <button onClick={() => toggleGroup(group.id)} title={isExpanded ? "Colapsar grupo" : "Expandir grupo"}><ChevronDownIcon className={`w-5 h-5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} /></button>
                                        <input type="checkbox" className="form-checkbox h-4 w-4 rounded" style={{accentColor: 'var(--color-primary)'}} checked={areAllInGroupSelected} onChange={(e) => handleSelectGroup(group.id, e.target.checked)} title="Seleccionar/Deseleccionar todos los items en este grupo"/>
                                        <div className="flex-grow relative">
                                            <TableInput 
                                                type="text" 
                                                value={group.sugerencia_ncm || ''} 
                                                onFocus={() => { setEditingNcmState({ id: group.id, type: 'group' }); setNcmSearchTerm(group.sugerencia_ncm || ''); }} 
                                                onChange={(e) => { onGroupChange(group.id, 'sugerencia_ncm', e.target.value.toUpperCase()); setNcmSearchTerm(e.target.value.toUpperCase()); }} 
                                                onBlur={() => handleNcmInputBlur(group.id, group.sugerencia_ncm, 'group')} 
                                                placeholder="XXXX.XX.XX.XXXA" 
                                                error={ncmError}
                                                className={ncmInputClass}
                                            />
                                            {isNcmSearching && editingNcmState?.id === group.id && <div className="absolute right-2 top-1/2 -translate-y-1/2 loader !w-4 !h-4 !border-2"></div>}
                                            {ncmStatus === 'validating' && !(isNcmSearching && editingNcmState?.id === group.id) && <div className="absolute right-2 top-1/2 -translate-y-1/2 loader !w-4 !h-4 !border-2"></div>}
                                            {editingNcmState?.id === group.id && ncmSuggestions.length > 0 && !isNcmSearching && (
                                                <div className="absolute z-20 w-full mt-1 bg-gray-800 border border-gray-600 rounded-md shadow-lg max-h-60 overflow-y-auto custom-scrollbar ncm-suggestions-list">
                                                    <ul className="text-sm text-white divide-y divide-gray-700">
                                                        {ncmSuggestions.map((s, i) => (
                                                            <li key={`${s.ncm}-${i}`} className="px-3 py-2 hover:bg-gray-700 flex justify-between items-center">
                                                                <div className="flex-grow mr-2">
                                                                    <div className="font-bold" style={{color: 'var(--color-primary)'}}>{s.ncm}</div>
                                                                    <div className="text-xs text-gray-300 truncate">{s.description}</div>
                                                                    <div className="text-xs capitalize" style={{color: 'var(--color-text-secondary)', opacity: 0.7}}>
                                                                        Fuente: {s.type} {s.type === 'historial' && s.sourceName && `(${s.sourceName})`}
                                                                    </div>
                                                                </div>
                                                                <div className="flex-shrink-0 flex items-center gap-2">
                                                                    <button onClick={() => handleCopyNcm(s.ncm)} className="p-1.5 rounded-full hover:bg-gray-600 text-sm" title="Copiar NCM">
                                                                        <CopyIcon className="w-4 h-4" />
                                                                    </button>
                                                                    <button onClick={() => handleSuggestionClick(s)} className="py-1 px-2 rounded-md text-xs font-bold" style={{ backgroundColor: 'var(--color-primary)', color: 'var(--color-button-text)' }} title="Aplicar NCM a este grupo">
                                                                        Aplicar
                                                                    </button>
                                                                </div>
                                                            </li>
                                                        ))}
                                                    </ul>
                                                </div>
                                            )}
                                        </div>
                                        <NcmSourceEditor item={group} onGroupChange={onGroupChange} />
                                        <ConfidenceBadge score={group.confidence} />
                                    </div>
                                    <div className="col-span-8 flex justify-between items-center text-sm font-semibold" style={{color: 'var(--color-text-secondary)'}}>
                                        <span>Subitems: {group.subitems.length}</span>
                                        <span>Cant. Total: {totalGroupQty.toLocaleString('es-ES')}</span>
                                        <span>FOB Total: {totalGroupFob.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                        <div className="flex items-center gap-2">
                                            <button onClick={() => onAddSubItem(group.id)} className="text-xs font-bold py-1 px-2 rounded" style={{backgroundColor: 'var(--color-primary)', color: 'var(--color-button-text)'}}>+ Agregar Subitem</button>
                                            <button 
                                                onClick={() => onDeleteGroup(group.id)} 
                                                className="p-1.5 rounded hover:bg-gray-700 text-lg" title="Eliminar Grupo Entero">
                                                🗑️
                                            </button>
                                        </div>
                                    </div>
                                </div>
                                {isExpanded && (
                                    <div 
                                        className="divide-y" style={{borderColor: 'rgba(255, 215, 0, 0.2)'}}
                                        onDragLeave={handleDragLeave}
                                    >
                                    {validationErrors[`group-${group.id}-general`] && (
                                        <div className="p-2 text-center text-red-400 bg-red-900 bg-opacity-30 text-xs">
                                            {validationErrors[`group-${group.id}-general`]}
                                        </div>
                                    )}
                                    <div className="grid grid-cols-12 gap-4 text-xs uppercase px-3 py-2" style={{color: 'var(--color-primary)'}}>
                                        <div className="col-span-4 flex items-center gap-2">
                                            <input type="checkbox" className="form-checkbox h-4 w-4 rounded" style={{accentColor: 'var(--color-primary)'}} checked={isAllSelected} onChange={e => handleSelectAll(e.target.checked)} title="Seleccionar/Deseleccionar todos los items"/>
                                            <span className="pl-2">Descripcion</span>
                                        </div>
                                        <div className="col-span-1 text-center">Cantidad</div>
                                        <div className="col-span-1 text-center">Unidad</div>
                                        <div className="col-span-2 text-right">Valor Original</div>
                                        <div className="col-span-2 text-right">Valor FOB</div>
                                        <div className="col-span-1 text-center">Pais</div>
                                        <div className="col-span-1 text-center">Acciones</div>
                                    </div>
                                    <div 
                                        onDragOver={(e) => handleDragOver(e, group.id, 0)} 
                                        onDrop={(e) => handleDrop(e, group.id, 0)} 
                                        className={`h-1 transition-all duration-150 ${dropIndicator?.groupId === group.id && dropIndicator?.index === 0 ? 'h-8 bg-yellow-900 opacity-50' : ''}`}
                                    />
                                    {group.subitems.map((subitem, index) => (
                                        <React.Fragment key={subitem.id}>
                                            {splittingSubItemId === subitem.id ? (
                                                <SplitQuantityForm
                                                    subitem={subitem}
                                                    onConfirm={(splitQty) => handleConfirmSplitQuantity(subitem.id, group.id, splitQty)}
                                                    onCancel={() => setSplittingSubItemId(null)}
                                                    isTableRow={false}
                                                />
                                            ) : (
                                                <div draggable
                                                    onDragStart={(e) => handleDragStart(e, subitem.id, group.id)}
                                                    onDragEnd={handleDragEnd}
                                                    className={`grid grid-cols-12 gap-4 px-3 py-2 items-start transition-opacity ${draggedItem?.subItemId === subitem.id ? 'opacity-40' : 'opacity-100'}`}
                                                >
                                                    <div className="col-span-4 flex items-center gap-2">
                                                        <input type="checkbox" className="form-checkbox h-4 w-4 rounded" style={{accentColor: 'var(--color-primary)'}} checked={selectedSubItemIds.has(subitem.id)} onChange={() => handleToggleSelection(subitem.id)} />
                                                        <div className="flex-grow"><TableInput type="text" value={subitem.descripcion || ''} onChange={(e) => onSubItemChange(subitem.id, group.id, 'descripcion', removeAccents(e.target.value))} placeholder="Descripcion del producto" error={validationErrors[`subitem-${subitem.id}-descripcion`]} /></div>
                                                    </div>
                                                    <div className="col-span-1"><TableInput type="number" step="any" className="text-center" value={subitem.cantidad ?? ''} onChange={(e) => onSubItemChange(subitem.id, group.id, 'cantidad', parseFloat(e.target.value) || 0)} error={validationErrors[`subitem-${subitem.id}-cantidad`]} /></div>
                                                    <div className="col-span-1"><TableInput type="text" className="text-center" value={subitem.codigo_unidad || ''} onChange={(e) => onSubItemChange(subitem.id, group.id, 'codigo_unidad', e.target.value)} placeholder="00" error={validationErrors[`subitem-${subitem.id}-codigo_unidad`]}/></div>
                                                    <div className="col-span-2"><TableInput type="number" className="text-right" step="0.01" value={subitem.valor_total_item_original ?? ''} onChange={(e) => onSubItemChange(subitem.id, group.id, 'valor_total_item_original', Number(Number(e.target.value).toFixed(2)) || 0)} disabled={autoProrationEnabled} title={autoProrationEnabled ? 'Desactivar Prorrateo Automatico para editar' : ''} /></div>
                                                    <div className="col-span-2"><TableInput type="number" step="0.01" className="text-right" value={subitem.valor_total_item_fob ?? ''} onChange={(e) => onSubItemChange(subitem.id, group.id, 'valor_total_item_fob', Number(Number(e.target.value).toFixed(2)) || 0)} disabled={autoProrationEnabled} title={autoProrationEnabled ? 'Desactivar Prorrateo Automatico para editar' : ''} error={validationErrors[`subitem-${subitem.id}-valor_total_item_fob`]} /></div>
                                                    <div className="col-span-1"><TableInput type="text" className="text-center" value={subitem.codigo_pais_origen || ''} onChange={(e) => onSubItemChange(subitem.id, group.id, 'codigo_pais_origen', e.target.value)} placeholder="000" error={validationErrors[`subitem-${subitem.id}-codigo_pais_origen`]} /></div>
                                                    <div className="col-span-1"><div className="flex justify-center items-center gap-1">
                                                        <button onClick={() => setSplittingSubItemId(subitem.id)} disabled={subitem.cantidad <= 1} className="p-1.5 rounded hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed" title="Dividir Cantidad"><SplitQuantityIcon className="w-5 h-5"/></button>
                                                        <button onClick={() => onSplitSubItem(subitem.id, group.id)} className="p-1.5 rounded hover:bg-gray-700" title="Separar en un nuevo grupo"><SplitIcon className="w-5 h-5"/></button>
                                                        <button onClick={() => handleReclassify(subitem.id, group.id, subitem.descripcion, data.cuit_empresa_argentina)} disabled={reclassifyingSubItemId === subitem.id} className="p-1.5 rounded hover:bg-gray-700" title="Re-clasificar Subitem con IA"> {reclassifyingSubItemId === subitem.id ? <div className="loader !w-5 !h-5 !border-2"></div> : <MagicWandIcon className="w-5 h-5" />} </button>
                                                        <button onClick={() => onAddToKnowledgeBase({ descripcion: subitem.descripcion, ncm: group.sugerencia_ncm, cuit_empresa_argentina: data.cuit_empresa_argentina })} disabled={!subitem.descripcion || !isValidNcmWithCheckDigit(group.sugerencia_ncm)} className="p-1.5 rounded disabled:opacity-50 hover:bg-gray-700" title="Guardar en BC">💾</button>
                                                        <button onClick={() => onDeleteSubItem(subitem.id, group.id)} className="p-1.5 rounded hover:bg-gray-700" title="Eliminar Subitem">🗑️</button>
                                                    </div></div>
                                                </div>
                                            )}
                                            <div
                                                onDragOver={(e) => handleDragOver(e, group.id, index + 1)}
                                                onDrop={(e) => handleDrop(e, group.id, index + 1)}
                                                className={`h-1 transition-all duration-150 ${dropIndicator?.groupId === group.id && dropIndicator?.index === index + 1 ? 'h-8 bg-yellow-900 opacity-50' : ''}`}
                                            />
                                        </React.Fragment>
                                    ))}
                                    {group.subitems.length === 0 && (
                                        <div 
                                            onDragOver={(e) => handleDragOver(e, group.id, 0)}
                                            onDrop={(e) => handleDrop(e, group.id, 0)}
                                            className="h-16 border-2 border-dashed border-gray-600 rounded-md m-3 flex items-center justify-center text-gray-500"
                                        >
                                            {dropIndicator?.groupId === group.id ? <p>Soltar aqui para agregar</p> : <p>Grupo vacio</p>}
                                        </div>
                                    )}
                                    </div>
                                )}
                            </div>
                            )
                        })}
                         <div className="text-center mt-4">
                            <button onClick={onAddItem} className="font-bold py-2 px-4 rounded-md transition-colors text-sm" style={{backgroundColor: 'var(--color-primary)', color: 'var(--color-button-text)'}}>+ Agregar Item</button>
                        </div>
                    </div>
                 )}
                 {viewMode === 'ungrouped' && (
                    <>
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm text-left">
                                <thead className="text-xs uppercase" style={{color: 'var(--color-primary)'}}>
                                    <tr>
                                        <th scope="col" className="p-2 w-8"><input type="checkbox" className="form-checkbox h-4 w-4 rounded" style={{accentColor: 'var(--color-primary)'}} checked={isAllSelected} onChange={e => handleSelectAll(e.target.checked)} title="Seleccionar/Deseleccionar todos los items"/></th>
                                        <th scope="col" className="p-2 w-1/4">Descripcion</th>
                                        <th scope="col" className="p-2 w-1/5">Posicion Arancelaria (NCM)</th>
                                        <th scope="col" className="p-2 text-center">Cantidad</th>
                                        <th scope="col" className="p-2 text-center">Unidad</th>
                                        <th scope="col" className="p-2 text-right">Valor FOB</th>
                                        <th scope="col" className="p-2 text-center">Pais Origen</th>
                                        <th scope="col" className="p-2 text-center">Acciones</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {flatItems.map((item) => {
                                        if (splittingSubItemId === item.id) {
                                            return (
                                                <SplitQuantityForm
                                                    key={item.id}
                                                    subitem={item}
                                                    onConfirm={(splitQty) => handleConfirmSplitQuantity(item.id, item.groupId, splitQty)}
                                                    onCancel={() => setSplittingSubItemId(null)}
                                                    isTableRow={true}
                                                />
                                            );
                                        }
                                        const ncmStatus = ncmValidationStatus[item.groupId];
                                        let ncmError = validationErrors[`group-${item.groupId}-sugerencia_ncm`];
                                        
                                        if (!ncmError) {
                                            if (item.sugerencia_ncm && !isValidNcmWithCheckDigit(item.sugerencia_ncm)) {
                                                 ncmError = 'Formato inválido (XXXX.XX.XX.XXXA)';
                                            } else if (nomencladorRecords.length > 0 && ncmStatus === 'invalid') {
                                                 ncmError = 'NCM NO ENCONTRADA en el Nomenclador Oficial cargado.';
                                            } else if (nomencladorRecords.length === 0 && ncmStatus === 'invalid') {
                                                 ncmError = 'Dígito de control inválido según el algoritmo estándar.';
                                            }
                                        }
                                        
                                        const ncmInputClass = ncmStatus === 'valid' ? '!border-green-500' : (ncmStatus === 'invalid' || ncmError ? '!border-red-500' : '');

                                        return (
                                            <tr 
                                                key={item.id}
                                                draggable
                                                onDragStart={(e) => handleFlatDragStart(e, item.id)}
                                                onDragOver={(e) => handleFlatDragOver(e, item.id)}
                                                onDragLeave={handleFlatDragLeave}
                                                onDrop={(e) => handleFlatDrop(e, item.id)}
                                                onDragEnd={handleFlatDragEnd}
                                                className={`border-b transition-all duration-150 cursor-move ${draggedFlatItemId === item.id ? 'opacity-30' : 'opacity-100'} ${dropTargetId === item.id ? 'border-t-2 border-yellow-400' : 'border-b'}`} style={{borderColor: 'rgba(255, 215, 0, 0.2)'}}>
                                                <td className="p-2"><input type="checkbox" className="form-checkbox h-4 w-4 rounded" style={{accentColor: 'var(--color-primary)'}} checked={selectedSubItemIds.has(item.id)} onChange={() => handleToggleSelection(item.id)} /></td>
                                                <td className="p-1"><TableInput type="text" value={item.descripcion || ''} onChange={(e) => onSubItemChange(item.id, item.groupId, 'descripcion', removeAccents(e.target.value))} placeholder="Descripcion" error={validationErrors[`subitem-${item.id}-descripcion`]} /></td>
                                                <td className="p-1 relative">
                                                    <div className="flex items-center relative">
                                                        <TableInput 
                                                            type="text" 
                                                            value={item.sugerencia_ncm || ''} 
                                                            onFocus={() => { setEditingNcmState({ id: item.id, type: 'subitem', groupId: item.groupId }); setNcmSearchTerm(item.sugerencia_ncm || ''); }}
                                                            onChange={(e) => {
                                                                onMoveSubItem(item.id, item.groupId, e.target.value.toUpperCase(), {fuente_ncm: 'manual', justificacion: 'Modificado manualmente en vista desagrupada.', confidence: 100});
                                                                setNcmSearchTerm(e.target.value.toUpperCase());
                                                            }} 
                                                            onBlur={() => handleNcmInputBlur(item.id, item.sugerencia_ncm || '', 'subitem')}
                                                            placeholder="XXXX.XX.XX.XXXA" 
                                                            error={ncmError} 
                                                            className={ncmInputClass}
                                                        />
                                                        <ConfidenceBadge score={item.confidence} />
                                                        {isNcmSearching && editingNcmState?.id === item.id && <div className="absolute right-8 top-1/2 -translate-y-1/2 loader !w-4 !h-4 !border-2"></div>}
                                                        {editingNcmState?.id === item.id && ncmSuggestions.length > 0 && !isNcmSearching && (
                                                            <div className="absolute z-20 w-full mt-1 top-full bg-gray-800 border border-gray-600 rounded-md shadow-lg max-h-60 overflow-y-auto custom-scrollbar ncm-suggestions-list">
                                                                <ul className="text-sm text-white divide-y divide-gray-700">
                                                                    {ncmSuggestions.map((s, i) => (
                                                                        <li key={`${s.ncm}-${i}`} className="px-3 py-2 hover:bg-gray-700 flex justify-between items-center cursor-pointer" onMouseDown={() => handleSuggestionClick(s)}>
                                                                            <div className="flex-grow mr-2">
                                                                                <div className="font-bold" style={{color: 'var(--color-primary)'}}>{s.ncm}</div>
                                                                                <div className="text-xs text-gray-300 truncate">{s.description}</div>
                                                                                <div className="text-xs capitalize" style={{color: 'var(--color-text-secondary)', opacity: 0.7}}>
                                                                                    Fuente: {s.type} {s.type === 'historial' && s.sourceName && `(${s.sourceName})`}
                                                                                </div>
                                                                            </div>
                                                                            <button onClick={(e) => { e.stopPropagation(); handleCopyNcm(s.ncm); }} className="p-1 hover:bg-gray-600 rounded" title="Copiar NCM">
                                                                                <CopyIcon className="w-4 h-4" />
                                                                            </button>
                                                                        </li>
                                                                    ))}
                                                                </ul>
                                                            </div>
                                                        )}
                                                    </div>
                                                    {ncmStatus === 'validating' && <div className="absolute right-2 top-1/2 -translate-y-1/2 loader !w-4 !h-4 !border-2"></div>}
                                                </td>
                                                <td className="p-1"><TableInput type="number" step="any" className="text-center" value={item.cantidad ?? ''} onChange={(e) => onSubItemChange(item.id, item.groupId, 'cantidad', parseFloat(e.target.value) || 0)} error={validationErrors[`subitem-${item.id}-cantidad`]} /></td>
                                                <td className="p-1"><TableInput type="text" className="text-center" value={item.codigo_unidad || ''} onChange={(e) => onSubItemChange(item.id, item.groupId, 'codigo_unidad', e.target.value)} placeholder="00" error={validationErrors[`subitem-${item.id}-codigo_unidad`]}/></td>
                                                <td className="p-1"><TableInput type="number" step="0.01" className="text-right" value={item.valor_total_item_fob ?? ''} onChange={(e) => onSubItemChange(item.id, item.groupId, 'valor_total_item_fob', Number(Number(e.target.value).toFixed(2)) || 0)} disabled={autoProrationEnabled} title={autoProrationEnabled ? 'Desactivar Prorrateo Automatico para editar' : ''} error={validationErrors[`subitem-${item.id}-valor_total_item_fob`]} /></td>
                                                <td className="p-1"><TableInput type="text" className="text-center" value={item.codigo_pais_origen || ''} onChange={(e) => onSubItemChange(item.id, item.groupId, 'codigo_pais_origen', e.target.value)} placeholder="000" error={validationErrors[`subitem-${item.id}-codigo_pais_origen`]} /></td>
                                                <td className="p-1"><div className="flex justify-center items-center gap-1">
                                                        <button onClick={() => setSplittingSubItemId(item.id)} disabled={item.cantidad <= 1} className="p-1.5 rounded hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed" title="Dividir Cantidad"><SplitQuantityIcon className="w-5 h-5"/></button>
                                                        <button onClick={() => onSplitSubItem(item.id, item.groupId)} className="p-1.5 rounded hover:bg-gray-700" title="Separar en un nuevo grupo"><SplitIcon className="w-5 h-5"/></button>
                                                        <button onClick={() => handleReclassify(item.id, item.groupId, item.descripcion, data.cuit_empresa_argentina)} disabled={reclassifyingSubItemId === item.id} className="p-1.5 rounded hover:bg-gray-700" title="Re-clasificar Subitem con IA"> {reclassifyingSubItemId === item.id ? <div className="loader !w-5 !h-5 !border-2"></div> : <MagicWandIcon className="w-5 h-5" />} </button>
                                                        <button onClick={() => onDeleteSubItem(item.id, item.groupId)} className="p-1.5 rounded hover:bg-gray-700" title="Eliminar Item">🗑️</button>
                                                    </div></td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                                <tfoot onDragLeave={handleFlatDragLeave}>
                                    <tr onDragOver={(e) => handleFlatDragOver(e, null)} onDrop={(e) => handleFlatDrop(e, null)}>
                                        <td colSpan={8} className={`h-12 text-center text-sm text-gray-500 transition-colors ${dropTargetId === null ? 'bg-yellow-900 bg-opacity-30' : ''}`}>
                                            {dropTargetId === null && 'Soltar aqui para mover al final'}
                                        </td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                        <div className="text-center mt-4">
                            <button onClick={onAddItem} className="font-bold py-2 px-4 rounded-md transition-colors text-sm" style={{backgroundColor: 'var(--color-primary)', color: 'var(--color-button-text)'}}>+ Agregar Item</button>
                        </div>
                    </>
                 )}
            </div>
    </>
    );

    return (
        <div className="mt-8 flex flex-col h-full">
            <div className="flex justify-between items-start mb-6 flex-wrap gap-4">
                <div>
                    <h2 className="text-3xl font-bold" style={{color: 'var(--color-primary)'}}>
                        Revisando Operacion:
                        <span className="text-xl font-normal ml-2" style={{color: 'var(--color-text-secondary)'}} title={files.map(p => p.fileName).join(', ')}>
                            {files.length > 1 ? `${files.length} facturas` : (files[0]?.fileName || 'Factura')}
                        </span>
                    </h2>
                    {hasFileContent && (
                        <button 
                            onClick={onReanalyzeBatch}
                            disabled={!hasFileContent}
                            title={!hasFileContent ? "No se puede re-analizar desde el historial" : "Vuelve a procesar los archivos de esta factura con la configuración actual"}
                            className="text-sm mt-2 font-semibold py-1 px-3 rounded-md disabled:opacity-50 disabled:cursor-not-allowed"
                            style={{ backgroundColor: 'var(--color-primary)', color: 'var(--color-button-text)' }}
                        >
                            Volver a Analizar las Facturas
                        </button>
                    )}
                </div>
                <div className="flex items-center gap-4">
                    <div className="flex items-center gap-2">
                        {files.length > 1 && (
                            <select
                                value={selectedFileIndex}
                                onChange={(e) => setSelectedFileIndex(Number(e.target.value))}
                                className="header-input p-2.5 rounded-md text-sm"
                                style={{height: '44px'}}
                            >
                                {files.map((file, index) => (
                                    <option key={index} value={index}>{file.fileName}</option>
                                ))}
                            </select>
                        )}
                        <button onClick={() => setIsSplitView(!isSplitView)} className={`bg-gray-800 border border-gray-600 hover:bg-gray-700 text-white font-bold py-2 px-4 rounded-lg shadow-md transition-colors flex items-center gap-2 h-[44px] ${isSplitView ? 'ring-2 ring-yellow-500' : ''}`}>
                            <span className="text-xl">◫</span> {isSplitView ? 'Cerrar Vista Dividida' : 'Vista Dividida'}
                        </button>
                        {!isSplitView && (
                             <button onClick={() => setIsViewerModalOpen(true)} className="bg-gray-800 border border-gray-600 hover:bg-gray-700 text-white font-bold py-2 px-4 rounded-lg shadow-md transition-colors flex items-center gap-2 h-[44px]"> <PdfIcon className="h-5 w-5" /> Ver Archivo </button>
                        )}
                    </div>
                    <button onClick={onBack} className="bg-gray-600 hover:bg-gray-700 text-white font-bold py-2 px-4 rounded-lg shadow-md transition-colors h-[44px]"> &larr; Volver al Resumen </button>
                </div>
            </div>

            {/* SPLIT VIEW IMPLEMENTATION */}
            {isSplitView ? (
                <div className="grid grid-cols-2 gap-6 h-[calc(100vh-200px)]">
                    <div className="h-full overflow-hidden border border-gray-700 rounded-lg bg-gray-900 shadow-xl">
                         <InlineFileViewer file={files[selectedFileIndex]} />
                    </div>
                    <div className="h-full overflow-y-auto custom-scrollbar pr-2">
                         {renderMainContent()}
                    </div>
                </div>
            ) : (
                renderMainContent()
            )}

            {/* Validation Summary and Footer Actions */}
            <div className="mt-8 mb-24 flex flex-col md:flex-row justify-end gap-4">
                 <button 
                    onClick={handleValidateClick} 
                    className="font-bold py-3 px-6 rounded-lg shadow-md transition-transform transform hover:scale-105 w-full md:w-auto"
                    style={{backgroundColor: '#D97706', color: '#FFFFFF'}}
                >
                    Validar Todo
                </button>
                <button onClick={handleSaveAllToKB} className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-6 rounded-lg shadow-md transition-transform transform hover:scale-105 w-full md:w-auto">Guardar Todo en BC</button>
                <button onClick={() => handleExport(exportToPDF)} className="font-bold py-3 px-6 rounded-lg shadow-md transition-transform transform hover:scale-105 w-full md:w-auto" style={{backgroundColor: 'var(--color-error)', color: 'var(--color-text-secondary)'}}>Exportar a PDF</button>
                <button onClick={() => handleExport(exportToExcel)} className="text-black font-bold py-3 px-6 rounded-lg shadow-md transition-transform transform hover:scale-105 w-full md:w-auto" style={{backgroundColor: 'var(--color-success)'}}>Exportar a Excel</button>
                <button 
                    onClick={handleExportAHK} 
                    className="font-bold py-3 px-6 rounded-lg shadow-md transition-transform transform hover:scale-105 w-full md:w-auto" 
                    style={{backgroundColor: 'var(--color-primary)', color: 'var(--color-button-text)'}}
                    title="Copia los datos en formato de texto para el script de AutoHotkey."
                >
                    Copiar para SIM (AHK)
                </button>
                <button onClick={onReset} className="bg-gray-500 hover:bg-gray-600 text-white font-bold py-3 px-6 rounded-lg shadow-md transition-transform transform hover:scale-105 w-full md:w-auto">Analizar Otros Archivos</button>
            </div>
            
            <FileViewerModal isOpen={isViewerModalOpen} onClose={() => setIsViewerModalOpen(false)} file={files[selectedFileIndex]} />
            <ValidationSummaryModal 
                isOpen={isValidationSummaryOpen}
                onClose={() => setIsValidationSummaryOpen(false)}
                errors={validationErrors}
            />
            <ValueCalculatorModal 
                isOpen={isCalculatorOpen}
                onClose={() => setIsCalculatorOpen(false)}
                onApply={handleCalculatorApply}
                currentValues={{
                    fob: data.valor_fob_total,
                    flete: data.valor_flete_total,
                    seguro: data.valor_seguro_total,
                    gastos: data.gastos_hasta_fob || 0,
                    incoterm: data.incoterm || 'FOB'
                }}
            />
        </div>
    );
};

export default ResultsSection;
