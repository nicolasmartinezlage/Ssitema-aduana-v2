
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { InvoiceData, SubItem, ActiveBatchContext, GroupedItem } from '../types';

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

export const exportToPDF = (data: InvoiceData, batchContext: ActiveBatchContext | null, mode: 'consolidated' | 'detailed') => {
    const doc = new jsPDF();
    const pageHeight = doc.internal.pageSize.height || doc.internal.pageSize.getHeight();
    const pageWidth = doc.internal.pageSize.width || doc.internal.pageSize.getWidth();

    doc.setFontSize(22);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor('#000000');
    doc.text('Reporte del Sistema de Gestion de Aduana', pageWidth / 2, 20, { align: 'center' });
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor('#888888');
    doc.text(`Generated on: ${new Date().toLocaleString()} | Modo: ${mode === 'consolidated' ? 'Consolidado' : 'Detallado'}`, pageWidth / 2, 28, { align: 'center' });

    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor('#000000');
    doc.text('Datos Generales de la Factura', 14, 45);
    
    const generalData: (string | number)[][] = [
        ['CUIT Empresa Argentina:', data.cuit_empresa_argentina],
        ['Incoterm:', data.incoterm],
        ['Moneda (Codigo):', data.moneda_codigo],
        ['Valor FOB Total:', data.valor_fob_total.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })],
        ['Valor Flete:', data.valor_flete_total.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })],
        ['Valor Seguro:', data.valor_seguro_total.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })],
    ];
    
    if (data.tipo_operacion === 'importacion' && data.vendedor) {
        generalData.splice(1, 0, ['Vendedor:', data.vendedor]);
    }

    if (batchContext?.internalNumber) {
        generalData.unshift(['Numero Interno:', batchContext.internalNumber]);
    }
    if (batchContext?.clientOrder) {
        generalData.push(['Orden Cliente:', batchContext.clientOrder]);
    }
    
    autoTable(doc, {
        body: generalData,
        startY: 50,
        theme: 'grid',
        styles: { fontSize: 10, cellPadding: 2 },
        columnStyles: { 0: { fontStyle: 'bold', cellWidth: 40 }, 1: { cellWidth: 'auto' } },
        showHead: 'never',
    });

    const tableStartY = (doc as any).lastAutoTable.finalY + 15;
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text('Items de la Factura', 14, tableStartY);
    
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

    const tableBody: any[] = [];

    if (mode === 'detailed') {
        const tableHeaders = ["#", "NCM", "Descripcion", "Cantidad", "Unidad", "Valor FOB", "Pais"];
        const flatItems = sortedItems.flatMap(g => g.subitems.map(s => ({...s, ncm: g.sugerencia_ncm})));
        flatItems.forEach((item) => {
            tableBody.push([
                item.orden_original || '',
                item.ncm,
                item.descripcion,
                item.cantidad.toLocaleString('es-ES'),
                item.codigo_unidad,
                item.valor_total_item_fob.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
                item.codigo_pais_origen
            ]);
        });
        autoTable(doc, {
            head: [tableHeaders],
            body: tableBody,
            startY: tableStartY + 5,
            theme: 'grid',
            headStyles: { fillColor: '#000000', textColor: '#FFD700', fontStyle: 'bold' },
            styles: { fontSize: 8, cellPadding: 2 },
            columnStyles: {
                0: { cellWidth: 8 }, 1: { cellWidth: 25 }, 2: { cellWidth: 'auto' }, 3: { cellWidth: 15, halign: 'right' },
                4: { cellWidth: 12, halign: 'center' }, 5: { cellWidth: 20, halign: 'right' }, 6: { cellWidth: 12, halign: 'center' },
            },
        });
    } else { // mode === 'consolidated'
        const tableHeaders = ["#", "NCM", "Descripcion Consolidada", "Cantidad Total", "Unidad", "Valor FOB Total", "Pais(es)"];
        let order = 1;
        sortedItems.forEach(group => {
            if (group.subitems.length === 0) return;

            const totalFob = group.subitems.reduce((sum, s) => sum + s.valor_total_item_fob, 0);
            const totalQty = group.subitems.reduce((sum, s) => sum + s.cantidad, 0);
            const descriptions = group.subitems.map(s => `${s.descripcion} (x${s.cantidad})`).join('; ');
            const countries = [...new Set(group.subitems.map(s => s.codigo_pais_origen))].join(', ');
            const units = [...new Set(group.subitems.map(s => s.codigo_unidad))];

            tableBody.push([
                order++,
                group.sugerencia_ncm,
                descriptions,
                totalQty.toLocaleString('es-ES'),
                units.length === 1 ? units[0] : 'Varios',
                totalFob.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
                countries
            ]);
        });
        autoTable(doc, {
            head: [tableHeaders],
            body: tableBody,
            startY: tableStartY + 5,
            theme: 'grid',
            headStyles: { fillColor: '#000000', textColor: '#FFD700', fontStyle: 'bold' },
            styles: { fontSize: 8, cellPadding: 2 },
             columnStyles: {
                0: { cellWidth: 8 }, 1: { cellWidth: 25 }, 2: { cellWidth: 'auto' }, 3: { cellWidth: 15, halign: 'right' },
                4: { cellWidth: 12, halign: 'center' }, 5: { cellWidth: 20, halign: 'right' }, 6: { cellWidth: 12, halign: 'center' },
            },
        });
    }

    const pageCount = (doc as any).internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor('#888888');
        doc.text(`Pagina ${i} de ${pageCount}`, pageWidth / 2, pageHeight - 10, { align: 'center' });
    }

    doc.save(createFileName(data, batchContext, 'pdf'));
};
