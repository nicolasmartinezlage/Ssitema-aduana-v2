
import React, { useState, useCallback, useEffect } from 'react';
import { 
    AppState, 
    InvoiceData, 
    GroupedItem, 
    SubItem, 
    ProcessedInvoice, 
    FailedFile, 
    ProcessingStatus, 
    KnowledgeRecord, 
    ManagedKnowledgeBase, 
    RawGroupedItem, 
    ProcessingHistoryBatch, 
    RawInvoiceData,
    ClassificationResult,
    ActiveBatchContext,
    RawSubItem,
    NomencladorRecord
} from './types';
import { analyzeInvoiceWithAI, reclassifyItemWithAI } from './services/geminiService';
import { getNcmRecord, loadNomencladorFromLocalStorage, saveNomencladorToLocalStorage, clearNomencladorFromLocalStorage } from './services/nomencladorDB';
import { getAllProcessingHistory, saveProcessingHistoryBatch, deleteHistoryBatch, clearAllHistory } from './services/historyDB';
import UploadSection from './components/UploadSection';
import LoadingSection from './components/LoadingSection';
import ErrorSection from './components/ErrorSection';
import ResultsSection from './components/ResultsSection';
import BatchSummarySection from './components/BatchSummarySection';
import Toast from './components/Toast';
import TutorialModal from './components/TutorialModal';
import * as XLSX from 'xlsx';
import { v4 as uuidv4 } from 'uuid';
import { defaultKnowledgeBaseRecords } from './constants/defaultKnowledgeBase';
import Logo from './components/Logo';
import { isValidNcmWithCheckDigit, removeAccents, normalizeNcm } from './constants';
import { HelpIcon } from './components/Icons';
import { THEMES, ThemeKey } from './constants/themes';
import ThemeSelector from './components/ThemeSelector';

// Helper function for robust base64 encoding of Unicode strings
function base64EncodeUnicode(str: string) {
    return btoa(encodeURIComponent(str).replace(/%([0-9A-F]{2})/g,
        function toSolidBytes(match, p1) {
            return String.fromCharCode(parseInt(p1, 16));
        }));
}

const memoryStorage: Record<string, string> = {};
let hasClearedGlobal = false;

const safeGetItem = (key: string, type: 'local' | 'session'): string | null => {
    try {
        const storage = type === 'local' ? localStorage : sessionStorage;
        const val = storage.getItem(key);
        if (val !== null) return val;
    } catch (e) {}
    return memoryStorage[key] || null;
};

const safeSetItem = (key: string, value: string, type: 'local' | 'session') => {
    try {
        const storage = type === 'local' ? localStorage : sessionStorage;
        storage.setItem(key, value);
    } catch (e) {}
    memoryStorage[key] = value;
};

