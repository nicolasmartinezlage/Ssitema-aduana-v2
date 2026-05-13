
import { NomencladorRecord } from '../types';
import { normalizeNcm } from '../constants';

const removeAccents = (str: string): string => {
    return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
};

export function searchNomenclador(queryStr: string, records: NomencladorRecord[]): NomencladorRecord[] {
    if (!queryStr || records.length === 0) return [];
    
    const normalizedDescQuery = removeAccents(queryStr.toLowerCase().trim());
    const normalizedNcmQuery = normalizeNcm(queryStr).toLowerCase();
    
    const ncmResults: NomencladorRecord[] = [];
    const descResults: NomencladorRecord[] = [];
    
    // Performance optimization: 
    // 1. If it looks like an NCM prefix, prioritize that search.
    // 2. Iterate once.
    // 3. Early exit if we have enough results.
    for (const record of records) {
        if (normalizedNcmQuery && normalizeNcm(record.ncm).toLowerCase().startsWith(normalizedNcmQuery)) {
            ncmResults.push(record);
        } else if (removeAccents(record.description.toLowerCase()).includes(normalizedDescQuery)) {
            descResults.push(record);
        }
        
        if (ncmResults.length >= 50 && descResults.length >= 20) break;
    }

    return [...ncmResults.slice(0, 50), ...descResults.slice(0, 20)].slice(0, 50);
}

export function saveNomencladorToLocalStorage(records: NomencladorRecord[]): void {
    try {
        localStorage.setItem('nomencladorRecords', JSON.stringify(records));
        console.log(`Saved ${records.length} Nomenclador records to localStorage`);
    } catch (error) {
        console.error("Error saving Nomenclador to localStorage:", error);
    }
}

export function loadNomencladorFromLocalStorage(): NomencladorRecord[] {
    try {
        const stored = localStorage.getItem('nomencladorRecords');
        if (stored) {
            const records = JSON.parse(stored);
            console.log(`Loaded ${records.length} Nomenclador records from localStorage`);
            return records;
        }
    } catch (error) {
        console.error("Error loading Nomenclador from localStorage:", error);
    }
    return [];
}

export function clearNomencladorFromLocalStorage(): void {
    localStorage.removeItem('nomencladorRecords');
    console.log("Cleared Nomenclador from localStorage");
}

export function getNcmRecord(ncm: string, records: NomencladorRecord[]): NomencladorRecord | undefined {
    if (!ncm || records.length === 0) return undefined;
    
    const normalized = normalizeNcm(ncm).toLowerCase();
    
    // Exact match first
    let match = records.find(r => r.ncm === ncm);
    if (match) return match;

    // Fallback to normalized match
    match = records.find(r => normalizeNcm(r.ncm).toLowerCase() === normalized);
    if (match) return match;

    // If it's a partial NCM (less than 12 chars), try prefix matching
    if (normalized.length >= 4 && normalized.length < 12) {
        // Find the first record that starts with this prefix
        match = records.find(r => normalizeNcm(r.ncm).toLowerCase().startsWith(normalized));
        return match;
    }

    return undefined;
}

export function searchNcmByPrefix(prefix: string, records: NomencladorRecord[], limitCount: number = 20): NomencladorRecord[] {
    if (!prefix || records.length === 0) return [];
    
    const normalizedPrefix = normalizeNcm(prefix).toLowerCase();
    
    const results = records.filter(r => {
        const normalizedNcmValue = normalizeNcm(r.ncm).toLowerCase();
        return normalizedNcmValue.startsWith(normalizedPrefix);
    });
    
    return results.slice(0, limitCount);
}

export function findClosestNcm(targetNcm: string, records: NomencladorRecord[]): NomencladorRecord | null {
    if (!targetNcm || records.length === 0) return null;
    
    const cleanTarget = targetNcm.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (cleanTarget.length < 2) return null;

    let bestMatch: NomencladorRecord | null = null;
    let maxMatchLength = -1;

    for (const record of records) {
        const cleanRecordNcm = record.ncm.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
        let matchLength = 0;
        const minLen = Math.min(cleanTarget.length, cleanRecordNcm.length);
        
        for (let i = 0; i < minLen; i++) {
            if (cleanTarget[i] === cleanRecordNcm[i]) {
                matchLength++;
            } else {
                break;
            }
        }

        // Minimum 2 digits match (Chapter level)
        if (matchLength >= 2) {
            if (matchLength > maxMatchLength) {
                maxMatchLength = matchLength;
                bestMatch = record;
            } else if (matchLength === maxMatchLength && bestMatch) {
                // Tie-breaking logic: prefer "Other" (90) or "General" (00) categories
                const currentClean = bestMatch.ncm.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
                
                const isNew90 = cleanRecordNcm.includes('90');
                const isCurrent90 = currentClean.includes('90');
                const isNew00 = cleanRecordNcm.includes('00');
                const isCurrent00 = currentClean.includes('00');

                if (isNew90 && !isCurrent90) {
                    bestMatch = record;
                } else if (isNew00 && !isCurrent90 && !isCurrent00) {
                    bestMatch = record;
                } else if (cleanRecordNcm.length < currentClean.length) {
                    // Prefer shorter (more general) codes if lengths match
                    bestMatch = record;
                }
            }
        }
    }
    return bestMatch;
}