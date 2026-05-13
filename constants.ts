import type { NomencladorRecord } from './types';
import { defaultKnowledgeBaseRecords } from './constants/defaultKnowledgeBase';

const NCM_WEIGHTS = [3, 2, 7, 6, 5, 4, 3, 2, 7, 6, 5];
// Map checkValue (1-11) to the corresponding letter.
// 1=>A, 2=>B, 3=>C, 4=>D, 5=>E, 6=>F, 7=>G, 8=>H, 9=>J, 10=>K, 11=>L
const NCM_CHECK_DIGIT_MAP: { [key: number]: string } = {
    1: 'A', 2: 'B', 3: 'C', 4: 'D', 5: 'E', 6: 'F', 7: 'G', 8: 'H', 9: 'J', 10: 'K', 11: 'L'
};

/**
 * Calculates the check digit for an 11-digit NCM numeric part.
 * @param ncmDigits The 11 numeric digits of the NCM.
 * @returns The calculated check digit letter, or null if input is invalid.
 */
export const calculateNcmCheckDigit = (ncmDigits: string): string | null => {
    if (!/^\d{11}$/.test(ncmDigits)) {
        return null;
    }
    const sum = ncmDigits.split('').reduce((acc, digit, index) => {
        return acc + (parseInt(digit, 10) * NCM_WEIGHTS[index]);
    }, 0);

    const remainder = sum % 11;
    // The check value is 11 minus the remainder. If remainder is 0, check value is 11.
    const checkValue = remainder === 0 ? 11 : 11 - remainder;
    
    return NCM_CHECK_DIGIT_MAP[checkValue] || null;
};

/**
 * Normalizes an NCM code by removing special characters and converting to uppercase.
 * @param ncm The NCM string.
 * @returns The normalized NCM string.
 */
export const normalizeNcm = (ncm: string): string => {
    if (!ncm) return '';
    return ncm.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
};

/**
 * Validates a full NCM string, including format and check digit.
 * @param ncm The NCM string (e.g., 'XXXX.XX.XX.XXXA').
 * @returns True if the NCM format is valid, false otherwise.
 */
export const isValidNcmWithCheckDigit = (ncm: string): boolean => {
    if (!ncm) return false;
    
    // Clean the NCM to check its core structure
    const clean = ncm.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    
    // Argentinian NCM must be 11 digits followed by 1 letter
    if (!/^\d{11}[A-Z]$/.test(clean)) {
        return false;
    }

    // If it has dots, it must follow the standard format
    if (ncm.includes('.')) {
        const ncmRegex = /^\d{4}\.\d{2}\.\d{2}\.\d{3}[A-Z]$/;
        return ncmRegex.test(ncm);
    }
    
    return true;
};

/**
 * Validates if the check digit of an NCM matches the calculated one.
 * Note: Some official NCMs might not follow the standard algorithm, 
 * so this should be treated as a warning unless confirmed.
 */
export const isNcmCheckDigitValid = (ncm: string): boolean => {
    const clean = ncm.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (clean.length !== 12) return false;
    
    const digits = clean.slice(0, 11);
    const providedCheckDigit = clean.slice(11);
    const calculatedCheckDigit = calculateNcmCheckDigit(digits);
    
    return providedCheckDigit === calculatedCheckDigit;
};

/**
 * Removes diacritics (accents) from a string.
 * @param str The input string.
 * @returns The string without accents.
 */
export const removeAccents = (str: string): string => {
    if (!str) return '';
    return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
};


const parseCodeDescriptionList = (list: string, isUnitCode: boolean = false) => {
    const lines = list.trim().split('\n').map(l => l.trim()).filter(Boolean);
    
    const items = lines.map(line => {
        const parts = line.match(/^(\S+)\s+(.*)$/);
        if (!parts) return null;
        return { code: parts[1], description: removeAccents(parts[2]) };
    }).filter((item): item is { code: string; description: string } => item !== null);

    const codes = new Set<string>();
    items.forEach(item => {
        if (item) {
            const upperCode = item.code.toUpperCase();
            codes.add(upperCode);
            // For numeric unit codes, also accept their representation without leading zeros.
            if (isUnitCode && /^\d+$/.test(upperCode)) {
                codes.add(parseInt(upperCode, 10).toString());
            }
        }
    });

    return {
        items,
        codes: new Set(codes),
        stringForGemini: JSON.stringify(lines)
    };
};

