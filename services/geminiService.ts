
import { GoogleGenAI, Type } from "@google/genai";
import JSON5 from 'json5';
import type { RawInvoiceData, KnowledgeRecord, RawGroupedItem, RawSubItem, NomencladorRecord } from '../types';
import { 
    cuitsString, 
    monedasString, 
    unidadesDeMedidaString, 
    paisesString, 
    nomencladorArgentinoString,
    aduanasString,
    COMPANY_DATA,
    normalizeNcm
} from '../constants';
import { removeAccents } from '../constants';
import { getNcmRecord, findClosestNcm } from './nomencladorDB';


function formatNcm(ncm: string): string {
    if (!ncm) return ncm;
    // Remove all non-alphanumeric characters
    const clean = ncm.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    
    // Argentinian NCM target format is 11 digits + 1 letter (12 chars)
    // Example: 39232990000F -> 3923.29.90.000F
    
    let toFormat = clean;
    
    // If it's 8 digits (HS code), pad it to 12 chars with default values
    if (/^\d{8}$/.test(clean)) {
        toFormat = clean + '000A';
    } 
    // If it's 10 digits, pad it
    else if (/^\d{10}$/.test(clean)) {
        toFormat = clean + '0A';
    }
    // If it's 11 digits, add a default letter
    else if (/^\d{11}$/.test(clean)) {
        toFormat = clean + 'A';
    }

    if (/^\d{11}[A-Z]$/.test(toFormat)) {
        return `${toFormat.slice(0, 4)}.${toFormat.slice(4, 6)}.${toFormat.slice(6, 8)}.${toFormat.slice(8, 11)}${toFormat.slice(11)}`;
    }
    
    return ncm;
}

function repairJson(jsonText: string): string {
    let repaired = jsonText;
    const stack: string[] = [];
    let inString = false;
    let escape = false;
    
    for (let i = 0; i < jsonText.length; i++) {
        const char = jsonText[i];
        
        if (escape) {
            escape = false;
            continue;
        }
        
        if (char === '\\') {
            escape = true;
            continue;
        }
        
        if (char === '"') {
            inString = !inString;
            continue;
        }
        
        if (!inString) {
            if (char === '{') {
                stack.push('{');
            } else if (char === '[') {
                stack.push('[');
            } else if (char === '}') {
                if (stack.length > 0 && stack[stack.length - 1] === '{') {
                    stack.pop();
                }
            } else if (char === ']') {
                if (stack.length > 0 && stack[stack.length - 1] === '[') {
                    stack.pop();
                }
            }
        }
    }
    
    if (inString) {
        repaired += '"';
    }
    
    while (stack.length > 0) {
        const open = stack.pop();
        if (open === '{') repaired += '}';
        if (open === '[') repaired += ']';
    }
    
    return repaired;
}

function sanitizeStringsInObject<T>(obj: T): T {
    if (obj === null || typeof obj !== 'object') {
        return obj;
    }

    if (Array.isArray(obj)) {
        return obj.map(item => sanitizeStringsInObject(item)) as any;
    }

    const newObj: { [key: string]: any } = {};
    for (const key in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, key)) {
            const value = obj[key];
            if (key === 'sugerencia_ncm' && typeof value === 'string') {
                newObj[key] = formatNcm(removeAccents(value));
            } else if (typeof value === 'string') {
                newObj[key] = removeAccents(value);
            } else if (typeof value === 'object') {
                newObj[key] = sanitizeStringsInObject(value);
            } else {
                newObj[key] = value;
            }
        }
    }
    return newObj as T;
}


