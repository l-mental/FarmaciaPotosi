import * as XLSX from 'xlsx';
import { Category, Medication } from '@/types';
import { getCategoryDefaultImage, getDatePlusYears, getTodayISO } from './commonMeds';
import { VADEMECUM_RAW_CATALOG, VademecumItemRaw } from './vademecumData';

export interface ParsedExcelSheet {
  sheetName: string;
  rows: string[][];
  maxCols: number;
}

export interface ColumnMapping {
  nameCol: number;
  labCol: number; // -1 if none
  priceCol: number; // -1 if none
  costCol: number; // -1 if none
  stockCol: number; // -1 if none
  categoryCol: number; // -1 if none
  unitsPerBoxCol: number; // -1 if none
  issueDateCol?: number; // -1 or undefined if none
  expiryDateCol?: number; // -1 or undefined if none
}

export interface SimpleImportOptions {
  hasHeaderRow: boolean;
  mapping: ColumnMapping;
  defaultStock: number;
  defaultMinStock: number;
  defaultMaxStock: number;
  defaultPrice: number;
  defaultCost: number;
  useVademecumMatch: boolean;
  targetBranch: string;
  secondaryBranch: string;
}

const normalizeKey = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.\-_,/()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// Index Vademecum for O(1) lookup across 2,000+ Excel rows
const VADEMECUM_LOOKUP: Map<string, VademecumItemRaw> = (() => {
  const map = new Map<string, VademecumItemRaw>();
  VADEMECUM_RAW_CATALOG.forEach((item) => {
    map.set(normalizeKey(item.name), item);
  });
  return map;
})();

export const parseExcelFileToRawSheets = async (file: File): Promise<ParsedExcelSheet[]> => {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheets: ParsedExcelSheet[] = [];

  wb.SheetNames.forEach((sheetName) => {
    const ws = wb.Sheets[sheetName];
    if (!ws) return;
    const rawRows = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '' });
    if (!Array.isArray(rawRows)) return;

    const cleanRows: string[][] = [];
    let maxCols = 0;

    for (const r of rawRows) {
      if (!Array.isArray(r)) continue;
      const strRow = r.map((cell) => String(cell ?? '').trim());
      const hasAnyContent = strRow.some((c) => c !== '');
      if (!hasAnyContent) continue;
      if (strRow.length > maxCols) maxCols = strRow.length;
      cleanRows.push(strRow);
    }

    if (cleanRows.length > 0) {
      sheets.push({
        sheetName,
        rows: cleanRows,
        maxCols
      });
    }
  });

  return sheets;
};

const HEADER_EXACT_TOKENS = new Set([
  'nombre',
  'producto',
  'productos',
  'medicamento',
  'medicamentos',
  'descripcion',
  'detalle',
  'articulo',
  'articulos',
  'item',
  'items',
  'nombre comercial',
  'nombre del producto',
  'laboratorio',
  'laboratorios',
  'lab',
  'marca',
  'marcas',
  'fabricante',
  'proveedor',
  'categoria',
  'rubro',
  'precio',
  'precio venta',
  'precio caja',
  'precio unidad',
  'costo',
  'costo caja',
  'costo unidad',
  'stock',
  'stock cajas',
  'stock unidades',
  'stock minimo',
  'stock maximo',
  'cantidad',
  'unidades',
  'unidades por caja',
  'unidades x caja',
  'lote',
  'fecha de emision',
  'fecha emision',
  'emision',
  'vencimiento',
  'fecha de vencimiento',
  'fecha vencimiento',
  'tipo',
  'presentacion',
  'controlado'
]);

export const looksLikeHeaderRow = (row: string[]): boolean => {
  if (!row || row.length === 0) return false;
  let matches = 0;
  for (const cell of row) {
    const clean = normalizeKey(cell);
    if (!clean) continue;
    if (HEADER_EXACT_TOKENS.has(clean)) {
      matches++;
    }
  }
  return matches >= 1;
};

