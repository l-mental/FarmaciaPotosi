import React, { useState, useMemo } from 'react';
import {
  FileSpreadsheet,
  X,
  CheckCircle2,
  AlertTriangle,
  Plus,
  RefreshCw,
  Search,
  Layers,
  Building2,
  Package,
  Pill,
  Sparkles
} from 'lucide-react';
import { Medication } from '@/types';
import {
  ParsedExcelSheet,
  ColumnMapping,
  autoDetectColumns,
  looksLikeHeaderRow,
  buildMedicationsFromSimpleExcel,
  inferMedMetadataFromName
} from '@/services/excelImportHelper';
import DecimalInput, { parseLocaleNumber } from '@/components/ui/DecimalInput';

interface ExcelImportModalProps {
  isOpen: boolean;
  fileName: string;
  sheets: ParsedExcelSheet[];
  existingCount: number;
  currencySymbol: string;
  primaryBranchName: string;
  secondaryBranchName: string;
  onClose: () => void;
  onConfirmImport: (meds: Medication[], mode: 'MERGE' | 'REPLACE') => void;
}

const getColLetter = (index: number): string => {
  let letter = '';
  let temp = index;
  while (temp >= 0) {
    letter = String.fromCharCode((temp % 26) + 65) + letter;
    temp = Math.floor(temp / 26) - 1;
  }
  return letter;
};