const App: React.FC = () => {
    const [appState, setAppState] = useState<AppState>('upload');
    const [processedInvoices, setProcessedInvoices] = useState<ProcessedInvoice[]>([]);
    const [failedFiles, setFailedFiles] = useState<FailedFile[]>([]);
    const [currentInvoiceIndex, setCurrentInvoiceIndex] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [processingStatus, setProcessingStatus] = useState<ProcessingStatus | undefined>();
    const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);
    const [knowledgeBases, setKnowledgeBases] = useState<ManagedKnowledgeBase[]>([]);
    const [nomencladorRecords, setNomencladorRecords] = useState<NomencladorRecord[]>([]);
    const [isKnowledgeBaseLoading, setIsKnowledgeBaseLoading] = useState(true);
    const [kbUploadProgress, setKbUploadProgress] = useState({ current: 0, total: 0 });
    const [processingHistory, setProcessingHistory] = useState<ProcessingHistoryBatch[]>([]);
    const [activeBatchContext, setActiveBatchContext] = useState<ActiveBatchContext | null>(null);
    const [selectedSubItemIds, setSelectedSubItemIds] = useState(new Set<string>());
    const [kbValidationStatus, setKbValidationStatus] = useState<Record<string, 'valid' | 'invalid' | 'validating'>>({});
    const [isTutorialOpen, setIsTutorialOpen] = useState(false);
    
    // Theme State
    const [currentTheme, setCurrentTheme] = useState<ThemeKey>('gold');

    const showToast = useCallback((message: string, type: 'success' | 'error' | 'warning' = 'success') => {
        setToast({ message, type });
    }, []);

    // Theme Management Effect
    useEffect(() => {
        const savedTheme = safeGetItem('app_theme', 'local') as ThemeKey;
        if (savedTheme && THEMES[savedTheme]) {
            setCurrentTheme(savedTheme);
        }
    }, []);

    useEffect(() => {
        const theme = THEMES[currentTheme];
        const root = document.documentElement;
        Object.entries(theme.colors).forEach(([property, value]) => {
            root.style.setProperty(property, value as string);
        });
        safeSetItem('app_theme', currentTheme, 'local');
    }, [currentTheme]);



    useEffect(() => {
        setIsKnowledgeBaseLoading(true);
        const fetchNomenclador = async () => {
            console.log("Fetching Nomenclador from localStorage...");
            const records = loadNomencladorFromLocalStorage();
            if (records.length > 0) {
                setNomencladorRecords(records);
                showToast(`Nomenclador cargado (${records.length.toLocaleString()} registros).`, 'success');
            }
        };
        
        fetchNomenclador();

        // Check for first time visit for tutorial
        const hasSeenTutorial = localStorage.getItem('hasSeenTutorial');
        if (!hasSeenTutorial) {
            setIsTutorialOpen(true);
            localStorage.setItem('hasSeenTutorial', 'true');
        }

        // Load Knowledge Bases from LocalStorage
        try {
            const storedKbs = localStorage.getItem('knowledgeBases');
            let loadedKbs: ManagedKnowledgeBase[] = [];
            if (storedKbs) {
                loadedKbs = JSON.parse(storedKbs);
            }

            const storedDefaultKb = loadedKbs.find(kb => kb.id === 'kb-default-builtin');

            if (storedDefaultKb) {
                // Default KB exists in storage, use it. This preserves all user changes.
                setKnowledgeBases(loadedKbs);
            } else {
                // Default KB not found in storage (first run), create it from constants.
                const defaultKb: ManagedKnowledgeBase = {
                    id: 'kb-default-builtin',
                    name: 'Base de Conocimiento por Defecto',
                    recordCount: defaultKnowledgeBaseRecords.length,
                    records: defaultKnowledgeBaseRecords,
                    active: true,
                    createdAt: new Date().toISOString()
                };
                const userKbs = loadedKbs.filter(kb => kb.id !== 'kb-default-builtin');
                setKnowledgeBases([defaultKb, ...userKbs]);
            }
        } catch (e) {
            console.error("Error loading knowledge bases from localStorage", e);
            showToast("Error al cargar bases de conocimiento.", "error");
        } finally {
            setIsKnowledgeBaseLoading(false);
        }

        // Load History from IndexedDB (improved persistence)
        getAllProcessingHistory()
            .then(history => setProcessingHistory(history))
            .catch(e => {
                console.error("Error loading history from DB", e);
                showToast("Error al cargar historial.", "error");
            });
    }, [showToast]);
    
    useEffect(() => {
        if (nomencladorRecords.length === 0) {
            setKbValidationStatus({}); // Reset if no nomenclador is present
            return;
        }
    
        const validateKbs = async () => {
            const userKbs = knowledgeBases.filter(kb => kb.id !== 'kb-default-builtin' && kb.recordCount > 0);
            
            const initialStatus: Record<string, 'valid' | 'invalid' | 'validating'> = {};
            userKbs.forEach(kb => { initialStatus[kb.id] = 'validating'; });
            setKbValidationStatus(prev => ({...prev, ...initialStatus}));
    
            for (const kb of userKbs) {
                let isValid = true;
                for (const record of kb.records) {
                    if (!isValidNcmWithCheckDigit(record.ncm)) {
                        isValid = false;
                        break;
                    }
                    const foundRecord = getNcmRecord(record.ncm, nomencladorRecords);
                    if (!foundRecord) {
                        isValid = false;
                        break;
                    }
                }
                setKbValidationStatus(prev => ({ ...prev, [kb.id]: isValid ? 'valid' : 'invalid' }));
            }
        };
    
        validateKbs();
    }, [knowledgeBases, nomencladorRecords.length]);

    const saveKnowledgeBases = (kbs: ManagedKnowledgeBase[]) => {
        localStorage.setItem('knowledgeBases', JSON.stringify(kbs));
        setKnowledgeBases(kbs);
    };

    const handleNomencladorFile = async (file: File) => {
        if (!file) return;

        showToast('Procesando Nomenclador...', 'success');
        try {
            let records: NomencladorRecord[] = [];
            
            if (file.name.endsWith('.json')) {
                const text = await file.text();
                const data = JSON.parse(text);
                if (!Array.isArray(data)) throw new Error("El JSON debe ser un array de objetos.");
                
                records = data
                    .map(item => ({
                        ncm: (item.ncm || '').toString().trim(),
                        description: (item.description || item.descripcion || '').toString().trim()
                    }))
                    .filter(r => r.ncm && r.description);

            } else if (file.name.endsWith('.txt') || file.name.endsWith('.csv')) {
                const text = await file.text();
                const lines = text.split(/\r?\n/);
                records = lines
                    .map((line, index) => {
                        if (!line.trim()) return null; // Skip empty lines
                        
                        let ncm = '';
                        let description = '';

                        // Detect AFIP/SIM Malvina format (separated by @)
                        if (line.includes('@') && line.split('@').length > 3) {
                            const parts = line.split('@');
                            ncm = parts[1].trim(); // Usually the second column is the NCM
                            description = parts[parts.length - 1].trim(); // Description is usually the last column
                        } else {
                            // Determine separator (tab, semicolon, or pipe)
                            let separator = '\t';
                            if (file.name.endsWith('.csv')) {
                                separator = line.includes(';') ? ';' : ',';
                            } else if (!line.includes('\t')) {
                                if (line.includes('|')) separator = '|';
                                else if (line.includes(';')) separator = ';';
                                else separator = ','; // Fallback to comma, though risky for descriptions
                            }

                            const firstSeparatorIndex = line.indexOf(separator);
                            if (firstSeparatorIndex === -1) return null; // Skip lines without enough data
                            
                            ncm = line.substring(0, firstSeparatorIndex).trim().replace(/^"|"$/g, '');
                            description = line.substring(firstSeparatorIndex + 1).trim().replace(/^"|"$/g, '');
                        }

                        // Skip header if it's the first line and doesn't look like an NCM
                        if (index === 0 && !/^\d/.test(ncm)) return null;

                        return { ncm, description };
                    })
                    .filter((r): r is { ncm: string; description: string } => r !== null && r.ncm !== '' && r.description !== '');
            } else if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls')) {
                const buffer = await file.arrayBuffer();
                const wb = XLSX.read(buffer, { type: 'buffer' });
                const wsname = wb.SheetNames[0];
                const ws = wb.Sheets[wsname];
                const data = XLSX.utils.sheet_to_json(ws, { header: 1, range: 0 }); // [["ncm1", "desc1"], ["ncm2", "desc2"]]
                
                records = (data as any[])
                    .map(row => ({
                        ncm: (row[0] || '').toString().trim(),
                        description: (row[1] || '').toString().trim(),
                    }))
                    .filter(r => r.ncm && r.description);
            } else {
                throw new Error("Formato de archivo no soportado. Use .xlsx, .csv, .json o .txt");
            }

            if (records.length === 0) {
                throw new Error("No se encontraron registros validos en el archivo.");
            }

            setNomencladorRecords(records);
            saveNomencladorToLocalStorage(records);
            showToast(`Nomenclador cargado con ${records.length.toLocaleString()} registros.`, 'success');
        } catch (e) {
            const message = e instanceof Error ? e.message : 'Error desconocido';
            showToast(`Error al cargar Nomenclador: ${message}`, 'error');
        }
    };

    const handleClearNomenclador = async () => {
        console.log("handleClearNomenclador called");
        try {
            showToast('Borrando nomenclador...', 'warning');
            clearNomencladorFromLocalStorage();
            setNomencladorRecords([]);
            hasClearedGlobal = true;
            safeSetItem('hasClearedNomenclador', 'true', 'session');
            
            showToast('Nomenclador borrado.', 'success');
        } catch (e) {
            console.error("Error in handleClearNomenclador:", e);
            showToast('Error al borrar el nomenclador.', 'error');
        }
    };

    const addIdsToInvoiceData = (rawInvoice: RawInvoiceData): InvoiceData => {
        const itemsWithIds: GroupedItem[] = (rawInvoice.items || []).map((group: RawGroupedItem) => ({
            ...group,
            id: uuidv4(),
            subitems: (group.subitems || []).map((subItem: RawSubItem) => {
                const roundedFob = parseFloat((subItem.valor_total_item_fob || 0).toFixed(2));
                return {
                    ...subItem,
                    id: uuidv4(),
                    cantidad: parseFloat((subItem.cantidad || 0).toFixed(2)),
                    valor_total_item_fob: roundedFob,
                    valor_total_item_original: roundedFob,
                };
            }),
        }));
        return { ...rawInvoice, items: itemsWithIds };
    };

    const handleManualEntry = (internalNumber?: string, clientOrder?: string) => {
        setAppState('loading'); // Brief transition
        setProcessedInvoices([]);
        setFailedFiles([]);
        setError(null);
        setCurrentInvoiceIndex(null);
        setActiveBatchContext({ internalNumber, clientOrder });

        const newId = uuidv4();
        const subId = uuidv4();

        const emptyInvoice: InvoiceData = {
            cuit_empresa_argentina: '',
            tipo_operacion: 'importacion',
            incoterm: 'FOB',
            moneda_codigo: 'DOL',
            valor_fob_total: 0,
            valor_flete_total: 0,
            valor_seguro_total: 0,
            gastos_hasta_fob: 0,
            items: [{
                id: newId,
                sugerencia_ncm: '',
                fuente_ncm: 'manual',
                justificacion: 'Ingreso manual',
                confidence: 100,
                subitems: [{
                    id: subId,
                    descripcion: 'Nuevo Item',
                    cantidad: 1,
                    codigo_unidad: '07', // Unidad
                    valor_total_item_fob: 0,
                    codigo_pais_origen: '',
                    valor_total_item_original: 0,
                    orden_original: 1
                }]
            }]
        };

        // Create a placeholder file record so the UI doesn't crash expecting files
        const placeholderFile = { 
            fileName: 'Carga Manual', 
            fileBase64: null, 
            mimeType: 'application/manual-entry' 
        };

        const newProcessed: ProcessedInvoice[] = [{
            data: emptyInvoice,
            files: [placeholderFile]
        }];

        setProcessedInvoices(newProcessed);
        setCurrentInvoiceIndex(0);
        setAppState('results');
        setProcessingStatus(undefined);
    };

    const handleFileSelect = async (files: FileList, internalNumber?: string, clientOrder?: string, shouldGroupItems: boolean = true) => {
        if (nomencladorRecords.length === 0) {
            showToast('Por favor, carga primero un archivo de Nomenclador.', 'error');
            return;
        }
        if (files.length === 0) return;
        
        const isAdding = processedInvoices.length > 0;
        console.log(`Starting processing. isAdding=${isAdding}, files.length=${files.length}, fileNames=${Array.from(files).map(f => f.name).join(', ')}`);
        setAppState('loading');                
        
        if (!isAdding) {
            setProcessedInvoices([]);
            setFailedFiles([]);
            setError(null);
            setCurrentInvoiceIndex(null);
            setActiveBatchContext({ internalNumber, clientOrder });
        }

        const activeKnowledgeBase = knowledgeBases.filter(kb => kb.active).flatMap(kb => kb.records);
        
        // --- SEPARATE INVOICE LOGIC ---
        const newProcessedArray: ProcessedInvoice[] = isAdding ? [...processedInvoices] : [];
        const newFailed: FailedFile[] = isAdding ? [...failedFiles] : [];
        let lastOrdenOriginal = isAdding ? Math.max(0, ...processedInvoices.flatMap(p => p.data.items.flatMap(g => g.subitems.map(s => s.orden_original || 0)))) : 0;

        for (let i = 0; i < files.length; i++) {
            const file = files[i];
            const mimeType = file.type;

            const isVisual = mimeType.startsWith('application/pdf') || mimeType.startsWith('image/');
            const isText = mimeType.startsWith('text/');
            const isSpreadsheet = mimeType === 'application/vnd.ms-excel' || mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
            
            if (!isVisual && !isText && !isSpreadsheet) {
                newFailed.push({ fileName: file.name, error: `Tipo de archivo no soportado: ${mimeType}`, fileBase64: null, mimeType: mimeType });
                continue;
            }

            setProcessingStatus({
                currentFile: file.name,
                currentIndex: i,
                total: files.length,
                knowledgeBaseSize: activeKnowledgeBase.length,
                nomencladorCount: nomencladorRecords.length
            });
            console.log(`Processing file ${i + 1}/${files.length}: ${file.name}`);
            
            let fileContentForAI: string;
            let fileBase64ForStorage: string | null = null;

            try {
                if (isVisual) {
                    fileBase64ForStorage = await new Promise<string>((resolve, reject) => {
                        const reader = new FileReader();
                        reader.onload = () => resolve((reader.result as string).split(',')[1]);
                        reader.onerror = (error) => reject(error);
                        reader.readAsDataURL(file);
                    });
                    fileContentForAI = fileBase64ForStorage;
                } else if (isText) {
                    const textContent = await file.text();
                    fileContentForAI = textContent;
                    fileBase64ForStorage = base64EncodeUnicode(textContent);
                } else { // isSpreadsheet
                    const buffer = await file.arrayBuffer();
                    const wb = XLSX.read(buffer, { type: 'buffer' });
                    const wsname = wb.SheetNames[0];
                    const ws = wb.Sheets[wsname];
                    const csvContent = XLSX.utils.sheet_to_csv(ws);
                    fileContentForAI = csvContent;
                    fileBase64ForStorage = base64EncodeUnicode(csvContent);
                }
                
                const rawData = await analyzeInvoiceWithAI(fileContentForAI, mimeType, activeKnowledgeBase, nomencladorRecords, shouldGroupItems);
                
                // Show warning if model fallback occurred
                if (rawData.warning) {
                    showToast(rawData.warning, 'warning');
                }

                // Assign unique IDs and sequential order
                const itemsWithIds: GroupedItem[] = (rawData.items || []).map((group: RawGroupedItem) => ({
                    ...group,
                    id: uuidv4(),
                    subitems: (group.subitems || []).map((subItem: RawSubItem) => {
                        const roundedFob = parseFloat((subItem.valor_total_item_fob || 0).toFixed(2));
                        return {
                            ...subItem,
                            id: uuidv4(),
                            cantidad: parseFloat((subItem.cantidad || 0).toFixed(2)),
                            valor_total_item_fob: roundedFob,
                            valor_total_item_original: roundedFob,
                            orden_original: (subItem.orden_original || 0) + lastOrdenOriginal,
                        };
                    }),
                }));

                const invoiceData: InvoiceData = { ...rawData, items: itemsWithIds };
                invoiceData.valor_fob_total = parseFloat((invoiceData.valor_fob_total || 0).toFixed(2));
                invoiceData.valor_flete_total = parseFloat((invoiceData.valor_flete_total || 0).toFixed(2));
                invoiceData.valor_seguro_total = parseFloat((invoiceData.valor_seguro_total || 0).toFixed(2));
                if (invoiceData.gastos_hasta_fob) {
                    invoiceData.gastos_hasta_fob = parseFloat(invoiceData.gastos_hasta_fob.toFixed(2));
                }

                newProcessedArray.push({ 
                    data: invoiceData, 
                    files: [{ fileName: file.name, fileBase64: fileBase64ForStorage!, mimeType: mimeType }] 
                });

                const maxOrden = Math.max(0, ...itemsWithIds.flatMap(g => g.subitems.map(s => s.orden_original || 0)));
                lastOrdenOriginal = maxOrden;

            } catch (e) {
                console.error(`Error processing file ${file.name}:`, e);
                const message = e instanceof Error ? e.message : 'Error desconocido';
                newFailed.push({ fileName: file.name, error: message, fileBase64: fileBase64ForStorage, mimeType });
            }
        }

        setProcessedInvoices(newProcessedArray);
        setFailedFiles(newFailed);

        if (newProcessedArray.length > 0 || newFailed.length > 0) {
            const newBatch: ProcessingHistoryBatch = {
                id: isAdding && activeBatchContext?.internalNumber ? activeBatchContext.internalNumber : uuidv4(),
                date: new Date().toISOString(),
                internalNumber: activeBatchContext?.internalNumber,
                clientOrder: activeBatchContext?.clientOrder,
                processedInvoices: newProcessedArray,
                failedFiles: newFailed
            };
            
            // ... IndexedDB save logic ...
        }
        
        setAppState('results');
        setProcessingStatus(undefined);
    };

    const handleReset = () => {
        setAppState('upload');
        setProcessedInvoices([]);
        setFailedFiles([]);
        setCurrentInvoiceIndex(null);
        setError(null);
        setActiveBatchContext(null);
        setSelectedSubItemIds(new Set());
    };

    const handleAddMore = () => {
        setAppState('upload');
    };

    const handleRetry = () => {
        setError(null);
        handleReset();
    };

    const handleKnowledgeBaseSelect = async (files: FileList) => {
        if (files.length === 0) return;
    
        setIsKnowledgeBaseLoading(true);
        setKbUploadProgress({ current: 0, total: files.length });
    
        const fileProcessingPromises = Array.from(files).map(file => 
            new Promise<{fileName: string; records: KnowledgeRecord[]; originalCount?: number; skippedCount: number} | {fileName: string; error: string}>((resolve) => {
                const isExcel = file.name.endsWith('.xlsx') || file.name.endsWith('.xls');
                const isJson = file.name.endsWith('.json');
    
                if (isExcel) {
                    file.arrayBuffer().then(buffer => {
                        const worker = new Worker('/workers/kb-parser.worker.ts', { type: 'module' });
                        
                        worker.onmessage = (event) => {
                            const { status, records, error } = event.data;
                            if (status === 'success') {
                                resolve({ fileName: file.name, records, skippedCount: 0 });
                            } else {
                                resolve({ fileName: file.name, error });
                            }
                            worker.terminate();
                        };
    
                        worker.onerror = (err) => {
                            resolve({ fileName: file.name, error: err.message || 'Error desconocido en el worker.' });
                            worker.terminate();
                        };
                        
                        worker.postMessage({ fileBuffer: buffer, fileName: file.name });
    
                    }).catch(err => resolve({ fileName: file.name, error: 'No se pudo leer el archivo.' }));
    
                } else if (isJson) {
                    file.text().then(text => {
                        try {
                            if (!text.trim()) {
                                return resolve({ fileName: file.name, error: 'El archivo JSON está vacío.' });
                            }
                            const data = JSON.parse(text);
                            let records: KnowledgeRecord[] = [];
                            let skippedCount = 0;
    
                            if (Array.isArray(data)) {
                                for (const item of data) {
                                    let record: KnowledgeRecord | null = null;
                                    if (Array.isArray(item) && typeof item[0] === 'string' && typeof item[1] === 'string') {
                                        if(item[0].trim() && item[1].trim()){
                                             record = {
                                                descripcion: removeAccents(item[0].trim()),
                                                ncm: item[1].trim().toUpperCase(),
                                                cuit_empresa_argentina: typeof item[2] === 'string' && item[2].trim() ? item[2].trim().replace(/[-]/g, '') : undefined,
                                            };
                                        }
                                    } else if (typeof item === 'object' && item !== null) {
                                        const descValue = item.descripcion || item.description || item.desc;
                                        const ncmValue = item.ncm || item.codigo_ncm || item.NCM;
                                        const cuitValue = item.cuit_empresa_argentina || item.cuit;
                                        
                                        if (descValue && typeof descValue === 'string' && descValue.trim() && ncmValue && typeof ncmValue === 'string' && ncmValue.trim()) {
                                            record = {
                                                descripcion: removeAccents(descValue.trim()),
                                                ncm: ncmValue.trim().toUpperCase(),
                                                cuit_empresa_argentina: (cuitValue && typeof cuitValue === 'string' && cuitValue.trim()) ? cuitValue.trim().replace(/[-]/g, '') : undefined,
                                            };
                                        }
                                    }
    
                                    if (record) {
                                        records.push(record);
                                    } else {
                                        skippedCount++;
                                    }
                                }
                                resolve({ fileName: file.name, records, originalCount: data.length, skippedCount });
                            } else {
                               resolve({ fileName: file.name, error: 'El JSON no es un array de registros.' });
                            }
                        } catch (e) {
                             resolve({ fileName: file.name, error: e instanceof Error ? e.message : 'JSON malformado.' });
                        }
                    }).catch(err => resolve({ fileName: file.name, error: 'No se pudo leer el archivo de texto.' }));
                } else {
                    resolve({ fileName: file.name, error: 'Tipo de archivo no soportado.' });
                }
            })
        );
    
        const results = await Promise.all(fileProcessingPromises);
        
        const newKbs: ManagedKnowledgeBase[] = [];
        
        results.forEach((result, index) => {
            setKbUploadProgress(prev => ({ ...prev, current: index + 1 }));
    
            if ('error' in result) {
                showToast(`Error al procesar ${result.fileName}: ${result.error}`, 'error');
            } else {
                if (result.records.length > 0) {
                    newKbs.push({
                        id: `kb-user-${uuidv4()}`,
                        name: result.fileName.replace(/\.(xlsx|xls|json)$/, ''),
                        records: result.records,
                        recordCount: result.records.length,
                        active: true,
                        createdAt: new Date().toISOString()
                    });
                     let successMsg = `Archivo '${result.fileName}' cargado: ${result.records.length.toLocaleString()} registros.`;
                    if(result.skippedCount > 0){
                        successMsg += ` (${result.skippedCount.toLocaleString()} omitidos por formato invalido).`
                    }
                    showToast(successMsg, 'success');
                } else {
                    showToast(`El archivo ${result.fileName} no contiene registros válidos o está vacío.`, 'error');
                }
            }
        });
    
        if (newKbs.length > 0) {
            saveKnowledgeBases([...knowledgeBases, ...newKbs]);
        }
    
        setIsKnowledgeBaseLoading(false);
        setKbUploadProgress({ current: 0, total: 0 });
    };

    // Knowledge Base Management
    const handleKbToggle = (id: string) => saveKnowledgeBases(knowledgeBases.map(kb => kb.id === id ? { ...kb, active: !kb.active } : kb));
    const handleKbDelete = (id: string) => saveKnowledgeBases(knowledgeBases.filter(kb => kb.id !== id));
    const handleKbRename = (id: string, newName: string) => saveKnowledgeBases(knowledgeBases.map(kb => kb.id === id ? { ...kb, name: newName } : kb));
    const handleKbClear = (id: string) => saveKnowledgeBases(knowledgeBases.map(kb => kb.id === id ? { ...kb, records: [], recordCount: 0 } : kb));

    // History Management
    const handleViewHistory = (batchId: string) => {
        const batch = processingHistory.find(b => b.id === batchId);
        if (batch) {
            setProcessedInvoices(batch.processedInvoices);
            setFailedFiles(batch.failedFiles);
            setActiveBatchContext({ internalNumber: batch.internalNumber, clientOrder: batch.clientOrder });
            setAppState('results');
            setCurrentInvoiceIndex(null);
        }
    };
    const handleDeleteHistory = async (batchId: string) => {
        try {
            await deleteHistoryBatch(batchId);
            setProcessingHistory(prev => prev.filter(b => b.id !== batchId));
        } catch (e) {
            showToast('Error al eliminar elemento del historial', 'error');
        }
    };
    
    const handleClearHistory = async () => {
        if(window.confirm('¿Está seguro de que desea eliminar todo el historial de procesamiento?')) {
            try {
                await clearAllHistory();
                setProcessingHistory([]);
                showToast('Historial borrado.', 'success');
            } catch (e) {
                showToast('Error al vaciar historial', 'error');
            }
        }
    };

    // --- Results Section Logic ---
    const currentInvoice = currentInvoiceIndex !== null ? processedInvoices[currentInvoiceIndex] : null;

    const updateCurrentInvoiceData = (updatedData: InvoiceData) => {
        if (currentInvoiceIndex === null) return;
        const newProcessedInvoices = [...processedInvoices];
        newProcessedInvoices[currentInvoiceIndex] = {
            ...newProcessedInvoices[currentInvoiceIndex],
            data: updatedData
        };
        setProcessedInvoices(newProcessedInvoices);
    };

    const handleDataChange = <K extends keyof InvoiceData>(key: K, value: InvoiceData[K]) => {
        if (!currentInvoice) return;
        updateCurrentInvoiceData({ ...currentInvoice.data, [key]: value });
    };

    const handleItemsChange = (items: GroupedItem[]) => {
        if (!currentInvoice) return;
        updateCurrentInvoiceData({ ...currentInvoice.data, items });
    };

    const persistClassificationToDefaultKb = (description: string, newNcm: string, cuit?: string) => {
        if (!description || !newNcm || !isValidNcmWithCheckDigit(newNcm)) return;
    
        const defaultKbId = 'kb-default-builtin';
        const knowledgeBasesCopy = JSON.parse(JSON.stringify(knowledgeBases));
        let defaultKb = knowledgeBasesCopy.find((kb: ManagedKnowledgeBase) => kb.id === defaultKbId);
    
        if (!defaultKb) {
            console.error("Default knowledge base not found.");
            return;
        }
    
        const sanitizedDescription = removeAccents(description);
        const lowerDescription = sanitizedDescription.toLowerCase();
        const upperNcm = newNcm.toUpperCase();
    
        const existingRecordIndex = defaultKb.records.findIndex((r: KnowledgeRecord) => removeAccents(r.descripcion).toLowerCase() === lowerDescription);
    
        let changed = false;
        if (existingRecordIndex > -1) {
            if (defaultKb.records[existingRecordIndex].ncm !== upperNcm) {
                defaultKb.records[existingRecordIndex].ncm = upperNcm;
                changed = true;
                showToast(`Base por defecto actualizada para: "${description}"`, 'success');
            }
        } else {
            defaultKb.records.push({
                descripcion: sanitizedDescription,
                ncm: upperNcm,
                cuit_empresa_argentina: cuit?.replace(/[-]/g, '') || undefined
            });
            defaultKb.recordCount = defaultKb.records.length;
            changed = true;
            showToast(`Nuevo registro guardado en base por defecto: "${description}"`, 'success');
        }
    
        if (changed) {
            saveKnowledgeBases(knowledgeBasesCopy);
        }
    };

    const onGroupChange = (groupId: string, field: keyof Omit<GroupedItem, 'id' | 'subitems'>, value: string | undefined | number) => {
        if (!currentInvoice) return;
        const oldItems = currentInvoice.data.items;
        // @ts-ignore
        const newItems = oldItems.map(g => g.id === groupId ? { ...g, [field]: value, fuente_ncm: field === 'sugerencia_ncm' ? 'manual' : g.fuente_ncm } : g);

        if (field === 'sugerencia_ncm' && typeof value === 'string' && value) {
            const group = oldItems.find(g => g.id === groupId);
            if (group) {
                group.subitems.forEach(subitem => {
                    persistClassificationToDefaultKb(subitem.descripcion, value, currentInvoice.data.cuit_empresa_argentina);
                });
            }
        }
        handleItemsChange(newItems);
    };

    const onSubItemChange = (subItemId: string, groupId: string, field: keyof Omit<SubItem, 'id'>, value: string | number) => {
        if (!currentInvoice) return;
        
        let processedValue = value;
        if (field === 'cantidad' || field === 'valor_total_item_fob' || field === 'valor_total_item_original') {
            const num = Number(value);
            if (!isNaN(num)) {
                processedValue = parseFloat(num.toFixed(2));
            }
        }

        const newItems = currentInvoice.data.items.map(g => {
            if (g.id === groupId) {
                return { ...g, subitems: g.subitems.map(s => s.id === subItemId ? { ...s, [field]: processedValue } : s) };
            }
            return g;
        });
        handleItemsChange(newItems);
    };
    
    const onAddItem = () => {
        if (!currentInvoice) return;
        const allSubItems = currentInvoice.data.items.flatMap(g => g.subitems);
        const maxOrder = allSubItems.length > 0 ? Math.max(...allSubItems.map(i => i.orden_original || 0)) : 0;
        
        const newSubItem: SubItem = {
            id: uuidv4(),
            descripcion: 'Nuevo Item',
            cantidad: 1.00,
            codigo_unidad: '07',
            valor_total_item_fob: 0.00,
            codigo_pais_origen: '',
            valor_total_item_original: 0.00,
            orden_original: maxOrder + 1,
        };
        const newGroup: GroupedItem = { 
            id: uuidv4(), 
            sugerencia_ncm: '', 
            subitems: [newSubItem],
            fuente_ncm: 'manual',
            justificacion: 'Agregado manualmente por el usuario.',
            confidence: 100
        };
        handleItemsChange([...currentInvoice.data.items, newGroup]);
    };

    const onAddSubItem = (groupId: string) => {
        if (!currentInvoice) return;
        const newSubItem: SubItem = { id: uuidv4(), descripcion: '', cantidad: 1.00, codigo_unidad: '07', valor_total_item_fob: 0.00, codigo_pais_origen: '', valor_total_item_original: 0.00 };
        const newItems = currentInvoice.data.items.map(g => g.id === groupId ? { ...g, subitems: [...g.subitems, newSubItem] } : g);
        handleItemsChange(newItems);
    };

    const onDeleteSubItem = (subItemId: string, groupId: string) => {
        if (!currentInvoice) return;
    
        let items = currentInvoice.data.items.map(g => {
            if (g.id === groupId) {
                return { ...g, subitems: g.subitems.filter(s => s.id !== subItemId) };
            }
            return g;
        });
        items = items.filter(g => g.subitems.length > 0);
    
        handleItemsChange(items);
        showToast('Item eliminado.', 'success');
    };
    
    const handleDeleteGroup = (groupId: string) => {
        if (!currentInvoice) return;

        const newItems = currentInvoice.data.items.filter(g => g.id !== groupId);
        
        handleItemsChange(newItems);
        showToast('Grupo de items eliminado.', 'success');
    };

    const onMoveSubItem = (subItemId: string, sourceGroupId: string, newNcm: string, classificationData: Pick<RawGroupedItem, 'fuente_ncm' | 'justificacion' | 'fuente_url' | 'confidence'>) => {
        if (!currentInvoice) return;
        let subItemToMove: SubItem | undefined;
        let items = currentInvoice.data.items.map(g => {
            if (g.id === sourceGroupId) {
                subItemToMove = g.subitems.find(s => s.id === subItemId);
                return { ...g, subitems: g.subitems.filter(s => s.id !== subItemId) };
            }
            return g;
        }).filter(g => g.subitems.length > 0 || g.id !== sourceGroupId);

        if (!subItemToMove) return;

        persistClassificationToDefaultKb(subItemToMove.descripcion, newNcm, currentInvoice.data.cuit_empresa_argentina);

        let targetGroup = items.find(g => normalizeNcm(g.sugerencia_ncm) === normalizeNcm(newNcm));
        if (targetGroup) {
            items = items.map(g => g.id === targetGroup!.id ? { ...g, subitems: [...g.subitems, subItemToMove!] } : g);
        } else {
            const newGroup: GroupedItem = {
                id: uuidv4(),
                sugerencia_ncm: newNcm,
                ...classificationData,
                subitems: [subItemToMove]
            };
            items.push(newGroup);
        }
        handleItemsChange(items);
    };

    const onSplitSubItem = (subItemId: string, groupId: string) => {
        if (!currentInvoice) return;
        const sourceGroup = currentInvoice.data.items.find(g => g.id === groupId);
        const subItem = sourceGroup?.subitems.find(s => s.id === subItemId);
        if(!subItem || !sourceGroup) return;

        onMoveSubItem(subItemId, groupId, `NUEVO-${uuidv4().substring(0,8)}`, {
             fuente_ncm: 'manual',
             justificacion: 'Separado manualmente por el usuario.',
             confidence: 100,
             fuente_url: ''
        });
    };

    const handleReorder = (items: GroupedItem[]) => {
      if (!currentInvoice) return;
      const flatItems = items.flatMap(g => g.subitems);
      let order = 1;
      const orderedItems = items.map(g => ({
        ...g,
        subitems: g.subitems.map(s => ({...s, orden_original: order++ }))
      }));
      handleItemsChange(orderedItems);
    }

    const onReorderItems = (subItemId: string, sourceGroupId: string, targetGroupId: string, targetIndex: number) => {
        if (!currentInvoice) return;
        let subItemToMove: SubItem | undefined;
        let items = [...currentInvoice.data.items];
        const sourceGroup = items.find(g => g.id === sourceGroupId);
        if(sourceGroup) subItemToMove = sourceGroup.subitems.find(s => s.id === subItemId);

        if (!subItemToMove) return;

        items = items.map(g => g.id === sourceGroupId ? { ...g, subitems: g.subitems.filter(s => s.id !== subItemId) } : g);
        
        items = items.map(g => {
            if (g.id === targetGroupId) {
                const newSubitems = [...g.subitems];
                newSubitems.splice(targetIndex, 0, subItemToMove!);
                return { ...g, subitems: newSubitems };
            }
            return g;
        });

        items = items.filter(g => g.subitems.length > 0);
        handleReorder(items);
    };

    const onReorderFlatItems = (draggedItemId: string, targetItemId: string | null) => {
      if (!currentInvoice) return;
      
      const flatItems = currentInvoice.data.items.flatMap(g => g.subitems.map(s => ({...s, groupId: g.id, sugerencia_ncm: g.sugerencia_ncm})));
      const draggedIndex = flatItems.findIndex(item => item.id === draggedItemId);
      if (draggedIndex === -1) return;

      const [draggedItem] = flatItems.splice(draggedIndex, 1);
      
      if(targetItemId === null) {
          flatItems.push(draggedItem);
      } else {
          const targetIndex = flatItems.findIndex(item => item.id === targetItemId);
          if (targetIndex > -1) {
              flatItems.splice(targetIndex, 0, draggedItem);
          } else {
              flatItems.push(draggedItem);
          }
      }

      const newGroups: Record<string, GroupedItem> = {};
      const originalGroups = new Map<string, GroupedItem>(currentInvoice.data.items.map(g => [g.sugerencia_ncm, g]));

      flatItems.forEach((item, index) => {
          const { groupId, sugerencia_ncm, ...subItem } = item;
          (subItem as SubItem).orden_original = index + 1;
          if (!newGroups[sugerencia_ncm]) {
              const originalGroup = originalGroups.get(sugerencia_ncm);
              newGroups[sugerencia_ncm] = {
                  id: originalGroup?.id || uuidv4(),
                  sugerencia_ncm: sugerencia_ncm,
                  fuente_ncm: originalGroup?.fuente_ncm,
                  justificacion: originalGroup?.justificacion,
                  fuente_url: originalGroup?.fuente_url,
                  confidence: originalGroup?.confidence,
                  subitems: [],
              };
          }
          newGroups[sugerencia_ncm].subitems.push(subItem as SubItem);
      });
      handleItemsChange(Object.values(newGroups));
    };

    const onAddToKnowledgeBase = (record: KnowledgeRecord) => {
        if (!record.descripcion || !record.ncm) {
            showToast("La descripcion y la NCM no pueden estar vacias.", 'error');
            return;
        }

        const sanitizedRecord = {
            ...record,
            descripcion: removeAccents(record.descripcion),
            cuit_empresa_argentina: record.cuit_empresa_argentina?.replace(/[-]/g, '')
        };

        const defaultKbId = 'kb-default-builtin';
        let defaultKb = knowledgeBases.find(kb => kb.id === defaultKbId);
        if (!defaultKb) {
            showToast("No se encontró la Base de Conocimiento por Defecto.", 'error');
            return;
        }
        
        const recordExists = defaultKb.records.some(r => 
            r.descripcion.toLowerCase() === sanitizedRecord.descripcion.toLowerCase() &&
            r.ncm.toUpperCase() === sanitizedRecord.ncm.toUpperCase() &&
            (r.cuit_empresa_argentina || '') === (sanitizedRecord.cuit_empresa_argentina || '')
        );

        if (recordExists) {
            showToast("Este registro ya existe en la base de conocimiento por defecto.", "error");
            return;
        }

        defaultKb.records.push(sanitizedRecord);
        defaultKb.recordCount = defaultKb.records.length;
        const updatedKbs = knowledgeBases.map(kb => kb.id === defaultKbId ? defaultKb : kb);
        
        saveKnowledgeBases(updatedKbs);
        showToast("Registro guardado en 'Base de Conocimiento por Defecto'.", 'success');
    };
    
    const onBulkAddToKnowledgeBase = (records: KnowledgeRecord[]) => {
        if (records.length === 0) return;

        const defaultKbId = 'kb-default-builtin';
        let defaultKb = knowledgeBases.find(kb => kb.id === defaultKbId);
        if (!defaultKb) {
            showToast("No se encontró la Base de Conocimiento por Defecto.", 'error');
            return;
        }

        const newRecords = records
            .map(record => ({
                ...record,
                descripcion: removeAccents(record.descripcion),
                cuit_empresa_argentina: record.cuit_empresa_argentina?.replace(/[-]/g, '')
            }))
            .filter(sanitizedRecord => {
                return !defaultKb!.records.some(r => 
                    r.descripcion.toLowerCase() === sanitizedRecord.descripcion.toLowerCase() &&
                    r.ncm.toUpperCase() === sanitizedRecord.ncm.toUpperCase() &&
                    (r.cuit_empresa_argentina || '') === (sanitizedRecord.cuit_empresa_argentina || '')
                );
            });

        if (newRecords.length === 0) {
            showToast("Todos los registros seleccionados ya existen en la base de conocimiento por defecto.", "error");
            return;
        }

        defaultKb.records.push(...newRecords);
        defaultKb.recordCount = defaultKb.records.length;
        const updatedKbs = knowledgeBases.map(kb => kb.id === defaultKbId ? defaultKb : kb);

        saveKnowledgeBases(updatedKbs);
        showToast(`${newRecords.length} registro(s) guardado(s) en 'Base de Conocimiento por Defecto'.`, 'success');
    };

    const onClassificationSearch = async (description: string): Promise<ClassificationResult> => {
        if(!currentInvoice) throw new Error("No hay una factura activa para el contexto de la búsqueda.");
        const activeKnowledgeBase = knowledgeBases.filter(kb => kb.active).flatMap(kb => kb.records);
        return await reclassifyItemWithAI(description, activeKnowledgeBase, currentInvoice.data.cuit_empresa_argentina, nomencladorRecords);
    };

    const onReanalyzeBatch = async () => {
        if (failedFiles.length === 0) return;
    
        setAppState('loading');
        
        const filesToRetry = [...failedFiles];
        const stillFailing: FailedFile[] = [];
        const newlySucceeded: ProcessedInvoice[] = [];
    
        const activeKnowledgeBase = knowledgeBases.filter(kb => kb.active).flatMap(kb => kb.records);
    
        for (let i = 0; i < filesToRetry.length; i++) {
            const file = filesToRetry[i];
            setProcessingStatus({
                currentFile: `Reintentando: ${file.fileName}`,
                currentIndex: i,
                total: filesToRetry.length,
                knowledgeBaseSize: activeKnowledgeBase.length
            });
            
            if (!file.fileBase64) {
                stillFailing.push({ ...file, error: "No se puede reintentar, faltan datos del archivo." });
                continue;
            }
    
            try {
                const mimeType = file.mimeType || 'application/pdf';
                const rawData = await analyzeInvoiceWithAI(file.fileBase64, mimeType, activeKnowledgeBase, nomencladorRecords);
                const dataWithIds = addIdsToInvoiceData(rawData);
                
                // Show warning if model fallback occurred during re-analysis
                if (rawData.warning) {
                     showToast(rawData.warning, 'warning');
                }

                const succeededFile = {
                    fileName: file.fileName,
                    fileBase64: file.fileBase64,
                    mimeType: mimeType
                };
                newlySucceeded.push({ data: dataWithIds, files: [succeededFile] });

            } catch (e) {
                const message = e instanceof Error ? e.message : 'Error desconocido al reintentar';
                stillFailing.push({ ...file, error: message });
            }
        }
    
        setProcessedInvoices(prev => [...prev, ...newlySucceeded]);
        setFailedFiles(stillFailing);
    
        if (newlySucceeded.length > 0) {
             const newBatch: ProcessingHistoryBatch = {
                id: uuidv4(),
                date: new Date().toISOString(),
                internalNumber: activeBatchContext?.internalNumber,
                clientOrder: activeBatchContext?.clientOrder,
                processedInvoices: newlySucceeded,
                failedFiles: stillFailing
            };
            await saveProcessingHistoryBatch(newBatch);
            setProcessingHistory(await getAllProcessingHistory());
            showToast(`${newlySucceeded.length} archivo(s) se procesaron con éxito en el reintento.`, 'success');
        }
        if (stillFailing.length > 0) {
            showToast(`${stillFailing.length} archivo(s) siguen fallando.`, 'error');
        }
        
        setAppState('results');
        setProcessingStatus(undefined);
    };

    const renderContent = () => {
        switch (appState) {
            case 'upload':
                return <UploadSection 
                    onFileSelect={handleFileSelect} 
                    onKnowledgeBaseSelect={handleKnowledgeBaseSelect}
                    onNomencladorSelect={handleNomencladorFile}
                    onClearNomenclador={handleClearNomenclador}
                    onManualEntry={handleManualEntry}
                    knowledgeBases={knowledgeBases}
                    isKnowledgeBaseLoading={isKnowledgeBaseLoading}
                    kbUploadProgress={kbUploadProgress}
                    onToggle={handleKbToggle}
                    onDelete={handleKbDelete}
                    onRename={handleKbRename}
                    onClear={handleKbClear}
                    processingHistory={processingHistory}
                    onViewHistory={handleViewHistory}
                    onDeleteHistory={handleDeleteHistory}
                    onClearHistory={handleClearHistory}
                    showToast={showToast}
                    nomencladorRecords={nomencladorRecords}
                    kbValidationStatus={kbValidationStatus}
                />;
            case 'loading':
                return <LoadingSection status={processingStatus} />;
            case 'results':
                if (currentInvoice) {
                    return <ResultsSection 
                        data={currentInvoice.data}
                        files={currentInvoice.files}
                        knowledgeBases={knowledgeBases}
                        activeBatchContext={activeBatchContext}
                        selectedSubItemIds={selectedSubItemIds}
                        onSetSelectedSubItemIds={setSelectedSubItemIds}
                        onDataChange={handleDataChange}
                        onGroupChange={onGroupChange}
                        onSubItemChange={onSubItemChange}
                        onItemsChange={handleItemsChange}
                        onAddItem={onAddItem}
                        onAddSubItem={onAddSubItem}
                        onDeleteSubItem={onDeleteSubItem}
                        onDeleteGroup={handleDeleteGroup}
                        onMoveSubItem={onMoveSubItem}
                        onSplitSubItem={onSplitSubItem}
                        onReorderItems={onReorderItems}
                        onReorderFlatItems={onReorderFlatItems}
                        onAddToKnowledgeBase={onAddToKnowledgeBase}
                        onBulkAddToKnowledgeBase={onBulkAddToKnowledgeBase}
                        onReset={handleReset}
                        onBack={() => setCurrentInvoiceIndex(null)}
                        showToast={showToast}
                        onClassificationSearch={onClassificationSearch}
                        onReanalyzeBatch={onReanalyzeBatch}
                        nomencladorRecords={nomencladorRecords}
                    />;
                }
                return <BatchSummarySection 
                    processedInvoices={processedInvoices}
                    failedFiles={failedFiles}
                    onViewInvoice={(index) => setCurrentInvoiceIndex(index)}
                    onReset={handleReset}
                    onAddMore={handleAddMore}
                    onReanalyze={onReanalyzeBatch}
                />;
            case 'error':
                return <ErrorSection message={error || 'Ocurrió un error desconocido.'} onRetry={handleRetry} />;
            default:
                return <div>Estado desconocido</div>;
        }
    };

    return (
        <main className="container mx-auto p-4 md:p-8">
            <header className="text-center mb-8 relative flex flex-col items-center">
                <Logo className="mb-4" />
                <h1 className="text-4xl font-bold" style={{color: 'var(--color-primary)'}}>Sistema de Gestion de Aduana</h1>
                <p className="mt-2" style={{color: 'var(--color-text-secondary)'}}>
                    Automatiza la extraccion de datos y clasificacion arancelaria de tus facturas comerciales.
                </p>
                <div className="absolute right-0 top-0 flex gap-2 items-center">
                    <ThemeSelector currentTheme={currentTheme} onThemeChange={setCurrentTheme} />
                    <button 
                        onClick={() => setIsTutorialOpen(true)}
                        className="p-2 text-gray-400 hover:text-white transition-colors"
                        title="Ver Tutorial de Ayuda"
                    >
                        <HelpIcon className="w-8 h-8" />
                    </button>
                </div>
            </header>
            {renderContent()}
            {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
            <TutorialModal isOpen={isTutorialOpen} onClose={() => setIsTutorialOpen(false)} />
        </main>
    );
};

export default App;