export const isFullTemplateSheet = (row0: string[]): boolean => {
  if (!row0 || row0.length < 4) return false;
  const normalized = row0.map(normalizeKey);
  const hasName = normalized.some((c) =>
    ['nombre', 'medicamento', 'producto', 'nombre comercial'].includes(c)
  );
  const templateSpecificCount = normalized.filter((c) =>
    [
      'tipo',
      'precio caja',
      'precio unidad',
      'stock cajas',
      'stock unidades',
      'unidades por caja',
      'unidades x caja',
      'costo caja',
      'costo unidad',
      '% ganancia caja',
      'ganancia caja',
      'lote',
      'fecha de emision',
      'fecha emision',
      'emision',
      'vencimiento',
      'fecha de vencimiento',
      'fecha vencimiento'
    ].includes(c)
  ).length;

  return hasName && templateSpecificCount >= 2;
};

export const autoDetectColumns = (rows: string[][], hasHeader: boolean): ColumnMapping => {
  const mapping: ColumnMapping = {
    nameCol: 0,
    labCol: -1,
    priceCol: -1,
    costCol: -1,
    stockCol: -1,
    categoryCol: -1,
    unitsPerBoxCol: -1,
    issueDateCol: -1,
    expiryDateCol: -1
  };

  if (!rows || rows.length === 0) return mapping;
  const sampleCols = Math.max(...rows.slice(0, 10).map((r) => r.length), 1);

  if (hasHeader && rows[0]) {
    const headers = rows[0].map(normalizeKey);
    let foundName = false;

    headers.forEach((h, idx) => {
      if (!h) return;
      if (!foundName && (h.includes('nombre') || h.includes('producto') || h.includes('medicamento') || h.includes('articulo') || h.includes('descripcion'))) {
        mapping.nameCol = idx;
        foundName = true;
      } else if (mapping.labCol === -1 && (h.includes('laboratorio') || h === 'lab' || h.includes('marca') || h.includes('fabricante'))) {
        mapping.labCol = idx;
      } else if (mapping.priceCol === -1 && (h.includes('precio') || h.includes('pvp'))) {
        mapping.priceCol = idx;
      } else if (mapping.costCol === -1 && h.includes('costo')) {
        mapping.costCol = idx;
      } else if (mapping.stockCol === -1 && (h.includes('stock') || h.includes('cantidad') || h === 'existencia')) {
        mapping.stockCol = idx;
      } else if (mapping.categoryCol === -1 && (h.includes('categoria') || h.includes('rubro') || h.includes('familia'))) {
        mapping.categoryCol = idx;
      } else if (mapping.unitsPerBoxCol === -1 && (h.includes('unidades por caja') || h.includes('unidades x caja') || h === 'uxc')) {
        mapping.unitsPerBoxCol = idx;
      } else if ((mapping.issueDateCol === undefined || mapping.issueDateCol === -1) && (h.includes('emision') || h.includes('elaboracion') || h.includes('fabricacion'))) {
        mapping.issueDateCol = idx;
      } else if ((mapping.expiryDateCol === undefined || mapping.expiryDateCol === -1) && (h.includes('vencimiento') || h.includes('caducidad') || h === 'exp' || h === 'vto')) {
        mapping.expiryDateCol = idx;
      }
    });

    if (mapping.labCol === -1 && sampleCols >= 2 && mapping.nameCol === 0) {
      mapping.labCol = 1;
    }
    return mapping;
  }

  // No header row (e.g. Col A = Name, Col B = Laboratory)
  // Find first mostly non-empty text column as nameCol, second text column as labCol
  const nonEmptyColIndices: number[] = [];
  for (let col = 0; col < sampleCols; col++) {
    const hasData = rows.slice(0, 15).some((r) => (r[col] || '').trim() !== '');
    if (hasData) nonEmptyColIndices.push(col);
  }

  if (nonEmptyColIndices.length >= 1) {
    mapping.nameCol = nonEmptyColIndices[0];
  }
  if (nonEmptyColIndices.length >= 2) {
    mapping.labCol = nonEmptyColIndices[1];
  }

  return mapping;
};

