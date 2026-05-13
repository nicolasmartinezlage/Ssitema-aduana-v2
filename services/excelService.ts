
import * as XLSX from 'xlsx';
import type { InvoiceData, ManagedKnowledgeBase, ActiveBatchContext, GroupedItem } from '../types';

const createFileName = (data: InvoiceData, batchContext: ActiveBatchContext | null, extension: string): string => {
    const sanitize = (str: string) => str.replace(/[^a-zA-Z0-9_-]/g, '');
    const internal = batchContext?.internalNumber || null;
    const order = batchContext?.clientOrder || null;
    const clientName = data.nombre_empresa_argentina?.split(' ')[0] || 'cliente';
    
    const parts = [internal, order, clientName].filter(Boolean);
    
    if (parts.length === 0) {
        return `reporte_analisis.${extension}`;
    }
    
    return `${parts.map(p => sanitize(p!)).join('_')}.${extension}`;
};

export const exportToExcel = (data: InvoiceData, batchContext: ActiveBatchContext | null, mode: 'consolidated' | 'detailed') => {
    const wb = XLSX.utils.book_new();

    // --- Sheet 1: Datos Generales ---
    const generalData = [
        ["Numero Interno", batchContext?.internalNumber || ''],
        ["Orden Cliente", batchContext?.clientOrder || ''],
        ["CUIT Empresa Argentina", data.cuit_empresa_argentina],
        ["Nombre Empresa", data.nombre_empresa_argentina],
        ["Numero de Factura", data.numero_factura],
        ["Tipo de Operacion", data.tipo_operacion],
        ["Incoterm", data.incoterm],
        ["Moneda", data.moneda_codigo],
        ["Valor FOB Total", data.valor_fob_total],
        ["Valor Flete Total", data.valor_flete_total],
        ["Moneda Flete", data.moneda_flete_codigo || ''],
        ["Valor Seguro Total", data.valor_seguro_total],
        ["Moneda Seguro", data.moneda_seguro_codigo || ''],
        ["Ajuste a Incluir (Gastos hasta FOB)", data.gastos_hasta_fob]
    ];
    if (data.tipo_operacion === 'importacion') {
        generalData.splice(5, 0, ["Vendedor", data.vendedor || '']);
        generalData.push(["Regimen", data.regimen || '']);
        generalData.push(["Aduana", data.aduana || '']);
        generalData.push(["Pais de Procedencia", data.pais_procedencia || '']);
    } else {
        generalData.push(["Aduana de Salida", data.aduana || '']);
        generalData.push(["Pais de Destino", data.pais_destino || '']);
    }
    const wsGeneral = XLSX.utils.aoa_to_sheet(generalData.filter(row => row[1] !== '' && row[1] !== undefined && row[1] !== null));
    wsGeneral['!cols'] = [{ wch: 30 }, { wch: 40 }];
    XLSX.utils.book_append_sheet(wb, wsGeneral, "Datos Generales");


    // --- Sheet 2: Detalle de Ítems ---
    const itemsData: (string | number | undefined)[][] = [];
    const headers = ["Posicion_Arancelaria", "Orden", "Descripcion", "Pais_Origen", "Valor_FOB", "Unidad_Medida", "Cantidad"];
    itemsData.push(headers);

    // Create a deep copy to sort without mutating state, and filter out empty groups
    const sortedItems = (JSON.parse(JSON.stringify(data.items)) as GroupedItem[])
        .filter(group => group.subitems && group.subitems.length > 0);

    // Sort sub-items within each group by their original order
    sortedItems.forEach(group => {
        group.subitems.sort((a, b) => (a.orden_original || 0) - (b.orden_original || 0));
    });

    // Sort groups based on the original order of their first sub-item
    sortedItems.sort((a, b) => {
        const firstA = a.subitems[0]?.orden_original || 0;
        const firstB = b.subitems[0]?.orden_original || 0;
        return firstA - firstB;
    });

    if (mode === 'detailed') {
        sortedItems.forEach(group => {
            group.subitems.forEach((subItem) => {
                itemsData.push([
                    group.sugerencia_ncm,
                    subItem.orden_original,
                    subItem.descripcion,
                    subItem.codigo_pais_origen,
                    subItem.valor_total_item_fob,
                    subItem.codigo_unidad,
                    subItem.cantidad
                ]);
            });
        });
    } else { // consolidated mode
        let order = 1;
        sortedItems.forEach(group => {
            if (group.subitems.length === 0) return;

            const totalFob = group.subitems.reduce((sum, s) => sum + s.valor_total_item_fob, 0);
            const totalQty = group.subitems.reduce((sum, s) => sum + s.cantidad, 0);
            const descriptions = group.subitems.map(s => `${s.descripcion} (x${s.cantidad})`).join('; ');
            const countries = [...new Set(group.subitems.map(s => s.codigo_pais_origen))].join(', ');
            const units = [...new Set(group.subitems.map(s => s.codigo_unidad))];
            
            itemsData.push([
                group.sugerencia_ncm,
                order++,
                descriptions,
                countries,
                parseFloat(totalFob.toFixed(2)),
                units.length === 1 ? units[0] : 'Varios',
                totalQty
            ]);
        });
    }


    const wsItems = XLSX.utils.aoa_to_sheet(itemsData);
    wsItems['!cols'] = [ { wch: 20 }, { wch: 8 }, { wch: 50 }, { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 15 } ];
    XLSX.utils.book_append_sheet(wb, wsItems, "Detalle Items");


    const excelFileName = createFileName(data, batchContext, 'xlsx');
    XLSX.writeFile(wb, excelFileName);
};