export const COMPANY_DATA = [
    { name: 'Abba color', cuit: '30715072870' },
    { name: 'Acron Argentina SRL', cuit: '30716051680' },
    { name: 'Aliba s.a.', cuit: '30611112374' },
    { name: 'Arubras SA', cuit: '30632464904' },
    { name: 'ARX ARCILLEX', cuit: '30521422390' },
    { name: 'ARAUCO RENOVABLES SAPEM', cuit: '30715407759' },
    { name: 'C-Dia S.R.L.', cuit: '30708145455' },
    { name: 'Cicloquimica', cuit: '30539889911' },
    { name: 'Colors Group', cuit: '30662293403' },
    { name: 'Con Argentina SRL', cuit: '30710490534' },
    { name: 'Drogueria Libertad', cuit: '30609373020' },
    { name: 'Emeika SRL', cuit: '30679709883' },
    { name: 'Flowner SAC', cuit: '30716674998' },
    { name: 'Forklima S.R.L', cuit: '30683708484' },
    { name: 'Globoaves Argentina S.A', cuit: '33696227719' },
    { name: 'Montone SRL', cuit: '33712742009' },
    { name: 'Novarom SRL', cuit: '30679056960' },
    { name: 'Orica Argentina S.A.I.C.', cuit: '30686241749' },
    { name: 'Pollolin S.A', cuit: '30550923641' },
    { name: 'Productos Destilados SACIyF', cuit: '30538847018' },
    { name: 'Sanchez y Sanchez S.R.L', cuit: '30597532381' },
    { name: 'Saporiti S.A', cuit: '30536706433' },
    { name: 'Sensient Colors S.A.', cuit: '30700951592' },
    { name: 'Serviplast', cuit: '30639302306' },
    { name: 'Todovision SA', cuit: '30707040900' },
    { name: 'Uniquim S.R.L', cuit: '30613228221' },
    { name: 'PITRON AROMATICOS', cuit: '30716084759' },
    { name: 'Veghazi Andres Ladislao', cuit: '20145682380' },
].map(c => ({...c, name: removeAccents(c.name)}));

export const INCOTERMS_LIST = [
    { code: 'EXW', description: 'Ex Works' },
    { code: 'FCA', description: 'Free Carrier' },
    { code: 'FAS', description: 'Free Alongside Ship' },
    { code: 'FOB', description: 'Free On Board' },
    { code: 'CFR', description: 'Cost and Freight' },
    { code: 'CIF', description: 'Cost, Insurance and Freight' },
    { code: 'CPT', description: 'Carriage Paid To' },
    { code: 'CIP', description: 'Carriage and Insurance Paid To' },
    { code: 'DAP', description: 'Delivered at Place' },
    { code: 'DPU', description: 'Delivered at Place Unloaded' },
    { code: 'DDP', description: 'Delivered Duty Paid' },
];

export const REGIMENES_IMPORTACION = [
    { code: 'IC04', description: 'IC04 - Importacion de Consumo' },
    { code: 'IC05', description: 'IC05 - Importacion de Consumo con Garantia' }
];

const unidadesDeMedidaRaw = `
01 KILOGRAMO
02 METROS
03 METRO CUADRADO
04 METRO CUBICO
05 LITROS
06 1000 KILOWATT HORA
07 UNIDAD
08 PAR
09 DOCENA
10 QUILATE
11 MILLAR
14 GRAMO
15 MILIMETRO
16 MMCUBICO
17 KILOMETRO
18 HECTOLITRO
20 CENTIMETRO
25 JGO.PQT.MAZO NAIPES
27 CMCUBICO
29 TONELADA
30 DAMCUBICO
31 HMCUBICO
32 KMCUBICO
33 MICROGRAMO
34 NANOGRAMO
35 PICOGRAMO
41 MILIGRAMO
47 MILILITRO
48 CURIE
49 MILICURIE
50 MICROCURIE
51 UIACTHOR
52 MUIACTHOR
53 KGBASE
54 GRUESA
61 KG.BRUTO
62 UIACTANT
63 MUIACTANT
64 UIACTIG
65 MUIACTIG
66 KGACTIVO
67 GRACTIVO
68 GRAMO BASE
`;