export const inferCategoryFromText = (nameText: string): Category => {
  const upper = nameText.toUpperCase();
  if (
    /(AMOXICIL|AZITROMIC|CIPROFLOX|ACICLOVIR|CEFALEX|CEFIX|METRONIDAZ|CLOTRIMAZ|ALBENDAZ|MEBENDAZ|PENICIL|SULFA|NITAZOX|FLUCONAZ|KETOCONAZ|LEVOFLOX|DOXICICL|CLINDAMIC|TERBINAF|AMPICIL|GENTAMIC)/.test(
      upper
    )
  ) {
    return Category.ANTIBIOTICS;
  }
  if (
    /(PARACETAMOL|IBUPROF|DICLOFEN|NAPROX|ASPIRIN|ACUTRAM|TRAMADOL|KETOROL|MELOXIC|PIROXIC|ANALGES|ANTIGRIPAL|DOLOR|ALIVIUM|FEBRIL|DESLORAT|LORATAD|CETIRIZ|ACTIPRON|ACTIFEM|MIGRA|CEFALEA|DIPIRONA|METAMIZOL)/.test(
      upper
    )
  ) {
    return Category.PAINKILLERS;
  }
  if (
    /(VITAMIN|COMPLEJO B|ACIDO FOLIC|CALCIO|ZINC|HIERRO|MAGNES|OMEGA|ENSURE|PEDIASURE|NAN |NESTLE|SUPLEMENT|MULTIVIT|BIOTIN|COLAGEN|PROBIOT|ELECTROLIT|SUERO)/.test(
      upper
    )
  ) {
    return Category.VITAMINS;
  }
  if (
    /(CREMA|GEL |POMADA|UNGUENT|LOCION|SHAMPOO|JABON|PROTECTOR|BLOQUEADOR|SOLAR|DERM|PASTA DENTAL|DIENTES|HIDRATANTE|TALCO|BALSAMO|ACNE|CICATRIC)/.test(
      upper
    )
  ) {
    return Category.SKINCARE;
  }
  if (
    /(OMEPRAZOL|PANTOPRAZ|ESOMEPRAZ|RANITID|ANTIACID|LOPERAMID|SIMETICON|AEROFAG|AERO-OM|LACTULOSA|DIGEST|GASTR|HEPAT|ENTEROGERM|BISMUTOL|SAL DE FRUTA)/.test(
      upper
    )
  ) {
    return Category.DIGESTIVE;
  }
  if (
    /(CLONAZEPAM|ALPRAZOLAM|DIAZEPAM|LORAZEPAM|ZOLPIDEM|SERTRALIN|FLUOXETIN|AMITRIPTIL|RISPERID|QUETIAP|HALOPERID|CARBAMAZEP)/.test(
      upper
    )
  ) {
    return Category.PSYCHOTROPIC;
  }
  return Category.OTHERS;
};

export interface InferredPresentation {
  isUnitOnly: boolean;
  unitsPerBox: number;
  category: Category;
  genericName: string;
  vademecumMatch?: VademecumItemRaw;
}