export const downloadKnowledgeBaseTemplate = () => {
    const templateData = [
        ["Descripcion", "NCM", "CUIT_Importador (Opcional)"],
        ["Laptop Modelo X", "8471.30.19.000E", "30715407759"],
        ["Celular Z-Phone", "8517.12.31.000W", "30715072870"],
        ["Pantalones de algodon para hombre", "6203.42.00.000F", ""],
        ["Vino tinto (botella 750ml)", "2204.21.00.000G", "30611122174"]
    ];

    const ws = XLSX.utils.aoa_to_sheet(templateData);
    ws['!cols'] = [ { wch: 50 }, { wch: 25 }, { wch: 25 } ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Conocimiento");
    XLSX.writeFile(wb, "plantilla_conocimiento.xlsx");
};

export const exportKnowledgeBaseToExcel = (kb: ManagedKnowledgeBase) => {
    const data = kb.records.map(r => ({ 
        Descripcion: r.descripcion, 
        NCM: r.ncm,
        CUIT_Importador: r.cuit_empresa_argentina || ''
    }));
    const ws = XLSX.utils.json_to_sheet(data, {header: ["Descripcion", "NCM", "CUIT_Importador"]});
    ws['!cols'] = [{ wch: 60 }, { wch: 25 }, { wch: 20 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Conocimiento");
    const fileName = `${(kb.name || 'base_de_conocimiento').replace(/[^a-z0-9]/gi, '_').toLowerCase()}.xlsx`;
    XLSX.writeFile(wb, fileName);
};

export const exportKnowledgeBaseToCsv = (kb: ManagedKnowledgeBase) => {
    const data = kb.records.map(r => ({ 
        Descripcion: r.descripcion, 
        NCM: r.ncm,
        CUIT_Importador: r.cuit_empresa_argentina || ''
    }));
    const ws = XLSX.utils.json_to_sheet(data, {header: ["Descripcion", "NCM", "CUIT_Importador"]});
    const csv = XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `${(kb.name || 'base_de_conocimiento').replace(/[^a-z0-9]/gi, '_').toLowerCase()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
};

export const exportKnowledgeBaseToTxt = (kb: ManagedKnowledgeBase) => {
    const txt = kb.records.map(r => `${r.ncm}\t${r.descripcion}\t${r.cuit_empresa_argentina || ''}`).join('\n');
    const blob = new Blob([txt], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `${(kb.name || 'base_de_conocimiento').replace(/[^a-z0-9]/gi, '_').toLowerCase()}.txt`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
};

export const exportKnowledgeBaseToJson = (kb: ManagedKnowledgeBase) => {
    const json = JSON.stringify(kb.records, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `${(kb.name || 'base_de_conocimiento').replace(/[^a-z0-9]/gi, '_').toLowerCase()}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
};
