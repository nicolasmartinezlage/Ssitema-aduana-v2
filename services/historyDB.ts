
import { ProcessingHistoryBatch } from '../types';

const DB_NAME = 'AduanaHistoryDB';
const DB_VERSION = 1;
const STORE_NAME = 'history';

let db: IDBDatabase | null = null;

function openDB(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        if (db) {
            return resolve(db);
        }

        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = (event) => {
            const dbInstance = (event.target as IDBOpenDBRequest).result;
            if (!dbInstance.objectStoreNames.contains(STORE_NAME)) {
                // Keypath id for batch ID
                dbInstance.createObjectStore(STORE_NAME, { keyPath: 'id' });
            }
        };

        request.onsuccess = (event) => {
            db = (event.target as IDBOpenDBRequest).result;
            resolve(db);
        };

        request.onerror = (event) => {
            console.error('IndexedDB error:', (event.target as IDBOpenDBRequest).error);
            reject('Error al abrir la base de datos de historial.');
        };
    });
}

export async function saveProcessingHistoryBatch(batch: ProcessingHistoryBatch): Promise<void> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, 'readwrite');
        const store = transaction.objectStore(STORE_NAME);

        // We store the batch. IMPORTANT: This includes base64 files.
        // IndexedDB handles larger blobs much better than localStorage (typically 50MB+ vs 5MB).
        store.put(batch);

        transaction.oncomplete = () => {
            resolve();
        };

        transaction.onerror = (event) => {
            console.error('Error al guardar historial:', (event.target as IDBTransaction).error);
            reject('Error al guardar en el historial.');
        };
    });
}

export async function getAllProcessingHistory(): Promise<ProcessingHistoryBatch[]> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, 'readonly');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.getAll();

        request.onsuccess = () => {
            // Sort in memory after fetching (IDB sorting is complex without indexes)
            const results = request.result as ProcessingHistoryBatch[];
            results.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
            resolve(results);
        };

        request.onerror = (event) => {
            console.error('Error al obtener historial:', (event.target as IDBRequest).error);
            reject('Error al leer historial.');
        };
    });
}

export async function deleteHistoryBatch(id: string): Promise<void> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        store.delete(id);

        transaction.oncomplete = () => {
            resolve();
        };

        transaction.onerror = (event) => {
            reject('Error al eliminar del historial.');
        };
    });
}

export async function clearAllHistory(): Promise<void> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        store.clear();

        transaction.oncomplete = () => {
            resolve();
        };

        transaction.onerror = (event) => {
            reject('Error al limpiar el historial.');
        };
    });
}