export const inferMedMetadataFromName = (rawName: string): InferredPresentation => {
  const norm = normalizeKey(rawName);
  const vademecumMatch = VADEMECUM_LOOKUP.get(norm);

  const upper = rawName.toUpperCase();

  // 1. Check explicit multi-unit pack pattern: "X 100 COMP", "X 30 CAPS", "X 4 COMP.", "X 14 TAB"
  const packMatch = upper.match(
    /(?:^|[\s\-./])(?:X|\*)\s*(\d{1,4})\s*(COMP|CAPS|CAP|TAB|GRAG|SOBRE|SOB|AMP|UNID|UNI|BLIST|SUP|OVUL|PERL|PAST|CARAM|PARCH)/i
  );

  // 2. Check explicit Unit-Only keywords (creams, gels, syrups, drops, sprays, devices, toothpaste)
  const isExplicitUnitKeyword =
    /\b(CREMA|GEL|JARABE|JBE|GOTAS|GTS|SUSP|SUSPENSIÓN|SUSPENSION|AEROCAMARA|AEROCÁMARA|AEROFAGIDOSE|AEROFACIDOSE|SPRAY|SHAMPOO|POMADA|COLIRIO|SOLUCION|SOLUCIÓN|PASTA|DIENTES|CEPILLO|ENJUAGUE|LECHE|FORMULA|FÓRMULA|ACEITE|FRASCO|TUBO|UNGUENTO|UNGÜENTO|LOCION|LOCIÓN|TALCO|JABON|JABÓN|PROTECTOR|BLOQUEADOR|AEROSOL|INHALADOR|EMULSION|EMULSIÓN|BALSAMO|BÁLSAMO|TARRO|LATA|VIAL|SUPOSITORIO)\b/.test(
      upper
    ) || /\b\d+(?:[.,]\d+)?\s*(ML|GR|CC|LT|OZ)\b/.test(upper);

  let isUnitOnly = true;
  let unitsPerBox = 1;

  if (packMatch && !isExplicitUnitKeyword) {
    const parsedQty = parseInt(packMatch[1], 10);
    if (!isNaN(parsedQty) && parsedQty > 1) {
      isUnitOnly = false;
      unitsPerBox = parsedQty;
    }
  } else if (!isExplicitUnitKeyword && /\b(COMP|CAPS|TAB|GRAG|BLIST)\b/.test(upper)) {
    // Mentions tablets/capsules without explicit count -> check trailing "X 20" or default 20
    const trailingQty = upper.match(/\bX\s*(\d{1,4})\b/);
    const q = trailingQty ? parseInt(trailingQty[1], 10) : 20;
    if (!isNaN(q) && q > 1) {
      isUnitOnly = false;
      unitsPerBox = q;
    }
  } else if (vademecumMatch) {
    isUnitOnly = Boolean(vademecumMatch.isUnitOnly || vademecumMatch.unitsPerBox === 1);
    unitsPerBox = isUnitOnly ? 1 : vademecumMatch.unitsPerBox || 20;
  }

  const category = vademecumMatch?.category || inferCategoryFromText(rawName);
  const genericName = vademecumMatch?.genericName || rawName;

  return {
    isUnitOnly,
    unitsPerBox,
    category,
    genericName,
    vademecumMatch
  };
};