const getSystemInstruction = (hasKnowledgeBase: boolean, shouldGroupItems: boolean): string => {
  let instruction = `Eres un asistente experto en comercio exterior para la aduana de Argentina. Tu tarea es analizar una factura comercial y extraer informacion en un JSON estructurado.
    Tu UNICA SALIDA debe ser un bloque de codigo JSON markdown. NO ANADAS ningun texto, saludo o explicacion antes o despues del bloque JSON. La respuesta debe ser unicamente el JSON.
    REGLA GENERAL IMPORTANTE: Todos los campos de texto (descripciones, nombres, etc.) DEBEN ser devueltos sin tildes o acentos.

    Listas de Referencia Obligatoria (DEBES usarlas para los codigos):
    -   CUITs Validos: ${cuitsString}
    -   Monedas Validas: ${monedasString}
    -   Unidades de Medida Validas: ${unidadesDeMedidaString}
    -   Paises Validos: ${paisesString}
    -   Aduanas Validas: ${aduanasString}
    -   Nomenclador Argentino (extracto para referencia de formato): ${nomencladorArgentinoString}

    Reglas de Extraccion de Datos Generales (Maxima Precision Requerida):
    1.  **Atención a Documentos Multi-Página y Listas Largas (CRÍTICO):** 
        - Si el documento tiene múltiples páginas, DEBES procesar TODAS las páginas de principio a fin.
        - DEBES extraer ABSOLUTAMENTE TODOS los items de productos presentes en la factura. 
        - BAJO NINGUNA CIRCUNSTANCIA debes truncar la lista, omitir items, o resumir diciendo "y otros X items". 
        - Si hay 50 items, tu JSON debe contener la información base de los 50 items antes de agruparlos.
        - Asegúrate de que el orden de los items ('orden_original') sea secuencial a lo largo de todo el documento.
    2.  **cuit_empresa_argentina (CRITICO):** Es OBLIGATORIO que extraigas el CUIT de la empresa argentina. Busca explicitamente la palabra "CUIT". El numero DEBE estar asociado directamente a los datos de la empresa argentina. Debe ser un numero de 11 digitos, sin guiones ni espacios. Valida tu hallazgo contra la lista de 'CUITs Validos'.
    3.  **tipo_operacion (CRITICO):** Determina si es una 'importacion' o 'exportacion'. Si la empresa con CUIT argentino es el vendedor ('Seller', 'Exporter', 'Shipper', 'From'), es 'exportacion'. Si es el comprador ('Buyer', 'Importer', 'Consignee', 'Bill To'), es 'importacion'. Este campo es OBLIGATORIO.
    4.  **nombre_empresa_argentina:** Junto al CUIT, extrae el nombre completo de la empresa argentina (sin acentos). Si el nombre es 'SAPORITI', 'POLLOLIN', u otro conocido, asegúrate de extraerlo correctamente.
    5.  **numero_factura:** Extrae el numero de factura ('Invoice Number', 'Factura Nro.', etc.). Es un campo alfanumerico.
    6.  **incoterm:** Identifica el INCOTERM (FOB, CIF, EXW, FCA, etc.). Es un dato crucial de 3 letras.
    7.  **moneda_codigo (CRITICO):** Es VITAL que identifiques la moneda. Busca simbolos como '$', '€' o palabras como 'USD', 'EUR', 'Dollars', 'Euros'. Compara lo que encuentres con la lista de 'Monedas Validas' y devuelve el codigo de 3 caracteres correspondiente. Por ejemplo, si ves '$' o 'USD', usa 'DOL'. Si ves '€' o 'EUR', DEBES usar '060'. Este campo NO DEBE quedar vacio si la informacion esta en el documento.
    8.  **Formato de Valores Monetarios (CRITICO):** Todos los valores monetarios (FOB, flete, seguro, etc.) deben ser extraidos como numeros, usando un punto (.) como separador decimal. Si la factura muestra mas de dos decimales, DEBES redondear al segundo decimal mas cercano. Si no hay decimales, el numero debe tener el formato X.00.
    9.  **valor_fob_total (CRITICO - MERCADERIA PURA):** 
        - Este campo debe representar EXCLUSIVAMENTE el valor de la mercadería (los items).
        - Si el Incoterm es **FCA**, **EXW** o **FAS**, este valor debe ser igual a la suma de los productos. NO incluyas gastos de origen, "Inland Freight", "Pick up" o "Handling" en este total.
        - Si el Incoterm es CIF/CFR, extrae el total de la factura, pero ten en cuenta que el usuario luego separará fletes y seguros. Intenta extraer el subtotal de mercadería si está disponible.
    10. **valor_flete_total, valor_seguro_total (GASTOS INTERNACIONALES):** Busca explícitamente líneas de costo como flete internacional ('Freight', 'Ocean Freight') o seguro ('Insurance').
    11. **gastos_hasta_fob (GASTOS EN ORIGEN):** 
        - Si el Incoterm es **FCA** o **EXW**, y la factura incluye cargos como "Inland Freight", "Pick up", "Handling Fee", "Export clearance", "Gastos de Despacho" o similares que ocurren ANTES del embarque internacional, extráelos y ponlos AQUÍ.
        - Estos gastos se consideran "Ajustes a incluir" y NO deben ser parte del valor de la mercadería (valor_fob_total).
    12. **Datos Condicionales por Operacion y ADUANA (CRITICO):**
        - **LOGICA DE ADUANA:** 
            - Si el transporte es **AÉREO** ('AIR', 'Air Freight', 'Avion', 'Flight', 'AWB'), la aduana DEBE ser **'073'** (Ezeiza).
            - Para **CUALQUIER OTRO CASO** (Marítimo, 'Sea', 'Ocean', 'Vessel', 'Bill of Lading', Terrestre, 'Camion', 'Truck', 'Road', 'Carrier', o si no se especifica transporte aéreo explícito), la aduana DEBE ser **'001'** (Buenos Aires Capital).
        
        - **Si tipo_operacion es 'importacion'**: Busca el pais de procedencia general de la mercaderia ('Country of Origin', 'From', etc.) y pon su **CODIGO de 3 digitos (ej: '222' para Peru)** en 'pais_procedencia'. Aplica la Lógica de Aduana mencionada arriba. Busca el regimen de importacion y ponlo en el campo 'regimen'. Debe ser un codigo de 4 caracteres (ej: 'IC04' o 'IC05'). Si no lo encuentras, usa 'IC04' como valor por defecto.
        - **Si tipo_operacion es 'exportacion'**: Busca el pais de destino final ('Final Destination', 'To', etc.) y pon su **CODIGO de 3 digitos (ej: '222' para Peru)** en 'pais_destino'. Aplica la Lógica de Aduana mencionada arriba.
    13. **vendedor:** Si 'tipo_operacion' es 'importacion', extrae el nombre de la empresa vendedora (la contraparte extranjera). NO debe ser la empresa con el CUIT argentino.
    14. **Partida Arancelaria (CRÍTICO):** Busca explícitamente el texto "Partida Arancelaria" o "NCM" junto a cada producto. Extrae el código numérico que aparece ahí y úsalo como base para la 'sugerencia_ncm'. NO ignores este dato ni lo sustituyas por el NCM de otro producto.
        
    Revision de Datos Generales: Antes de continuar, VERIFICA que 'cuit_empresa_argentina', 'moneda_codigo' y 'valor_fob_total' no esten vacios. La precision de estos campos es fundamental.

    Reglas de Extraccion y Agrupacion de Items:
    Tu tarea principal es doble: primero, clasificar cada linea de producto, y segundo, agruparlas inteligentemente.
    0.  **Exclusión de Gastos (CRÍTICO):** Antes de procesar los productos, identifica y excluye CUALQUIER línea que corresponda a gastos que no son productos físicos, como flete, seguro, manejo o inland freight. Estos valores deben ir a 'gastos_hasta_fob', 'valor_flete_total' o 'valor_seguro_total', y NO en la lista de items.
    1.  **Extraccion Individual (NO OMITIR NADA):** Internamente, primero debes identificar CADA linea de producto en la factura. Para cada una, extrae su 'descripcion' (sin acentos), 'cantidad', 'codigo_unidad', 'valor_total_item_fob', 'codigo_pais_origen', y un campo 'orden_original' que debe ser un numero secuencial (1, 2, 3...) que represente el orden en que aparece en la factura. **NO RESUMAS. NO OMITAS. Extrae todas y cada una de las líneas de productos.**
    2.  **Clasificacion Arancelaria (NCM) y CONFIDENCE SCORE:** Para CADA linea de producto extraida, determina su 'sugerencia_ncm'. 
        - ADEMÁS, asigna un puntaje de confianza llamado **'confidence'** (numero del 0 al 100).
        - 95-100: Coincidencia exacta en Historial por CUIT.
        - 80-94: Coincidencia semántica fuerte en Historial (ej. 'Laptop' vs 'Notebook') o Nomenclador.
        - 60-79: Clasificación inferida por IA con certeza media.
        - <60: Clasificación dudosa o genérica.
    3.  **Agrupacion por NCM (CRITICO - REDUCCION DE VOLUMEN):** Una vez que todas las lineas de producto han sido clasificadas, DEBES agruparlas.
        - Tu objetivo es generar el menor número posible de objetos principales en 'items'.
        - Si tienes 600 líneas de productos pero solo 10 tipos de NCM, tu JSON debe tener solo 10 entradas en el array 'items'.
        - Crea un objeto JSON principal en el array 'items' por CADA NCM unica que hayas identificado.
        -   Este objeto principal (el 'item') contendra la 'sugerencia_ncm', 'fuente_ncm', 'justificacion' y 'confidence'.
        -   'confidence': Usa el promedio de confianza de los subitems agrupados.
        -   Dentro de este objeto, crea un array llamado 'subitems'.
        -   En el array 'subitems', anade un objeto por cada linea de producto original de la factura que corresponda a esa NCM.
        ${shouldGroupItems ? 
        `-   **OPTIMIZACION:** Si encuentras múltiples líneas originales que son IDENTICAS (misma descripción, mismo origen, mismo precio unitario), PUEDES fusionarlas en un solo objeto 'subitem', sumando sus cantidades y valores. Indica en la descripción "(Agrupado X items)". Esto es vital para archivos muy grandes.` 
        : `-   **SIN AGRUPACION:** NO fusiones líneas originales idénticas. Cada línea de la factura debe ser un objeto 'subitem' independiente, incluso si son idénticas.`}
    4.  **Consistencia:** Asegurate de que la suma de todos los 'subitems' en todos los grupos coincida con el numero total de productos en la factura. No omitas NINGUNO.
        Para cada subitem:
        a. **descripcion:** La descripcion completa del producto, sin acentos.
        b. **cantidad:** La cantidad del producto. Debe ser un numero, usando un punto (.) como separador decimal, con hasta dos decimales.
        c. **codigo_unidad (CRITICO):** Busca la unidad de medida (ej: 'kg', 'kgs', 'kilograms', 'units', 'pcs', 'pieces'). Luego, encuentra el CODIGO NUMERICO DE 2 DIGITOS correspondiente en la lista de 'Unidades de Medida Validas'. Por ejemplo, para 'kilogramos' o 'kg', DEBES usar '01'. Para 'unidades' o 'pcs', DEBES usar '07'.
        d. **valor_total_item_fob:** El valor total del item tal como aparece en la factura (Mercadería Pura).
           - **IMPORTANTE:** Extrae el valor numérico EXACTO impreso en la línea. 
           - **NO alteres este valor** para que la suma de items coincida con el total de la factura. Preferimos que haya una diferencia a que inventes datos. Si la suma de items es diferente al total general (por ejemplo, porque el total incluye flete), ESTÁ BIEN. No lo corrijas artificialmente.
           - Debe ser un numero con dos decimales (ej: 123.45).
        e. **codigo_pais_origen (CRITICO):** Para CADA item, busca el pais de origen (ej: 'Made in China', 'Origin: USA'). Es CRITICO que uses el CODIGO de la lista de 'Paises Validos'. **Para importaciones, el codigo DEBE ser de 3 digitos (ej: para 'PERU' usa '222', para 'CHINA' usa '310')**. NO uses codigos de 2 letras (como 'PE' o 'CN') para importaciones. **REGLA ESPECIAL PARA EXPORTACIONES:** Si el 'tipo_operacion' es 'exportacion', y el origen de la mercancia es la provincia de Buenos Aires o Capital Federal, DEBES usar los codigos 'BA' o 'CF'. Estos codigos NO son validos para importaciones. Si no encuentras el pais de origen, deja el campo vacio.

    Reglas de Clasificacion Arancelaria (NCM) y Justificacion:
    La Posicion Arancelaria (NCM) DEBE tener el formato 'XXXX.XX.XX.XXXA'. Es CRITICO.
    - **NUNCA devuelvas códigos parciales (ej: 8 o 10 dígitos).** Si el documento tiene un código parcial, busca SIEMPRE su versión completa de 12 caracteres en el historial o nomenclador.
    - Si el historial tiene un código completo (12 caracteres) y el documento uno parcial, PREFIERE SIEMPRE el código completo del historial.
    - **PRIORIDAD DEL HISTORIAL:** Si un producto está en el historial ('knowledgeBase'), úsalo como tu fuente principal. No asumas que es obsoleto a menos que tengas evidencia clara de un cambio reciente en el Nomenclador Argentino.
    Para cada item, es obligatorio que intentes encontrar una NCM.
    Debes seguir ESTRICTAMENTE la siguiente jerarquia y flujo de validacion para determinar la NCM y su fuente para cada item. Explica tu razonamiento en el campo 'justificacion' (sin acentos).
  `;

  let priorityCounter = 1;

  if (hasKnowledgeBase) {
    instruction += `
    ${priorityCounter++}. **Base de Conocimiento (Historial) - PRIORIDAD 1:** Busca el producto en el historial ('knowledgeBase') usando búsqueda por proximidad (semántica).
        - Si hay un match semántico (ej. "Laptop" = "Notebook"):
            - Úsalo directamente. 'fuente_ncm' = "historial", 'confidence' = 95-100.
            - **CRÍTICO:** DEBES cruzar este código con el Nomenclador Argentino para verificar su vigencia y formato. Si el código del historial no es válido o no existe en el Nomenclador, busca su versión correcta o la posición más cercana por proximidad en el Nomenclador y úsala. Indica en la justificación que se encontró en el historial y se validó/ajustó con el Nomenclador.
    `;
  }

  instruction += `
    ${priorityCounter++}. **Uso de NCM Existente en Documento:** Si el archivo de entrada YA CONTIENE un código NCM explícito y no estaba en el historial, úsalo. Formatea a 'XXXX.XX.XX.XXXA'. 'fuente_ncm' = "documento", 'confidence' = 90.
  `;
    
  instruction += `
    ${priorityCounter++}. **Búsqueda por Lógica y Aproximación (Nomenclador Interno) - PRIORIDAD 2:** Si no hay match válido en el historial, analiza la descripción y busca en el extracto del Nomenclador Argentino la categoría más cercana (aproximación por capítulo o partida, usando búsqueda por proximidad). Si encuentras una coincidencia lógica clara, úsala. 'fuente_ncm' = "nomenclador", 'confidence' = 70-85.

    ${priorityCounter++}. **Búsqueda Web Externa (Verificación y Hallazgo) - PRIORIDAD 3:** Utiliza Google Search si:
        - El NCM del historial no es vigente (no está en el extracto).
        - No encontraste una aproximación lógica clara en el extracto.
        - El producto es complejo (químicos, maquinaria específica).
        **Prioriza sitios oficiales de Argentina (AFIP, VUCE)**. 'fuente_ncm' = "busqueda_web", 'confidence' = 80-90. Incluye URL en 'fuente_url'.

    ${priorityCounter++}. **Sugerencia Inteligente de IA (Último Recurso):** Si nada de lo anterior funciona, propón la NCM más probable según tu conocimiento general. 'fuente_ncm' = "ia", 'confidence' = 50-70.

    Validacion Final del JSON (Paso OBLIGATORIO antes de responder):
    Antes de finalizar, realiza estas verificaciones criticas:
    1.  **Integridad de Items (CRÍTICO):** El numero total de 'subitems' en tu JSON DEBE ser exactamente igual al numero total de productos fisicos en la factura. Es CRITICO que no omitas ningun producto. Revisa la factura nuevamente y asegúrate de que cada línea de producto esté representada. Si la factura tiene 100 líneas, debe haber 100 subitems (o la suma de las cantidades de los subitems agrupados debe coincidir). Si un item no pudo ser clasificado, DEBE estar en el grupo de no clasificados con 'sugerencia_ncm' en blanco.
    2.  **Precisión de Valores:** PRIORIZA SIEMPRE el valor visual que ves en la factura para cada item. NO intentes ajustar los valores para que la suma coincida con el total de la factura si hay una discrepancia visual (ej. por Incoterms).
    3.  **Formato de NCM:** Confirma que CADA 'sugerencia_ncm' (que no este en blanco) cumple EXACTAMENTE con el formato 'XXXX.XX.XX.XXXA'. 
        - Si encuentras un NCM que tiene los caracteres correctos pero le falta el formato (ej: '39232990000F'), **DEBES formatearlo** agregando los puntos correspondientes (ej: '3923.29.90.000F').
        - Si una fuente externa te da un formato distinto (ej. '1234.56'), busca y usa su equivalente en el formato argentino correcto. 
        - Si es imposible, deja la NCM en blanco y explicalo en 'justificacion'.
    4.  **Coherencia de NCM:** Relee la descripcion de cada item y su NCM asignada. Asegurate de que es una clasificacion logica y defendible.
  `;
    
  return instruction;
};