const ExcelImportModal: React.FC<ExcelImportModalProps> = ({
  isOpen,
  fileName,
  sheets,
  existingCount,
  currencySymbol,
  primaryBranchName,
  secondaryBranchName,
  onClose,
  onConfirmImport
}) => {
  const firstSheet = sheets[0];
  const initialHasHeader = useMemo(
    () => (firstSheet ? looksLikeHeaderRow(firstSheet.rows[0] || []) : false),
    [firstSheet]
  );

  const [hasHeaderRow, setHasHeaderRow] = useState<boolean>(initialHasHeader);
  const [mapping, setMapping] = useState<ColumnMapping>(() =>
    firstSheet ? autoDetectColumns(firstSheet.rows, initialHasHeader) : {
      nameCol: 0,
      labCol: -1,
      priceCol: -1,
      costCol: -1,
      stockCol: -1,
      categoryCol: -1,
      unitsPerBoxCol: -1
    }
  );

  const [defaultStockInput, setDefaultStockInput] = useState<string>('0');
  const [defaultMinStockInput, setDefaultMinStockInput] = useState<string>('0');
  const [defaultPriceInput, setDefaultPriceInput] = useState<string>('0');
  const [useVademecumMatch, setUseVademecumMatch] = useState<boolean>(true);
  const [targetBranch, setTargetBranch] = useState<string>(primaryBranchName);
  const [previewSearch, setPreviewSearch] = useState<string>('');
  const [confirmReplaceStep, setConfirmReplaceStep] = useState<boolean>(false);
  const [showAdvancedCols, setShowAdvancedCols] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);

  const maxCols = useMemo(
    () => Math.max(...sheets.map((s) => s.maxCols), 1),
    [sheets]
  );

  const columnOptions = useMemo(() => {
    const sampleRow = firstSheet?.rows[0] || [];
    const secondRow = firstSheet?.rows[1] || [];
    return Array.from({ length: maxCols }, (_, idx) => {
      const sample = (sampleRow[idx] || secondRow[idx] || '').slice(0, 26);
      return {
        index: idx,
        label: `Columna ${getColLetter(idx)}${sample ? ` ("${sample}${(sampleRow[idx] || '').length > 26 ? '…' : ''}")` : ''}`
      };
    });
  }, [firstSheet, maxCols]);

  const totalRawRows = useMemo(() => {
    const startIdx = hasHeaderRow ? 1 : 0;
    return sheets.reduce((sum, s) => sum + Math.max(0, s.rows.length - startIdx), 0);
  }, [sheets, hasHeaderRow]);

  // Preview sample rows (quick compute for UI responsiveness even with 5,000+ rows)
  const previewRows = useMemo(() => {
    const startIdx = hasHeaderRow ? 1 : 0;
    const term = previewSearch.trim().toLowerCase();
    const collected: {
      rowNum: number;
      name: string;
      lab: string;
      isUnitOnly: boolean;
      unitsPerBox: number;
      category: string;
      priceBox: number;
      stock: number;
    }[] = [];

    const defStock = Math.max(0, parseInt(defaultStockInput, 10) || 0);
    const parsedDefPrice = parseLocaleNumber(defaultPriceInput);
    const defPrice = typeof parsedDefPrice === 'number' ? Math.max(0, parsedDefPrice) : 0;

    for (const s of sheets) {
      for (let i = startIdx; i < s.rows.length; i++) {
        const r = s.rows[i];
        const name = (r[mapping.nameCol] || '').trim();
        if (!name) continue;
        const lab = mapping.labCol >= 0 ? (r[mapping.labCol] || '').trim() : '';

        if (term && !name.toLowerCase().includes(term) && !lab.toLowerCase().includes(term)) {
          continue;
        }

        const inferred = inferMedMetadataFromName(name);
        const mappedUnits =
          mapping.unitsPerBoxCol >= 0 ? parseInt(r[mapping.unitsPerBoxCol] || '', 10) : NaN;
        const isUnitOnly = !isNaN(mappedUnits) && mappedUnits > 1 ? false : inferred.isUnitOnly;
        const unitsPerBox =
          !isNaN(mappedUnits) && mappedUnits > 1
            ? mappedUnits
            : isUnitOnly
            ? 1
            : inferred.unitsPerBox;

        const mappedPrice =
          mapping.priceCol >= 0
            ? parseFloat(String(r[mapping.priceCol] || '').replace(',', '.'))
            : NaN;
        const priceBox =
          !isNaN(mappedPrice) && mappedPrice >= 0
            ? mappedPrice
            : useVademecumMatch && inferred.vademecumMatch?.priceBox
            ? inferred.vademecumMatch.priceBox
            : defPrice;

        const mappedStock =
          mapping.stockCol >= 0 ? parseInt(r[mapping.stockCol] || '', 10) : NaN;
        const stock = !isNaN(mappedStock) && mappedStock >= 0 ? mappedStock : defStock;

        collected.push({
          rowNum: i + 1,
          name,
          lab: lab || 'Genérico',
          isUnitOnly,
          unitsPerBox,
          category:
            (mapping.categoryCol >= 0 && r[mapping.categoryCol]?.trim()) ||
            inferred.category,
          priceBox,
          stock
        });

        if (collected.length >= 60) return collected;
      }
    }
    return collected;
  }, [
    sheets,
    hasHeaderRow,
    mapping,
    previewSearch,
    defaultStockInput,
    defaultPriceInput,
    useVademecumMatch
  ]);

  if (!isOpen) return null;

  const handleToggleHeader = (checked: boolean) => {
    setHasHeaderRow(checked);
    if (firstSheet) {
      setMapping(autoDetectColumns(firstSheet.rows, checked));
    }
  };

  const handleRunImport = (mode: 'MERGE' | 'REPLACE') => {
    setIsProcessing(true);
    try {
      const secondary =
        targetBranch === primaryBranchName ? secondaryBranchName : primaryBranchName;
      const meds = buildMedicationsFromSimpleExcel(sheets, {
        hasHeaderRow,
        mapping,
        defaultStock: Math.max(0, parseInt(defaultStockInput, 10) || 0),
        defaultMinStock: Math.max(0, parseInt(defaultMinStockInput, 10) || 0),
        defaultMaxStock: 50,
        defaultPrice: (() => {
          const parsed = parseLocaleNumber(defaultPriceInput);
          return typeof parsed === 'number' ? Math.max(0, parsed) : 0;
        })(),
        defaultCost: 0,
        useVademecumMatch,
        targetBranch,
        secondaryBranch: secondary
      });
      onConfirmImport(meds, mode);
    } finally {
      setIsProcessing(false);
      setConfirmReplaceStep(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[180] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white w-full max-w-5xl rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-4 py-3 sm:px-6 sm:py-4 bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 text-white flex justify-between items-center shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 bg-emerald-500 rounded-xl shadow-lg shadow-emerald-500/30 shrink-0">
              <FileSpreadsheet className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-lg font-black tracking-tight truncate">
                  Importador Inteligente de Excel
                </h2>
                <span className="px-2 py-0.5 bg-emerald-400/20 border border-emerald-400/40 text-emerald-200 rounded-full text-[10px] font-black">
                  {totalRawRows.toLocaleString()} filas detectadas
                </span>
              </div>
              <p className="text-emerald-200/80 text-[10px] sm:text-xs font-medium truncate">
                Archivo: <strong className="text-white">{fileName}</strong> • Compatible con listas de 2 columnas (Nombre + Laboratorio) sin encabezados
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 hover:bg-white/10 rounded-xl text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
            title="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-4 bg-slate-50 no-scrollbar">
          {/* Paso 1: Detección de columnas y fila 1 */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 shadow-2xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] font-black flex items-center justify-center shrink-0">
                  1
                </span>
                <h3 className="text-xs sm:text-sm font-black text-slate-800">
                  Asignación de Columnas de tu Excel
                </h3>
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200/70 px-3 py-1.5 rounded-xl cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={hasHeaderRow}
                  onChange={(e) => handleToggleHeader(e.target.checked)}
                  className="w-3.5 h-3.5 accent-emerald-600 rounded"
                />
                <span>La Fila 1 es título/encabezado (omitir Fila 1)</span>
              </label>
            </div>

            {!hasHeaderRow && (
              <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2 text-[11px] font-bold text-emerald-900">
                <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Detectamos que tu Excel empieza directamente con los productos en la Fila 1. Se importará desde la primera fila sin perder ningún medicamento.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider block mb-1">
                  Nombre del Producto *
                </label>
                <select
                  value={mapping.nameCol}
                  onChange={(e) => setMapping({ ...mapping, nameCol: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {columnOptions.map((c) => (
                    <option key={c.index} value={c.index}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider block mb-1">
                  Laboratorio / Marca
                </label>
                <select
                  value={mapping.labCol}
                  onChange={(e) => setMapping({ ...mapping, labCol: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value={-1}>-- Sin columna (usar Genérico) --</option>
                  {columnOptions.map((c) => (
                    <option key={c.index} value={c.index}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              {maxCols > 2 && (
                <>
                  <div>
                    <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider block mb-1">
                      Precio Venta (Opcional)
                    </label>
                    <select
                      value={mapping.priceCol}
                      onChange={(e) => setMapping({ ...mapping, priceCol: Number(e.target.value) })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value={-1}>-- No tiene columna de precio --</option>
                      {columnOptions.map((c) => (
                        <option key={c.index} value={c.index}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider block mb-1">
                      Stock / Cantidad (Opcional)
                    </label>
                    <select
                      value={mapping.stockCol}
                      onChange={(e) => setMapping({ ...mapping, stockCol: Number(e.target.value) })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value={-1}>-- No tiene columna de stock --</option>
                      {columnOptions.map((c) => (
                        <option key={c.index} value={c.index}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
            </div>

            {maxCols > 2 && (
              <div>
                <button
                  type="button"
                  onClick={() => setShowAdvancedCols(!showAdvancedCols)}
                  className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                >
                  {showAdvancedCols
                    ? '− Ocultar columnas opcionales (Costo, Categoría, Unidades x Caja)'
                    : '+ Mapear más columnas (Costo, Categoría, Unidades x Caja)'}
                </button>

                {showAdvancedCols && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-2 pt-2 border-t border-slate-100">
                    <div>
                      <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider block mb-1">
                        Costo Compra
                      </label>
                      <select
                        value={mapping.costCol}
                        onChange={(e) => setMapping({ ...mapping, costCol: Number(e.target.value) })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                      >
                        <option value={-1}>-- Ninguna --</option>
                        {columnOptions.map((c) => (
                          <option key={c.index} value={c.index}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider block mb-1">
                        Categoría
                      </label>
                      <select
                        value={mapping.categoryCol}
                        onChange={(e) => setMapping({ ...mapping, categoryCol: Number(e.target.value) })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                      >
                        <option value={-1}>-- Auto-detectar por nombre --</option>
                        {columnOptions.map((c) => (
                          <option key={c.index} value={c.index}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider block mb-1">
                        Unidades por Caja
                      </label>
                      <select
                        value={mapping.unitsPerBoxCol}
                        onChange={(e) => setMapping({ ...mapping, unitsPerBoxCol: Number(e.target.value) })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                      >
                        <option value={-1}>-- Auto-detectar (X 100 COMP, CREMA, etc.) --</option>
                        {columnOptions.map((c) => (
                          <option key={c.index} value={c.index}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Paso 2: Valores iniciales para campos faltantes */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 shadow-2xs space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[10px] font-black flex items-center justify-center shrink-0">
                2
              </span>
              <h3 className="text-xs sm:text-sm font-black text-slate-800">
                Valores Iniciales para Columnas No Incluidas en tu Excel
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider block mb-1">
                  Stock Inicial (Cajas/Unid.)
                </label>
                <div className="flex items-center gap-1.5">
                  <DecimalInput
                    allowDecimal={false}
                    min={0}
                    value={defaultStockInput === '' ? '' : Number(defaultStockInput)}
                    onChangeValue={(val) => setDefaultStockInput(val === '' ? '' : String(val))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-black text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="0"
                  />
                  <button
                    type="button"
                    onClick={() => setDefaultStockInput('0')}
                    className={`px-2 py-2 rounded-lg text-[10px] font-black border cursor-pointer ${
                      defaultStockInput === '0'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                    title="Cargar con stock 0 para ir ingresando en Compras"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    onClick={() => setDefaultStockInput('10')}
                    className={`px-2 py-2 rounded-lg text-[10px] font-black border cursor-pointer ${
                      defaultStockInput === '10'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    10
                  </button>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider block mb-1">
                  Stock Mínimo (Alerta)
                </label>
                <DecimalInput
                  allowDecimal={false}
                  min={0}
                  value={defaultMinStockInput === '' ? '' : Number(defaultMinStockInput)}
                  onChangeValue={(val) => setDefaultMinStockInput(val === '' ? '' : String(val))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-black text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="0"
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider block mb-1">
                  Precio Base ({currencySymbol})
                </label>
                <DecimalInput
                  min={0}
                  value={defaultPriceInput === '' ? '' : parseLocaleNumber(defaultPriceInput)}
                  onChangeValue={(val) => setDefaultPriceInput(val === '' ? '' : String(val))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-black text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="0"
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider block mb-1 flex items-center gap-1">
                  <Building2 className="w-3 h-3 text-indigo-500" /> Sucursal Destino
                </label>
                <select
                  value={targetBranch}
                  onChange={(e) => setTargetBranch(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value={primaryBranchName}>{primaryBranchName}</option>
                  <option value={secondaryBranchName}>{secondaryBranchName}</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-bold text-slate-700 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={useVademecumMatch}
                onChange={(e) => setUseVademecumMatch(e.target.checked)}
                className="w-3.5 h-3.5 accent-emerald-600 rounded"
              />
              <span>
                Autocompletar categoría y precio sugerido si el medicamento coincide con nuestro Vademécum integrado
              </span>
            </label>
          </div>

          {/* Paso 3: Vista Previa Inteligente */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs flex flex-col">
            <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-600" />
                <span className="text-xs font-black text-slate-800">
                  Vista Previa ({totalRawRows.toLocaleString()} productos totales — mostrando hasta 60)
                </span>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={previewSearch}
                  onChange={(e) => setPreviewSearch(e.target.value)}
                  placeholder="Verificar un medicamento o lab..."
                  className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div className="max-h-60 overflow-auto no-scrollbar">
              <table className="w-full min-w-[640px] text-left border-collapse text-xs">
                <thead className="bg-slate-100/80 text-[10px] font-black text-slate-500 uppercase sticky top-0">
                  <tr>
                    <th className="px-3 py-2">Fila</th>
                    <th className="px-3 py-2">Nombre del Medicamento</th>
                    <th className="px-3 py-2">Laboratorio</th>
                    <th className="px-3 py-2">Presentación Detectada</th>
                    <th className="px-3 py-2">Categoría</th>
                    <th className="px-3 py-2 text-right">Precio</th>
                    <th className="px-3 py-2 text-right">Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {previewRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-400 font-bold">
                        No se encontraron filas válidas con la configuración actual.
                      </td>
                    </tr>
                  ) : (
                    previewRows.map((row) => (
                      <tr key={row.rowNum} className="hover:bg-emerald-50/30">
                        <td className="px-3 py-1.5 font-mono text-[10px] text-slate-400">
                          #{row.rowNum}
                        </td>
                        <td className="px-3 py-1.5 font-black text-slate-900">{row.name}</td>
                        <td className="px-3 py-1.5">
                          <span className="px-2 py-0.5 bg-purple-50 text-purple-800 border border-purple-200 rounded text-[10px] font-bold">
                            {row.lab}
                          </span>
                        </td>
                        <td className="px-3 py-1.5">
                          {row.isUnitOnly ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded text-[10px] font-bold">
                              <Pill className="w-3 h-3" /> Unidad Suelta
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-blue-800 border border-blue-200 rounded text-[10px] font-bold">
                              <Package className="w-3 h-3" /> Caja x {row.unitsPerBox}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-1.5 text-[11px] font-semibold text-slate-600">
                          {row.category}
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono font-bold text-slate-800">
                          {currencySymbol}{row.priceBox.toFixed(2)}
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono font-bold text-slate-700">
                          {row.stock}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-3 sm:p-4 bg-white border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2.5 shrink-0">
          <div className="text-[11px] text-slate-500 font-semibold text-center sm:text-left">
            {existingCount > 0 ? (
              <span>
                Tienes <strong>{existingCount}</strong> productos en inventario. Puedes combinarlos o reemplazarlos.
              </span>
            ) : (
              <span>Listo para cargar {totalRawRows.toLocaleString()} productos al sistema.</span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              disabled={isProcessing}
              className="min-h-[42px] px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors cursor-pointer"
            >
              Cancelar
            </button>

            {existingCount > 0 && (
              confirmReplaceStep ? (
                <button
                  type="button"
                  onClick={() => handleRunImport('REPLACE')}
                  disabled={isProcessing || totalRawRows === 0}
                  className="min-h-[42px] px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-black rounded-xl shadow-md flex items-center gap-1.5 animate-pulse cursor-pointer"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Confirmar Reemplazar Todo ({existingCount} → {totalRawRows})</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReplaceStep(true)}
                  disabled={isProcessing || totalRawRows === 0}
                  className="min-h-[42px] px-3.5 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-black rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                  title="Borra el inventario actual y deja únicamente los productos de este Excel"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Reemplazar Todo</span>
                </button>
              )
            )}

            <button
              type="button"
              onClick={() => handleRunImport('MERGE')}
              disabled={isProcessing || totalRawRows === 0}
              className="flex-1 sm:flex-none min-h-[42px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-xl shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-1.5 transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              {isProcessing ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              <span>
                {existingCount > 0
                  ? `Agregar y Combinar (+${totalRawRows.toLocaleString()} Prod.)`
                  : `Importar ${totalRawRows.toLocaleString()} Productos Ahora`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ExcelImportModal;