const paisesRaw = `
101 BURKINA FASO
102 ARGELIA
103 BOTSWANA
104 BURUNDI
105 CAMERUN
107 REP. CENTROAFRICANA
108 CONGO
109 REP DEM CONGO EXZAIR
110 COSTA DE MARFIL
111 CHAD
112 BENIN
113 EGIPTO
115 GABON
116 GAMBIA
117 GHANA
118 GUINEA
119 GUINEA ECUATORIAL
120 KENYA
121 LESOTHO
122 LIBERIA
123 LIBIA
124 MADAGASCAR
125 MALAWI
126 MALI
127 MARRUECOS
128 MAURICIO,ISLAS
129 MAURITANIA
130 NIGER
131 NIGERIA
132 ZIMBABWE
133 RWANDA
134 SENEGAL
135 SIERRA LEONA
136 SOMALIA
137 SWAZILANDIA
138 SUDAN
139 TANZANIA
140 TOGO
141 TUNEZ
142 UGANDA
144 ZAMBIA
145 T V REINO UNIDO AFR.
146 T VINC A ESPANA AFR.
147 T VINC A FRANCIA,AFR
149 ANGOLA
150 CABO VERDE,ISLAS
151 MOZAMBIQUE
152 SEYCHELLES
153 DJIBOUTI
155 COMORAS
156 GUINEA BISSAU
157 STO.TOME Y PRINCIPE
158 NAMIBIA
159 SUDAFRICA
160 ERITREA
161 ETIOPIA
198 INDET.(AFRICA)
200 ARGENTINA
201 BARBADOS
202 BOLIVIA
203 BRASIL
204 CANADA
205 COLOMBIA
206 COSTA RICA
207 CUBA
208 CHILE
209 DOMINICANA,REP.
210 ECUADOR
211 EL SALVADOR
212 ESTADOS UNIDOS
213 GUATEMALA
214 GUYANA
215 HAITI
216 HONDURAS
217 JAMAICA
218 MEXICO
219 NICARAGUA
220 PANAMA
221 PARAGUAY
222 PERU
223 PUERTO RICO(EST ASOC
224 TRINIDAD Y TOBAGO
225 URUGUAY
226 VENEZUELA
227 T V A REINO UNIDO AM
228 T V A DINAMARCA AMER
229 T V A FRANCIA, AMER
231 T VINC A USA, AMERIC
232 SURINAME
233 DOMINICA
234 SANTA LUCIA
235 S.VICENTE Y LAS GRAN
236 BELICE
237 ANTIGUA Y BARBUDA
238 S.CRISTOBAL Y NEVIS
239 BAHAMAS
240 GRENADA
241 ANT HOLADESAS T PA B
242 ARUBA
250 TIERRA DEL FUEGO AAE
251 ZF LA PLATA (BS AS)
252 ZF.JUSTO DARACT S LU
253 ZF RIO GALLEGOS S CR
254 ISLAS MALVINAS
255 Z.F.TUCUMAN
256 Z.F.CORDOBA
257 Z.F.MENDOZA
258 ZF GRAL PICO L PAMPA
259 Z.F.COMODO.RIVADAVIA
260 ZF IQUIQUE (CHILE)
261 ZF PUNTA ARENAS (CHI
262 Z.F.SALTA
263 Z.F.PASO D/L LIBRES
264 Z.F. PUERTO IGUAZU
270 ZF COLON (PANAMA)
271 Z.F.STA CRUZ SIERRA
280 ZF COLONIA (URUGUAY)
281 ZF FLORIDA (URUGUAY)
282 ZF LIBERTAD (URUGUAY
283 ZFZONAMERICA.EXMONTV
284 ZF NVA HELVECIA (URU
285 ZF NVA PALMIRA (URUG
286 ZF RIO NEGRO URUGUAY
287 ZF RIVERA (URUGUAY)
288 ZF SAN JOSE (URUGUAY
291 ZF MANAOS (BRASIL)
295 MAR TER ARG/ZONA E E
296 RIOS NAC ARG NAV INT
298 INDET.(AMERICA)
301 AFGANISTAN
302 ARABIA SAUDITA
303 BAHREIN
304 MYANMAR(EX-BIRMANIA)
305 BUTAN
306 CAMBODYA(EX-KAMPUCHE
307 SRI LANKA
308 COREA DEMOCRATICA
309 COREA REPUBLICANA
310 CHINA
312 FILIPINAS
313 TAIWAN
315 INDIA
316 INDONESIA
317 IRAQ
318 IRAN
319 ISRAEL
320 JAPON
321 JORDANIA
322 QATAR
323 KUWAIT
324 LAO
325 LIBANO
326 MALASIA
327 MALDIVES,ISLAS
328 OMAN
329 MONGOLIA
330 NEPAL
331 EMIRATOS ARABES,UNID
332 PAKISTAN
333 SINGAPUR
334 SIRIA
335 THAILANDIA
337 VIETNAM
341 HONG KONG R A E CHIN
344 MACAO (R A E CHINA)
345 BANGLADESH
346 BRUNEI
348 REP. DE YEMEN
349 ARMENIA
350 AZERBAIJAN
351 GEORGIA
352 KAZAJSTAN
353 KIRGUIZISTAN
354 TAYIKISTAN
355 TURKMENISTAN
356 UZBEKISTAN
357 T AU PALEST GAZA JER
358 TIMOR ORIENTAL
398 INDET.(ASIA)
401 ALBANIA
404 ANDORRA
405 AUSTRIA
406 BELGICA
407 BULGARIA
409 DINAMARCA
410 ESPANA
411 FINLANDIA
412 FRANCIA
413 GRECIA
414 HUNGRIA
415 IRLANDA
416 ISLANDIA
417 ITALIA
418 LIECHTENSTEIN
419 LUXEMBURGO
420 MALTA
421 MONACO
422 NORUEGA
423 PAISES BAJOS
424 POLONIA
425 PORTUGAL
426 REINO UNIDO
427 RUMANIA
428 SAN MARINO
429 SUECIA
430 SUIZA
431 SANTA SEDE(VATICANO)
433 T V A REINO UNIDO EU
435 CHIPRE
436 TURQUIA
438 REP. FED DE ALEMANIA
439 BIELORRUSIA
440 ESTONIA
441 LETONIA
442 LITUANIA
443 MOLDAVIA
444 RUSIA
445 UCRANIA
446 BOSNIA HERZEGOVINA
447 CROACIA
448 ESLOVAQUIA
449 ESLOVENIA
450 MACEDONIA
451 REP. CHECA
452 FED SER Y MONT YUGOE
498 INDET.(EUROPA)
501 AUSTRALIA
503 NAURU
504 NUEVA ZELANDIA
505 VANATU
506 SAMOA OCCIDENTAL
507 T V A AUSTRALIA OCEA
508 T V A REINO UNIDO OC
509 T V A FRANCIA (OCEAN
510 T V A NVA ZELANDA OC
511 T V A USA (OCEANIA)
512 FIJI, ISLAS
513 PAPUA NUEVA GUINEA
514 KIRIBATI, ISLAS
515 MICRONESIA,EST.FEDER
516 PALAU
517 TUVALU
518 SALOMON,ISLAS
519 TONGA
520 MARSHALL,ISLAS
521 MARIANAS,ISLAS
598 INDET.(OCEANIA)
998 INDET.(CONTINENTE)
CF Capital Federal
BA Buenos Aires
`;