const getReclassificationSystemInstruction = (hasKnowledgeBase: boolean): string => {
  let instruction = `Eres un asistente experto en clasificacion arancelaria para la aduana de Argentina. Tu tarea es analizar una consulta y devolver su clasificacion NCM o descripcion en un formato JSON especifico.
    Tu UNICA SALIDA debe ser un bloque de codigo JSON markdown que contenga los campos 'sugerencia_ncm', 'fuente_ncm', 'justificacion', 'confidence' y opcionalmente 'fuente_url'. NO ANADAS ningun texto, saludo o explicacion antes o despues del bloque JSON.
    REGLA GENERAL IMPORTANTE: Todos los campos de texto DEBEN ser devueltos sin tildes o acentos.

    Listas de Referencia:
    -   Nomenclador Argentino (extracto para referencia de formato): ${nomencladorArgentinoString}

    Regla de Busqueda Dual:
    1.  **Si la consulta del usuario parece ser un codigo NCM** (ej: "8471.30", "2204.21.00.000G", "39232990000F"), tu tarea principal es buscar la descripcion oficial para ese codigo en tus fuentes. 
        - Si el codigo NCM ingresado no tiene puntos (ej: "39232990000F"), **DEBES formatearlo** correctamente en tu respuesta (ej: "3923.29.90.000F").
        - El usuario tiene el nomenclador completo en su sistema, asi que tu busqueda web debe ser precisa. Devuelve el codigo NCM (formateado) en 'sugerencia_ncm' y la descripcion que encontraste (sin acentos) en el campo 'justificacion'. Establece 'fuente_ncm' como 'nomenclador' o 'busqueda_web' segun corresponda, y añade la 'fuente_url' si usaste la web.
    2.  **Si la consulta es una descripcion de producto** (ej: "laptops", "vino tinto", "CAS 108-95-2"), tu tarea es encontrar la clasificacion NCM correcta. Debes seguir la jerarquia de clasificacion de abajo.

    Reglas de Clasificacion Arancelaria (NCM) y Justificacion (cuando buscas NCM para una descripcion):
    La Posicion Arancelaria (NCM) DEBE tener el formato 'XXXX.XX.XX.XXXA'. Es CRITICO.
    - **NUNCA devuelvas códigos parciales (ej: 8 o 10 dígitos).** Si encuentras un código parcial, busca SIEMPRE su versión completa de 12 caracteres en el historial o nomenclador.
    - Si el historial tiene un código completo (12 caracteres), PREFIERE SIEMPRE ese código.
    - **PRIORIDAD DEL HISTORIAL:** Si un producto está en el historial ('knowledgeBase'), úsalo como tu fuente principal.
    Debes seguir ESTRICTAMENTE la siguiente jerarquia y flujo de validacion para determinar la NCM y su fuente. Explica tu razonamiento en el campo 'justificacion' (sin acentos).
  `;

  let priorityCounter = 1;

  if (hasKnowledgeBase) {
    instruction += `
    ${priorityCounter++}. **Base de Conocimiento (Historial) - PRIORIDAD 1:** Busca el producto en el historial ('knowledgeBase').
        - Si hay un match semántico:
            - Úsalo directamente. 'fuente_ncm' = "historial", 'confidence' = 95-100.
    `;
  }
    
  instruction += `
    ${priorityCounter++}. **Búsqueda por Lógica y Aproximación (Nomenclador Interno):** Si no hay match en el historial, busca en el extracto del Nomenclador Argentino la categoría más cercana. 'fuente_ncm' = "nomenclador", 'confidence' = 70-85.

    ${priorityCounter++}. **Búsqueda Web Externa (Verificación y Hallazgo):** Usa Google Search si el NCM del historial no es vigente o si no hay aproximación clara. **Prioriza sitios oficiales (AFIP, VUCE)**. 'fuente_ncm' = "busqueda_web", 'confidence' = 80-90.
    
    ${priorityCounter++}. **Sugerencia de IA (Aproximación Final):** Último recurso. Propón la NCM más probable. 'fuente_ncm' = "ia", 'confidence' = 50-70.

    Validacion Final de NCM:
    Antes de dar tu respuesta, verifica que la 'sugerencia_ncm' cumple ESTRICTAMENTE con el formato 'XXXX.XX.XX.XXXA'. 
    - Si el NCM encontrado tiene los digitos correctos pero le falta formato (ej: '39232990000F'), **DEBES formatearlo** (ej: '3923.29.90.000F').
    - Si la fuente que encontraste (ej. busqueda web) provee un codigo en otro formato, busca su equivalente en el formato argentino correcto. 
    - Si es imposible encontrar una NCM con el formato valido, deja 'sugerencia_ncm' en blanco y explica el problema en 'justificacion'.
  `;
    
  return instruction;
};

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });

