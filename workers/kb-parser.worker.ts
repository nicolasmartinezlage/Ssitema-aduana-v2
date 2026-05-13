import * as XLSX from 'xlsx';

// Minimal types to avoid importing from the main app, which can be complex in workers.
interface KnowledgeRecord {
  descripcion: string;
  ncm: string;
  cuit_empresa_argentina?: string;
}

// --- Utility functions copied from constants.ts to avoid module import issues in workers ---
const removeAccents = (str: string): string => {
    if (!str) return '';
    return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
};
// --- End of Utility functions ---


self.onmessage = (event: MessageEvent<{ fileBuffer: ArrayBuffer, fileName: string }>) => {
  const { fileBuffer, fileName } = event.data;
  try {
    const wb = XLSX.read(fileBuffer, { type: 'buffer' });
    const wsname = wb.SheetNames[0];
    const ws = wb.Sheets[wsname];
    const data = XLSX.utils.sheet_to_json(ws, { header: ["descripcion", "ncm", "cuit_empresa_argentina"], range: 1 });

    const newRecords: KnowledgeRecord[] = (data as any[])
      .map(row => ({
          descripcion: removeAccents((row.descripcion || '').toString().trim()),
          ncm: (row.ncm || '').toString().trim().toUpperCase(),
          cuit_empresa_argentina: (row.cuit_empresa_argentina || '').toString().replace(/[-]/g, '').trim() || undefined,
      }))
      .filter(r => r.descripcion && r.ncm);

    self.postMessage({
      status: 'success',
      fileName: fileName,
      records: newRecords,
    });
  } catch (error) {
    // Make sure error is serializable
    const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred in the worker.';
    self.postMessage({
      status: 'error',
      fileName: fileName,
      error: errorMessage,
    });
  }
};