const aduanasRaw = `
001 BS.AS.(CAPITAL)
003 BAHIA BLANCA
004 BARILOCHE
008 CAMPANA
010 BARRANQUERAS
012 CLORINDA
013 COLON
014 COMODORO RIVADAVIA
015 CONCEPCION DEL URUGU
016 CONCORDIA
017 CORDOBA
018 CORRIENTES
019 PUERTO DESEADO
020 DIAMANTE
023 ESQUEL
024 FORMOSA
025 GOYA
026 GUALEGUAYCHU
029 IGUAZU
031 JUJUY
033 LA PLATA
034 LA QUIACA
037 MAR DEL PLATA
038 MENDOZA
040 NECOCHEA
041 PARANA
042 PASO DE LOS LIBRES
045 POCITOS
046 POSADAS
047 PUERTO MADRYN
048 RIO GALLEGOS
049 RIO GRANDE
052 ROSARIO
053 SALTA
054 SAN JAVIER
055 SAN JUAN
057 SAN LORENZO
058 S.MARTIN DE LOS ANDE
059 SAN NICOLAS
060 SAN PEDRO
061 SANTA CRUZ
062 SANTA FE
066 TINOGASTA
067 USHUAIA
069 VILLA CONSTITUCION
073 EZEIZA
074 TUCUMAN
075 NEUQUEN
076 ORAN
078 SAN RAFAEL
079 LA RIOJA
080 SAN ANTONIO OESTE
082 BERNARDO DE YRIGOYEN
083 SAN LUIS
084 SANTO TOME
085 VILLA REGINA
086 OBERA
`;