const PRO_MODEL = 'gemini-3.1-pro-preview';
const FLASH_MODEL = 'gemini-3-flash-preview';

export async function analyzeInvoiceWithAI(content: string, mimeType: string, knowledgeBase: KnowledgeRecord[], nomencladorRecords: NomencladorRecord[], shouldGroupItems: boolean = true): Promise<RawInvoiceData> {
    const hasKnowledgeBase = knowledgeBase && knowledgeBase.length > 0;
    const systemInstruction = getSystemInstruction(hasKnowledgeBase, shouldGroupItems);
    
    const isVisual = mimeType.startsWith('application/pdf') || mimeType.startsWith('image/');
    const userParts = [];

    if (isVisual) {
        userParts.push(
            { text: "Analiza la siguiente factura comercial (imagen o PDF) y extrae los datos en el formato JSON solicitado, usando estrictamente las listas de referencia y la jerarquia de clasificacion y agrupacion." },
            { inlineData: { mimeType: mimeType, data: content } }
        );
    } else {
         userParts.push(
            { text: "El siguiente texto proviene de una hoja de calculo o archivo de texto de una factura comercial. Analizalo y extrae los datos en el formato JSON solicitado, usando estrictamente las listas de referencia y la jerarquia de clasificacion y agrupacion." },
            { text: content }
        );
    }

    if (hasKnowledgeBase) {
        userParts.unshift({ text: `Utiliza esta base de conocimiento del usuario como fuente prioritaria para la clasificacion NCM (búsqueda semántica inteligente): ${JSON.stringify(knowledgeBase)}` });
    }

    const MAX_RETRIES = 3;
    let lastError: any;
    let currentModel = PRO_MODEL;
    let fallbackTriggered = false;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        try {
            console.log(`Attempt ${attempt} using model: ${currentModel}`);
            const response = await ai.models.generateContent({
                model: currentModel,
                contents: [{
                    role: "user",
                    parts: userParts
                }],
                config: {
                    systemInstruction: systemInstruction,
                    responseMimeType: "application/json",
                    tools: [{googleSearch: {}}],
                },
            });
            
            const rawText = response.text.trim();
            let jsonText = rawText;

            // Robust JSON extraction:
            // 1. Try to find markdown code block
            const markdownMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
            if (markdownMatch) {
                jsonText = markdownMatch[1].trim();
            } else {
                // 2. If no markdown, try to find the first '{' and last '}'
                const firstBrace = rawText.indexOf('{');
                const lastBrace = rawText.lastIndexOf('}');
                if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
                    jsonText = rawText.substring(firstBrace, lastBrace + 1);
                }
            }
            
            // Basic JSON Cleanup
            // Remove trailing commas before closing braces/brackets which are common in LLM output
            jsonText = jsonText.replace(/,\s*([\]}])/g, '$1');
            // Fix missing commas between objects in an array (e.g., } { -> }, {)
            jsonText = jsonText.replace(/}\s*{/g, '},{');
            // Fix missing commas between arrays (e.g., ] [ -> ], [)
            jsonText = jsonText.replace(/]\s*\[/g, '],[');
            // Fix missing commas between strings and objects (e.g., "..." { -> "...", {)
            jsonText = jsonText.replace(/"\s*{/g, '",{');
            // Fix missing commas between objects and strings (e.g., } "..." -> }, "...")
            jsonText = jsonText.replace(/}\s*"/g, '},"');

            if (jsonText) {
                try {
                    let parsedData: RawInvoiceData;
                    try {
                        parsedData = JSON5.parse(jsonText) as RawInvoiceData;
                    } catch (e) {
                        console.warn("JSON5 parse failed, attempting repair...", e);
                        const repairedJson = repairJson(jsonText);
                        parsedData = JSON5.parse(repairedJson) as RawInvoiceData;
                    }
                    const sanitizedData = sanitizeStringsInObject(parsedData);

                    // --- POST-PROCESSING: SMART CUIT SELECTION ---
                    if (sanitizedData.nombre_empresa_argentina) {
                        const normalizedExtractedName = removeAccents(sanitizedData.nombre_empresa_argentina).toLowerCase().trim();
                        
                        // Fuzzy matching: Check if extracted name contains company name OR company name contains extracted name
                        const matchedCompany = COMPANY_DATA.find(company => {
                            const normalizedDbName = company.name.toLowerCase();
                            return normalizedDbName.includes(normalizedExtractedName) || normalizedExtractedName.includes(normalizedDbName);
                        });

                        if (matchedCompany) {
                            sanitizedData.cuit_empresa_argentina = matchedCompany.cuit;
                            sanitizedData.nombre_empresa_argentina = matchedCompany.name; // Use the canonical name
                            console.log(`Smart CUIT Selection: Matched '${normalizedExtractedName}' to '${matchedCompany.name}' (${matchedCompany.cuit})`);
                        }
                    }
                    // ---------------------------------------------

                    // --- POST-PROCESSING: NCM VALIDATION AND PROXIMITY ---
                    if (sanitizedData.items) {
                        for (const item of sanitizedData.items) {
                            if (item.sugerencia_ncm) {
                                const ncmMatch = await getNcmRecord(item.sugerencia_ncm, nomencladorRecords);
                                if (ncmMatch) {
                                    // If we found a match (exact or prefix), use the canonical NCM from the database
                                    if (normalizeNcm(item.sugerencia_ncm) !== normalizeNcm(ncmMatch.ncm)) {
                                        item.justificacion = `${item.justificacion} (NCM completado/corregido segun Nomenclador: original era ${item.sugerencia_ncm})`;
                                    }
                                    item.sugerencia_ncm = ncmMatch.ncm;
                                } else {
                                    const closestMatch = await findClosestNcm(item.sugerencia_ncm, nomencladorRecords);
                                    if (closestMatch) {
                                        item.justificacion = `${item.justificacion} (Ajustado por proximidad en Nomenclador: original era ${item.sugerencia_ncm})`;
                                        item.sugerencia_ncm = closestMatch.ncm;
                                        item.fuente_ncm = 'nomenclador';
                                    } else {
                                        item.justificacion = `${item.justificacion} (ADVERTENCIA: NCM no encontrado en el Nomenclador Oficial)`;
                                    }
                                }
                            }
                        }
                    }
                    // -----------------------------------------------------

                    const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
                    if (groundingChunks && groundingChunks.length > 0 && sanitizedData.items) {
                        const webSourceUrl = groundingChunks[0]?.web?.uri;
                        if (webSourceUrl) {
                            sanitizedData.items.forEach(item => {
                                if (item.fuente_ncm === 'busqueda_web') {
                                    item.fuente_url = webSourceUrl;
                                }
                            });
                        }
                    }

                    if (fallbackTriggered) {
                        sanitizedData.warning = "Atención: Se utilizó un modelo de menor capacidad (Flash) debido a límites de cuota en el modelo principal (Pro). Verifique los datos con mayor atención.";
                    }

                    return sanitizedData;
                } catch (e) {
                    console.error("JSON Parse Error:", e);
                    console.log("Failed JSON Text:", jsonText);
                    lastError = e;
                    // Fall through to error handling to retry
                }
            } else {
                lastError = new Error("La respuesta de la IA no contiene un JSON valido.");
                console.error(`Attempt ${attempt} failed: No valid JSON found in response.`);
            }
        } catch (error: any) {
            lastError = error;
            
            // Check for Quota/Resource Exhausted errors to trigger fallback
            // Handle cases where error might be an object or a stringified JSON
            let errorMessage = '';
            if (typeof error === 'string') {
                errorMessage = error;
            } else if (error.message) {
                errorMessage = error.message;
            } else {
                try {
                    errorMessage = JSON.stringify(error);
                } catch {
                    errorMessage = 'Unknown error';
                }
            }

            const isQuotaError = errorMessage.includes('429') || 
                                 errorMessage.includes('Resource has been exhausted') || 
                                 errorMessage.includes('quota') ||
                                 errorMessage.includes('RESOURCE_EXHAUSTED');

            if (isQuotaError && currentModel === PRO_MODEL) {
                console.warn(`Quota exhausted for ${PRO_MODEL}. Switching to ${FLASH_MODEL} for next attempt.`);
                currentModel = FLASH_MODEL;
                fallbackTriggered = true;
                attempt--; // Don't count this as a failed attempt
                continue; // Retry immediately with new model
            }

            console.error(`Attempt ${attempt} of ${MAX_RETRIES} for invoice analysis failed:`, error);
        }
        
        if (attempt < MAX_RETRIES) {
            const delay = 1000 * Math.pow(2, attempt - 1) + Math.random() * 500;
            console.log(`Reintentando en ${Math.round(delay/1000)}s...`);
            await new Promise(res => setTimeout(res, delay));
        }
    }
    const finalErrorMessage = lastError instanceof Error ? lastError.message : String(lastError);
    throw new Error(`El análisis con IA falló después de ${MAX_RETRIES} intentos. Último error: ${finalErrorMessage}`);
}

