
// FIX: Import React to make types like React.Dispatch available.
import React from 'react';

export type AppState = 'upload' | 'loading' | 'results' | 'error';

// Client-side types with IDs
export interface SubItem {
  id: string;
  descripcion: string;
  cantidad: number;
  codigo_unidad: string;
  valor_total_item_fob: number;
  codigo_pais_origen: string;
  valor_total_item_original?: number;
  orden_original?: number;
}

export interface GroupedItem {
  id: string;
  sugerencia_ncm: string;
  fuente_ncm?: 'historial' | 'nomenclador' | 'ia' | 'busqueda_web' | 'manual';
  justificacion?: string;
  fuente_url?: string;
  confidence?: number; // 0-100 score
  subitems: SubItem[];
}

export interface InvoiceData {
  cuit_empresa_argentina: string;
  nombre_empresa_argentina?: string;
  numero_factura?: string;
  vendedor?: string;
  tipo_operacion: 'importacion' | 'exportacion';
  regimen?: string; 
  aduana?: string; 
  pais_procedencia?: string; 
  pais_destino?: string; 
  incoterm: string;
  moneda_codigo: string;
  moneda_flete_codigo?: string; 
  moneda_seguro_codigo?: string; 
  valor_fob_total: number;
  valor_flete_total: number;
  valor_seguro_total: number;
  gastos_hasta_fob?: number;
  items: GroupedItem[];
  warning?: string; // New field for AI model warnings
}

// Raw types from Gemini API before adding client-side IDs
export interface RawSubItem {
  descripcion: string;
  cantidad: number;
  codigo_unidad: string;
  valor_total_item_fob: number;
  codigo_pais_origen: string;
  orden_original?: number;
}

export interface RawGroupedItem {
  sugerencia_ncm: string;
  fuente_ncm?: 'historial' | 'nomenclador' | 'ia' | 'busqueda_web' | 'manual';
  justificacion?: string;
  fuente_url?: string;
  confidence?: number;
  subitems: RawSubItem[];
}

export interface RawInvoiceData {
  cuit_empresa_argentina: string;
  nombre_empresa_argentina?: string;
  numero_factura?: string;
  vendedor?: string;
  tipo_operacion: 'importacion' | 'exportacion';
  regimen?: string;
  aduana?: string;
  pais_procedencia?: string;
  pais_destino?: string;
  incoterm: string;
  moneda_codigo: string;
  moneda_flete_codigo?: string;
  moneda_seguro_codigo?: string;
  valor_fob_total: number;
  valor_flete_total: number;
  valor_seguro_total: number;
  gastos_hasta_fob?: number;
  items: RawGroupedItem[];
  warning?: string; // New field for AI model warnings
}

// New types for batch processing
export interface ProcessedInvoice {
  data: InvoiceData;
  files: { fileName: string; fileBase64?: string | null; mimeType: string }[];
}

export interface FailedFile {
  fileName: string;
  error: string;
  fileBase64?: string | null;
  mimeType?: string;
}

export interface ProcessingStatus {
  currentFile: string;
  currentIndex: number;
  total: number;
  knowledgeBaseSize?: number;
  nomencladorCount?: number;
}

export interface KnowledgeRecord {
  descripcion: string;
  ncm: string;
  cuit_empresa_argentina?: string;
}

export interface NomencladorRecord {
    ncm: string;
    description: string;
}

export interface ManagedKnowledgeBase {
    id: string;
    name: string;
    recordCount: number;
    records: KnowledgeRecord[];
    active: boolean;
    createdAt: string;
}

export interface ProcessingHistoryBatch {
  id: string;
  date: string;
  internalNumber?: string;
  clientOrder?: string;
  processedInvoices: ProcessedInvoice[];
  failedFiles: FailedFile[];
}

export type ClassificationResult = Pick<RawGroupedItem, 'sugerencia_ncm' | 'fuente_ncm' | 'justificacion' | 'fuente_url'>;

export interface ActiveBatchContext {
    internalNumber?: string;
    clientOrder?: string;
}

export interface NcmSuggestion { 
    type: 'nomenclador' | 'historial'; 
    ncm: string; 
    description: string; 
    sourceName?: string; 
    isExactMatch?: boolean;
}

export interface ResultsSectionProps {
    data: InvoiceData;
    files: { fileName: string; fileBase64?: string | null; mimeType: string }[];
    knowledgeBases: ManagedKnowledgeBase[];
    activeBatchContext: ActiveBatchContext | null;
    selectedSubItemIds: Set<string>;
    onSetSelectedSubItemIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    onDataChange: <K extends keyof InvoiceData>(key: K, value: InvoiceData[K]) => void;
    onGroupChange: (groupId: string, field: keyof Omit<GroupedItem, 'id' | 'subitems'>, value: string | undefined | number) => void;
    onSubItemChange: (subItemId: string, groupId: string, field: keyof Omit<SubItem, 'id'>, value: string | number) => void;
    onItemsChange: (items: GroupedItem[]) => void;
    onAddItem: () => void;
    onAddSubItem: (groupId: string) => void;
    onDeleteSubItem: (subItemId: string, groupId: string) => void;
    onDeleteGroup: (groupId: string) => void;
    onMoveSubItem: (subItemId: string, sourceGroupId: string, newNcm: string, classificationData: Pick<RawGroupedItem, 'fuente_ncm' | 'justificacion' | 'fuente_url'>) => void;
    onSplitSubItem: (subItemId: string, groupId: string) => void;
    onReorderItems: (subItemId: string, sourceGroupId: string, targetGroupId: string, targetIndex: number) => void;
    onReorderFlatItems: (draggedItemId: string, targetItemId: string | null) => void;
    onAddToKnowledgeBase: (record: KnowledgeRecord) => void;
    onBulkAddToKnowledgeBase: (records: KnowledgeRecord[]) => void;
    onReset: () => void;
    onBack: () => void;
    showToast: (message: string, type?: 'success' | 'error' | 'warning') => void;
    onClassificationSearch: (description: string) => Promise<ClassificationResult>;
    onReanalyzeBatch: () => void;
    nomencladorRecords: NomencladorRecord[];
}

// UploadSection.tsx
export interface UploadSectionProps {
    onFileSelect: (files: FileList, internalNumber?: string, clientOrder?: string, shouldGroupItems?: boolean) => void;
    onKnowledgeBaseSelect: (files: FileList) => void;
    onNomencladorSelect: (file: File) => void;
    onClearNomenclador: () => void;
    onManualEntry: (internalNumber?: string, clientOrder?: string) => void;
    knowledgeBases: ManagedKnowledgeBase[];
    isKnowledgeBaseLoading: boolean;
    kbUploadProgress: { current: number; total: number };
    onToggle: (id: string) => void;
    onDelete: (id: string) => void;
    onRename: (id: string, newName: string) => void;
    onClear: (id: string) => void;
    processingHistory: ProcessingHistoryBatch[];
    onViewHistory: (batchId: string) => void;
    onDeleteHistory: (batchId: string) => void;
    onClearHistory: () => void;
    showToast: (message: string, type: 'success' | 'error' | 'warning') => void;
    nomencladorRecords: NomencladorRecord[];
    kbValidationStatus: Record<string, 'valid' | 'invalid' | 'validating'>;
}