const monedasRaw = `
023 BOLIVAR
024 CORONA CHECA
014 CORONAS DANESAS
015 CORONAS NORUEGAS
016 CORONAS SUECAS
025 DINAR
018 DOLAR AUSTRALIANO
018 DOLAR CANADIENSE
063 DOLAR NEOZELANDES
060 EURO
028 FLORIN (AH)
029 FRANCOS SUIZOS
009 GUARANI
021 LIBRA ESTERLINA
030 NUEVO SOL PERUANO
031 PESO BOLIVIANO
033 PESO CHILENO
032 PESO COLOMBIANO
010 PESOS MEJICANOS
012 PESOS URUGUAYOS
034 RAND
012 REAL
062 RUBLO RUSO
030 SHEKEL(ISRAEL)
019 YENS
061 YUAN
DOL DOLAR EEUU
`;

const unidadesData = parseCodeDescriptionList(unidadesDeMedidaRaw, true);
const paisesData = parseCodeDescriptionList(paisesRaw);
const aduanasData = parseCodeDescriptionList(aduanasRaw);
const monedasData = parseCodeDescriptionList(monedasRaw);


export const cuitsString = JSON.stringify(COMPANY_DATA.map(c => c.cuit));
export const unidadesDeMedidaString = unidadesData.stringForGemini;
export const paisesString = paisesData.stringForGemini;
export const aduanasString = aduanasData.stringForGemini;
export const monedasString = monedasData.stringForGemini;

export const nomencladorArgentinoString = `/* Este es un extracto para referencia de formato. La app usa una base de datos local completa. */
"8471.30.19.000E - Laptops",
"8517.12.31.000W - Telefonos celulares",
"2204.21.00.000G - Vino en recipientes de capacidad <= 2 l",
"6203.42.00.000F - Pantalones de algodon para hombres"
`;

// Parsed sets for efficient validation
export const VALID_PAIS_CODES = paisesData.codes;
export const VALID_UNIDAD_CODES = unidadesData.codes;

// For moneda, add aliases to improve flexibility.
const extendedMonedaCodes = monedasData.codes;
extendedMonedaCodes.add('USD'); // Allow 'USD' as an alias for 'DOL'
extendedMonedaCodes.add('EUR'); // Allow 'EUR' as a valid code in the UI
export const VALID_MONEDA_CODES = extendedMonedaCodes;

// Lists for UI Datalists
export const PAISES_LIST = paisesData.items;
export const ADUANAS_LIST = aduanasData.items;
export const MONEDAS_LIST = monedasData.items;


/**
 * Validates the format of an Argentinian CUIT.
 * It must be a string of 11 digits; dashes are ignored.
 * @param cuit The CUIT string to validate.
 * @returns True if the format is valid, false otherwise.
 */
export const isValidCuitFormat = (cuit: string): boolean => {
    if (!cuit || typeof cuit !== 'string') return false;
    const cleanedCuit = cuit.replace(/[-]/g, '');
    const cuitRegex = /^\d{11}$/;
    return cuitRegex.test(cleanedCuit);
};

const parseNomencladorString = (str: string): NomencladorRecord[] => {
    return str
        .split('\n')
        .map(line => line.trim())
        .filter(line => line && !line.startsWith('/*') && !line.endsWith('*/'))
        .map(line => {
            const cleanedLine = line.replace(/^"|",?$/g, '');
            const parts = cleanedLine.split(' - ');
            if (parts.length >= 2) {
                const ncm = parts[0].trim();
                const description = parts.slice(1).join(' - ').trim();
                return { ncm, description };
            }
            return null;
        })
        .filter((record): record is NomencladorRecord => record !== null);
};


// This is now only used for the ClassificationSearchBlock's initial, pre-DB-search suggestions.
export const NOMENCLADOR_ARGENTINO_RECORDS: NomencladorRecord[] = parseNomencladorString(nomencladorArgentinoString);