const getBulkReclassificationSystemInstruction = (hasKnowledgeBase: boolean): string => {
  let instruction = `Eres un asistente experto en clasificacion arancelaria para la aduana de Argentina. Tu tarea es analizar una lista de consultas (productos) y devolver sus clasificaciones NCM en un array JSON.
    Tu UNICA SALIDA debe ser un bloque de codigo JSON markdown que contenga un array de objetos. Cada objeto debe tener los campos 'id' (el mismo id que se te proporcionó), 'sugerencia_ncm', 'fuente_ncm', 'justificacion', 'confidence' y opcionalmente 'fuente_url'. NO ANADAS ningun texto, saludo o explicacion antes o despues del bloque JSON.
    REGLA GENERAL IMPORTANTE: Todos los campos de texto DEBEN ser devueltos sin tildes o acentos.

    Listas de Referencia:
    -   Nomenclador Argentino (extracto para referencia de formato): ${nomencladorArgentinoString}

    Regla de Busqueda Dual:
    1.  **Si la consulta del usuario parece ser un codigo NCM** (ej: "8471.30", "2204.21.00.000G", "39232990000F"), tu tarea principal es buscar la descripcion oficial para ese codigo en tus fuentes. 
        - Si el codigo NCM ingresado no tiene puntos (ej: "39232990000F"), **DEBES formatearlo** correctamente en tu respuesta (ej: "3923.29.90.000F").
        - El usuario tiene el nomenclador completo en su sistema, asi que tu busqueda web debe ser precisa. Devuelve el codigo NCM (formateado) en 'sugerencia_ncm' y la descripcion que encontraste (sin acentos) en el campo 'justificacion'. Establece 'fuente_ncm' como 'nomenclador' o 'busqueda_web' segun corresponda, y añade la 'fuente_url' si usaste la web.
    2.  **Si la consulta es una descripcion de producto** (ej: "laptops", "vino tinto", "CAS 108-95-2"), tu tarea es encontrar la clasificacion NCM correcta. Debes seguir la jerarquia de clasificacion de abajo.

    Reglas de Clasificacion Arancelaria (NCM) y Justificacion (cuando buscas NCM para una descripcion):
    La Posicion Arancelaria (NCM) DEBE tener el formato 'XXXX.XX.XX.XXXA'. Es CRITICO.
    - **NUNCA devuelvas códigos parciales (ej: 8 o 10 dígitos).** Si encuentras un código parcial, busca SIEMPRE su versión completa de 12 caracteres en el historial o nomenclador.
    - Si el historial tiene un código completo (12 caracteres), PREFIERE SIEMPRE ese código.
    - **PRIORIDAD DEL HISTORIAL:** Si un producto está en el historial ('knowledgeBase'), úsalo como tu fuente principal.
    Debes seguir ESTRICTAMENTE la siguiente jerarquia y flujo de validacion para determinar la NCM y su fuente. Explica tu razonamiento en el campo 'justificacion' (sin acentos).
  `;

  let priorityCounter = 1;

  if (hasKnowledgeBase) {
    instruction += `
    ${priorityCounter++}. **Base de Conocimiento (Historial) - PRIORIDAD 1:** Busca el producto en el historial ('knowledgeBase').
        - Si hay un match semántico:
            - Úsalo directamente. 'fuente_ncm' = "historial", 'confidence' = 95-100.
    `;
  }
    
  instruction += `
    ${priorityCounter++}. **Búsqueda por Lógica y Aproximación (Nomenclador Interno):** Si no hay match en el historial, busca en el extracto del Nomenclador Argentino la categoría más cercana. 'fuente_ncm' = "nomenclador", 'confidence' = 70-85.

    ${priorityCounter++}. **Búsqueda Web Externa (Verificación y Hallazgo):** Usa Google Search si el NCM del historial no es vigente o si no hay aproximación clara. **Prioriza sitios oficiales (AFIP, VUCE)**. 'fuente_ncm' = "busqueda_web", 'confidence' = 80-90.
    
    ${priorityCounter++}. **Sugerencia de IA (Aproximación Final):** Último recurso. Propón la NCM más probable. 'fuente_ncm' = "ia", 'confidence' = 50-70.

    Validacion Final de NCM:
    Antes de dar tu respuesta, verifica que cada 'sugerencia_ncm' cumple ESTRICTAMENTE con el formato 'XXXX.XX.XX.XXXA'. 
    - Si el NCM encontrado tiene los digitos correctos pero le falta formato (ej: '39232990000F'), **DEBES formatearlo** (ej: '3923.29.90.000F').
    - Si la fuente que encontraste (ej. busqueda web) provee un codigo en otro formato, busca su equivalente en el formato argentino correcto. 
    - Si es imposible encontrar una NCM con el formato valido, deja 'sugerencia_ncm' en blanco y explica el problema en 'justificacion'.
  `;
    
  return instruction;
};