export const buildMedicationsFromSimpleExcel = (
  sheets: ParsedExcelSheet[],
  options: SimpleImportOptions
): Medication[] => {
  const result: Medication[] = [];
  const seenKeys = new Set<string>();
  const defaultIssueDate = getTodayISO();
  const defaultExpiry = getDatePlusYears(2);
  const baseBatchPrefix = `EX${new Date().getFullYear().toString().slice(-2)}`;
  let counter = 0;

  sheets.forEach((sheet) => {
    const startIdx = options.hasHeaderRow ? 1 : 0;

    for (let i = startIdx; i < sheet.rows.length; i++) {
      const row = sheet.rows[i];
      const rawName = (row[options.mapping.nameCol] || '').trim();
      if (!rawName) continue;

      // Avoid accidental duplicate rows inside the same Excel
      const lab =
        options.mapping.labCol >= 0 ? (row[options.mapping.labCol] || '').trim() : '';
      const dedupeKey = `${normalizeKey(rawName)}__${normalizeKey(lab)}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      counter++;
      const inferred = inferMedMetadataFromName(rawName);

      // Parse optional numeric columns if mapped
      const rawUnitsPerBox =
        options.mapping.unitsPerBoxCol >= 0
          ? parseInt(row[options.mapping.unitsPerBoxCol] || '', 10)
          : NaN;

      const isUnitOnly =
        !isNaN(rawUnitsPerBox) && rawUnitsPerBox > 1 ? false : inferred.isUnitOnly;
      const unitsPerBox =
        !isNaN(rawUnitsPerBox) && rawUnitsPerBox > 1
          ? rawUnitsPerBox
          : isUnitOnly
          ? 1
          : inferred.unitsPerBox;

      const categoryRaw =
        options.mapping.categoryCol >= 0 ? (row[options.mapping.categoryCol] || '').trim() : '';
      const category = (categoryRaw as Category) || inferred.category || Category.OTHERS;

      // Price & Cost resolution
      const mappedPrice =
        options.mapping.priceCol >= 0
          ? parseFloat(String(row[options.mapping.priceCol] || '').replace(',', '.'))
          : NaN;
      const mappedCost =
        options.mapping.costCol >= 0
          ? parseFloat(String(row[options.mapping.costCol] || '').replace(',', '.'))
          : NaN;

      let priceBox = 0;
      let costPriceBox = 0;

      if (!isNaN(mappedPrice) && mappedPrice >= 0) {
        priceBox = mappedPrice;
      } else if (options.useVademecumMatch && inferred.vademecumMatch?.priceBox) {
        priceBox = inferred.vademecumMatch.priceBox;
      } else {
        priceBox = Math.max(0, options.defaultPrice || 0);
      }

      if (!isNaN(mappedCost) && mappedCost >= 0) {
        costPriceBox = mappedCost;
      } else if (options.useVademecumMatch && inferred.vademecumMatch?.costPriceBox) {
        costPriceBox = inferred.vademecumMatch.costPriceBox;
      } else if (options.defaultCost > 0) {
        costPriceBox = options.defaultCost;
      } else if (priceBox > 0) {
        costPriceBox = parseFloat((priceBox * 0.7).toFixed(2));
      }

      const priceUnit = isUnitOnly
        ? priceBox
        : parseFloat((priceBox / Math.max(1, unitsPerBox)).toFixed(2));
      const costPriceUnit = isUnitOnly
        ? costPriceBox
        : parseFloat((costPriceBox / Math.max(1, unitsPerBox)).toFixed(2));

      const profitMarginPercent =
        costPriceBox > 0
          ? parseFloat((((priceBox - costPriceBox) / costPriceBox) * 100).toFixed(1))
          : 0;

      // Stock resolution
      const mappedStock =
        options.mapping.stockCol >= 0
          ? parseInt(row[options.mapping.stockCol] || '', 10)
          : NaN;

      const initialQty =
        !isNaN(mappedStock) && mappedStock >= 0
          ? mappedStock
          : Math.max(0, options.defaultStock || 0);

      const stockBoxes = initialQty;
      const stockUnits = isUnitOnly ? initialQty : initialQty * unitsPerBox;

      const lotNumber = `${baseBatchPrefix}-${String(counter).padStart(4, '0')}`;
      const mappedIssueDate =
        options.mapping.issueDateCol !== undefined && options.mapping.issueDateCol >= 0
          ? (row[options.mapping.issueDateCol] || '').trim()
          : '';
      const mappedExpiryDate =
        options.mapping.expiryDateCol !== undefined && options.mapping.expiryDateCol >= 0
          ? (row[options.mapping.expiryDateCol] || '').trim()
          : '';

      result.push({
        id: `imp_${Date.now().toString(36)}_${counter}`,
        name: rawName,
        genericName: inferred.genericName,
        laboratory: lab || 'Genérico',
        description: lab
          ? `Producto de ${lab}. Presentación: ${rawName}.`
          : `Presentación: ${rawName}.`,
        priceBox,
        priceUnit,
        costPriceBox,
        costPriceUnit,
        profitMarginPercent,
        profitMarginUnitPercent: profitMarginPercent,
        unitsPerBox,
        isUnitOnly,
        category,
        imageUrl: getCategoryDefaultImage(category),
        stockBoxes,
        stockUnits,
        branchStock: {
          [options.targetBranch]: { boxes: stockBoxes, units: stockUnits },
          [options.secondaryBranch]: { boxes: 0, units: 0 }
        },
        isControlled: category === Category.PSYCHOTROPIC || Boolean(inferred.vademecumMatch?.isControlled),
        minStock: Math.max(0, options.defaultMinStock || 0),
        maxStock: Math.max(1, options.defaultMaxStock || 50),
        batches: [
          {
            lotNumber,
            issueDate: mappedIssueDate || defaultIssueDate,
            expiryDate: mappedExpiryDate || defaultExpiry,
            quantity: stockUnits
          }
        ]
      });
    }
  });

  return result;
};