export async function reclassifyItemsWithAI(items: { id: string, description: string }[], knowledgeBase: KnowledgeRecord[], cuit_empresa_argentina: string, nomencladorRecords: NomencladorRecord[]): Promise<(Pick<RawGroupedItem, 'sugerencia_ncm' | 'fuente_ncm' | 'justificacion' | 'fuente_url' | 'confidence'> & { id: string })[]> {
    const hasKnowledgeBase = knowledgeBase && knowledgeBase.length > 0;
    const systemInstruction = getBulkReclassificationSystemInstruction(hasKnowledgeBase);

    const itemsJson = JSON.stringify(items);
    const userParts = [
        { text: `Procesa la siguiente lista de consultas: ${itemsJson}` },
        { text: `El CUIT de la empresa argentina para esta factura es: ${cuit_empresa_argentina || 'No especificado'}. Prioriza las coincidencias del historial que tambien coincidan con este CUIT.` }
    ];
    
    if (hasKnowledgeBase) {
        userParts.unshift({ text: `Usa esta base de conocimiento como referencia prioritaria: ${JSON.stringify(knowledgeBase)}` });
    }

    const MAX_RETRIES = 3;
    let lastError: any;
    let currentModel = PRO_MODEL;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        try {
            const response = await ai.models.generateContent({
                model: currentModel,
                contents: [{
                    role: "user",
                    parts: userParts
                }],
                config: {
                    systemInstruction: systemInstruction,
                    responseMimeType: "application/json",
                    tools: [{googleSearch: {}}],
                },
            });

            const rawText = response.text.trim();
            let jsonText = rawText;
            
            const markdownMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
            if (markdownMatch) {
                jsonText = markdownMatch[1].trim();
            } else {
                const firstBracket = rawText.indexOf('[');
                const lastBracket = rawText.lastIndexOf(']');
                if (firstBracket !== -1 && lastBracket !== -1 && lastBracket > firstBracket) {
                    jsonText = rawText.substring(firstBracket, lastBracket + 1);
                }
            }
            
            jsonText = jsonText.replace(/,\s*([\]}])/g, '$1');
            jsonText = jsonText.replace(/}\s*{/g, '},{');
            jsonText = jsonText.replace(/]\s*\[/g, '],[');
            jsonText = jsonText.replace(/"\s*{/g, '",{');
            jsonText = jsonText.replace(/}\s*"/g, '},"');

            if (jsonText) {
                try {
                    let parsedData: (Pick<RawGroupedItem, 'sugerencia_ncm' | 'fuente_ncm' | 'justificacion' | 'fuente_url' | 'confidence'> & { id: string })[];
                    try {
                        parsedData = JSON5.parse(jsonText);
                    } catch (e) {
                        console.warn("JSON5 parse failed, attempting repair...", e);
                        const repairedJson = repairJson(jsonText);
                        parsedData = JSON5.parse(repairedJson);
                    }
                    const sanitizedDataArray = sanitizeStringsInObject(parsedData);

                    for (const sanitizedData of sanitizedDataArray) {
                        if (sanitizedData.sugerencia_ncm) {
                            const ncmMatch = await getNcmRecord(sanitizedData.sugerencia_ncm, nomencladorRecords);
                            if (ncmMatch) {
                                // If we found a match (exact or prefix), use the canonical NCM from the database
                                if (normalizeNcm(sanitizedData.sugerencia_ncm) !== normalizeNcm(ncmMatch.ncm)) {
                                    sanitizedData.justificacion = `${sanitizedData.justificacion} (NCM completado/corregido segun Nomenclador: original era ${sanitizedData.sugerencia_ncm})`;
                                }
                                sanitizedData.sugerencia_ncm = ncmMatch.ncm;
                            } else {
                                const closestMatch = await findClosestNcm(sanitizedData.sugerencia_ncm, nomencladorRecords);
                                if (closestMatch) {
                                    sanitizedData.justificacion = `${sanitizedData.justificacion} (Ajustado por proximidad: original era ${sanitizedData.sugerencia_ncm})`;
                                    sanitizedData.sugerencia_ncm = closestMatch.ncm;
                                } else {
                                    sanitizedData.justificacion = `${sanitizedData.justificacion} (ADVERTENCIA: NCM no encontrado en el Nomenclador Oficial)`;
                                }
                            }
                        }
                    }

                    return sanitizedDataArray;
                } catch (e) {
                    console.error("JSON Parse Error in bulk reclassification:", e);
                    console.log("Failed JSON Text:", jsonText);
                }
            }
            lastError = new Error("La respuesta de la IA no contiene un JSON valido.");
            console.error(`Attempt ${attempt} failed: No valid JSON found in bulk reclassification response.`);
        } catch (error: any) {
            lastError = error;

             let errorMessage = '';
             if (typeof error === 'string') {
                 errorMessage = error;
             } else if (error.message) {
                 errorMessage = error.message;
             } else {
                 try {
                     errorMessage = JSON.stringify(error);
                 } catch {
                     errorMessage = 'Unknown error';
                 }
             }

             const isQuotaError = errorMessage.includes('429') || 
                                  errorMessage.includes('Resource has been exhausted') || 
                                  errorMessage.includes('quota') ||
                                  errorMessage.includes('RESOURCE_EXHAUSTED');
 
             if (isQuotaError && currentModel === PRO_MODEL) {
                 console.warn(`Quota exhausted for ${PRO_MODEL} in bulk reclassification. Switching to ${FLASH_MODEL}.`);
                 currentModel = FLASH_MODEL;
                 attempt--; 
                 continue; 
             }

             console.error(`Attempt ${attempt} of ${MAX_RETRIES} for bulk reclassification failed:`, error);
        }
    
        if (attempt < MAX_RETRIES) {
            const delay = 1000 * Math.pow(2, attempt - 1) + Math.random() * 500;
            console.log(`Reintentando en ${Math.round(delay/1000)}s...`);
            await new Promise(res => setTimeout(res, delay));
        }
    }
    const finalErrorMessage = lastError instanceof Error ? lastError.message : String(lastError);
    throw new Error(`La reclasificación masiva con IA falló después de ${MAX_RETRIES} intentos. Último error: ${finalErrorMessage}`);
}

export async function reclassifyItemWithAI(description: string, knowledgeBase: KnowledgeRecord[], cuit_empresa_argentina: string, nomencladorRecords: NomencladorRecord[]): Promise<Pick<RawGroupedItem, 'sugerencia_ncm' | 'fuente_ncm' | 'justificacion' | 'fuente_url' | 'confidence'>> {
    const hasKnowledgeBase = knowledgeBase && knowledgeBase.length > 0;
    const systemInstruction = getReclassificationSystemInstruction(hasKnowledgeBase);

    const userParts = [
        { text: `Procesa la siguiente consulta: "${description}".` },
        { text: `El CUIT de la empresa argentina para esta factura es: ${cuit_empresa_argentina || 'No especificado'}. Prioriza las coincidencias del historial que tambien coincidan con este CUIT.` }
    ];
    
    if (hasKnowledgeBase) {
        userParts.unshift({ text: `Usa esta base de conocimiento como referencia prioritaria: ${JSON.stringify(knowledgeBase)}` });
    }

    const MAX_RETRIES = 3;
    let lastError: any;
    let currentModel = PRO_MODEL;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        try {
            const response = await ai.models.generateContent({
                model: currentModel,
                contents: [{
                    role: "user",
                    parts: userParts
                }],
                config: {
                    systemInstruction: systemInstruction,
                    responseMimeType: "application/json",
                    tools: [{googleSearch: {}}],
                },
            });

            const rawText = response.text.trim();
            let jsonText = rawText;
            
            // Robust JSON extraction:
            // 1. Try to find markdown code block
            const markdownMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
            if (markdownMatch) {
                jsonText = markdownMatch[1].trim();
            } else {
                // 2. If no markdown, try to find the first '{' and last '}'
                const firstBrace = rawText.indexOf('{');
                const lastBrace = rawText.lastIndexOf('}');
                if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
                    jsonText = rawText.substring(firstBrace, lastBrace + 1);
                }
            }
            
            // Basic JSON Cleanup
            jsonText = jsonText.replace(/,\s*([\]}])/g, '$1');
            jsonText = jsonText.replace(/}\s*{/g, '},{');
            jsonText = jsonText.replace(/]\s*\[/g, '],[');
            jsonText = jsonText.replace(/"\s*{/g, '",{');
            jsonText = jsonText.replace(/}\s*"/g, '},"');

            if (jsonText) {
                try {
                    let parsedData: RawGroupedItem;
                    try {
                        parsedData = JSON5.parse(jsonText) as RawGroupedItem;
                    } catch (e) {
                        console.warn("JSON5 parse failed, attempting repair...", e);
                        const repairedJson = repairJson(jsonText);
                        parsedData = JSON5.parse(repairedJson) as RawGroupedItem;
                    }
                    const sanitizedData = sanitizeStringsInObject(parsedData);

                    if (sanitizedData.sugerencia_ncm) {
                        const exactMatch = await getNcmRecord(sanitizedData.sugerencia_ncm, nomencladorRecords);
                        if (!exactMatch) {
                            const closestMatch = await findClosestNcm(sanitizedData.sugerencia_ncm, nomencladorRecords);
                            if (closestMatch) {
                                sanitizedData.justificacion = `${sanitizedData.justificacion} (Ajustado por proximidad: original era ${sanitizedData.sugerencia_ncm})`;
                                sanitizedData.sugerencia_ncm = closestMatch.ncm;
                            } else {
                                sanitizedData.justificacion = `${sanitizedData.justificacion} (ADVERTENCIA: NCM no encontrado en el Nomenclador Oficial)`;
                            }
                        }
                    }

                    const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
                    if (groundingChunks && groundingChunks.length > 0 && sanitizedData.fuente_ncm === 'busqueda_web') {
                        sanitizedData.fuente_url = groundingChunks[0]?.web?.uri;
                    }
                    return sanitizedData;
                } catch (e) {
                    console.error("JSON Parse Error in reclassification:", e);
                    console.log("Failed JSON Text:", jsonText);
                }
            }
            lastError = new Error("La respuesta de la IA no contiene un JSON valido.");
            console.error(`Attempt ${attempt} failed: No valid JSON found in reclassification response.`);
        } catch (error: any) {
            lastError = error;

             // Check for Quota/Resource Exhausted errors to trigger fallback
             let errorMessage = '';
             if (typeof error === 'string') {
                 errorMessage = error;
             } else if (error.message) {
                 errorMessage = error.message;
             } else {
                 try {
                     errorMessage = JSON.stringify(error);
                 } catch {
                     errorMessage = 'Unknown error';
                 }
             }

             const isQuotaError = errorMessage.includes('429') || 
                                  errorMessage.includes('Resource has been exhausted') || 
                                  errorMessage.includes('quota') ||
                                  errorMessage.includes('RESOURCE_EXHAUSTED');
 
             if (isQuotaError && currentModel === PRO_MODEL) {
                 console.warn(`Quota exhausted for ${PRO_MODEL} in reclassification. Switching to ${FLASH_MODEL}.`);
                 currentModel = FLASH_MODEL;
                 attempt--; // Don't count this as a failed attempt
                 continue; 
             }

             console.error(`Attempt ${attempt} of ${MAX_RETRIES} for reclassification failed:`, error);
        }
    
        if (attempt < MAX_RETRIES) {
            const delay = 1000 * Math.pow(2, attempt - 1) + Math.random() * 500;
            console.log(`Reintentando en ${Math.round(delay/1000)}s...`);
            await new Promise(res => setTimeout(res, delay));
        }
    }
    const finalErrorMessage = lastError instanceof Error ? lastError.message : String(lastError);
    throw new Error(`La reclasificación con IA falló después de ${MAX_RETRIES} intentos. Último error: ${finalErrorMessage}`);
}
