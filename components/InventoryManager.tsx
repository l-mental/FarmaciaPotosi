import React, { useState, useRef, useMemo, useEffect } from 'react';
import { 
  Plus, Edit2, Trash2, Search, X, Pill, 
  Package, AlertTriangle, Calendar, Activity, 
  ShieldCheck, Save, Image as ImageIcon, 
  FileText, Hash, DollarSign, ChevronRight, ChevronLeft,
  ChevronsLeft, ChevronsRight,
  Upload, Download, Lock, AlertOctagon, Clock,
  ArrowDownRight, ArrowUpRight, Zap, Check,
  Sparkles, RefreshCw, Layers, CheckCircle2,
  ChevronDown, ChevronUp, Tag, FileSpreadsheet,
  ArrowUpDown, Printer, TrendingUp, Percent, ArrowRightLeft,
  BookOpen, Database, Library, Warehouse
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { Medication, Category, Batch, User, canUserEditInventory, PharmacyInfo } from '@/types';
import {
  WAREHOUSE_SUCURSAL_1,
  WAREHOUSE_SUCURSAL_2,
  BRANCH_1_KEY,
  BRANCH_2_KEY,
  getMedBranchStock,
  getExistingBranchKeys
} from '@/constants';
import { printCriticalInventoryReport } from '@/lib/printAlertsReport';
import { 
  COMMON_MEDICATIONS_PRESETS, 
  generateAutoLot, 
  getTodayISO,
  getDatePlusYears, 
  getDatePlusMonths,
  getCategoryDefaultImage,
  MedicationPreset
} from '@/services/commonMeds';
import { generateVademecumMedications, VADEMECUM_RAW_CATALOG } from '@/services/vademecumData';
import ExcelImportModal from '@/components/modals/ExcelImportModal';
import DecimalInput from '@/components/ui/DecimalInput';
import {
  parseExcelFileToRawSheets,
  isFullTemplateSheet,
  ParsedExcelSheet
} from '@/services/excelImportHelper';

interface InventoryManagerProps {
  medications: Medication[];
  onAdd: (med: Medication) => void;
  onBatchAdd?: (meds: Medication[]) => void;
  onReplaceAll?: (meds: Medication[]) => void;
  onClearInventory?: () => void;
  onUpdate: (med: Medication) => void;
  onDelete: (id: string) => void;
  currencySymbol: string;
  currentUser?: User;
  currentUserRole?: 'ADMIN' | 'EMPLOYEE' | 'PHARMACIST' | 'CUSTOM';
  pharmacyInfo?: PharmacyInfo;
  onOpenTransferModal?: (medId?: string) => void;
}

const InventoryManager: React.FC<InventoryManagerProps> = ({ 
  medications, 
  onAdd, 
  onBatchAdd,
  onReplaceAll,
  onClearInventory,
  onUpdate, 
  onDelete, 
  currencySymbol, 
  currentUser,
  currentUserRole = 'ADMIN',
  pharmacyInfo,
  onOpenTransferModal
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'ALL' | 'EXPIRED' | 'SHORT' | 'LONG' | 'MIN_STOCK' | 'MAX_STOCK'>('ALL');
  const [warehouseFilter, setWarehouseFilter] = useState<'ALL' | 'SUCURSAL_1' | 'SUCURSAL_2'>('ALL');
  
  // Pagination State for high performance (supporting up to 2000+ products)
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [showClearModal, setShowClearModal] = useState(false);
  const [importModeModal, setImportModeModal] = useState<{ isOpen: boolean; pendingMeds: Medication[] }>({
    isOpen: false,
    pendingMeds: []
  });
  const [smartExcelWizard, setSmartExcelWizard] = useState<{
    isOpen: boolean;
    fileName: string;
    sheets: ParsedExcelSheet[];
  }>({
    isOpen: false,
    fileName: '',
    sheets: []
  });

  // Sort Order State - Default ALWAYS Alphabetical Order (A-Z) as requested
  const [sortOrder, setSortOrder] = useState<'A-Z' | 'Z-A' | 'STOCK_ASC' | 'STOCK_DESC' | 'EXPIRY_ASC'>('A-Z');
  
  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'QUICK' | 'DETAILED'>('QUICK');
  const [editingMed, setEditingMed] = useState<Medication | null>(null);
  const [editBranchTarget, setEditBranchTarget] = useState<1 | 2>(1);
  const [editBranchStock, setEditBranchStock] = useState<{
    b1: number | '';
    b2: number | '';
    b1Rem: number;
    b2Rem: number;
  }>({ b1: 0, b2: 0, b1Rem: 0, b2Rem: 0 });
  
  // Quick restock modal state
  const [restockMed, setRestockMed] = useState<Medication | null>(null);
  const [restockBoxes, setRestockBoxes] = useState<number | ''>(5);
  const [restockByUnit, setRestockByUnit] = useState<boolean>(false);
  const [restockWarehouse, setRestockWarehouse] = useState<string>(WAREHOUSE_SUCURSAL_1);
  const [restockLot, setRestockLot] = useState<string>('');
  const [restockIssueDate, setRestockIssueDate] = useState<string>(() => getTodayISO());
  const [restockExpiry, setRestockExpiry] = useState<string>('');

  // Quick Inline Top Bar state
  const [showQuickBar, setShowQuickBar] = useState(true);
  const [quickWarehouse, setQuickWarehouse] = useState<string>(WAREHOUSE_SUCURSAL_1);
  const [quickIsUnitOnly, setQuickIsUnitOnly] = useState<boolean>(false);
  const [quickName, setQuickName] = useState('');
  const [quickCostPriceBox, setQuickCostPriceBox] = useState<number | ''>(20);
  const [quickProfitPercent, setQuickProfitPercent] = useState<number | ''>(50);
  const [quickPriceBox, setQuickPriceBox] = useState<number | ''>(30);
  const [quickProfitUnitPercent, setQuickProfitUnitPercent] = useState<number | ''>(50);
  const [quickPriceUnit, setQuickPriceUnit] = useState<number | ''>(1.5);
  const [quickBoxes, setQuickBoxes] = useState<number | ''>(10);
  const [quickUnitsPerBox, setQuickUnitsPerBox] = useState<number | ''>(20);
  const [quickMinStock, setQuickMinStock] = useState<number | ''>(5);
  const [quickMaxStock, setQuickMaxStock] = useState<number | ''>(50);
  const [quickLot, setQuickLot] = useState<string>(() => generateAutoLot());
  const [quickIssueDate, setQuickIssueDate] = useState<string>(() => getTodayISO());
  const [quickExpiry, setQuickExpiry] = useState<string>(() => getDatePlusYears(2));
  const [quickSuggestionsOpen, setQuickSuggestionsOpen] = useState(false);

  // Success toast message
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  // Vademecum (+300 Medications) Modal State
  const [isVademecumModalOpen, setIsVademecumModalOpen] = useState(false);
  const [vademecumSearch, setVademecumSearch] = useState('');
  const [vademecumLabFilter, setVademecumLabFilter] = useState('ALL');
  const [isImportingVademecum, setIsImportingVademecum] = useState(false);

  const handleImportVademecum = (mode: 'APPEND' | 'REPLACE') => {
    setIsImportingVademecum(true);
    try {
      const branch1 = pharmacyInfo?.commercialName || 'Sucursal Central (Principal)';
      const branch2 = 'Sucursal 2 (Norte)';
      const vademecumMeds = generateVademecumMedications(branch1, branch2);
      
      if (mode === 'REPLACE') {
        if (onReplaceAll) {
          onReplaceAll(vademecumMeds);
        } else {
          vademecumMeds.forEach(m => onAdd(m));
        }
        showToast(`¡Vademécum cargado! Se reemplazó el inventario con ${vademecumMeds.length} medicamentos.`);
      } else {
        if (onBatchAdd) {
          onBatchAdd(vademecumMeds);
        } else {
          vademecumMeds.forEach(m => onAdd(m));
        }
        showToast(`¡Vademécum incorporado! Se sumaron ${vademecumMeds.length} medicamentos al inventario.`);
      }
      setIsVademecumModalOpen(false);
    } catch (err) {
      alert('Hubo un problema al cargar los medicamentos del vademécum.');
    } finally {
      setIsImportingVademecum(false);
    }
  };

  const vademecumLabs = useMemo(() => {
    const set = new Set<string>();
    VADEMECUM_RAW_CATALOG.forEach(it => set.add(it.laboratory));
    return Array.from(set).sort();
  }, []);

  const filteredVademecum = useMemo(() => {
    const term = vademecumSearch.trim().toLowerCase();
    return VADEMECUM_RAW_CATALOG.filter(it => {
      const matchTerm = !term || 
        it.name.toLowerCase().includes(term) ||
        (it.genericName && it.genericName.toLowerCase().includes(term)) ||
        it.laboratory.toLowerCase().includes(term);
      const matchLab = vademecumLabFilter === 'ALL' || it.laboratory === vademecumLabFilter;
      return matchTerm && matchLab;
    });
  }, [vademecumSearch, vademecumLabFilter]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const canManageInventory = currentUser 
    ? canUserEditInventory(currentUser) 
    : (currentUserRole === 'ADMIN' || currentUserRole === 'PHARMACIST');

  const handleConfirmSmartExcelImport = (
    importedMeds: Medication[],
    mode: 'MERGE' | 'REPLACE'
  ) => {
    if (importedMeds.length === 0) {
      showToast('No se encontraron medicamentos válidos para importar.');
      setSmartExcelWizard({ isOpen: false, fileName: '', sheets: [] });
      return;
    }

    const boxCount = importedMeds.filter((m) => !m.isUnitOnly).length;
    const unitCount = importedMeds.filter((m) => m.isUnitOnly).length;

    if (mode === 'REPLACE') {
      if (onReplaceAll) {
        onReplaceAll(importedMeds);
      } else {
        importedMeds.forEach((m) => onAdd(m));
      }
      showToast(
        `¡Inventario reemplazado! ${importedMeds.length} productos cargados (${boxCount} por caja, ${unitCount} por unidad).`
      );
    } else if (medications.length > 0 && onReplaceAll) {
      const mergedMap = new Map<string, Medication>();
      medications.forEach((existing) => {
        mergedMap.set(existing.name.trim().toLowerCase(), existing);
      });
      let addedCount = 0;
      let updatedCount = 0;
      importedMeds.forEach((inc) => {
        const key = inc.name.trim().toLowerCase();
        const existing = mergedMap.get(key);
        if (existing) {
          updatedCount++;
          mergedMap.set(key, {
            ...existing,
            laboratory:
              inc.laboratory && inc.laboratory !== 'Genérico'
                ? inc.laboratory
                : existing.laboratory,
            priceBox: inc.priceBox > 0 ? inc.priceBox : existing.priceBox,
            priceUnit: inc.priceUnit > 0 ? inc.priceUnit : existing.priceUnit,
            costPriceBox:
              (inc.costPriceBox || 0) > 0 ? inc.costPriceBox : existing.costPriceBox,
            costPriceUnit:
              (inc.costPriceUnit || 0) > 0 ? inc.costPriceUnit : existing.costPriceUnit
          });
        } else {
          addedCount++;
          mergedMap.set(key, inc);
        }
      });
      onReplaceAll(Array.from(mergedMap.values()));
      showToast(
        `¡Importación exitosa! ${addedCount} nuevos agregados y ${updatedCount} actualizados (${boxCount} por caja, ${unitCount} por unidad).`
      );
    } else if (onBatchAdd) {
      onBatchAdd(importedMeds);
      showToast(
        `¡Importación exitosa! ${importedMeds.length} productos cargados (${boxCount} por caja, ${unitCount} por unidad).`
      );
    } else {
      importedMeds.forEach((m) => onAdd(m));
      showToast(`¡Importación exitosa! ${importedMeds.length} productos cargados.`);
    }

    setSmartExcelWizard({ isOpen: false, fileName: '', sheets: [] });
  };

  // Excel import supporting BOTH full 2-sheet templates AND simple 2-column catalogs (Name + Laboratory without headers)
  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!canManageInventory) {
      showToast('Acceso restringido: Los cajeros no pueden manipular ni importar inventarios.');
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;
    if (fileInputRef.current) fileInputRef.current.value = '';

    try {
      const rawSheets = await parseExcelFileToRawSheets(file);
      if (rawSheets.length === 0) {
        showToast('El archivo Excel está vacío o no contiene filas legibles.');
        return;
      }

      const usesFullTemplate = rawSheets.some((s) =>
        isFullTemplateSheet(s.rows[0] || [])
      );

      // Si es un Excel simple (ej. 2 columnas: Nombre + Laboratorio, con o sin títulos), abrir el asistente visual
      if (!usesFullTemplate) {
        setSmartExcelWizard({
          isOpen: true,
          fileName: file.name,
          sheets: rawSheets
        });
        return;
      }
    } catch (inspectErr) {
      console.error(inspectErr);
      showToast('No se pudo leer el archivo Excel. Verifique que sea .xlsx, .xls o .csv válido.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary' });

        const importedMeds: Medication[] = [];
        let rowCounter = 0;

        wb.SheetNames.forEach((sheetName) => {
          const ws = wb.Sheets[sheetName];
          if (!ws) return;
          const rows: any[] = XLSX.utils.sheet_to_json(ws, { defval: '' });
          if (!Array.isArray(rows) || rows.length === 0) return;

          const lowerSheet = sheetName.toLowerCase();
          const sheetIndicatesUnitOnly =
            lowerSheet.includes('unidad') ||
            lowerSheet.includes('suelto') ||
            lowerSheet.includes('jarabe') ||
            lowerSheet.includes('sin_caja') ||
            lowerSheet.includes('sin caja');
          const sheetIndicatesBox =
            lowerSheet.includes('caja');

          rows.forEach((row: any) => {
            const rawName = String(
              row['Nombre'] ||
              row['NOMBRE'] ||
              row['Medicamento'] ||
              row['MEDICAMENTO'] ||
              row['Producto'] ||
              row['PRODUCTO'] ||
              ''
            ).trim();

            // Ignorar filas en blanco
            if (!rawName) return;

            rowCounter++;

            // Detectar diferencial por columna ('Tipo' / 'Presentación' / 'Modo') o por hoja o por columnas
            const rawTipo = String(
              row['Tipo'] ||
              row['TIPO'] ||
              row['Presentación'] ||
              row['PRESENTACIÓN'] ||
              row['Presentacion'] ||
              row['Modo'] ||
              row['MODO'] ||
              ''
            ).trim().toUpperCase();

            let isUnitOnly = false;
            if (
              rawTipo.includes('UNIDAD') ||
              rawTipo.includes('SUELTO') ||
              rawTipo.includes('JARABE') ||
              rawTipo.includes('FRASCO') ||
              rawTipo.includes('SIN CAJA')
            ) {
              isUnitOnly = true;
            } else if (rawTipo.includes('CAJA')) {
              isUnitOnly = false;
            } else if (sheetIndicatesUnitOnly && !sheetIndicatesBox) {
              isUnitOnly = true;
            } else if (sheetIndicatesBox) {
              isUnitOnly = false;
            } else {
              // Hoja única sin columna 'Tipo' explícita: deducir por las columnas presentes o unidades por caja
              const hasPrecioCaja = row['Precio Caja'] !== undefined && row['Precio Caja'] !== '';
              const hasStockCajas = row['Stock Cajas'] !== undefined && row['Stock Cajas'] !== '';
              const rawUnitsPerBox = parseInt(row['Unidades por Caja'] ?? row['Unidades x Caja'] ?? '');
              const hasUnitColumns =
                (row['Precio Unidad'] !== undefined && row['Precio Unidad'] !== '') ||
                (row['Costo Unidad'] !== undefined && row['Costo Unidad'] !== '') ||
                (row['Stock Unidades'] !== undefined && row['Stock Unidades'] !== '') ||
                (row['Cantidad Unidades'] !== undefined && row['Cantidad Unidades'] !== '');

              if (rawUnitsPerBox === 1 || (!hasPrecioCaja && !hasStockCajas && hasUnitColumns)) {
                isUnitOnly = true;
              } else if (isLikelyUnitOnlyName(rawName) && (!rawUnitsPerBox || rawUnitsPerBox === 1)) {
                isUnitOnly = true;
              }
            }

            const catValue = (row['Categoría'] || row['Categoria'] || row['CATEGORÍA'] || Category.OTHERS) as Category;
            const lotNumber = String(row['Lote'] || row['LOTE'] || '').trim() || generateAutoLot();
            const issueDate = String(
              row['Fecha de Emisión'] ||
              row['Fecha Emisión'] ||
              row['Fecha de Emision'] ||
              row['Fecha Emision'] ||
              row['Emisión'] ||
              row['Emision'] ||
              row['FECHA DE EMISIÓN'] ||
              row['EMISIÓN'] ||
              row['EMISION'] ||
              ''
            ).trim() || getTodayISO();
            const expiryDate = String(row['Fecha de Vencimiento'] || row['Vencimiento'] || row['VENCIMIENTO'] || '').trim() || getDatePlusYears(2);
            const controlledRaw = String(row['Controlado'] || row['CONTROLADO'] || '').trim().toUpperCase();
            const isControlled = controlledRaw === 'SI' || controlledRaw === 'SÍ' || controlledRaw === 'TRUE' || row['Controlado'] === true;

            if (isUnitOnly) {
              const stockUnits = Math.max(
                0,
                parseInt(
                  row['Stock Unidades'] ??
                  row['Cantidad Unidades'] ??
                  row['Unidades'] ??
                  row['Stock'] ??
                  row['Stock Cajas'] ??
                  '0'
                ) || 0
              );
              const costPriceUnit = Math.max(
                0,
                parseFloat(
                  row['Costo Unidad'] ??
                  row['Costo Compra Unidad'] ??
                  row['Costo'] ??
                  row['Costo Caja'] ??
                  '0'
                ) || 0
              );
              const rawProfitUnit = parseFloat(
                row['% Ganancia Unidad'] ??
                row['% Ganancia'] ??
                row['Ganancia %'] ??
                row['Ganancia Unidad %'] ??
                ''
              );
              const rawPriceUnit = parseFloat(
                row['Precio Unidad'] ??
                row['Precio Venta Unidad'] ??
                row['Precio'] ??
                row['Precio Caja'] ??
                ''
              );

              let priceUnit = 0;
              let profitMarginPercent = 0;

              if (!isNaN(rawPriceUnit) && rawPriceUnit > 0) {
                priceUnit = rawPriceUnit;
                profitMarginPercent =
                  costPriceUnit > 0
                    ? parseFloat((((priceUnit - costPriceUnit) / costPriceUnit) * 100).toFixed(1))
                    : (!isNaN(rawProfitUnit) ? rawProfitUnit : 0);
              } else if (!isNaN(rawProfitUnit) && costPriceUnit > 0) {
                profitMarginPercent = rawProfitUnit;
                priceUnit = parseFloat((costPriceUnit * (1 + profitMarginPercent / 100)).toFixed(2));
              }

              importedMeds.push({
                id: `${Date.now()}_${rowCounter}_${Math.random().toString(36).substring(2, 6)}`,
                name: rawName,
                genericName: String(row['Nombre Genérico'] || row['Genérico'] || rawName).trim(),
                laboratory: String(row['Laboratorio'] || row['LABORATORIO'] || '').trim(),
                description: String(row['Descripción'] || row['Descripcion'] || '').trim(),
                isUnitOnly: true,
                costPriceBox: costPriceUnit,
                costPriceUnit: costPriceUnit,
                profitMarginPercent,
                profitMarginUnitPercent: profitMarginPercent,
                priceBox: priceUnit,
                priceUnit: priceUnit,
                unitsPerBox: 1,
                category: catValue,
                imageUrl: getCategoryDefaultImage(catValue),
                stockBoxes: stockUnits,
                stockUnits: stockUnits,
                isControlled,
                minStock: (() => {
                  const rawM = row['Stock Mínimo'] ?? row['Stock Minimo'] ?? row['Stock Mín'] ?? row['Stock Min'];
                  if (rawM !== undefined && rawM !== '') {
                    const parsed = parseInt(String(rawM));
                    return !isNaN(parsed) && parsed >= 0 ? parsed : 0;
                  }
                  return 0;
                })(),
                maxStock: parseInt(row['Stock Máximo'] ?? row['Stock Maximo'] ?? '50') || 50,
                batches: [
                  {
                    lotNumber,
                    issueDate,
                    expiryDate,
                    quantity: stockUnits
                  }
                ]
              });
            } else {
              const unitsPerBox = Math.max(
                1,
                parseInt(row['Unidades por Caja'] ?? row['Unidades x Caja'] ?? '20') || 20
              );
              const hasStockBoxes = row['Stock Cajas'] !== undefined && row['Stock Cajas'] !== '';
              const hasStockUnits = row['Stock Unidades'] !== undefined && row['Stock Unidades'] !== '';

              let stockBoxes = parseInt(row['Stock Cajas'] ?? row['Cajas'] ?? '0') || 0;
              let stockUnits = parseInt(row['Stock Unidades'] ?? '0') || 0;

              if (hasStockBoxes && !hasStockUnits) {
                stockUnits = stockBoxes * unitsPerBox;
              } else if (!hasStockBoxes && hasStockUnits) {
                stockBoxes = Math.floor(stockUnits / unitsPerBox);
              } else if (!hasStockBoxes && !hasStockUnits) {
                stockBoxes = parseInt(row['Stock'] ?? '0') || 0;
                stockUnits = stockBoxes * unitsPerBox;
              }

              const rawCostBox = parseFloat(row['Costo Caja'] ?? row['Costo'] ?? '');
              const rawCostUnit = parseFloat(row['Costo Unidad'] ?? '');

              const costPriceBox = !isNaN(rawCostBox) && rawCostBox >= 0
                ? rawCostBox
                : (!isNaN(rawCostUnit) && rawCostUnit >= 0 ? parseFloat((rawCostUnit * unitsPerBox).toFixed(2)) : 0);

              const costPriceUnit = !isNaN(rawCostUnit) && rawCostUnit >= 0
                ? rawCostUnit
                : parseFloat((costPriceBox / unitsPerBox).toFixed(2));

              const rawProfitBox = parseFloat(
                row['% Ganancia Caja'] ??
                row['% Ganancia'] ??
                row['Ganancia Caja %'] ??
                ''
              );
              const rawPriceBox = parseFloat(row['Precio Caja'] ?? row['Precio'] ?? '');

              let priceBox = 0;
              let profitMarginPercent = 0;

              if (!isNaN(rawPriceBox) && rawPriceBox > 0) {
                priceBox = rawPriceBox;
                profitMarginPercent =
                  costPriceBox > 0
                    ? parseFloat((((priceBox - costPriceBox) / costPriceBox) * 100).toFixed(1))
                    : (!isNaN(rawProfitBox) ? rawProfitBox : 0);
              } else if (!isNaN(rawProfitBox) && costPriceBox > 0) {
                profitMarginPercent = rawProfitBox;
                priceBox = parseFloat((costPriceBox * (1 + profitMarginPercent / 100)).toFixed(2));
              }

              const rawProfitUnit = parseFloat(
                row['% Ganancia Unidad'] ??
                row['Ganancia Unidad %'] ??
                ''
              );
              const rawPriceUnit = parseFloat(row['Precio Unidad'] ?? '');

              let priceUnit = 0;
              let profitMarginUnitPercent = profitMarginPercent;

              if (!isNaN(rawPriceUnit) && rawPriceUnit > 0) {
                priceUnit = rawPriceUnit;
                profitMarginUnitPercent =
                  costPriceUnit > 0
                    ? parseFloat((((priceUnit - costPriceUnit) / costPriceUnit) * 100).toFixed(1))
                    : (!isNaN(rawProfitUnit) ? rawProfitUnit : profitMarginPercent);
              } else if (!isNaN(rawProfitUnit) && costPriceUnit > 0) {
                profitMarginUnitPercent = rawProfitUnit;
                priceUnit = parseFloat((costPriceUnit * (1 + profitMarginUnitPercent / 100)).toFixed(2));
              } else {
                priceUnit = parseFloat((priceBox / unitsPerBox).toFixed(2));
                profitMarginUnitPercent =
                  costPriceUnit > 0
                    ? parseFloat((((priceUnit - costPriceUnit) / costPriceUnit) * 100).toFixed(1))
                    : profitMarginPercent;
              }

              importedMeds.push({
                id: `${Date.now()}_${rowCounter}_${Math.random().toString(36).substring(2, 6)}`,
                name: rawName,
                genericName: String(row['Nombre Genérico'] || row['Genérico'] || rawName).trim(),
                laboratory: String(row['Laboratorio'] || row['LABORATORIO'] || '').trim(),
                description: String(row['Descripción'] || row['Descripcion'] || '').trim(),
                isUnitOnly: false,
                costPriceBox,
                costPriceUnit,
                profitMarginPercent,
                profitMarginUnitPercent,
                priceBox,
                priceUnit,
                unitsPerBox,
                category: catValue,
                imageUrl: getCategoryDefaultImage(catValue),
                stockBoxes,
                stockUnits,
                isControlled,
                minStock: (() => {
                  const rawM = row['Stock Mínimo'] ?? row['Stock Minimo'] ?? row['Stock Mín'] ?? row['Stock Min'];
                  if (rawM !== undefined && rawM !== '') {
                    const parsed = parseInt(String(rawM));
                    return !isNaN(parsed) && parsed >= 0 ? parsed : 0;
                  }
                  return 0;
                })(),
                maxStock: parseInt(row['Stock Máximo'] ?? row['Stock Maximo'] ?? '50') || 50,
                batches: [
                  {
                    lotNumber,
                    issueDate,
                    expiryDate,
                    quantity: stockUnits
                  }
                ]
              });
            }
          });
        });

        if (importedMeds.length === 0) {
          showToast('El archivo Excel no contiene filas válidas con Nombre de medicamento.');
          return;
        }

        const boxCount = importedMeds.filter(m => !m.isUnitOnly).length;
        const unitCount = importedMeds.filter(m => m.isUnitOnly).length;

        // Si ya existen medicamentos con el mismo nombre, actualizar sus datos y agregar los nuevos
        if (onReplaceAll && medications.length > 0) {
          const mergedMap = new Map<string, Medication>();
          medications.forEach(existing => {
            mergedMap.set(existing.name.trim().toLowerCase(), existing);
          });
          importedMeds.forEach(inc => {
            const key = inc.name.trim().toLowerCase();
            const existing = mergedMap.get(key);
            if (existing) {
              mergedMap.set(key, { ...inc, id: existing.id });
            } else {
              mergedMap.set(key, inc);
            }
          });
          onReplaceAll(Array.from(mergedMap.values()));
        } else if (onBatchAdd) {
          onBatchAdd(importedMeds);
        } else {
          importedMeds.forEach(m => onAdd(m));
        }

        if (fileInputRef.current) fileInputRef.current.value = '';
        showToast(
          `¡Importación exitosa! ${importedMeds.length} productos cargados (${boxCount} por caja, ${unitCount} por unidad).`
        );
      } catch (err) {
        console.error(err);
        showToast('Error al procesar el archivo Excel. Verifique el formato.');
      }
    };
    reader.readAsBinaryString(file);
  };

  // Descargar Plantilla / Inventario completo separado en 2 hojas: "Por_Caja" y "Solo_Unidades" (SIN columna de imagen)
  const downloadTemplate = () => {
    const boxMeds = medications.filter(m => !m.isUnitOnly && m.unitsPerBox > 1);
    const unitMeds = medications.filter(m => m.isUnitOnly || m.unitsPerBox === 1);

    // Hoja 1: Medicamentos Por Caja
    const boxSheetRows =
      boxMeds.length > 0
        ? boxMeds.map(m => {
            const units = m.unitsPerBox || 20;
            const costBox = m.costPriceBox ?? 0;
            const costUnit = m.costPriceUnit ?? parseFloat((costBox / units).toFixed(2));
            const profitBox =
              m.profitMarginPercent ??
              (costBox > 0 ? parseFloat((((m.priceBox - costBox) / costBox) * 100).toFixed(1)) : 0);
            const profitUnit =
              m.profitMarginUnitPercent ??
              (costUnit > 0 ? parseFloat((((m.priceUnit - costUnit) / costUnit) * 100).toFixed(1)) : profitBox);

            return {
              'Tipo': 'CAJA',
              'Nombre': m.name,
              'Nombre Genérico': m.genericName || '',
              'Laboratorio': m.laboratory || '',
              'Categoría': m.category || Category.OTHERS,
              'Unidades por Caja': units,
              'Costo Caja': costBox,
              '% Ganancia Caja': profitBox,
              'Precio Caja': m.priceBox,
              'Costo Unidad': costUnit,
              '% Ganancia Unidad': profitUnit,
              'Precio Unidad': m.priceUnit,
              'Stock Cajas': m.stockBoxes,
              'Stock Unidades': m.stockUnits,
              'Stock Mínimo': m.minStock,
              'Stock Máximo': m.maxStock || 50,
              'Lote': m.batches[0]?.lotNumber || '',
              'Fecha de Emisión': m.batches[0]?.issueDate || '',
              'Vencimiento': m.batches[0]?.expiryDate || '',
              'Controlado': m.isControlled ? 'SI' : 'NO',
              'Descripción': m.description || ''
            };
          })
        : [
            {
              'Tipo': 'CAJA',
              'Nombre': '',
              'Nombre Genérico': '',
              'Laboratorio': '',
              'Categoría': 'Otros',
              'Unidades por Caja': 20,
              'Costo Caja': 20,
              '% Ganancia Caja': 50,
              'Precio Caja': 30,
              'Costo Unidad': 1.0,
              '% Ganancia Unidad': 50,
              'Precio Unidad': 1.5,
              'Stock Cajas': 10,
              'Stock Unidades': 200,
              'Stock Mínimo': 5,
              'Stock Máximo': 50,
              'Lote': generateAutoLot(),
              'Fecha de Emisión': getTodayISO(),
              'Vencimiento': getDatePlusYears(2),
              'Controlado': 'NO',
              'Descripción': ''
            }
          ];

    // Hoja 2: Medicamentos Solo por Unidad (Jarabes, Frascos, Sueltos sin Caja)
    const unitSheetRows =
      unitMeds.length > 0
        ? unitMeds.map(m => {
            const costUnit = m.costPriceUnit ?? m.costPriceBox ?? 0;
            const priceUnit = m.priceUnit || m.priceBox;
            const profitUnit =
              m.profitMarginUnitPercent ??
              m.profitMarginPercent ??
              (costUnit > 0 ? parseFloat((((priceUnit - costUnit) / costUnit) * 100).toFixed(1)) : 0);

            return {
              'Tipo': 'UNIDAD',
              'Nombre': m.name,
              'Nombre Genérico': m.genericName || '',
              'Laboratorio': m.laboratory || '',
              'Categoría': m.category || Category.OTHERS,
              'Costo Unidad': costUnit,
              '% Ganancia Unidad': profitUnit,
              'Precio Unidad': priceUnit,
              'Stock Unidades': m.stockUnits,
              'Stock Mínimo': m.minStock,
              'Stock Máximo': m.maxStock || 50,
              'Lote': m.batches[0]?.lotNumber || '',
              'Fecha de Emisión': m.batches[0]?.issueDate || '',
              'Vencimiento': m.batches[0]?.expiryDate || '',
              'Controlado': m.isControlled ? 'SI' : 'NO',
              'Descripción': m.description || ''
            };
          })
        : [
            {
              'Tipo': 'UNIDAD',
              'Nombre': '',
              'Nombre Genérico': '',
              'Laboratorio': '',
              'Categoría': 'Otros',
              'Costo Unidad': 18,
              '% Ganancia Unidad': 38.9,
              'Precio Unidad': 25,
              'Stock Unidades': 8,
              'Stock Mínimo': 5,
              'Stock Máximo': 50,
              'Lote': generateAutoLot(),
              'Fecha de Emisión': getTodayISO(),
              'Vencimiento': getDatePlusYears(2),
              'Controlado': 'NO',
              'Descripción': ''
            }
          ];

    const wsBoxes = XLSX.utils.json_to_sheet(boxSheetRows);
    const wsUnits = XLSX.utils.json_to_sheet(unitSheetRows);

    wsBoxes['!cols'] = [
      { wch: 10 }, { wch: 28 }, { wch: 22 }, { wch: 18 }, { wch: 15 },
      { wch: 18 }, { wch: 12 }, { wch: 16 }, { wch: 13 }, { wch: 13 },
      { wch: 18 }, { wch: 14 }, { wch: 12 }, { wch: 15 }, { wch: 13 },
      { wch: 13 }, { wch: 15 }, { wch: 16 }, { wch: 14 }, { wch: 12 }, { wch: 25 }
    ];

    wsUnits['!cols'] = [
      { wch: 10 }, { wch: 28 }, { wch: 22 }, { wch: 18 }, { wch: 15 },
      { wch: 14 }, { wch: 18 }, { wch: 14 }, { wch: 16 }, { wch: 13 },
      { wch: 13 }, { wch: 15 }, { wch: 16 }, { wch: 14 }, { wch: 12 }, { wch: 25 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, wsBoxes, 'Por_Caja');
    XLSX.utils.book_append_sheet(wb, wsUnits, 'Solo_Unidades');
    XLSX.writeFile(wb, 'Plantilla_Inventario_Farmacia.xlsx');
    showToast(
      `Plantilla descargada con 2 hojas: "Por_Caja" (${boxMeds.length} prod.) y "Solo_Unidades" (${unitMeds.length} prod.).`
    );
  };

type MedFormData = Omit<Partial<Medication>, 'minStock' | 'maxStock' | 'stockBoxes' | 'stockUnits' | 'unitsPerBox' | 'costPriceBox' | 'costPriceUnit' | 'profitMarginPercent' | 'profitMarginUnitPercent' | 'priceBox' | 'priceUnit'> & {
  minStock?: number | '';
  maxStock?: number | '';
  stockBoxes?: number | '';
  stockUnits?: number | '';
  unitsPerBox?: number | '';
  costPriceBox?: number | '';
  costPriceUnit?: number | '';
  profitMarginPercent?: number | '';
  profitMarginUnitPercent?: number | '';
  priceBox?: number | '';
  priceUnit?: number | '';
  [key: string]: any;
};

  // Form State for Modal
  const [formData, setFormData] = useState<MedFormData>({
    name: '',
    genericName: '',
    laboratory: '',
    description: '',
    costPriceBox: 20,
    costPriceUnit: 1.0,
    profitMarginPercent: 50,
    profitMarginUnitPercent: 50,
    priceBox: 30,
    priceUnit: 1.5,
    unitsPerBox: 20,
    category: Category.OTHERS,
    imageUrl: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?q=80&w=400',
    stockBoxes: 10,
    stockUnits: 200,
    isControlled: false,
    minStock: 5,
    maxStock: 50,
    batches: [{ lotNumber: generateAutoLot(), issueDate: getTodayISO(), expiryDate: getDatePlusYears(2), quantity: 200 }]
  });

  // Check if current typed name matches an existing inventory medication
  const matchedExistingMedInModal = useMemo(() => {
    if (!formData.name || !formData.name.trim() || editingMed) return null;
    const clean = formData.name.trim().toLowerCase();
    return medications.find(m => m.name.toLowerCase() === clean);
  }, [formData.name, medications, editingMed]);

  const matchedExistingMedInQuickBar = useMemo(() => {
    if (!quickName || !quickName.trim()) return null;
    const clean = quickName.trim().toLowerCase();
    return medications.find(m => m.name.toLowerCase() === clean);
  }, [quickName, medications]);

  // Autocomplete / Filtered common presets
  const filteredPresetsForModal = useMemo(() => {
    if (!formData.name || !formData.name.trim()) return COMMON_MEDICATIONS_PRESETS.slice(0, 8);
    const q = formData.name.toLowerCase();
    return COMMON_MEDICATIONS_PRESETS.filter(p => 
      p.name.toLowerCase().includes(q) || 
      p.genericName.toLowerCase().includes(q)
    ).slice(0, 6);
  }, [formData.name]);

  const filteredPresetsForQuickBar = useMemo(() => {
    if (!quickName || !quickName.trim()) return COMMON_MEDICATIONS_PRESETS.slice(0, 6);
    const q = quickName.toLowerCase();
    return COMMON_MEDICATIONS_PRESETS.filter(p => 
      p.name.toLowerCase().includes(q) || 
      p.genericName.toLowerCase().includes(q)
    ).slice(0, 6);
  }, [quickName]);

  const applyPresetToModal = (preset: MedicationPreset) => {
    const isUnitOnly = Boolean(preset.isUnitOnly || preset.unitsPerBox === 1);
    const priceBox = preset.priceBox;
    const units = isUnitOnly ? 1 : preset.unitsPerBox;
    const currentBoxes = formData.stockBoxes || 10;
    const costBox = preset.costPriceBox || parseFloat((preset.priceBox * 0.7).toFixed(2));
    const profit = preset.profitMarginPercent || (costBox > 0 ? parseFloat((((preset.priceBox - costBox) / costBox) * 100).toFixed(1)) : 40);
    const costUnit = isUnitOnly ? costBox : parseFloat((costBox / units).toFixed(2));

    setFormData(prev => ({
      ...prev,
      name: preset.name,
      genericName: preset.genericName,
      category: preset.category,
      laboratory: preset.laboratory,
      isUnitOnly,
      unitsPerBox: units,
      costPriceBox: costBox,
      costPriceUnit: costUnit,
      profitMarginPercent: profit,
      priceBox: priceBox,
      priceUnit: isUnitOnly ? priceBox : parseFloat((priceBox / units).toFixed(2)),
      description: preset.description,
      imageUrl: preset.imageUrl,
      isControlled: preset.isControlled,
      stockBoxes: currentBoxes,
      stockUnits: currentBoxes * units,
      batches: [
        {
          lotNumber: prev.batches?.[0]?.lotNumber || generateAutoLot(),
          issueDate: prev.batches?.[0]?.issueDate || getTodayISO(),
          expiryDate: prev.batches?.[0]?.expiryDate || getDatePlusYears(2),
          quantity: currentBoxes * units
        }
      ]
    }));
  };

  const applyPresetToQuickBar = (preset: MedicationPreset) => {
    const isUnitOnly = Boolean(preset.isUnitOnly || preset.unitsPerBox === 1);
    const costBox = preset.costPriceBox || parseFloat((preset.priceBox * 0.7).toFixed(2));
    const profit = preset.profitMarginPercent || (costBox > 0 ? parseFloat((((preset.priceBox - costBox) / costBox) * 100).toFixed(1)) : 40);
    setQuickIsUnitOnly(isUnitOnly);
    setQuickName(preset.name);
    setQuickCostPriceBox(costBox);
    setQuickProfitPercent(profit);
    setQuickPriceBox(preset.priceBox);
    setQuickUnitsPerBox(isUnitOnly ? 1 : preset.unitsPerBox);
    setQuickSuggestionsOpen(false);
  };

  // Expiration calculations
  const getExpiryCategory = (expiryDate?: string): 'EXPIRED' | 'SHORT' | 'LONG' | 'NONE' => {
    if (!expiryDate) return 'NONE';
    const expiry = new Date(expiryDate).getTime();
    if (isNaN(expiry)) return 'NONE';
    const diff = expiry - new Date().getTime();
    if (diff < 0) return 'EXPIRED';
    if (diff < 90 * 24 * 60 * 60 * 1000) return 'SHORT';
    return 'LONG';
  };

  const getDaysUntilExpiry = (expiryDate?: string): number | null => {
    if (!expiryDate) return null;
    const time = new Date(expiryDate).getTime();
    if (isNaN(time)) return null;
    return Math.ceil((time - Date.now()) / (1000 * 60 * 60 * 24));
  };

  const getExpiryStatus = (expiryDate: string) => {
    const cat = getExpiryCategory(expiryDate);
    const days = getDaysUntilExpiry(expiryDate);
    if (cat === 'EXPIRED') {
      return { 
        label: 'Vencido', 
        color: 'bg-rose-500', 
        badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
        detail: days !== null ? `Vencido hace ${Math.abs(days)}d` : 'Vencido'
      };
    }
    if (cat === 'SHORT') {
      return { 
        label: 'Venc. Corto (<90d)', 
        color: 'bg-amber-500', 
        badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
        detail: days !== null ? `Vence en ${days}d` : 'Próximo'
      };
    }
    if (cat === 'LONG') {
      return { 
        label: 'Vigente', 
        color: 'bg-emerald-500', 
        badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        detail: days !== null ? `Vence en ${days}d` : 'Vigente'
      };
    }
    return { label: 'S/F', color: 'bg-slate-300', badgeClass: 'bg-slate-100 text-slate-500 border-slate-200', detail: 'Sin fecha' };
  };

  const getDisplayedStock = (med: Medication): { boxes: number; units: number } => {
    if (warehouseFilter === 'SUCURSAL_1') return getMedBranchStock(med, 1);
    if (warehouseFilter === 'SUCURSAL_2') return getMedBranchStock(med, 2);
    return { boxes: med.stockBoxes, units: med.stockUnits };
  };

  // Helper for accurate Low Stock & Over Stock detection (works for both Box and Unit-only items)
  const isMedUnderMinStock = (m: Medication): boolean => {
    const min = typeof m.minStock === 'number' ? m.minStock : 0;
    const displayed = getDisplayedStock(m);
    const current = (m.isUnitOnly || m.unitsPerBox === 1)
      ? (displayed.units ?? displayed.boxes ?? 0)
      : (displayed.boxes ?? 0);

    if (min === 0) {
      // Si el stock mínimo configurado es 0, solo alertar si está completamente agotado (0)
      return current <= 0;
    }
    if (m.isUnitOnly || m.unitsPerBox === 1) {
      return current <= min;
    }
    return (displayed.boxes ?? 0) <= min || (displayed.units ?? 0) <= min * (m.unitsPerBox || 1);
  };

  const isMedOverMaxStock = (m: Medication): boolean => {
    if (!m.maxStock) return false;
    const displayed = getDisplayedStock(m);
    if (m.isUnitOnly || m.unitsPerBox === 1) {
      return (displayed.units ?? displayed.boxes ?? 0) >= m.maxStock;
    }
    return (displayed.boxes ?? 0) >= m.maxStock;
  };

  // Alert Counts
  const expiredCount = medications.filter(m => getExpiryCategory(m.batches[0]?.expiryDate) === 'EXPIRED').length;
  const shortCount = medications.filter(m => getExpiryCategory(m.batches[0]?.expiryDate) === 'SHORT').length;
  const minStockCount = medications.filter(m => isMedUnderMinStock(m)).length;
  const maxStockCount = medications.filter(m => isMedOverMaxStock(m)).length;

  const filtered = medications.filter(m => {
    const matchesSearch = 
      m.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
      m.genericName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (m.laboratory && m.laboratory.toLowerCase().includes(searchTerm.toLowerCase()));

    if (!matchesSearch) return false;

    const expCat = getExpiryCategory(m.batches[0]?.expiryDate);
    if (filterType === 'EXPIRED') return expCat === 'EXPIRED';
    if (filterType === 'SHORT') return expCat === 'SHORT';
    if (filterType === 'LONG') return expCat === 'LONG';
    if (filterType === 'MIN_STOCK') return isMedUnderMinStock(m);
    if (filterType === 'MAX_STOCK') return isMedOverMaxStock(m);

    return true;
  });

  const sortedAndFiltered = useMemo(() => {
    return [...filtered].sort((a, b) => {
      if (sortOrder === 'A-Z') {
        return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
      }
      if (sortOrder === 'Z-A') {
        return b.name.localeCompare(a.name, 'es', { sensitivity: 'base' });
      }
      if (sortOrder === 'STOCK_ASC') {
        return getDisplayedStock(a).units - getDisplayedStock(b).units;
      }
      if (sortOrder === 'STOCK_DESC') {
        return getDisplayedStock(b).units - getDisplayedStock(a).units;
      }
      if (sortOrder === 'EXPIRY_ASC') {
        const dateA = a.batches[0]?.expiryDate ? new Date(a.batches[0].expiryDate).getTime() : Infinity;
        const dateB = b.batches[0]?.expiryDate ? new Date(b.batches[0].expiryDate).getTime() : Infinity;
        return dateA - dateB;
      }
      return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
    });
  }, [filtered, sortOrder, warehouseFilter]);

  // Automatically reset to page 1 on filter or search
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, filterType, sortOrder, warehouseFilter]);

  const totalPages = Math.max(1, Math.ceil(sortedAndFiltered.length / pageSize));
  const paginatedMeds = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedAndFiltered.slice(start, start + pageSize);
  }, [sortedAndFiltered, currentPage, pageSize]);

  const isLikelyUnitOnlyName = (nameText: string): boolean => {
    const lower = nameText.toLowerCase();
    return ['jarabe', 'frasco', 'suspensión', 'suspension', 'gotas', 'inhalador', 'spray', 'crema', 'gel', 'pomada', 'loción', 'locion', 'shampoo', 'tarro', 'lata', 'tubo'].some(kw => lower.includes(kw));
  };

  const mergeOrPrependBatch = (
    existingBatches: Batch[] | undefined,
    lotNumber: string,
    expiryDate: string,
    qtyToAdd: number,
    targetMinTotalUnits: number,
    issueDate?: string
  ): Batch[] => {
    const cleanLot = lotNumber.trim();
    const cleanIssue = (issueDate || '').trim();
    const cleanExpiry = expiryDate.trim() || getDatePlusYears(2);
    const list: Batch[] = (existingBatches || []).map(b => ({
      lotNumber: (b.lotNumber || '').trim(),
      issueDate: b.issueDate || undefined,
      expiryDate: b.expiryDate || cleanExpiry,
      quantity: Math.max(0, Number(b.quantity) || 0)
    }));

    const deduped: Batch[] = [];
    const idxByLot = new Map<string, number>();
    for (const b of list) {
      const key = b.lotNumber.toLowerCase();
      if (key && idxByLot.has(key)) {
        const idx = idxByLot.get(key)!;
        deduped[idx] = {
          ...deduped[idx],
          quantity: deduped[idx].quantity + b.quantity,
          issueDate: deduped[idx].issueDate || b.issueDate,
          expiryDate: deduped[idx].expiryDate || b.expiryDate
        };
      } else {
        if (key) idxByLot.set(key, deduped.length);
        deduped.push(b);
      }
    }

    const targetKey = cleanLot.toLowerCase();
    const existingIdx = targetKey && idxByLot.has(targetKey) ? idxByLot.get(targetKey)! : -1;
    if (existingIdx >= 0) {
      const matched = deduped[existingIdx];
      deduped[existingIdx] = {
        ...matched,
        issueDate: cleanIssue || matched.issueDate,
        expiryDate: cleanExpiry || matched.expiryDate,
        quantity: matched.quantity + Math.max(0, qtyToAdd)
      };
      const [updated] = deduped.splice(existingIdx, 1);
      deduped.unshift(updated);
    } else {
      deduped.unshift({
        lotNumber: cleanLot,
        issueDate: cleanIssue || getTodayISO(),
        expiryDate: cleanExpiry,
        quantity: Math.max(0, qtyToAdd)
      });
    }

    const currentSum = deduped.reduce((sum, b) => sum + (b.quantity || 0), 0);
    if (currentSum < targetMinTotalUnits) {
      deduped[0] = {
        ...deduped[0],
        quantity: deduped[0].quantity + (targetMinTotalUnits - currentSum)
      };
    }

    return deduped;
  };

  const reconcileBatchesToTotal = (
    rawBatches: Batch[] | undefined,
    firstLot: string,
    firstExpiry: string,
    totalUnits: number,
    firstIssueDate?: string
  ): Batch[] => {
    const cleanLot = firstLot.trim();
    const cleanIssue = (firstIssueDate || '').trim();
    const cleanExpiry = firstExpiry.trim() || getDatePlusYears(2);
    const deduped: Batch[] = [];
    const idxByLot = new Map<string, number>();

    for (const b of rawBatches || []) {
      const lot = (b.lotNumber || '').trim();
      const qty = Math.max(0, Number(b.quantity) || 0);
      const key = lot.toLowerCase();
      if (key && idxByLot.has(key)) {
        const idx = idxByLot.get(key)!;
        deduped[idx] = {
          ...deduped[idx],
          quantity: deduped[idx].quantity + qty,
          issueDate: deduped[idx].issueDate || b.issueDate || (cleanIssue || undefined),
          expiryDate: deduped[idx].expiryDate || b.expiryDate || cleanExpiry
        };
      } else {
        if (key) idxByLot.set(key, deduped.length);
        deduped.push({
          lotNumber: lot || cleanLot,
          issueDate: b.issueDate || (cleanIssue || undefined),
          expiryDate: b.expiryDate || cleanExpiry,
          quantity: qty
        });
      }
    }

    if (deduped.length === 0) {
      return [{ lotNumber: cleanLot, issueDate: cleanIssue || getTodayISO(), expiryDate: cleanExpiry, quantity: totalUnits }];
    }

    // Ensure the edited primary batch is at index 0
    const primaryKey = cleanLot.toLowerCase();
    const existingPrimaryIdx = primaryKey && idxByLot.has(primaryKey) ? idxByLot.get(primaryKey)! : 0;
    if (existingPrimaryIdx > 0) {
      const [primary] = deduped.splice(existingPrimaryIdx, 1);
      deduped.unshift({ ...primary, lotNumber: cleanLot, issueDate: cleanIssue || primary.issueDate, expiryDate: cleanExpiry });
    } else {
      deduped[0] = { ...deduped[0], lotNumber: cleanLot, issueDate: cleanIssue || deduped[0].issueDate, expiryDate: cleanExpiry };
    }

    const otherBatchesUnits = deduped.slice(1).reduce((sum, b) => sum + (b.quantity || 0), 0);
    if (totalUnits >= otherBatchesUnits) {
      deduped[0] = {
        ...deduped[0],
        lotNumber: cleanLot,
        issueDate: cleanIssue || deduped[0].issueDate,
        expiryDate: cleanExpiry,
        quantity: totalUnits - otherBatchesUnits
      };
      return deduped;
    }

    return [{ lotNumber: cleanLot, issueDate: cleanIssue || deduped[0].issueDate || getTodayISO(), expiryDate: cleanExpiry, quantity: totalUnits }];
  };

  const applyTotalChangeToBranchStock = (
    newMainQty: number | '',
    isUnitOnlyMode: boolean,
    unitsPerBoxVal: number
  ) => {
    const numericMain = typeof newMainQty === 'number' ? Math.max(0, newMainQty) : 0;
    const u = isUnitOnlyMode ? 1 : Math.max(1, unitsPerBoxVal || 1);

    if (!editingMed) {
      setEditBranchStock({
        b1: editBranchTarget === 1 ? (newMainQty === '' ? '' : numericMain) : 0,
        b2: editBranchTarget === 2 ? (newMainQty === '' ? '' : numericMain) : 0,
        b1Rem: 0,
        b2Rem: 0
      });
      return;
    }

    setEditBranchStock(prev => {
      const curB1 = typeof prev.b1 === 'number' ? Math.max(0, prev.b1) : 0;
      const curB2 = typeof prev.b2 === 'number' ? Math.max(0, prev.b2) : 0;
      const curB1Units = isUnitOnlyMode ? curB1 : curB1 * u + prev.b1Rem;
      const curB2Units = isUnitOnlyMode ? curB2 : curB2 * u + prev.b2Rem;
      const curTotalBoxes = isUnitOnlyMode
        ? curB1Units + curB2Units
        : Math.floor((curB1Units + curB2Units) / u);
      const deltaBoxes = numericMain - curTotalBoxes;
      const deltaUnits = isUnitOnlyMode ? deltaBoxes : deltaBoxes * u;

      let nextB1Units = curB1Units;
      let nextB2Units = curB2Units;

      if (editBranchTarget === 2) {
        nextB2Units = Math.max(0, curB2Units + deltaUnits);
        const overflow = curB2Units + deltaUnits - nextB2Units;
        if (overflow < 0) {
          nextB1Units = Math.max(0, curB1Units + overflow);
        }
      } else {
        nextB1Units = Math.max(0, curB1Units + deltaUnits);
        const overflow = curB1Units + deltaUnits - nextB1Units;
        if (overflow < 0) {
          nextB2Units = Math.max(0, curB2Units + overflow);
        }
      }

      return {
        b1: isUnitOnlyMode ? nextB1Units : Math.floor(nextB1Units / u),
        b2: isUnitOnlyMode ? nextB2Units : Math.floor(nextB2Units / u),
        b1Rem: isUnitOnlyMode ? 0 : nextB1Units % u,
        b2Rem: isUnitOnlyMode ? 0 : nextB2Units % u
      };
    });
  };

  const openAddModal = (unitOnlyMode = false) => {
    if (!canManageInventory) {
      alert('Acceso restringido: Los cajeros no tienen permisos para crear medicamentos en el inventario.');
      return;
    }
    const targetBranch: 1 | 2 = warehouseFilter === 'SUCURSAL_2' ? 2 : 1;
    const initQty = unitOnlyMode ? 8 : 10;
    const initUnits = unitOnlyMode ? 8 : 200;
    setEditingMed(null);
    setEditBranchTarget(targetBranch);
    setEditBranchStock({
      b1: targetBranch === 1 ? initQty : 0,
      b2: targetBranch === 2 ? initQty : 0,
      b1Rem: 0,
      b2Rem: 0
    });
    setModalMode('QUICK'); // Always open in Quick Mode for fastest, simplest entry!
    setFormData({
      name: '',
      genericName: '',
      laboratory: 'Laboratorio Genérico',
      description: 'Medicamento registrado para venta en mostrador.',
      isUnitOnly: unitOnlyMode,
      costPriceBox: unitOnlyMode ? 18 : 20,
      costPriceUnit: unitOnlyMode ? 18 : 1.0,
      profitMarginPercent: unitOnlyMode ? 38.9 : 50,
      priceBox: unitOnlyMode ? 25 : 30,
      priceUnit: unitOnlyMode ? 25 : 1.5,
      unitsPerBox: unitOnlyMode ? 1 : 20,
      category: Category.OTHERS,
      imageUrl: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?q=80&w=400',
      stockBoxes: initQty,
      stockUnits: initUnits,
      isControlled: false,
      minStock: unitOnlyMode ? 3 : 5,
      maxStock: 50,
      batches: [{ lotNumber: generateAutoLot(), issueDate: getTodayISO(), expiryDate: getDatePlusYears(2), quantity: initUnits }]
    });
    setIsModalOpen(true);
  };

  const openEditModal = (med: Medication, mode: 'QUICK' | 'DETAILED' = 'QUICK') => {
    if (!canManageInventory) {
      alert('Acceso restringido: Los cajeros no tienen permisos para editar medicamentos en el inventario.');
      return;
    }
    setEditingMed(med);
    setModalMode(mode);
    const isUnitOnly = Boolean(med.isUnitOnly || med.unitsPerBox === 1);
    const costBox = med.costPriceBox ?? parseFloat(((med.priceBox || 30) * 0.7).toFixed(2));
    const units = isUnitOnly ? 1 : (med.unitsPerBox || 20);
    const costUnit = med.costPriceUnit ?? (isUnitOnly ? costBox : parseFloat((costBox / units).toFixed(2)));
    const profit = med.profitMarginPercent ?? (costBox > 0 ? parseFloat(((((med.priceBox || 30) - costBox) / costBox) * 100).toFixed(1)) : 40);
    const unitSell = med.priceUnit ?? (isUnitOnly ? (med.priceBox || 25) : parseFloat(((med.priceBox || 30) / units).toFixed(2)));
    const profitUnit = med.profitMarginUnitPercent ?? (costUnit > 0 ? parseFloat((((unitSell - costUnit) / costUnit) * 100).toFixed(1)) : profit);

    const s1 = getMedBranchStock(med, 1);
    const s2 = getMedBranchStock(med, 2);
    const b1Units = Math.max(0, s1.units || 0);
    const b2Units = Math.max(0, s2.units || 0);
    const totalInitUnits = b1Units + b2Units;
    const totalInitBoxes = isUnitOnly ? totalInitUnits : Math.floor(totalInitUnits / units);
    const defaultTarget: 1 | 2 = warehouseFilter === 'SUCURSAL_2' ? 2 : (b1Units === 0 && b2Units > 0 ? 2 : 1);

    setEditBranchTarget(defaultTarget);
    setEditBranchStock({
      b1: isUnitOnly ? b1Units : Math.floor(b1Units / units),
      b2: isUnitOnly ? b2Units : Math.floor(b2Units / units),
      b1Rem: isUnitOnly ? 0 : b1Units % units,
      b2Rem: isUnitOnly ? 0 : b2Units % units
    });

    setFormData({
      ...med,
      isUnitOnly,
      unitsPerBox: units,
      stockBoxes: totalInitBoxes,
      stockUnits: totalInitUnits,
      costPriceBox: costBox,
      costPriceUnit: costUnit,
      profitMarginPercent: profit,
      profitMarginUnitPercent: profitUnit,
      priceUnit: unitSell,
      maxStock: med.maxStock || 50,
      batches: med.batches && med.batches.length > 0 ? med.batches : [{ lotNumber: generateAutoLot(), issueDate: getTodayISO(), expiryDate: getDatePlusYears(2), quantity: totalInitUnits }]
    });
    setIsModalOpen(true);
  };

  // Open Quick Restock Modal for an existing medication
  const openRestockModal = (med: Medication) => {
    if (!canManageInventory) {
      alert('Acceso restringido: Los cajeros no pueden manipular el inventario.');
      return;
    }
    const unitOnly = Boolean(med.isUnitOnly || med.unitsPerBox === 1);
    setRestockMed(med);
    setRestockByUnit(unitOnly);
    setRestockWarehouse(warehouseFilter === 'SUCURSAL_2' ? WAREHOUSE_SUCURSAL_2 : WAREHOUSE_SUCURSAL_1);
    setRestockBoxes(unitOnly ? 20 : 5);
    setRestockLot(generateAutoLot());
    setRestockIssueDate(getTodayISO());
    setRestockExpiry(getDatePlusYears(2));
  };

  const handleConfirmRestock = () => {
    if (!restockMed) return;
    const qtyBoxes = typeof restockBoxes === 'number' ? restockBoxes : (Number(restockBoxes) || 0);
    if (qtyBoxes <= 0) {
      alert(`Por favor ingrese una cantidad mayor a 0 ${restockByUnit ? 'unidades' : 'cajas'}.`);
      return;
    }
    if (!restockLot.trim()) {
      alert('El número de lote es obligatorio.');
      return;
    }
    if (!restockExpiry) {
      alert('La fecha de vencimiento es obligatoria.');
      return;
    }
    if (restockIssueDate && restockIssueDate > restockExpiry) {
      alert('La fecha de emisión no puede ser posterior a la fecha de vencimiento.');
      return;
    }

    const liveRestockMed = medications.find(m => m.id === restockMed.id) || restockMed;
    const unitsPerBox = liveRestockMed.unitsPerBox || 1;
    const isMedUnitOnly = Boolean(liveRestockMed.isUnitOnly || unitsPerBox === 1);
    const unitsAdded = restockByUnit ? qtyBoxes : qtyBoxes * unitsPerBox;

    const currentB1 = getMedBranchStock(liveRestockMed, 1);
    const currentB2 = getMedBranchStock(liveRestockMed, 2);
    const { branch1Key, branch2Key } = getExistingBranchKeys(liveRestockMed.branchStock);
    const isTargetSuc2 = restockWarehouse === WAREHOUSE_SUCURSAL_2;

    const nextB1Units = isTargetSuc2 ? currentB1.units : currentB1.units + unitsAdded;
    const nextB2Units = isTargetSuc2 ? currentB2.units + unitsAdded : currentB2.units;

    const updatedBranchStock: Record<string, { boxes: number; units: number }> = {
      [branch1Key]: {
        boxes: isMedUnitOnly ? nextB1Units : Math.floor(nextB1Units / unitsPerBox),
        units: nextB1Units
      },
      [branch2Key]: {
        boxes: isMedUnitOnly ? nextB2Units : Math.floor(nextB2Units / unitsPerBox),
        units: nextB2Units
      }
    };

    const newTotalUnits = nextB1Units + nextB2Units;
    const newStockBoxes = isMedUnitOnly ? newTotalUnits : Math.floor(newTotalUnits / unitsPerBox);

    const updatedMed: Medication = {
      ...liveRestockMed,
      stockBoxes: newStockBoxes,
      stockUnits: newTotalUnits,
      branchStock: updatedBranchStock,
      batches: mergeOrPrependBatch(liveRestockMed.batches, restockLot.trim(), restockExpiry, unitsAdded, newTotalUnits, restockIssueDate || getTodayISO()),
      updatedAt: Math.max(Date.now(), (liveRestockMed.updatedAt || 0) + 1)
    };

    onUpdate(updatedMed);
    showToast(`✅ Se sumaron ${restockBoxes} ${restockByUnit ? 'unidades' : 'cajas'} a "${liveRestockMed.name}" en ${restockWarehouse} (lote ${restockLot}).`);
    setRestockMed(null);
  };

  // Submit in Modal (Save or Save & Add Another)
  const handleSaveModal = (addAnother = false) => {
    if (!canManageInventory) {
      alert('Acceso bloqueado: Los cajeros no pueden manipular el inventario.');
      return;
    }

    if (!formData.name?.trim()) {
      alert('Por favor ingrese el nombre del medicamento.');
      return;
    }

    // Validation: Lote, Emisión and Vencimiento
    const firstLot = formData.batches?.[0]?.lotNumber?.trim();
    const firstIssueDate = formData.batches?.[0]?.issueDate?.trim() || '';
    const firstExpiry = formData.batches?.[0]?.expiryDate?.trim();

    if (!firstLot) {
      alert('Error: El Número de Lote es obligatorio para registrar o actualizar el medicamento.');
      return;
    }

    if (!firstExpiry) {
      alert('Error: La Fecha de Vencimiento del lote es obligatoria.');
      return;
    }

    if (firstIssueDate && firstIssueDate > firstExpiry) {
      alert('Error: La Fecha de Emisión no puede ser posterior a la Fecha de Vencimiento.');
      return;
    }

    const isUnitOnly = Boolean(formData.isUnitOnly);
    const units = isUnitOnly ? 1 : (Number(formData.unitsPerBox) || 1);
    const priceBox = isUnitOnly
      ? (Number(formData.priceUnit) || Number(formData.priceBox) || 0)
      : (Number(formData.priceBox) || 0);
    const priceUnit = isUnitOnly
      ? priceBox
      : (Number(formData.priceUnit) || parseFloat((priceBox / units).toFixed(2)));

    // Compute exact branch & total stock from editBranchStock when editing an existing product
    let nextB1Units = 0;
    let nextB2Units = 0;
    let stockBoxes = 0;
    let totalUnits = 0;

    if (editingMed) {
      const b1Val = typeof editBranchStock.b1 === 'number' ? Math.max(0, editBranchStock.b1) : 0;
      const b2Val = typeof editBranchStock.b2 === 'number' ? Math.max(0, editBranchStock.b2) : 0;
      nextB1Units = isUnitOnly ? b1Val : b1Val * units + Math.max(0, editBranchStock.b1Rem);
      nextB2Units = isUnitOnly ? b2Val : b2Val * units + Math.max(0, editBranchStock.b2Rem);
      totalUnits = nextB1Units + nextB2Units;
      stockBoxes = isUnitOnly ? totalUnits : Math.floor(totalUnits / units);
    } else {
      stockBoxes = isUnitOnly
        ? (Number(formData.stockUnits) || Number(formData.stockBoxes) || 0)
        : (Number(formData.stockBoxes) || 0);
      totalUnits = isUnitOnly
        ? stockBoxes
        : (Number(formData.stockUnits) || stockBoxes * units);
      nextB1Units = editBranchTarget === 2 ? 0 : totalUnits;
      nextB2Units = editBranchTarget === 2 ? totalUnits : 0;
    }

    const finalBatches = reconcileBatchesToTotal(formData.batches, firstLot, firstExpiry, totalUnits, firstIssueDate);

    // Check if adding and it already exists
    if (!editingMed && matchedExistingMedInModal) {
      const liveExisting = medications.find(m => m.id === matchedExistingMedInModal.id) || matchedExistingMedInModal;
      const existingLabel = liveExisting.isUnitOnly ? `${liveExisting.stockUnits} unidades` : `${liveExisting.stockBoxes} cajas`;
      const addingLabel = isUnitOnly ? `${totalUnits} unidades` : `${stockBoxes} cajas`;
      const targetName = editBranchTarget === 2 ? WAREHOUSE_SUCURSAL_2 : WAREHOUSE_SUCURSAL_1;
      const confirmAdd = confirm(
        `"${liveExisting.name}" ya existe en el inventario con ${existingLabel}.\n\n¿Deseas sumar estas ${addingLabel} en ${targetName} al producto existente en lugar de duplicarlo?`
      );
      if (confirmAdd) {
        const medUnitsPerBox = liveExisting.unitsPerBox || 1;
        const isExistingUnitOnly = Boolean(liveExisting.isUnitOnly || medUnitsPerBox === 1);
        const curB1 = getMedBranchStock(liveExisting, 1);
        const curB2 = getMedBranchStock(liveExisting, 2);
        const { branch1Key, branch2Key } = getExistingBranchKeys(liveExisting.branchStock);
        const addToSuc2 = editBranchTarget === 2;
        const mergedB1Units = addToSuc2 ? curB1.units : curB1.units + totalUnits;
        const mergedB2Units = addToSuc2 ? curB2.units + totalUnits : curB2.units;

        const updatedBranchStock: Record<string, { boxes: number; units: number }> = {
          [branch1Key]: {
            boxes: isExistingUnitOnly ? mergedB1Units : Math.floor(mergedB1Units / medUnitsPerBox),
            units: mergedB1Units
          },
          [branch2Key]: {
            boxes: isExistingUnitOnly ? mergedB2Units : Math.floor(mergedB2Units / medUnitsPerBox),
            units: mergedB2Units
          }
        };

        const newTotalUnits = mergedB1Units + mergedB2Units;
        const newBoxes = isExistingUnitOnly
          ? newTotalUnits
          : Math.floor(newTotalUnits / medUnitsPerBox);

        const updatedMed: Medication = {
          ...liveExisting,
          stockBoxes: newBoxes,
          stockUnits: newTotalUnits,
          branchStock: updatedBranchStock,
          batches: mergeOrPrependBatch(liveExisting.batches, firstLot, firstExpiry, totalUnits, newTotalUnits, firstIssueDate),
          updatedAt: Math.max(Date.now(), (liveExisting.updatedAt || 0) + 1)
        };
        onUpdate(updatedMed);
        showToast(`✅ Se sumaron ${addingLabel} a "${liveExisting.name}" en ${targetName}.`);
        if (addAnother) {
          resetModalForNext();
        } else {
          setIsModalOpen(false);
        }
        return;
      }
    }

    const costPriceBox = typeof formData.costPriceBox === 'number' ? formData.costPriceBox : parseFloat((priceBox * 0.7).toFixed(2));
    const costPriceUnit = isUnitOnly
      ? costPriceBox
      : (typeof formData.costPriceUnit === 'number' ? formData.costPriceUnit : parseFloat((costPriceBox / units).toFixed(2)));
    const profitMarginPercent = typeof formData.profitMarginPercent === 'number' 
      ? formData.profitMarginPercent 
      : (costPriceBox > 0 ? parseFloat((((priceBox - costPriceBox) / costPriceBox) * 100).toFixed(1)) : 40);
    const profitMarginUnitPercent = isUnitOnly
      ? profitMarginPercent
      : (typeof formData.profitMarginUnitPercent === 'number'
          ? formData.profitMarginUnitPercent
          : (costPriceUnit > 0 ? parseFloat((((priceUnit - costPriceUnit) / costPriceUnit) * 100).toFixed(1)) : profitMarginPercent));

    const cleanBranchStock: Record<string, { boxes: number; units: number }> = (() => {
      if (editingMed) {
        const { branch1Key, branch2Key } = getExistingBranchKeys(editingMed.branchStock);
        return {
          [branch1Key]: {
            boxes: isUnitOnly ? nextB1Units : Math.floor(nextB1Units / units),
            units: nextB1Units
          },
          [branch2Key]: {
            boxes: isUnitOnly ? nextB2Units : Math.floor(nextB2Units / units),
            units: nextB2Units
          }
        };
      }
      return {
        [BRANCH_1_KEY]: {
          boxes: isUnitOnly ? nextB1Units : Math.floor(nextB1Units / units),
          units: nextB1Units
        },
        [BRANCH_2_KEY]: {
          boxes: isUnitOnly ? nextB2Units : Math.floor(nextB2Units / units),
          units: nextB2Units
        }
      };
    })();

    const finalMed: Medication = { 
      ...(editingMed || {}),
      id: editingMed ? editingMed.id : Date.now().toString() + Math.random().toString(36).substring(2, 6),
      name: formData.name.trim(),
      genericName: formData.genericName?.trim() || formData.name.trim(),
      laboratory: formData.laboratory?.trim() || 'Laboratorio Farmacéutico',
      description: formData.description?.trim() || 'Medicamento registrado.',
      isUnitOnly,
      costPriceBox,
      costPriceUnit,
      profitMarginPercent,
      profitMarginUnitPercent,
      priceBox,
      priceUnit,
      unitsPerBox: units,
      category: formData.category || Category.OTHERS,
      imageUrl: formData.imageUrl || getCategoryDefaultImage(formData.category || Category.OTHERS),
      stockBoxes,
      stockUnits: totalUnits,
      branchStock: cleanBranchStock,
      isControlled: Boolean(formData.isControlled),
      minStock: typeof formData.minStock === 'number' && !isNaN(formData.minStock) && formData.minStock >= 0 
        ? formData.minStock 
        : (formData.minStock !== undefined && formData.minStock !== '' && !isNaN(Number(formData.minStock)) ? Math.max(0, Number(formData.minStock)) : 0),
      maxStock: typeof formData.maxStock === 'number' && !isNaN(formData.maxStock) && formData.maxStock >= 0
        ? formData.maxStock
        : (formData.maxStock !== undefined && formData.maxStock !== '' && !isNaN(Number(formData.maxStock)) ? Math.max(0, Number(formData.maxStock)) : 50),
      batches: finalBatches,
      updatedAt: Math.max(Date.now(), ((editingMed?.updatedAt) || 0) + 1)
    };

    if (editingMed) {
      onUpdate(finalMed);
      showToast(`✅ Medicamento "${finalMed.name}" actualizado correctamente.`);
    } else {
      onAdd(finalMed);
      showToast(`✅ Medicamento "${finalMed.name}" registrado en inventario.`);
    }

    if (addAnother) {
      resetModalForNext();
    } else {
      setIsModalOpen(false);
    }
  };

  const resetModalForNext = () => {
    const keepUnitOnly = Boolean(formData.isUnitOnly);
    const nextQty = keepUnitOnly ? 20 : 10;
    const nextUnits = keepUnitOnly ? 20 : 200;
    setEditBranchStock({
      b1: editBranchTarget === 1 ? nextQty : 0,
      b2: editBranchTarget === 2 ? nextQty : 0,
      b1Rem: 0,
      b2Rem: 0
    });
    setFormData({
      name: '',
      genericName: '',
      laboratory: 'Laboratorio Genérico',
      description: 'Medicamento registrado.',
      isUnitOnly: keepUnitOnly,
      costPriceBox: 20,
      costPriceUnit: keepUnitOnly ? 20 : 1.0,
      profitMarginPercent: 50,
      priceBox: 30,
      priceUnit: keepUnitOnly ? 30 : 1.5,
      unitsPerBox: keepUnitOnly ? 1 : 20,
      category: Category.OTHERS,
      imageUrl: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?q=80&w=400',
      stockBoxes: nextQty,
      stockUnits: nextUnits,
      isControlled: false,
      minStock: keepUnitOnly ? 3 : 5,
      maxStock: 50,
      batches: [{ lotNumber: generateAutoLot(), issueDate: getTodayISO(), expiryDate: getDatePlusYears(2), quantity: nextUnits }]
    });
  };

  // Submit from Inline Quick Bar
  const handleQuickBarSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageInventory) {
      alert('Acceso restringido: Los cajeros no pueden manipular el inventario.');
      return;
    }

    if (!quickName.trim()) {
      alert('Por favor escribe el nombre del medicamento en la barra rápida.');
      return;
    }

    const isUnitOnly = Boolean(quickIsUnitOnly);
    const priceBox = Number(quickPriceBox) || 0;
    const costPriceBox = Number(quickCostPriceBox) || parseFloat((priceBox * 0.7).toFixed(2));
    const profitMarginPercent = Number(quickProfitPercent) || (costPriceBox > 0 ? parseFloat((((priceBox - costPriceBox) / costPriceBox) * 100).toFixed(1)) : 40);
    const qtyEntered = Number(quickBoxes) || 0;
    const unitsPerBox = isUnitOnly ? 1 : (quickUnitsPerBox || 20);
    const units = isUnitOnly ? qtyEntered : qtyEntered * unitsPerBox;
    const boxes = isUnitOnly ? qtyEntered : qtyEntered;
    const costPriceUnit = isUnitOnly ? costPriceBox : parseFloat((costPriceBox / unitsPerBox).toFixed(2));
    const priceUnit = isUnitOnly
      ? priceBox
      : (typeof quickPriceUnit === 'number' && quickPriceUnit > 0
          ? quickPriceUnit
          : parseFloat((priceBox / unitsPerBox).toFixed(2)));
    const profitMarginUnitPercent = isUnitOnly
      ? profitMarginPercent
      : (typeof quickProfitUnitPercent === 'number'
          ? quickProfitUnitPercent
          : (costPriceUnit > 0 ? parseFloat((((priceUnit - costPriceUnit) / costPriceUnit) * 100).toFixed(1)) : profitMarginPercent));
    const lot = quickLot.trim() || generateAutoLot();
    const issueDate = quickIssueDate || getTodayISO();
    const expiry = quickExpiry || getDatePlusYears(2);
    if (issueDate && expiry && issueDate > expiry) {
      alert('La fecha de emisión no puede ser posterior a la fecha de vencimiento.');
      return;
    }

    // If matches existing medication, restock it directly in the selected warehouse
    if (matchedExistingMedInQuickBar) {
      const liveMatched = medications.find(m => m.id === matchedExistingMedInQuickBar.id) || matchedExistingMedInQuickBar;
      const medUnitsPerBox = liveMatched.unitsPerBox || 1;
      const isExistingUnitOnly = Boolean(liveMatched.isUnitOnly || medUnitsPerBox === 1);
      const curB1 = getMedBranchStock(liveMatched, 1);
      const curB2 = getMedBranchStock(liveMatched, 2);
      const { branch1Key, branch2Key } = getExistingBranchKeys(liveMatched.branchStock);
      const addToSuc2 = quickWarehouse === WAREHOUSE_SUCURSAL_2;

      const nextB1Units = addToSuc2 ? curB1.units : curB1.units + units;
      const nextB2Units = addToSuc2 ? curB2.units + units : curB2.units;

      const updatedBranchStock: Record<string, { boxes: number; units: number }> = {
        [branch1Key]: {
          boxes: isExistingUnitOnly ? nextB1Units : Math.floor(nextB1Units / medUnitsPerBox),
          units: nextB1Units
        },
        [branch2Key]: {
          boxes: isExistingUnitOnly ? nextB2Units : Math.floor(nextB2Units / medUnitsPerBox),
          units: nextB2Units
        }
      };

      const newTotalUnits = nextB1Units + nextB2Units;
      const newStockBoxes = isExistingUnitOnly
        ? newTotalUnits
        : Math.floor(newTotalUnits / medUnitsPerBox);

      const updatedMed: Medication = {
        ...liveMatched,
        stockBoxes: newStockBoxes,
        stockUnits: newTotalUnits,
        branchStock: updatedBranchStock,
        batches: mergeOrPrependBatch(liveMatched.batches, lot, expiry, units, newTotalUnits, issueDate),
        updatedAt: Math.max(Date.now(), (liveMatched.updatedAt || 0) + 1)
      };
      onUpdate(updatedMed);
      showToast(
        isUnitOnly
          ? `⚡ Stock sumado a "${liveMatched.name}" (${quickWarehouse}): +${units} unidades.`
          : `⚡ Stock sumado a "${liveMatched.name}" (${quickWarehouse}): +${boxes} cajas (${units} uds).`
      );
    } else {
      // Find preset if any
      const preset = COMMON_MEDICATIONS_PRESETS.find(p => p.name.toLowerCase() === quickName.trim().toLowerCase());
      const addToSuc2 = quickWarehouse === WAREHOUSE_SUCURSAL_2;
      
      const newMed: Medication = {
        id: Date.now().toString() + Math.random().toString(36).substring(2, 6),
        name: quickName.trim(),
        genericName: preset?.genericName || quickName.trim(),
        laboratory: preset?.laboratory || 'Laboratorio Farmacéutico',
        description: preset?.description || 'Ingreso rápido de almacén.',
        isUnitOnly,
        costPriceBox,
        costPriceUnit,
        profitMarginPercent,
        profitMarginUnitPercent,
        priceBox,
        priceUnit,
        unitsPerBox,
        category: preset?.category || Category.OTHERS,
        imageUrl: preset?.imageUrl || getCategoryDefaultImage(preset?.category || Category.OTHERS),
        stockBoxes: boxes,
        stockUnits: units,
        branchStock: {
          [BRANCH_1_KEY]: addToSuc2 ? { boxes: 0, units: 0 } : { boxes, units },
          [BRANCH_2_KEY]: addToSuc2 ? { boxes, units } : { boxes: 0, units: 0 }
        },
        isControlled: preset?.isControlled || false,
        minStock: typeof quickMinStock === 'number' && quickMinStock >= 0 ? quickMinStock : (isUnitOnly ? 3 : 5),
        maxStock: typeof quickMaxStock === 'number' && quickMaxStock > 0 ? quickMaxStock : 50,
        batches: [
          {
            lotNumber: lot,
            issueDate,
            expiryDate: expiry,
            quantity: units
          }
        ]
      };
      onAdd(newMed);
      showToast(`⚡ ¡Medicamento "${newMed.name}" ingresado en ${quickWarehouse} (${isUnitOnly ? `${units} unidades` : `${boxes} cajas`}) con éxito!`);
    }

    // Reset quick bar inputs for next item
    setQuickName('');
    setQuickPriceBox(35);
    setQuickBoxes(isUnitOnly ? 20 : 10);
    setQuickLot(generateAutoLot());
    setQuickIssueDate(getTodayISO());
    setQuickExpiry(getDatePlusYears(2));
  };

  return (
    <div className="p-3 md:p-4 lg:p-6 bg-slate-50 min-h-full pb-28 md:pb-12 relative">
      {/* Toast message notification */}
      {toastMessage && (
        <div className="fixed top-16 sm:top-5 inset-x-3 sm:inset-x-auto sm:right-5 sm:max-w-md z-[150] bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-3 border border-emerald-500/40 animate-in slide-in-from-top-4 duration-300">
          <div className="p-1.5 bg-emerald-500 rounded-lg text-white shrink-0">
            <Check className="w-4 h-4" />
          </div>
          <p className="text-xs font-bold flex-1">{toastMessage}</p>
          <button onClick={() => setToastMessage(null)} className="text-slate-400 hover:text-white p-1 shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="max-w-7xl mx-auto space-y-4">
        {/* Header */}
        <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 lg:gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <div className="p-2 md:p-2.5 bg-emerald-600 rounded-xl shadow-lg shadow-emerald-200">
                <Package className="text-white w-5 h-5 md:w-6 md:h-6"/>
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg sm:text-xl md:text-2xl lg:text-3xl font-black text-slate-900 tracking-tight">
                    Control de Stock e Inventario
                  </h1>
                  <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200/80 rounded-full text-[10px] font-black uppercase tracking-wider">
                    Capacidad: 2,000+ Prod.
                  </span>
                </div>
                <p className="text-slate-400 text-[10px] md:text-xs font-medium">
                  Catálogo de medicamentos, control de lotes y fechas de vencimiento.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2 w-full lg:w-auto">
            {canManageInventory && (
              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
                <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2">
                  <button 
                    onClick={() => setShowQuickBar(!showQuickBar)}
                    className={`min-h-[40px] px-2 py-2 sm:px-3.5 sm:py-2.5 rounded-xl font-bold flex items-center justify-center gap-1.5 transition-all text-[11px] sm:text-xs shadow-sm border active:scale-95 ${
                      showQuickBar 
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-700' 
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                    title="Mostrar/Ocultar Barra de Carga Rápida"
                  >
                    <Zap className={`w-3.5 h-3.5 shrink-0 ${showQuickBar ? 'text-emerald-600 fill-emerald-600' : 'text-amber-500'}`} />
                    <span className="truncate">Express</span>
                  </button>

                  <input 
                    type="file" 
                    ref={fileInputRef} 
                    onChange={handleImportExcel} 
                    accept=".xlsx, .xls, .csv" 
                    className="hidden" 
                  />
                  <button 
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[40px] bg-white border border-slate-200 text-slate-600 px-2 py-2 sm:px-3.5 sm:py-2.5 rounded-xl font-bold flex items-center justify-center gap-1.5 hover:bg-slate-50 transition-all text-[11px] sm:text-xs shadow-sm active:scale-95 cursor-pointer"
                    title="Importar Excel (.xlsx, .xls, .csv)"
                  >
                    <Upload className="w-3.5 h-3.5 text-emerald-600 shrink-0"/> 
                    <span className="truncate sm:hidden">Excel</span>
                    <span className="hidden sm:inline">Importar Excel</span>
                  </button>
                  
                  <button 
                    onClick={downloadTemplate}
                    className="min-h-[40px] bg-white border border-slate-200 text-slate-600 px-2 py-2 sm:px-3.5 sm:py-2.5 rounded-xl font-bold flex items-center justify-center gap-1.5 hover:bg-slate-50 transition-all text-[11px] sm:text-xs shadow-sm active:scale-95"
                    title="Descargar Plantilla Excel"
                  >
                    <Download className="w-3.5 h-3.5 text-blue-600 shrink-0"/> 
                    <span className="truncate">Plantilla</span>
                  </button>

                  {onOpenTransferModal && (
                    <button 
                      onClick={() => onOpenTransferModal()}
                      className="min-h-[40px] bg-indigo-50 border border-indigo-300 text-indigo-900 hover:bg-indigo-100 px-2 py-2 sm:px-3.5 sm:py-2.5 rounded-xl font-black flex items-center justify-center gap-1.5 transition-all text-[11px] sm:text-xs shadow-sm active:scale-95"
                      title="Pasar unidades o cajas entre sucursales"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span className="truncate sm:hidden">Traspaso</span>
                      <span className="hidden sm:inline">Traspaso Sucursal</span>
                    </button>
                  )}

                  <button 
                    onClick={() => printCriticalInventoryReport(medications, pharmacyInfo)}
                    className="min-h-[40px] bg-amber-50 border border-amber-300 text-amber-900 hover:bg-amber-100 px-2 py-2 sm:px-3.5 sm:py-2.5 rounded-xl font-black flex items-center justify-center gap-1.5 transition-all text-[11px] sm:text-xs shadow-sm active:scale-95"
                    title="Imprimir lista oficial de productos vencidos y con bajo stock"
                  >
                    <Printer className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span className="truncate sm:hidden">Críticos</span>
                    <span className="hidden sm:inline">Imprimir Críticos</span>
                  </button>

                  <button 
                    onClick={() => setIsVademecumModalOpen(true)}
                    className="min-h-[40px] bg-purple-600 hover:bg-purple-700 text-white px-2 py-2 sm:px-3.5 sm:py-2.5 rounded-xl font-black flex items-center justify-center gap-1.5 transition-all text-[11px] sm:text-xs shadow-md shadow-purple-600/25 active:scale-95 cursor-pointer"
                    title="Cargar catálogo completo de más de 300 medicamentos oficiales"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-purple-200 shrink-0" />
                    <span className="hidden sm:inline">Cargar Vademécum (+300 Meds)</span>
                    <span className="sm:hidden truncate">+300 Meds</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:flex items-center gap-2">
                  <button 
                    onClick={() => openAddModal(false)}
                    className="min-h-[42px] bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2.5 md:px-4 rounded-xl font-black flex items-center justify-center gap-1.5 transition-all shadow-lg shadow-emerald-600/20 text-xs whitespace-nowrap active:scale-95"
                  >
                    <Package className="w-4 h-4 shrink-0" /> 
                    <span>+ Por Caja</span>
                  </button>

                  <button 
                    onClick={() => openAddModal(true)}
                    className="min-h-[42px] bg-blue-600 hover:bg-blue-700 text-white px-3 py-2.5 md:px-4 rounded-xl font-black flex items-center justify-center gap-1.5 transition-all shadow-lg shadow-blue-600/20 text-xs whitespace-nowrap active:scale-95"
                    title="Registrar productos comprados por unidad suelta (Ej: 8 jarabes, frascos, cremas sin caja)"
                  >
                    <Pill className="w-4 h-4 shrink-0" /> 
                    <span className="sm:hidden">+ Por Unidad</span>
                    <span className="hidden sm:inline">+ Por Unidad (Ej: Jarabes)</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </header>

        {/* BARRA DE ENTRADA RÁPIDA (CARGA EXPRESS ULTRA SENCILLA) */}
        {canManageInventory && showQuickBar && (
          <div className="bg-gradient-to-r from-emerald-50 via-teal-50 to-slate-50 border border-emerald-200/80 rounded-2xl p-3.5 md:p-4 shadow-sm animate-in fade-in duration-300">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2">
                <span className="p-1 bg-emerald-600 text-white rounded-lg">
                  <Zap className="w-3.5 h-3.5 fill-white" />
                </span>
                <span className="text-xs font-black text-slate-800 uppercase tracking-wider">
                  Carga Rápida de Medicamentos (En 1 Clic)
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 ml-auto">
                {/* Selector Almacén Sucursal 1 vs Almacén Sucursal 2 */}
                <div className="flex items-center bg-white border border-slate-200 rounded-xl p-0.5 shadow-sm">
                  <button
                    type="button"
                    onClick={() => setQuickWarehouse(WAREHOUSE_SUCURSAL_1)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-black transition-all flex items-center gap-1 ${
                      quickWarehouse === WAREHOUSE_SUCURSAL_1
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Warehouse className="w-3 h-3" />
                    <span>Alm. Suc. 1</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickWarehouse(WAREHOUSE_SUCURSAL_2)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-black transition-all flex items-center gap-1 ${
                      quickWarehouse === WAREHOUSE_SUCURSAL_2
                        ? 'bg-purple-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Warehouse className="w-3 h-3" />
                    <span>Alm. Suc. 2</span>
                  </button>
                </div>

                {/* Selector Por Caja vs Solo Unidades */}
                <div className="flex items-center bg-white border border-emerald-200 rounded-xl p-0.5 shadow-sm">
                  <button
                    type="button"
                    onClick={() => {
                      setQuickIsUnitOnly(false);
                      if (quickUnitsPerBox === 1) setQuickUnitsPerBox(20);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition-all flex items-center gap-1 ${
                      !quickIsUnitOnly
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Package className="w-3 h-3" />
                    <span>Por Caja (Uds x Caja)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickIsUnitOnly(true);
                      setQuickUnitsPerBox(1);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition-all flex items-center gap-1 ${
                      quickIsUnitOnly
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Pill className="w-3 h-3" />
                    <span>Solo Unidades (Ej: Jarabe)</span>
                  </button>
                </div>

                <button 
                  onClick={() => setShowQuickBar(false)} 
                  className="text-slate-400 hover:text-slate-600 p-1"
                  title="Ocultar barra rápida"
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
              </div>
            </div>

            <form onSubmit={handleQuickBarSubmit} className="space-y-2.5">
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-12 gap-2 items-end">
                {/* 1. Medication Name / Search Autocomplete */}
                <div className="relative col-span-2 sm:col-span-4 md:col-span-3">
                  <label className="text-[10px] font-black text-slate-600 uppercase tracking-wider block mb-1 md:hidden">
                    Medicamento
                  </label>
                  <input
                    type="text"
                    placeholder={quickIsUnitOnly ? "Ej: Ambroxol Jarabe (Compré por unidad)..." : "Nombre o seleccionar medicamento..."}
                    value={quickName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setQuickName(val);
                      setQuickSuggestionsOpen(true);
                      if (isLikelyUnitOnlyName(val) && !quickIsUnitOnly) {
                        setQuickIsUnitOnly(true);
                        setQuickUnitsPerBox(1);
                        if (quickBoxes === 10) setQuickBoxes(8);
                      }
                    }}
                    onFocus={() => setQuickSuggestionsOpen(true)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm"
                  />
                  {quickName && (
                    <button
                      type="button"
                      onClick={() => setQuickName('')}
                      className="absolute right-2.5 bottom-2.5 md:top-1/2 md:bottom-auto md:-translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {/* Autocomplete Dropdown */}
                  {quickSuggestionsOpen && filteredPresetsForQuickBar.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-50 p-1 max-h-48 overflow-y-auto no-scrollbar">
                      <div className="px-2 py-1 text-[9px] font-black text-slate-400 uppercase tracking-wider">
                        Sugerencias Frecuentes
                      </div>
                      {filteredPresetsForQuickBar.map((preset, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => applyPresetToQuickBar(preset)}
                          className="w-full text-left px-2.5 py-2 hover:bg-emerald-50 rounded-lg flex items-center justify-between text-xs transition-colors"
                        >
                          <div className="min-w-0 pr-2">
                            <span className="font-bold text-slate-800 block truncate">{preset.name}</span>
                            <span className="text-[10px] text-slate-400 font-medium block truncate">{preset.genericName}</span>
                          </div>
                          <span className="text-[10px] font-black text-emerald-700 bg-emerald-100/60 px-1.5 py-0.5 rounded shrink-0">
                            {currencySymbol} {preset.priceBox} {preset.isUnitOnly ? '/ ud' : '/ caja'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* 2. Cost price (per box or per unit) */}
                <div className="col-span-1 sm:col-span-1 md:col-span-2">
                  <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider block mb-1">
                    {quickIsUnitOnly ? 'Costo Ud' : 'Costo Caja'} ({currencySymbol})
                  </label>
                  <DecimalInput
                    min={0}
                    placeholder="0.00"
                    value={quickCostPriceBox}
                    onChangeValue={(cost) => {
                      setQuickCostPriceBox(cost);
                      if (typeof cost === 'number') {
                        const pctBox = typeof quickProfitPercent === 'number' ? quickProfitPercent : 50;
                        const newPriceBox = parseFloat((cost * (1 + pctBox / 100)).toFixed(2));
                        setQuickPriceBox(newPriceBox);
                        const u = quickIsUnitOnly ? 1 : (quickUnitsPerBox || 20);
                        const costUd = cost / u;
                        const pctUd = typeof quickProfitUnitPercent === 'number' ? quickProfitUnitPercent : pctBox;
                        setQuickPriceUnit(parseFloat((costUd * (1 + pctUd / 100)).toFixed(2)));
                      }
                    }}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm"
                    title={quickIsUnitOnly ? "Precio de costo por unidad" : "Precio de compra o costo al proveedor por caja"}
                  />
                </div>

                {/* 3. Desired Profit Percentage (%) */}
                <div className="col-span-1 sm:col-span-1 md:col-span-2">
                  <label className="text-[10px] font-black text-emerald-700 uppercase tracking-wider block mb-1">
                    {quickIsUnitOnly ? '% Gan. Ud' : '% Gan. Caja'}
                  </label>
                  <div className="relative">
                    <DecimalInput
                      min={-100}
                      placeholder="50"
                      value={quickProfitPercent}
                      onChangeValue={(pct) => {
                        setQuickProfitPercent(pct);
                        if (typeof pct === 'number' && typeof quickCostPriceBox === 'number') {
                          const newPriceBox = parseFloat((quickCostPriceBox * (1 + pct / 100)).toFixed(2));
                          setQuickPriceBox(newPriceBox);
                          if (!quickIsUnitOnly) {
                            setQuickProfitUnitPercent(pct);
                            const u = quickUnitsPerBox || 20;
                            const costUd = quickCostPriceBox / u;
                            setQuickPriceUnit(parseFloat((costUd * (1 + pct / 100)).toFixed(2)));
                          }
                        }
                      }}
                      className="w-full pl-3 pr-6 py-2 bg-white border border-emerald-300 rounded-xl text-xs font-bold text-emerald-800 outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm"
                      title="Porcentaje de ganancia deseado (%)"
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-emerald-600">%</span>
                  </div>
                </div>

                {/* 4. Sale price (per box or per unit) */}
                <div className="col-span-1 sm:col-span-1 md:col-span-2">
                  <label className="text-[10px] font-black text-emerald-800 uppercase tracking-wider block mb-1">
                    {quickIsUnitOnly ? 'Precio Ud' : 'Precio Caja'} ({currencySymbol})
                  </label>
                  <DecimalInput
                    min={0}
                    placeholder="P. Venta"
                    value={quickPriceBox}
                    onChangeValue={(p) => {
                      setQuickPriceBox(p);
                      if (typeof p === 'number' && typeof quickCostPriceBox === 'number' && quickCostPriceBox > 0) {
                        const newPct = parseFloat((((p - quickCostPriceBox) / quickCostPriceBox) * 100).toFixed(1));
                        setQuickProfitPercent(newPct);
                        if (!quickIsUnitOnly) {
                          const u = quickUnitsPerBox || 20;
                          const newPu = parseFloat((p / u).toFixed(2));
                          setQuickPriceUnit(newPu);
                          setQuickProfitUnitPercent(newPct);
                        }
                      }
                    }}
                    className="w-full px-3 py-2 bg-emerald-50/70 border border-emerald-400 rounded-xl text-xs font-black text-emerald-900 outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm"
                    title={quickIsUnitOnly ? "Precio de venta por unidad en específico" : "Precio de venta por caja"}
                  />
                </div>

                {/* 5. Number of boxes OR units */}
                <div className="col-span-1 sm:col-span-1 md:col-span-1">
                  <label className="text-[10px] font-black text-slate-600 uppercase tracking-wider block mb-1">
                    {quickIsUnitOnly ? 'Unidades' : 'Cajas'}
                  </label>
                  <DecimalInput
                    allowDecimal={false}
                    min={0}
                    placeholder={quickIsUnitOnly ? "Unidades" : "Cajas"}
                    value={quickBoxes}
                    onChangeValue={(val) => setQuickBoxes(val)}
                    className={`w-full px-2 py-2 bg-white border rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 shadow-sm text-center ${
                      quickIsUnitOnly ? 'border-blue-400 focus:ring-blue-500' : 'border-slate-300 focus:ring-emerald-500'
                    }`}
                    title={quickIsUnitOnly ? "Cantidad de unidades individuales que ingresan (ej: 20 unidades)" : "Cantidad de cajas que ingresan"}
                  />
                </div>

                {/* 6. Submit Button */}
                <div className="col-span-2 sm:col-span-4 md:col-span-2">
                  <button
                    type="submit"
                    className="w-full min-h-[42px] md:min-h-0 md:h-[34px] py-2 px-3 bg-slate-900 hover:bg-black text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-all"
                  >
                    <Plus className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{matchedExistingMedInQuickBar ? 'Sumar Stock' : 'Ingresar'}</span>
                  </button>
                </div>
              </div>

              {/* Bottom Quick Row: Shortcut tags, Uds/Caja or Lot & Expiry buttons */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 pt-1 text-[11px]">
                {/* Popular pills shortcuts */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                  <span className="text-[10px] font-bold text-slate-500 whitespace-nowrap">Comunes:</span>
                  {['Ambroxol Jarabe 120ml', 'Ibuprofeno Jarabe Pediátrico 100ml', 'Paracetamol 500mg', 'Ibuprofeno 600mg', 'Amoxicilina 500mg', 'Omeprazol 20mg'].map((medName) => (
                    <button
                      key={medName}
                      type="button"
                      onClick={() => {
                        const found = COMMON_MEDICATIONS_PRESETS.find(p => p.name === medName);
                        if (found) applyPresetToQuickBar(found);
                      }}
                      className="px-2 py-1 bg-white border border-emerald-200/80 hover:border-emerald-500 hover:bg-emerald-50 text-slate-700 rounded-lg text-[10px] font-bold whitespace-nowrap transition-colors"
                    >
                      {medName}
                    </button>
                  ))}
                </div>

                {/* Quick Lot & Expiry Shortcuts + Unit Price & Unit Profit % when in Box Mode */}
                <div className="grid grid-cols-2 sm:flex sm:items-center sm:flex-wrap gap-1.5 md:ml-auto w-full md:w-auto">
                  {!quickIsUnitOnly && (
                    <>
                      <div className="flex items-center justify-between gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1">
                        <span className="text-[10px] font-bold text-slate-500">Uds/Caja:</span>
                        <DecimalInput
                          allowDecimal={false}
                          min={0}
                          value={quickUnitsPerBox}
                          onChangeValue={(u) => {
                            setQuickUnitsPerBox(u);
                            if (typeof u === 'number' && u > 0 && typeof quickCostPriceBox === 'number') {
                              const costUd = quickCostPriceBox / u;
                              const pctUd = typeof quickProfitUnitPercent === 'number' ? quickProfitUnitPercent : 50;
                              setQuickPriceUnit(parseFloat((costUd * (1 + pctUd / 100)).toFixed(2)));
                            }
                          }}
                          className="w-12 sm:w-10 text-[11px] font-black text-emerald-700 outline-none text-center"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-1 bg-emerald-50 border border-emerald-300 rounded-lg px-2 py-1">
                        <span className="text-[10px] font-bold text-emerald-700">% Gan. Ud:</span>
                        <div className="flex items-center gap-0.5">
                          <DecimalInput
                            min={-100}
                            value={quickProfitUnitPercent}
                            onChangeValue={(pctUd) => {
                              setQuickProfitUnitPercent(pctUd);
                              if (typeof pctUd === 'number' && typeof quickCostPriceBox === 'number') {
                                const costUd = quickCostPriceBox / (quickUnitsPerBox || 20);
                                setQuickPriceUnit(parseFloat((costUd * (1 + pctUd / 100)).toFixed(2)));
                              }
                            }}
                            className="w-10 sm:w-11 text-[11px] font-black text-emerald-900 bg-transparent outline-none text-center"
                          />
                          <span className="text-[10px] font-black text-emerald-700">%</span>
                        </div>
                      </div>
                      <div className="col-span-2 sm:col-span-1 flex items-center justify-between gap-1 bg-blue-50 border border-blue-300 rounded-lg px-2 py-1">
                        <span className="text-[10px] font-bold text-blue-800">Precio Unidad ({currencySymbol}):</span>
                        <DecimalInput
                          min={0}
                          value={quickPriceUnit}
                          onChangeValue={(pu) => {
                            setQuickPriceUnit(pu);
                            if (typeof pu === 'number' && typeof quickCostPriceBox === 'number' && quickCostPriceBox > 0) {
                              const costUd = quickCostPriceBox / (quickUnitsPerBox || 20);
                              if (costUd > 0) {
                                setQuickProfitUnitPercent(parseFloat((((pu - costUd) / costUd) * 100).toFixed(1)));
                              }
                            }
                          }}
                          className="w-16 sm:w-12 text-[11px] font-black text-blue-900 bg-transparent outline-none text-center"
                        />
                      </div>
                    </>
                  )}
                  <div className="flex items-center justify-between gap-1 bg-orange-50 border border-orange-300 rounded-lg px-2 py-1" title="Cuando el stock llegue o baje de este número, sonará la alarma de Bajo Stock">
                    <span className="text-[10px] font-black text-orange-800">
                      ⚠️ Mín ({quickIsUnitOnly ? 'Uds' : 'Caj'}):
                    </span>
                    <DecimalInput
                      allowDecimal={false}
                      min={0}
                      value={quickMinStock}
                      onChangeValue={(val) => setQuickMinStock(val)}
                      className="w-11 text-[11px] font-black text-orange-900 bg-transparent outline-none text-center"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1" title="Stock máximo sugerido">
                    <span className="text-[10px] font-bold text-slate-500">
                      Máx ({quickIsUnitOnly ? 'Uds' : 'Caj'}):
                    </span>
                    <DecimalInput
                      allowDecimal={false}
                      min={0}
                      value={quickMaxStock}
                      onChangeValue={(val) => setQuickMaxStock(val)}
                      className="w-11 text-[11px] font-black text-slate-700 bg-transparent outline-none text-center"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1 flex items-center justify-between gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1">
                    <span className="text-[10px] font-bold text-slate-500">Lote:</span>
                    <input
                      type="text"
                      value={quickLot}
                      onChange={(e) => setQuickLot(e.target.value)}
                      className="w-28 sm:w-20 text-[11px] font-mono font-bold text-slate-700 outline-none text-right sm:text-left"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1 flex items-center flex-wrap gap-1.5">
                    <span className="text-[10px] font-bold text-slate-500">Emisión:</span>
                    <input
                      type="date"
                      value={quickIssueDate}
                      onChange={(e) => setQuickIssueDate(e.target.value)}
                      className="flex-1 sm:flex-none px-2 py-1 bg-white border border-slate-200 rounded text-[11px] font-bold text-slate-700 outline-none"
                      title="Fecha de emisión del lote"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1 flex items-center flex-wrap gap-1.5">
                    <span className="text-[10px] font-bold text-slate-500">Vence:</span>
                    <button
                      type="button"
                      onClick={() => setQuickExpiry(getDatePlusYears(1))}
                      className={`px-2 py-1 rounded text-[10px] font-bold transition-colors ${
                        quickExpiry === getDatePlusYears(1) ? 'bg-emerald-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      +1 Año
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickExpiry(getDatePlusYears(2))}
                      className={`px-2 py-1 rounded text-[10px] font-bold transition-colors ${
                        quickExpiry === getDatePlusYears(2) ? 'bg-emerald-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      +2 Años
                    </button>
                    <input
                      type="date"
                      value={quickExpiry}
                      onChange={(e) => setQuickExpiry(e.target.value)}
                      className="flex-1 sm:flex-none px-2 py-1 bg-white border border-slate-200 rounded text-[11px] font-bold text-slate-700 outline-none"
                      title="Fecha exacta de vencimiento"
                    />
                  </div>
                </div>
              </div>

              {matchedExistingMedInQuickBar && (
                <div className="p-2 bg-emerald-100/70 border border-emerald-300 rounded-xl text-xs text-emerald-900 font-bold flex items-center justify-between">
                  <span>💡 "{matchedExistingMedInQuickBar.name}" ya existe (Stock actual: {matchedExistingMedInQuickBar.isUnitOnly ? `${matchedExistingMedInQuickBar.stockUnits} unidades` : `${matchedExistingMedInQuickBar.stockBoxes} cajas`}). Al ingresar, se sumará el stock sin duplicar.</span>
                </div>
              )}
            </form>
          </div>
        )}

        {/* Warehouse Selector Bar (Almacén Sucursal 1 vs Almacén Sucursal 2) */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-2.5 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center gap-2">
            <Warehouse className="w-4 h-4 text-slate-500" />
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Vista por Almacén:</span>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setWarehouseFilter('ALL')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black whitespace-nowrap transition-all ${
                warehouseFilter === 'ALL'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Ambos Almacenes (Total)
            </button>
            <button
              type="button"
              onClick={() => setWarehouseFilter('SUCURSAL_1')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black whitespace-nowrap transition-all flex items-center gap-1.5 ${
                warehouseFilter === 'SUCURSAL_1'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
              }`}
            >
              <Warehouse className="w-3.5 h-3.5" />
              <span>{WAREHOUSE_SUCURSAL_1}</span>
            </button>
            <button
              type="button"
              onClick={() => setWarehouseFilter('SUCURSAL_2')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black whitespace-nowrap transition-all flex items-center gap-1.5 ${
                warehouseFilter === 'SUCURSAL_2'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100'
              }`}
            >
              <Warehouse className="w-3.5 h-3.5" />
              <span>{WAREHOUSE_SUCURSAL_2}</span>
            </button>
          </div>
        </div>

        {/* Filter and Search Bar */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="relative flex-1">
            <input 
              type="text" 
              placeholder="Buscar por nombre comercial, genérico o laboratorio..." 
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white transition-all text-xs font-medium"
            />
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"/>
            {searchTerm && (
              <button 
                onClick={() => setSearchTerm('')} 
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Quick Alert Filter Chips + Sort */}
          <div className="flex flex-col md:flex-row md:items-center gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                onClick={() => setFilterType('ALL')}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                  filterType === 'ALL'
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <span>Todos</span>
                <span className="text-[10px] px-1.5 py-0.2 bg-white/20 rounded font-black">{medications.length}</span>
              </button>

              <button
                onClick={() => setFilterType('EXPIRED')}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                  filterType === 'EXPIRED'
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100'
                }`}
              >
                <AlertOctagon className="w-3.5 h-3.5" />
                <span>Vencidos</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded font-black ${filterType === 'EXPIRED' ? 'bg-white text-rose-600' : 'bg-rose-200 text-rose-800'}`}>
                  {expiredCount}
                </span>
              </button>

              <button
                onClick={() => setFilterType('SHORT')}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                  filterType === 'SHORT'
                    ? 'bg-amber-500 text-white shadow-sm'
                    : 'bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Venc. Corto</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded font-black ${filterType === 'SHORT' ? 'bg-white text-amber-800' : 'bg-amber-200 text-amber-900'}`}>
                  {shortCount}
                </span>
              </button>

              <button
                onClick={() => setFilterType('MIN_STOCK')}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                  filterType === 'MIN_STOCK'
                    ? 'bg-orange-500 text-white shadow-sm'
                    : 'bg-orange-50 border border-orange-200 text-orange-800 hover:bg-orange-100'
                }`}
              >
                <ArrowDownRight className="w-3.5 h-3.5" />
                <span>Bajo Stock</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded font-black ${filterType === 'MIN_STOCK' ? 'bg-white text-orange-800' : 'bg-orange-200 text-orange-900'}`}>
                  {minStockCount}
                </span>
              </button>
            </div>

            <div className="md:ml-auto flex items-center justify-between gap-1.5 bg-emerald-50 border border-emerald-300 rounded-xl px-3 py-2 md:py-1 text-xs shadow-sm shrink-0">
              <div className="flex items-center gap-1.5 shrink-0">
                <ArrowUpDown className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <label htmlFor="inventory-sort-select" className="text-[10px] font-black text-emerald-900 uppercase">Orden:</label>
              </div>
              <select
                id="inventory-sort-select"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as any)}
                className="bg-transparent text-emerald-950 font-bold text-xs outline-none cursor-pointer pr-1 flex-1 md:flex-none text-right md:text-left"
                title="Criterio de ordenación (Siempre Alfabético A-Z por defecto)"
              >
                <option value="A-Z">🔤 Alfabético (A - Z) [Predeterminado]</option>
                <option value="Z-A">🔤 Alfabético (Z - A)</option>
                <option value="STOCK_ASC">📦 Menor Stock Primero</option>
                <option value="STOCK_DESC">📦 Mayor Stock Primero</option>
                <option value="EXPIRY_ASC">🚨 Vencimiento Más Próximo</option>
              </select>
            </div>
          </div>
        </div>

        {/* Read-only notification for cashiers */}
        {!canManageInventory && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-center gap-3">
            <div className="p-1.5 bg-amber-500 text-white rounded-lg">
              <Lock className="w-4 h-4" />
            </div>
            <div className="text-xs text-amber-900">
              <span className="font-bold">Modo de Consulta para Cajero:</span> Puedes buscar y ver precios, lotes y fechas de vencimiento para la atención al cliente. La edición, creación y borrado de stock están protegidos por el Administrador.
            </div>
          </div>
        )}

        {/* Top Pagination and Info Bar */}
        {filtered.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-3 sm:px-4 sm:py-2.5 rounded-2xl border border-slate-200 text-xs text-slate-600 shadow-sm">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-700">
                Mostrando {(currentPage - 1) * pageSize + 1} - {Math.min(currentPage * pageSize, filtered.length)} de <span className="font-black text-slate-900">{filtered.length}</span> medicamentos
              </span>
              <span className="text-[10px] text-emerald-700 font-black px-2 py-0.5 bg-emerald-50 rounded-full border border-emerald-100 hidden md:inline">
                Soporta 2,000+ productos
              </span>
            </div>

            <div className="flex items-center justify-between w-full sm:w-auto gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400 font-medium">Por página:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-bold text-slate-700 outline-none cursor-pointer"
                >
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                  <option value={200}>200</option>
                  <option value={500}>500</option>
                </select>
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => setCurrentPage(1)}
                  disabled={currentPage === 1}
                  className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 sm:p-1 flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed"
                  title="Primera Página"
                >
                  <ChevronsLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                  disabled={currentPage === 1}
                  className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 sm:p-1 flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed"
                  title="Página Anterior"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <span className="px-2 font-bold text-slate-800 text-xs">
                  {currentPage} / {totalPages}
                </span>

                <button
                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  disabled={currentPage >= totalPages}
                  className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 sm:p-1 flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed"
                  title="Página Siguiente"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setCurrentPage(totalPages)}
                  disabled={currentPage >= totalPages}
                  className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 sm:p-1 flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed"
                  title="Última Página"
                >
                  <ChevronsRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Medication Cards List */}
        <div className="grid grid-cols-1 gap-2.5">
          {filtered.length === 0 ? (
            <div className="bg-white p-12 text-center rounded-2xl border border-slate-200 space-y-3">
              <div className="w-12 h-12 bg-slate-100 text-slate-400 rounded-2xl flex items-center justify-center mx-auto">
                <Search className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-slate-700">No se encontraron medicamentos</h3>
              <p className="text-xs text-slate-400">Intenta con otro término o agrega un nuevo producto al catálogo.</p>
              {canManageInventory && (
                <button
                  onClick={() => openAddModal()}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agregar Medicamento</span>
                </button>
              )}
            </div>
          ) : (
            paginatedMeds.map(med => {
              const expiryInfo = getExpiryStatus(med.batches[0]?.expiryDate || '');
              const isUnderMin = isMedUnderMinStock(med);
              const isOverMax = isMedOverMaxStock(med);

              return (
                <div 
                  key={med.id} 
                  className="bg-white p-3.5 md:p-4 rounded-2xl border border-slate-200/90 hover:border-emerald-300 hover:shadow-md transition-all flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 group"
                >
                  {/* Left: Info */}
                  <div className="flex items-center gap-3.5 flex-1 min-w-0">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-black text-slate-900 group-hover:text-emerald-700 transition-colors">
                          {med.name}
                        </h3>
                        <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                          {med.category}
                        </span>
                        {med.isControlled && (
                          <span className="px-2 py-0.5 bg-rose-50 text-rose-600 border border-rose-200 rounded-md text-[9px] font-black uppercase tracking-wider flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3 text-rose-500" /> Controlado
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-medium text-slate-400 truncate">
                        {med.genericName} • <span className="text-slate-600 font-semibold">{med.laboratory || 'N/A'}</span>
                      </p>
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        <span className="text-[10px] font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                          Lote: {med.batches[0]?.lotNumber || 'S/L'}
                        </span>
                        <span className="text-[10px] font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded border border-sky-200">
                          Emisión: {med.batches[0]?.issueDate || 'S/F'}
                        </span>
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded border ${expiryInfo.badgeClass}`}>
                          {expiryInfo.detail} ({med.batches[0]?.expiryDate || 'S/F'})
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Middle: Prices (Box & Unit with Profit %) & Stock */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 md:gap-5 bg-slate-50 md:bg-transparent p-2.5 md:p-0 rounded-xl border border-slate-100 md:border-0 text-left md:text-right shrink-0">
                    {/* 1. Precio Caja (if box mode) */}
                    {!(med.isUnitOnly || med.unitsPerBox === 1) && (() => {
                      const costBox = med.costPriceBox ?? 0;
                      const pctBox = med.profitMarginPercent ?? (costBox > 0 ? parseFloat((((med.priceBox - costBox) / costBox) * 100).toFixed(1)) : 0);
                      return (
                        <div
                          onClick={() => canManageInventory && openEditModal(med, 'QUICK')}
                          className={canManageInventory ? 'cursor-pointer hover:bg-emerald-50/70 p-1.5 -m-1.5 rounded-xl transition-colors group/pricebox' : ''}
                          title={canManageInventory ? 'Haz clic para modificar Precio Caja o % de Ganancia' : undefined}
                        >
                          <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider flex items-center md:justify-end gap-1">
                            <span>Precio Caja</span>
                            {canManageInventory && <Edit2 className="w-2.5 h-2.5 text-emerald-600 opacity-70 group-hover/pricebox:opacity-100" />}
                          </span>
                          <span className="text-sm font-black text-slate-900">
                            {currencySymbol} {med.priceBox.toFixed(2)}
                          </span>
                          <span className="text-[9px] font-black text-emerald-600 block">
                            Ganancia: {pctBox >= 0 ? `+${pctBox}%` : `${pctBox}%`}
                          </span>
                          {costBox > 0 && (
                            <span className="text-[9px] font-semibold text-slate-400 block">
                              Costo: {currencySymbol} {costBox.toFixed(2)}
                            </span>
                          )}
                        </div>
                      );
                    })()}

                    {/* 2. Precio de Cada Unidad (Siempre visible tanto en Caja como en Solo Unidades) */}
                    {(() => {
                      const units = med.isUnitOnly || med.unitsPerBox === 1 ? 1 : (med.unitsPerBox || 20);
                      const costBox = med.costPriceBox ?? 0;
                      const costUnit = med.costPriceUnit ?? (units > 0 ? parseFloat((costBox / units).toFixed(2)) : 0);
                      const pctUnit = med.profitMarginUnitPercent ?? (costUnit > 0 ? parseFloat((((med.priceUnit - costUnit) / costUnit) * 100).toFixed(1)) : (med.profitMarginPercent ?? 0));
                      return (
                        <div
                          onClick={() => canManageInventory && openEditModal(med, 'QUICK')}
                          className={canManageInventory ? 'cursor-pointer hover:bg-blue-50/70 p-1.5 -m-1.5 rounded-xl transition-colors group/priceunit' : ''}
                          title={canManageInventory ? 'Haz clic para modificar Precio Unidad o % de Ganancia por Unidad' : undefined}
                        >
                          <span className="text-[9px] font-black text-blue-600 uppercase tracking-wider flex items-center md:justify-end gap-1">
                            <span>Precio Unidad</span>
                            {canManageInventory && <Edit2 className="w-2.5 h-2.5 text-blue-600 opacity-70 group-hover/priceunit:opacity-100" />}
                          </span>
                          <span className="text-sm font-black text-blue-900">
                            {currencySymbol} {med.priceUnit.toFixed(2)}
                          </span>
                          <span className="text-[9px] font-black text-emerald-600 block">
                            Ganancia: {pctUnit >= 0 ? `+${pctUnit}%` : `${pctUnit}%`}
                          </span>
                          {costUnit > 0 && (
                            <span className="text-[9px] font-semibold text-slate-400 block">
                              Costo Ud: {currencySymbol} {costUnit.toFixed(2)}
                            </span>
                          )}
                        </div>
                      );
                    })()}

                    {/* 3. Stock Actual & Stock Mínimo + Desglose por Almacén */}
                    {(() => {
                      const displayed = getDisplayedStock(med);
                      const s1 = getMedBranchStock(med, 1);
                      const s2 = getMedBranchStock(med, 2);
                      const isUnit = Boolean(med.isUnitOnly || med.unitsPerBox === 1);
                      const whTitle = warehouseFilter === 'SUCURSAL_1'
                        ? 'Stock Alm. Suc. 1'
                        : warehouseFilter === 'SUCURSAL_2'
                        ? 'Stock Alm. Suc. 2'
                        : 'Stock Actual';
                      return (
                        <div>
                          <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">{whTitle}</span>
                          <div className="flex items-center md:justify-end gap-1.5">
                            <span className={`text-sm font-black ${isUnderMin ? 'text-rose-600' : 'text-slate-800'}`}>
                              {isUnit ? `${displayed.units} Unidades` : `${displayed.boxes} Cajas`}
                            </span>
                          </div>
                          <span className="text-[9px] font-bold text-slate-400 block">
                            {isUnit ? '(Unidades individuales)' : `(${displayed.units} unidades)`}
                          </span>
                          <div className="flex items-center md:justify-end gap-1 mt-1 flex-wrap">
                            <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Suc.1: {isUnit ? `${s1.units}u` : `${s1.boxes}c`}
                            </span>
                            <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200">
                              Suc.2: {isUnit ? `${s2.units}u` : `${s2.boxes}c`}
                            </span>
                          </div>
                          <span className={`text-[9px] font-black block mt-0.5 ${isUnderMin ? 'text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200 inline-block' : 'text-orange-600'}`}>
                            {isUnderMin ? '⚠️ ' : ''}Mínimo: {med.minStock ?? 0} {isUnit ? 'uds' : 'cajas'}
                          </span>
                        </div>
                      );
                    })()}

                    {/* 4. Empaque */}
                    <div className="flex flex-col justify-center">
                      <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">Empaque</span>
                      {med.isUnitOnly || med.unitsPerBox === 1 ? (
                        <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-lg border border-blue-200 inline-block w-fit md:ml-auto">
                          Solo Unidades
                        </span>
                      ) : (
                        <span className="text-xs font-bold text-slate-600">
                          {med.unitsPerBox} uds / caja
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right: Actions */}
                  {canManageInventory && (
                    <div className="flex items-center gap-2 md:gap-1.5 border-t md:border-t-0 md:border-l md:border-slate-100 pt-2.5 md:pt-0 md:pl-3 justify-end shrink-0">
                      {/* Quick Restock button: super convenient! */}
                      <button
                        onClick={() => openRestockModal(med)}
                        className="flex-1 md:flex-none min-h-[40px] md:min-h-0 px-3 py-2 md:px-2.5 md:py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition-all active:scale-95"
                        title="Entrada rápida de stock para este producto"
                      >
                        <Plus className="w-3.5 h-3.5 text-emerald-600" />
                        <span>+ Reabastecer</span>
                      </button>

                      <button 
                        onClick={() => openEditModal(med)}
                        className="w-10 h-10 md:w-auto md:h-auto md:p-1.5 flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-all border border-slate-200"
                        title="Editar Medicamento y Lotes"
                      >
                        <Edit2 className="w-4 h-4 md:w-3.5 md:h-3.5"/>
                      </button>

                      <button 
                        onClick={() => {
                          if (confirm(`¿Está seguro de eliminar el producto ${med.name}?`)) {
                            onDelete(med.id);
                            showToast(`Producto ${med.name} eliminado.`);
                          }
                        }}
                        className="w-10 h-10 md:w-auto md:h-auto md:p-1.5 flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all border border-slate-200"
                        title="Eliminar Medicamento"
                      >
                        <Trash2 className="w-4 h-4 md:w-3.5 md:h-3.5"/>
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Bottom Pagination Bar */}
        {filtered.length > pageSize && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-3 sm:px-4 sm:py-2.5 rounded-2xl border border-slate-200 text-xs text-slate-600 shadow-sm mt-3">
            <span className="font-bold text-slate-700">
              Página {currentPage} de {totalPages} ({filtered.length} medicamentos totales)
            </span>

            <div className="flex items-center gap-1">
              <button
                onClick={() => setCurrentPage(1)}
                disabled={currentPage === 1}
                className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 sm:p-1 flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed"
                title="Primera Página"
              >
                <ChevronsLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                disabled={currentPage === 1}
                className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 sm:p-1 flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed"
                title="Página Anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <span className="px-2 font-bold text-slate-800 text-xs">
                {currentPage} / {totalPages}
              </span>

              <button
                onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                disabled={currentPage >= totalPages}
                className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 sm:p-1 flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed"
                title="Página Siguiente"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => setCurrentPage(totalPages)}
                disabled={currentPage >= totalPages}
                className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 sm:p-1 flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed"
                title="Última Página"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* MODAL DE ENTRADA RÁPIDA / AGREGAR MEDICAMENTO ULTRA SENCILLO */}
        {isModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in duration-200">
            <div className="bg-white w-full max-w-2xl rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[85vh] animate-in slide-in-from-bottom-8 duration-300">
              {/* Modal Header with mode switcher */}
              <div className="p-3.5 sm:p-5 bg-slate-900 text-white flex flex-wrap justify-between items-center gap-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-2 bg-emerald-500 rounded-xl shrink-0">
                    <Pill className="w-5 h-5 text-white" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-lg font-black leading-tight truncate">
                      {editingMed ? 'Editar Medicamento' : 'Poner en Inventario'}
                    </h2>
                    <p className="text-emerald-400 text-[10px] font-bold truncate">
                      {modalMode === 'QUICK' ? 'Modo Rápido Express' : 'Modo Técnico Detallado'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 ml-auto shrink-0">
                  <div className="flex bg-slate-800 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setModalMode('QUICK')}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition-all ${
                        modalMode === 'QUICK' ? 'bg-emerald-600 text-white shadow' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      ⚡ Rápido
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalMode('DETAILED')}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition-all ${
                        modalMode === 'DETAILED' ? 'bg-slate-700 text-white shadow' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Detallado
                    </button>
                  </div>

                  <button 
                    onClick={() => setIsModalOpen(false)} 
                    className="p-1.5 hover:bg-white/10 rounded-lg text-slate-400 hover:text-white transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Form Body */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 no-scrollbar">
                {/* SELECTOR PRINCIPAL SIEMPRE VISIBLE ARRIBA EN AMBOS MODOS (CAJA vs UNIDAD SUELTA / JARABE) */}
                <div className="bg-slate-900 text-white p-3.5 rounded-2xl shadow-md space-y-2.5 border border-slate-700">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      ¿Cómo compraste este producto? (Elige una opción) *
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/10 text-slate-200">
                      {formData.isUnitOnly ? 'Modo: Solo por Unidad (Sin Caja)' : 'Modo: Por Caja con Unidades'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        const units = formData.unitsPerBox && formData.unitsPerBox > 1 ? formData.unitsPerBox : 20;
                        const pb = formData.priceBox || 30;
                        const cb = formData.costPriceBox || 20;
                        if (editingMed) {
                          const curB1 = typeof editBranchStock.b1 === 'number' ? Math.max(0, editBranchStock.b1) : 0;
                          const curB2 = typeof editBranchStock.b2 === 'number' ? Math.max(0, editBranchStock.b2) : 0;
                          const b1Units = formData.isUnitOnly ? curB1 : curB1 * units + editBranchStock.b1Rem;
                          const b2Units = formData.isUnitOnly ? curB2 : curB2 * units + editBranchStock.b2Rem;
                          const totalU = b1Units + b2Units;
                          setEditBranchStock({
                            b1: Math.floor(b1Units / units),
                            b2: Math.floor(b2Units / units),
                            b1Rem: b1Units % units,
                            b2Rem: b2Units % units
                          });
                          setFormData({
                            ...formData,
                            isUnitOnly: false,
                            unitsPerBox: units,
                            stockBoxes: Math.floor(totalU / units),
                            stockUnits: totalU,
                            priceUnit: parseFloat((pb / units).toFixed(2)),
                            costPriceUnit: parseFloat((cb / units).toFixed(2))
                          });
                        } else {
                          const boxes = formData.stockBoxes || 10;
                          setEditBranchStock({
                            b1: editBranchTarget === 1 ? boxes : 0,
                            b2: editBranchTarget === 2 ? boxes : 0,
                            b1Rem: 0,
                            b2Rem: 0
                          });
                          setFormData({
                            ...formData,
                            isUnitOnly: false,
                            unitsPerBox: units,
                            stockBoxes: boxes,
                            stockUnits: boxes * units,
                            priceUnit: parseFloat((pb / units).toFixed(2)),
                            costPriceUnit: parseFloat((cb / units).toFixed(2))
                          });
                        }
                      }}
                      className={`p-3 rounded-xl border-2 text-left transition-all flex items-center gap-3 ${
                        !formData.isUnitOnly
                          ? 'bg-emerald-600 border-emerald-400 text-white shadow-lg'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      <div className={`p-2 rounded-lg ${!formData.isUnitOnly ? 'bg-white/20 text-white' : 'bg-slate-700 text-slate-400'}`}>
                        <Package className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-xs font-black">📦 Compré por CAJA</div>
                        <div className="text-[10px] opacity-85 font-medium">Viene en cajas con varias unidades adentro</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const unitPrice = formData.priceBox || formData.priceUnit || 25;
                        const unitCost = formData.costPriceBox || formData.costPriceUnit || 18;
                        if (editingMed) {
                          const prevUnits = formData.isUnitOnly ? 1 : (Number(formData.unitsPerBox) || 1);
                          const curB1 = typeof editBranchStock.b1 === 'number' ? Math.max(0, editBranchStock.b1) : 0;
                          const curB2 = typeof editBranchStock.b2 === 'number' ? Math.max(0, editBranchStock.b2) : 0;
                          const b1Units = formData.isUnitOnly ? curB1 : curB1 * prevUnits + editBranchStock.b1Rem;
                          const b2Units = formData.isUnitOnly ? curB2 : curB2 * prevUnits + editBranchStock.b2Rem;
                          const totalU = b1Units + b2Units;
                          setEditBranchStock({
                            b1: b1Units,
                            b2: b2Units,
                            b1Rem: 0,
                            b2Rem: 0
                          });
                          setFormData({
                            ...formData,
                            isUnitOnly: true,
                            unitsPerBox: 1,
                            stockBoxes: totalU,
                            stockUnits: totalU,
                            priceBox: unitPrice,
                            priceUnit: unitPrice,
                            costPriceBox: unitCost,
                            costPriceUnit: unitCost
                          });
                        } else {
                          const currentUnits = formData.isUnitOnly ? (formData.stockUnits || 8) : 8;
                          setEditBranchStock({
                            b1: editBranchTarget === 1 ? currentUnits : 0,
                            b2: editBranchTarget === 2 ? currentUnits : 0,
                            b1Rem: 0,
                            b2Rem: 0
                          });
                          setFormData({
                            ...formData,
                            isUnitOnly: true,
                            unitsPerBox: 1,
                            stockBoxes: currentUnits,
                            stockUnits: currentUnits,
                            priceBox: unitPrice,
                            priceUnit: unitPrice,
                            costPriceBox: unitCost,
                            costPriceUnit: unitCost
                          });
                        }
                      }}
                      className={`p-3 rounded-xl border-2 text-left transition-all flex items-center gap-3 ${
                        formData.isUnitOnly
                          ? 'bg-blue-600 border-blue-400 text-white shadow-lg'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      <div className={`p-2 rounded-lg ${formData.isUnitOnly ? 'bg-white/20 text-white' : 'bg-slate-700 text-slate-400'}`}>
                        <Pill className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-xs font-black">🧪 Compré por UNIDAD (Sin Caja)</div>
                        <div className="text-[10px] opacity-85 font-medium">Ej: Compré 8 jarabes, frascos o unidades sueltas</div>
                      </div>
                    </button>
                  </div>
                </div>

                {/* STOCK POR ALMACÉN / SUCURSAL (SIEMPRE VISIBLE EN AMBOS MODOS) */}
                <div className="bg-gradient-to-r from-emerald-50 to-purple-50 border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <Warehouse className="w-4 h-4 text-emerald-600" />
                      Stock por Almacén (Sucursal 1 y Sucursal 2)
                    </span>
                    <span className="text-[10px] font-bold text-slate-500">
                      {editingMed
                        ? 'Los cambios se reflejan directo en Ventas (POS) de cada sucursal'
                        : 'Elige en qué almacén ingresará este stock'}
                    </span>
                  </div>

                  {editingMed ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div
                        onClick={() => setEditBranchTarget(1)}
                        onFocus={() => setEditBranchTarget(1)}
                        className={`p-2.5 rounded-xl border-2 transition-all bg-white ${editBranchTarget === 1 ? 'border-emerald-500 shadow-sm' : 'border-emerald-200'}`}
                      >
                        <label className="text-[10px] font-black text-emerald-700 uppercase tracking-wider flex items-center justify-between mb-1">
                          <span>{WAREHOUSE_SUCURSAL_1}</span>
                          <span className="text-[9px] text-emerald-600">{formData.isUnitOnly ? 'Unidades' : 'Cajas'}</span>
                        </label>
                        <DecimalInput
                          allowDecimal={false}
                          min={0}
                          value={editBranchStock.b1}
                          onChangeValue={(val) => {
                            const isU = Boolean(formData.isUnitOnly);
                            const u = isU ? 1 : Math.max(1, Number(formData.unitsPerBox) || 1);
                            const nextState = { ...editBranchStock, b1: val };
                            setEditBranchStock(nextState);
                            setEditBranchTarget(1);
                            const n1 = typeof val === 'number' ? Math.max(0, val) : 0;
                            const n2 = typeof nextState.b2 === 'number' ? Math.max(0, nextState.b2) : 0;
                            const u1 = isU ? n1 : n1 * u + nextState.b1Rem;
                            const u2 = isU ? n2 : n2 * u + nextState.b2Rem;
                            const totalU = u1 + u2;
                            setFormData(prev => ({
                              ...prev,
                              stockBoxes: isU ? totalU : Math.floor(totalU / u),
                              stockUnits: totalU
                            }));
                          }}
                          className="w-full px-3 py-1.5 bg-emerald-50/50 border border-emerald-300 rounded-lg text-sm font-black text-emerald-950 outline-none focus:ring-2 focus:ring-emerald-500"
                          placeholder="0"
                        />
                        {!formData.isUnitOnly && (
                          <span className="text-[10px] font-bold text-emerald-700 mt-1 block">
                            = {(typeof editBranchStock.b1 === 'number' ? editBranchStock.b1 : 0) * (Number(formData.unitsPerBox) || 1) + editBranchStock.b1Rem} uds
                            {editBranchStock.b1Rem > 0 ? ` (${editBranchStock.b1Rem} sueltas)` : ''}
                          </span>
                        )}
                      </div>

                      <div
                        onClick={() => setEditBranchTarget(2)}
                        onFocus={() => setEditBranchTarget(2)}
                        className={`p-2.5 rounded-xl border-2 transition-all bg-white ${editBranchTarget === 2 ? 'border-purple-500 shadow-sm' : 'border-purple-200'}`}
                      >
                        <label className="text-[10px] font-black text-purple-700 uppercase tracking-wider flex items-center justify-between mb-1">
                          <span>{WAREHOUSE_SUCURSAL_2}</span>
                          <span className="text-[9px] text-purple-600">{formData.isUnitOnly ? 'Unidades' : 'Cajas'}</span>
                        </label>
                        <DecimalInput
                          allowDecimal={false}
                          min={0}
                          value={editBranchStock.b2}
                          onChangeValue={(val) => {
                            const isU = Boolean(formData.isUnitOnly);
                            const u = isU ? 1 : Math.max(1, Number(formData.unitsPerBox) || 1);
                            const nextState = { ...editBranchStock, b2: val };
                            setEditBranchStock(nextState);
                            setEditBranchTarget(2);
                            const n1 = typeof nextState.b1 === 'number' ? Math.max(0, nextState.b1) : 0;
                            const n2 = typeof val === 'number' ? Math.max(0, val) : 0;
                            const u1 = isU ? n1 : n1 * u + nextState.b1Rem;
                            const u2 = isU ? n2 : n2 * u + nextState.b2Rem;
                            const totalU = u1 + u2;
                            setFormData(prev => ({
                              ...prev,
                              stockBoxes: isU ? totalU : Math.floor(totalU / u),
                              stockUnits: totalU
                            }));
                          }}
                          className="w-full px-3 py-1.5 bg-purple-50/50 border border-purple-300 rounded-lg text-sm font-black text-purple-950 outline-none focus:ring-2 focus:ring-purple-500"
                          placeholder="0"
                        />
                        {!formData.isUnitOnly && (
                          <span className="text-[10px] font-bold text-purple-700 mt-1 block">
                            = {(typeof editBranchStock.b2 === 'number' ? editBranchStock.b2 : 0) * (Number(formData.unitsPerBox) || 1) + editBranchStock.b2Rem} uds
                            {editBranchStock.b2Rem > 0 ? ` (${editBranchStock.b2Rem} sueltas)` : ''}
                          </span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 bg-white/80 p-1 rounded-xl border border-slate-200">
                      <button
                        type="button"
                        onClick={() => {
                          const qty = formData.isUnitOnly ? (Number(formData.stockUnits) || 0) : (Number(formData.stockBoxes) || 0);
                          setEditBranchTarget(1);
                          setEditBranchStock({ b1: qty, b2: 0, b1Rem: 0, b2Rem: 0 });
                        }}
                        className={`py-2 px-3 rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                          editBranchTarget === 1
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-800'
                        }`}
                      >
                        <Warehouse className="w-3.5 h-3.5" />
                        <span>Alm. Sucursal 1</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const qty = formData.isUnitOnly ? (Number(formData.stockUnits) || 0) : (Number(formData.stockBoxes) || 0);
                          setEditBranchTarget(2);
                          setEditBranchStock({ b1: 0, b2: qty, b1Rem: 0, b2Rem: 0 });
                        }}
                        className={`py-2 px-3 rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                          editBranchTarget === 2
                            ? 'bg-purple-600 text-white shadow-sm'
                            : 'text-slate-600 hover:bg-purple-50 hover:text-purple-800'
                        }`}
                      >
                        <Warehouse className="w-3.5 h-3.5" />
                        <span>Alm. Sucursal 2</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* MODO RÁPIDO: ULTRA SENCILLO Y ÁGIL */}
                {modalMode === 'QUICK' && (
                  <div className="space-y-4">
                    {/* Step 1: Drug Name */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center justify-between">
                        <span>1. Nombre del Producto / Medicamento *</span>
                        {formData.name && (
                          <span className="text-[10px] font-bold text-emerald-600 lowercase">
                            genérico: {formData.genericName || formData.name}
                          </span>
                        )}
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          required
                          value={formData.name || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            const autoUnit = !editingMed && isLikelyUnitOnlyName(val);
                            if (autoUnit && !formData.isUnitOnly) {
                              setEditBranchStock({
                                b1: editBranchTarget === 1 ? 8 : 0,
                                b2: editBranchTarget === 2 ? 8 : 0,
                                b1Rem: 0,
                                b2Rem: 0
                              });
                            }
                            setFormData({ 
                              ...formData, 
                              name: val,
                              genericName: formData.genericName || val,
                              ...(autoUnit && !formData.isUnitOnly ? {
                                isUnitOnly: true,
                                unitsPerBox: 1,
                                stockBoxes: 8,
                                stockUnits: 8,
                                priceUnit: formData.priceBox || 25,
                                costPriceUnit: formData.costPriceBox || 18
                              } : {})
                            });
                          }}
                          placeholder={formData.isUnitOnly ? "Ej: Ambroxol Jarabe 120ml, Ibuprofeno Suspensión..." : "Ej: Paracetamol 500mg, Amoxicilina 500mg..."}
                          className="w-full px-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white shadow-sm"
                        />
                      </div>

                      {matchedExistingMedInModal && (
                        <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 font-medium flex items-center justify-between">
                          <span>💡 Ya existe en inventario ({matchedExistingMedInModal.isUnitOnly ? `${matchedExistingMedInModal.stockUnits} unidades` : `${matchedExistingMedInModal.stockBoxes} cajas`}). Se sumará a este producto.</span>
                        </div>
                      )}
                    </div>

                    {/* Step 2: Cantidad Comprada, Costo y Precio de Venta */}
                    <div className={`p-4 rounded-2xl border space-y-3.5 shadow-sm ${formData.isUnitOnly ? 'bg-blue-50/40 border-blue-200' : 'bg-slate-50 border-slate-200'}`}>
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                          <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                          {formData.isUnitOnly
                            ? '2. Cantidad de Unidades Compradas (Sin Caja) y Precio por Unidad *'
                            : '2. Cantidad de Cajas, Unidades por Caja y Precios *'}
                        </span>
                      </div>

                      {/* SI COMPRÓ POR UNIDAD (EJ: 8 JARABES): Poner primero la cantidad de unidades, stock mínimo para alarma y luego costo/precio unitario */}
                      {formData.isUnitOnly ? (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white p-3 rounded-xl border-2 border-blue-400 shadow-sm">
                            <div>
                              <label className="text-[10px] font-black text-blue-800 uppercase tracking-wider block mb-1">
                                ¿Cuántas Unidades Compraste? *
                              </label>
                              <div className="relative">
                                <DecimalInput
                                  allowDecimal={false}
                                  min={0}
                                  required
                                  value={formData.stockUnits !== undefined && formData.stockUnits !== null ? formData.stockUnits : (formData.stockBoxes !== undefined && formData.stockBoxes !== null ? formData.stockBoxes : '')}
                                  onChangeValue={(unitsQty) => {
                                    applyTotalChangeToBranchStock(unitsQty, true, 1);
                                    setFormData({
                                      ...formData,
                                      unitsPerBox: 1,
                                      stockBoxes: unitsQty,
                                      stockUnits: unitsQty
                                    });
                                  }}
                                  className="w-full pl-3 pr-12 py-2 bg-blue-50/30 border border-blue-300 rounded-xl text-sm font-black text-slate-900 outline-none focus:ring-2 focus:ring-blue-500"
                                  placeholder="Ej: 8"
                                />
                                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-black text-blue-700">
                                  uds
                                </span>
                              </div>
                            </div>

                            <div>
                              <label className="text-[10px] font-black text-orange-700 uppercase tracking-wider block mb-1">
                                ⚠️ Stock Mínimo (Alarma Uds) *
                              </label>
                              <div className="relative">
                                <DecimalInput
                                  allowDecimal={false}
                                  min={0}
                                  required
                                  value={formData.minStock !== undefined && formData.minStock !== null ? formData.minStock : ''}
                                  onChangeValue={(minVal) => {
                                    setFormData({
                                      ...formData,
                                      minStock: minVal
                                    });
                                  }}
                                  className="w-full pl-3 pr-16 py-2 bg-orange-50/60 border-2 border-orange-300 rounded-xl text-sm font-black text-orange-950 outline-none focus:ring-2 focus:ring-orange-500"
                                  placeholder="0"
                                />
                                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-orange-700">
                                  uds mín.
                                </span>
                              </div>
                            </div>

                            <div>
                              <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider block mb-1">
                                Stock Máximo (Unidades)
                              </label>
                              <div className="relative">
                                <DecimalInput
                                  allowDecimal={false}
                                  min={0}
                                  value={formData.maxStock !== undefined && formData.maxStock !== null ? formData.maxStock : ''}
                                  onChangeValue={(maxVal) => {
                                    setFormData({
                                      ...formData,
                                      maxStock: maxVal
                                    });
                                  }}
                                  className="w-full pl-3 pr-16 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500"
                                  placeholder="50"
                                />
                                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400">
                                  uds máx.
                                </span>
                              </div>
                            </div>

                            <div className="sm:col-span-3 flex items-center justify-between text-[11px] bg-orange-50 text-orange-900 px-3 py-1.5 rounded-lg border border-orange-200 font-bold">
                              <span>🔔 Alarma de Bajo Stock: sonará cuando queden <strong>{formData.minStock !== '' && formData.minStock !== undefined ? `${formData.minStock} unidades` : '0 unidades'}</strong> o menos.</span>
                              {(Number(formData.stockUnits) || 0) <= (Number(formData.minStock) || 0) && (
                                <span className="text-rose-600 font-black">⚠️ Stock actual en nivel de alarma</span>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="text-[10px] font-black text-slate-600 uppercase tracking-wider block mb-1">
                                Costo Compra x 1 Unidad ({currencySymbol}) *
                              </label>
                              <div className="relative">
                                <DecimalInput
                                  min={0}
                                  placeholder="0.00"
                                  required
                                  value={formData.costPriceBox !== undefined && formData.costPriceBox !== null ? formData.costPriceBox : ''}
                                  onChangeValue={(cost) => {
                                    const profit = typeof formData.profitMarginPercent === 'number' ? formData.profitMarginPercent : 40;
                                    const newPrice = typeof cost === 'number' ? parseFloat((cost * (1 + profit / 100)).toFixed(2)) : '';
                                    setFormData({
                                      ...formData,
                                      costPriceBox: cost,
                                      costPriceUnit: cost,
                                      priceBox: newPrice,
                                      priceUnit: newPrice
                                    });
                                  }}
                                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 shadow-sm"
                                />
                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400">
                                  c/u
                                </span>
                              </div>
                            </div>

                            <div>
                              <label className="text-[10px] font-black text-emerald-800 uppercase tracking-wider block mb-1">
                                % Ganancia Deseada
                              </label>
                              <div className="relative">
                                <DecimalInput
                                  min={-100}
                                  placeholder="40"
                                  value={formData.profitMarginPercent !== undefined && formData.profitMarginPercent !== null ? formData.profitMarginPercent : ''}
                                  onChangeValue={(profit) => {
                                    const cost = typeof formData.costPriceBox === 'number' ? formData.costPriceBox : 0;
                                    const newPrice = (typeof profit === 'number' && cost > 0) ? parseFloat((cost * (1 + profit / 100)).toFixed(2)) : formData.priceBox;
                                    setFormData({
                                      ...formData,
                                      profitMarginPercent: profit,
                                      profitMarginUnitPercent: profit,
                                      priceBox: newPrice,
                                      priceUnit: newPrice
                                    });
                                  }}
                                  className="w-full pl-3 pr-7 py-2 bg-emerald-50/50 border border-emerald-300 rounded-xl text-sm font-black text-emerald-900 outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm"
                                />
                                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-black text-emerald-600">%</span>
                              </div>
                            </div>

                            <div>
                              <label className="text-[10px] font-black text-blue-800 uppercase tracking-wider block mb-1">
                                Precio Venta x 1 Unidad ({currencySymbol}) *
                              </label>
                              <div className="relative">
                                <DecimalInput
                                  min={0}
                                  required
                                  value={formData.priceBox !== undefined && formData.priceBox !== null ? formData.priceBox : ''}
                                  onChangeValue={(pu) => {
                                    const cost = typeof formData.costPriceBox === 'number' ? formData.costPriceBox : 0;
                                    const newProfit = (typeof pu === 'number' && cost > 0) ? parseFloat((((pu - cost) / cost) * 100).toFixed(1)) : 0;
                                    setFormData({
                                      ...formData,
                                      priceBox: pu,
                                      priceUnit: pu,
                                      profitMarginPercent: newProfit,
                                      profitMarginUnitPercent: newProfit
                                    });
                                  }}
                                  className="w-full px-3 py-2 bg-white border-2 border-blue-400 rounded-xl text-sm font-black text-slate-900 outline-none focus:ring-2 focus:ring-blue-500 shadow-sm"
                                />
                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-blue-600">
                                  c/u
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-blue-950 font-bold bg-blue-100/80 px-3.5 py-2.5 rounded-xl border border-blue-300">
                            <span>✅ Ingresarán: <strong>{formData.stockUnits || 0} unidades sueltas</strong> (A {currencySymbol}{(formData.priceUnit || formData.priceBox || 0).toFixed(2)} cada unidad)</span>
                            <span>Total compra ({formData.stockUnits || 0} uds): <strong>{currencySymbol}{((formData.stockUnits || 0) * (formData.costPriceBox || 0)).toFixed(2)}</strong></span>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {/* FILA 1: CANTIDAD DE CAJAS, UNIDADES POR CAJA Y STOCK MÍNIMO PARA ALARMA */}
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-white p-3 rounded-xl border border-slate-200">
                            <div>
                              <label className="text-[10px] font-black text-slate-600 uppercase tracking-wider block mb-1">
                                Cajas que Ingresan *
                              </label>
                              <DecimalInput
                                allowDecimal={false}
                                min={0}
                                required
                                value={formData.stockBoxes !== undefined && formData.stockBoxes !== null ? formData.stockBoxes : ''}
                                onChangeValue={(boxes) => {
                                  const units = typeof formData.unitsPerBox === 'number' ? formData.unitsPerBox : 20;
                                  applyTotalChangeToBranchStock(boxes, false, units);
                                  const remUnits = editingMed ? (editBranchStock.b1Rem + editBranchStock.b2Rem) : 0;
                                  setFormData({
                                    ...formData,
                                    stockBoxes: boxes,
                                    stockUnits: typeof boxes === 'number' ? boxes * units + remUnits : ''
                                  });
                                }}
                                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                                placeholder="10"
                              />
                            </div>

                            <div>
                              <label className="text-[10px] font-black text-slate-600 uppercase tracking-wider block mb-1">
                                Unidades por Caja *
                              </label>
                              <DecimalInput
                                allowDecimal={false}
                                min={0}
                                value={formData.unitsPerBox !== undefined && formData.unitsPerBox !== null ? formData.unitsPerBox : ''}
                                onChangeValue={(units) => {
                                  const safeU = typeof units === 'number' && units > 0 ? units : 1;
                                  const boxes = typeof formData.stockBoxes === 'number' ? formData.stockBoxes : 0;
                                  const costBox = typeof formData.costPriceBox === 'number' ? formData.costPriceBox : 0;
                                  const newCostUnit = typeof units === 'number' && units > 0 ? parseFloat((costBox / units).toFixed(2)) : '';
                                  const pctUnit = typeof formData.profitMarginUnitPercent === 'number' ? formData.profitMarginUnitPercent : (typeof formData.profitMarginPercent === 'number' ? formData.profitMarginPercent : 50);
                                  const newPriceUnit = typeof newCostUnit === 'number' ? parseFloat((newCostUnit * (1 + pctUnit / 100)).toFixed(2)) : '';
                                  let nextTotalUnits: number | '' = typeof units === 'number' ? boxes * units : '';
                                  if (editingMed && typeof units === 'number' && units > 0) {
                                    const clampedB1Rem = Math.min(editBranchStock.b1Rem, Math.max(0, safeU - 1));
                                    const clampedB2Rem = Math.min(editBranchStock.b2Rem, Math.max(0, safeU - 1));
                                    const b1Main = typeof editBranchStock.b1 === 'number' ? Math.max(0, editBranchStock.b1) : 0;
                                    const b2Main = typeof editBranchStock.b2 === 'number' ? Math.max(0, editBranchStock.b2) : 0;
                                    setEditBranchStock({ ...editBranchStock, b1Rem: clampedB1Rem, b2Rem: clampedB2Rem });
                                    nextTotalUnits = (b1Main + b2Main) * safeU + clampedB1Rem + clampedB2Rem;
                                  }
                                  setFormData({
                                    ...formData,
                                    unitsPerBox: units,
                                    stockUnits: nextTotalUnits,
                                    costPriceUnit: newCostUnit,
                                    priceUnit: newPriceUnit
                                  });
                                }}
                                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                                placeholder="20"
                              />
                            </div>

                            <div>
                              <label className="text-[10px] font-black text-orange-700 uppercase tracking-wider block mb-1">
                                ⚠️ Stock Mínimo (Cajas) *
                              </label>
                              <DecimalInput
                                allowDecimal={false}
                                min={0}
                                required
                                value={formData.minStock !== undefined && formData.minStock !== null ? formData.minStock : ''}
                                onChangeValue={(minVal) => {
                                  setFormData({
                                    ...formData,
                                    minStock: minVal
                                  });
                                }}
                                className="w-full px-3 py-2 bg-orange-50/60 border-2 border-orange-300 rounded-xl text-sm font-black text-orange-950 outline-none focus:ring-2 focus:ring-orange-500"
                                placeholder="0"
                                title="Cuando queden esta cantidad de cajas o menos, sonará la alarma de Bajo Stock"
                              />
                            </div>

                            <div>
                              <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider block mb-1">
                                Stock Máximo (Cajas)
                              </label>
                              <DecimalInput
                                allowDecimal={false}
                                min={0}
                                value={formData.maxStock !== undefined && formData.maxStock !== null ? formData.maxStock : ''}
                                onChangeValue={(maxVal) => {
                                  setFormData({
                                    ...formData,
                                    maxStock: maxVal
                                  });
                                }}
                                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-emerald-500"
                                placeholder="50"
                              />
                            </div>

                            <div className="col-span-2 sm:col-span-4 flex flex-wrap items-center justify-between text-[11px] bg-orange-50 text-orange-900 px-3 py-1.5 rounded-lg border border-orange-200 font-bold">
                              <span>🔔 Alarma de Bajo Stock: sonará cuando queden <strong>{formData.minStock !== '' && formData.minStock !== undefined ? `${formData.minStock} cajas` : '0 cajas'}</strong> ({((Number(formData.minStock) || 0) * (Number(formData.unitsPerBox) || 20))} unidades) o menos.</span>
                              {(Number(formData.stockBoxes) || 0) <= (Number(formData.minStock) || 0) && (
                                <span className="text-rose-600 font-black">⚠️ Stock actual en nivel de alarma</span>
                              )}
                            </div>
                          </div>

                          {/* FILA 2: PRECIO Y % GANANCIA POR CAJA */}
                          <div className="bg-white p-3 rounded-xl border border-emerald-200 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-black text-emerald-800 uppercase tracking-wider">
                                📦 A. Precio y % de Ganancia por CAJA
                              </span>
                              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                                Ganancia Caja: {(Number(formData.profitMarginPercent) || 0) >= 0 ? `+${formData.profitMarginPercent ?? 0}%` : `${formData.profitMarginPercent ?? 0}%`}
                              </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              {/* 1. Costo de Compra al Proveedor por Caja */}
                              <div>
                                <label className="text-[10px] font-black text-slate-600 uppercase tracking-wider block mb-1">
                                  Costo Compra x Caja ({currencySymbol}) *
                                </label>
                                <div className="relative">
                                  <DecimalInput
                                    min={0}
                                    placeholder="0.00"
                                    required
                                    value={formData.costPriceBox !== undefined && formData.costPriceBox !== null ? formData.costPriceBox : ''}
                                    onChangeValue={(cost) => {
                                      const units = typeof formData.unitsPerBox === 'number' ? formData.unitsPerBox : 20;
                                      const profitBox = typeof formData.profitMarginPercent === 'number' ? formData.profitMarginPercent : 50;
                                      const profitUnit = typeof formData.profitMarginUnitPercent === 'number' ? formData.profitMarginUnitPercent : profitBox;
                                      const newCostUnit = typeof cost === 'number' && units > 0 ? parseFloat((cost / units).toFixed(2)) : '';
                                      const newPriceBox = typeof cost === 'number' ? parseFloat((cost * (1 + profitBox / 100)).toFixed(2)) : '';
                                      const newPriceUnit = typeof newCostUnit === 'number' ? parseFloat((newCostUnit * (1 + profitUnit / 100)).toFixed(2)) : '';
                                      setFormData({
                                        ...formData,
                                        costPriceBox: cost,
                                        costPriceUnit: newCostUnit,
                                        priceBox: newPriceBox,
                                        priceUnit: newPriceUnit
                                      });
                                    }}
                                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm"
                                  />
                                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400">
                                    caja
                                  </span>
                                </div>
                              </div>

                              {/* 2. Porcentaje de Ganancia por Caja (%) */}
                              <div>
                                <label className="text-[10px] font-black text-emerald-800 uppercase tracking-wider block mb-1">
                                  % Ganancia x Caja *
                                </label>
                                <div className="relative">
                                  <DecimalInput
                                    min={-100}
                                    placeholder="50"
                                    required
                                    value={formData.profitMarginPercent !== undefined && formData.profitMarginPercent !== null ? formData.profitMarginPercent : ''}
                                    onChangeValue={(profit) => {
                                      const cost = typeof formData.costPriceBox === 'number' ? formData.costPriceBox : 0;
                                      const newPriceBox = (typeof profit === 'number' && cost > 0) ? parseFloat((cost * (1 + profit / 100)).toFixed(2)) : formData.priceBox;
                                      setFormData({
                                        ...formData,
                                        profitMarginPercent: profit,
                                        priceBox: newPriceBox
                                      });
                                    }}
                                    className="w-full pl-3 pr-7 py-2 bg-emerald-50/50 border border-emerald-300 rounded-xl text-sm font-black text-emerald-900 outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm"
                                  />
                                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-black text-emerald-600">%</span>
                                </div>
                              </div>

                              {/* 3. Precio de Venta por Caja */}
                              <div>
                                <label className="text-[10px] font-black text-slate-700 uppercase tracking-wider block mb-1">
                                  Precio Venta x Caja ({currencySymbol}) *
                                </label>
                                <div className="relative">
                                  <DecimalInput
                                    min={0}
                                    required
                                    value={formData.priceBox !== undefined && formData.priceBox !== null ? formData.priceBox : ''}
                                    onChangeValue={(priceBox) => {
                                      const cost = typeof formData.costPriceBox === 'number' ? formData.costPriceBox : 0;
                                      const newProfit = (typeof priceBox === 'number' && cost > 0) ? parseFloat((((priceBox - cost) / cost) * 100).toFixed(1)) : 0;
                                      setFormData({
                                        ...formData,
                                        priceBox,
                                        profitMarginPercent: newProfit
                                      });
                                    }}
                                    className="w-full px-3 py-2 bg-white border-2 border-emerald-400 rounded-xl text-sm font-black text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm"
                                  />
                                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-emerald-600">
                                    caja
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* FILA 3: PRECIO Y % GANANCIA POR CADA UNIDAD DE LA CAJA */}
                          <div className="bg-blue-50/40 p-3 rounded-xl border border-blue-200 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-black text-blue-800 uppercase tracking-wider">
                                💊 B. Precio y % de Ganancia por CADA UNIDAD (de la Caja)
                              </span>
                              <span className="text-[10px] font-bold text-blue-700 bg-blue-100/80 px-2 py-0.5 rounded-full">
                                Ganancia Unidad: {(Number(formData.profitMarginUnitPercent) || Number(formData.profitMarginPercent) || 0) >= 0 ? `+${formData.profitMarginUnitPercent ?? formData.profitMarginPercent ?? 0}%` : `${formData.profitMarginUnitPercent ?? formData.profitMarginPercent ?? 0}%`}
                              </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              {/* 1. Costo por Unidad */}
                              <div>
                                <label className="text-[10px] font-black text-slate-600 uppercase tracking-wider block mb-1">
                                  Costo Compra x 1 Unidad ({currencySymbol})
                                </label>
                                <div className="relative">
                                  <DecimalInput
                                    min={0}
                                    value={formData.costPriceUnit !== undefined && formData.costPriceUnit !== null ? formData.costPriceUnit : ''}
                                    onChangeValue={(costUnit) => {
                                      const units = typeof formData.unitsPerBox === 'number' ? formData.unitsPerBox : 20;
                                      const newCostBox = typeof costUnit === 'number' ? parseFloat((costUnit * units).toFixed(2)) : '';
                                      const profitBox = typeof formData.profitMarginPercent === 'number' ? formData.profitMarginPercent : 50;
                                      const profitUnit = typeof formData.profitMarginUnitPercent === 'number' ? formData.profitMarginUnitPercent : profitBox;
                                      const newPriceBox = typeof newCostBox === 'number' ? parseFloat((newCostBox * (1 + profitBox / 100)).toFixed(2)) : '';
                                      const newPriceUnit = typeof costUnit === 'number' ? parseFloat((costUnit * (1 + profitUnit / 100)).toFixed(2)) : '';
                                      setFormData({
                                        ...formData,
                                        costPriceUnit: costUnit,
                                        costPriceBox: newCostBox,
                                        priceBox: newPriceBox,
                                        priceUnit: newPriceUnit
                                      });
                                    }}
                                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 shadow-sm"
                                  />
                                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400">
                                    c/u
                                  </span>
                                </div>
                              </div>

                              {/* 2. % Ganancia por Unidad */}
                              <div>
                                <label className="text-[10px] font-black text-emerald-800 uppercase tracking-wider block mb-1">
                                  % Ganancia x Unidad *
                                </label>
                                <div className="relative">
                                  <DecimalInput
                                    min={-100}
                                    placeholder="50"
                                    value={formData.profitMarginUnitPercent !== undefined && formData.profitMarginUnitPercent !== null ? formData.profitMarginUnitPercent : (formData.profitMarginPercent !== undefined && formData.profitMarginPercent !== null ? formData.profitMarginPercent : '')}
                                    onChangeValue={(profitUnit) => {
                                      const units = typeof formData.unitsPerBox === 'number' ? formData.unitsPerBox : 20;
                                      const costUnit = typeof formData.costPriceUnit === 'number' ? formData.costPriceUnit : ((typeof formData.costPriceBox === 'number' ? formData.costPriceBox : 0) / units);
                                      const newPriceUnit = (typeof profitUnit === 'number' && costUnit > 0) ? parseFloat((costUnit * (1 + profitUnit / 100)).toFixed(2)) : formData.priceUnit;
                                      setFormData({
                                        ...formData,
                                        profitMarginUnitPercent: profitUnit,
                                        priceUnit: newPriceUnit
                                      });
                                    }}
                                    className="w-full pl-3 pr-7 py-2 bg-emerald-50/50 border border-emerald-300 rounded-xl text-sm font-black text-emerald-900 outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm"
                                  />
                                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-black text-emerald-600">%</span>
                                </div>
                              </div>

                              {/* 3. Precio Venta por Unidad */}
                              <div>
                                <label className="text-[10px] font-black text-blue-800 uppercase tracking-wider block mb-1">
                                  Precio Venta x 1 Unidad ({currencySymbol}) *
                                </label>
                                <div className="relative">
                                  <DecimalInput
                                    min={0}
                                    value={formData.priceUnit !== undefined && formData.priceUnit !== null ? formData.priceUnit : ''}
                                    onChangeValue={(pu) => {
                                      const units = typeof formData.unitsPerBox === 'number' ? formData.unitsPerBox : 20;
                                      const costUnit = typeof formData.costPriceUnit === 'number' ? formData.costPriceUnit : ((typeof formData.costPriceBox === 'number' ? formData.costPriceBox : 0) / units);
                                      const newProfitUnit = (typeof pu === 'number' && costUnit > 0) ? parseFloat((((pu - costUnit) / costUnit) * 100).toFixed(1)) : 0;
                                      setFormData({
                                        ...formData,
                                        priceUnit: pu,
                                        profitMarginUnitPercent: newProfitUnit
                                      });
                                    }}
                                    className="w-full px-3 py-2 bg-white border-2 border-blue-400 rounded-xl text-sm font-black text-slate-900 outline-none focus:ring-2 focus:ring-blue-500 shadow-sm"
                                  />
                                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-blue-600">
                                    c/u
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 font-bold bg-white px-3.5 py-2 rounded-xl border border-slate-200">
                            <span>Total a ingresar: <strong>{(formData.stockBoxes || 0) * (formData.unitsPerBox || 20)} unidades</strong> ({formData.stockBoxes || 0} cajas de {formData.unitsPerBox || 20} uds)</span>
                            <span>Precio Caja: <strong>{currencySymbol}{(formData.priceBox || 0).toFixed(2)}</strong> • Precio Unidad: <strong>{currencySymbol}{(formData.priceUnit || 0).toFixed(2)}</strong></span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Step 3: Lote, Fecha de Emisión y Vencimiento Express */}
                    <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                          <Tag className="w-3.5 h-3.5 text-purple-600" />
                          Lote, Fecha de Emisión y Vencimiento *
                        </span>
                        <span className="text-[10px] text-purple-700 font-bold">Generado automáticamente</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {/* Lote input with auto-generate button */}
                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-1">
                            Número de Lote:
                          </label>
                          <div className="relative">
                            <input
                              type="text"
                              required
                              value={formData.batches?.[0]?.lotNumber || ''}
                              onChange={(e) => {
                                const b = [...(formData.batches || [{ lotNumber: '', issueDate: getTodayISO(), expiryDate: '', quantity: 0 }])];
                                b[0] = { ...b[0], lotNumber: e.target.value };
                                setFormData({ ...formData, batches: b });
                              }}
                              className="w-full pl-3 pr-8 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const newLot = generateAutoLot();
                                const b = [...(formData.batches || [{ lotNumber: '', issueDate: getTodayISO(), expiryDate: '', quantity: 0 }])];
                                b[0] = { ...b[0], lotNumber: newLot };
                                setFormData({ ...formData, batches: b });
                              }}
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-purple-600"
                              title="Generar otro lote"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Issue date */}
                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-1">
                            Fecha de Emisión:
                          </label>
                          <input
                            type="date"
                            value={formData.batches?.[0]?.issueDate || ''}
                            onChange={(e) => {
                              const b = [...(formData.batches || [{ lotNumber: '', issueDate: '', expiryDate: '', quantity: 0 }])];
                              b[0] = { ...b[0], issueDate: e.target.value };
                              setFormData({ ...formData, batches: b });
                            }}
                            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-sky-500"
                          />
                        </div>

                        {/* Expiry with quick shortcuts */}
                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-1">
                            Fecha de Vencimiento:
                          </label>
                          <input
                            type="date"
                            required
                            value={formData.batches?.[0]?.expiryDate || ''}
                            onChange={(e) => {
                              const b = [...(formData.batches || [{ lotNumber: '', issueDate: getTodayISO(), expiryDate: '', quantity: 0 }])];
                              b[0] = { ...b[0], expiryDate: e.target.value };
                              setFormData({ ...formData, batches: b });
                            }}
                            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                      </div>

                      {/* 1-click Expiry shortcuts */}
                      <div className="flex items-center gap-1.5 pt-1">
                        <span className="text-[10px] text-slate-400 font-bold">Atajos rápidos:</span>
                        {[
                          { label: '+1 Año', date: getDatePlusYears(1) },
                          { label: '+2 Años', date: getDatePlusYears(2) },
                          { label: '+3 Años', date: getDatePlusYears(3) },
                          { label: '+6 Meses', date: getDatePlusMonths(6) }
                        ].map(shortcut => (
                          <button
                            key={shortcut.label}
                            type="button"
                            onClick={() => {
                              const b = [...(formData.batches || [{ lotNumber: '', issueDate: getTodayISO(), expiryDate: '', quantity: 0 }])];
                              b[0] = { ...b[0], expiryDate: shortcut.date };
                              setFormData({ ...formData, batches: b });
                            }}
                            className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-colors ${
                              formData.batches?.[0]?.expiryDate === shortcut.date
                                ? 'bg-purple-600 text-white'
                                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {shortcut.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="text-center pt-1">
                      <button
                        type="button"
                        onClick={() => setModalMode('DETAILED')}
                        className="text-xs font-bold text-emerald-600 hover:underline"
                      >
                        ¿Deseas personalizar laboratorio, categoría o receta obligatoria? Cambiar a Modo Detallado →
                      </button>
                    </div>
                  </div>
                )}

                {/* MODO DETALLADO: PARA CUANDO REQUIEREN CONFIGURAR TODO */}
                {modalMode === 'DETAILED' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <InputGroup 
                        label="Nombre Comercial *" 
                        value={formData.name} 
                        onChange={v => setFormData({...formData, name: v})} 
                        placeholder="Ej: Paracetamol 500mg" 
                      />
                      <InputGroup 
                        label="Nombre Genérico / Principio Activo" 
                        value={formData.genericName} 
                        onChange={v => setFormData({...formData, genericName: v})} 
                        placeholder="Ej: Acetaminofén" 
                      />
                      <InputGroup 
                        label="Laboratorio Fabricante" 
                        value={formData.laboratory} 
                        onChange={v => setFormData({...formData, laboratory: v})} 
                        placeholder="Ej: Bagó, Inti, Genfar" 
                      />
                      <div>
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 block mb-1">
                          Categoría Terapéutica
                        </label>
                        <select 
                          value={formData.category} 
                          onChange={e => setFormData({...formData, category: e.target.value as Category})} 
                          className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none"
                        >
                          {Object.values(Category).map(cat => <option key={cat} value={cat}>{cat}</option>)}
                        </select>
                      </div>
                    </div>

                    {formData.isUnitOnly ? (
                      <div className="space-y-3 bg-blue-50/40 p-3 rounded-xl border border-blue-200">
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          <InputGroup 
                            label="Unidades Compradas (Ej: 8) *" 
                            type="number" 
                            value={formData.stockUnits !== undefined && formData.stockUnits !== null ? formData.stockUnits.toString() : (formData.stockBoxes !== undefined && formData.stockBoxes !== null ? formData.stockBoxes.toString() : '')} 
                            onChange={v => {
                              const uQty = v === '' ? '' : Math.max(0, parseInt(v) || 0);
                              applyTotalChangeToBranchStock(uQty, true, 1);
                              setFormData({ ...formData, unitsPerBox: 1, stockBoxes: uQty, stockUnits: uQty });
                            }} 
                          />
                          <InputGroup 
                            label="⚠️ Stock Mínimo (Unidades Alarma) *" 
                            type="number" 
                            value={formData.minStock !== undefined && formData.minStock !== null ? formData.minStock.toString() : ''} 
                            onChange={v => {
                              const minVal = v === '' ? '' : Math.max(0, parseInt(v) || 0);
                              setFormData({ ...formData, minStock: minVal });
                            }} 
                          />
                          <InputGroup 
                            label="Stock Máximo (Unidades)" 
                            type="number" 
                            value={formData.maxStock !== undefined && formData.maxStock !== null ? formData.maxStock.toString() : ''} 
                            onChange={v => {
                              const maxVal = v === '' ? '' : Math.max(0, parseInt(v) || 0);
                              setFormData({ ...formData, maxStock: maxVal });
                            }} 
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-blue-200/60">
                          <InputGroup 
                            label={`Costo x 1 Unidad (${currencySymbol})`} 
                            type="number" 
                            step="0.1" 
                            value={formData.costPriceBox !== undefined && formData.costPriceBox !== null ? formData.costPriceBox.toString() : ''} 
                            onChange={v => {
                              const cost = v === '' ? '' : parseFloat(v);
                              const profit = typeof formData.profitMarginPercent === 'number' ? formData.profitMarginPercent : 40;
                              const pu = typeof cost === 'number' ? parseFloat((cost * (1 + profit / 100)).toFixed(2)) : '';
                              setFormData({ 
                                ...formData, 
                                costPriceBox: cost, 
                                costPriceUnit: cost, 
                                priceBox: pu, 
                                priceUnit: pu 
                              });
                            }} 
                          />
                          <InputGroup 
                            label="% Ganancia Unidad" 
                            type="number" 
                            step="0.5" 
                            value={formData.profitMarginPercent !== undefined && formData.profitMarginPercent !== null ? formData.profitMarginPercent.toString() : ''} 
                            onChange={v => {
                              const profit = v === '' ? '' : parseFloat(v);
                              const cost = typeof formData.costPriceBox === 'number' ? formData.costPriceBox : 0;
                              const pu = (typeof profit === 'number' && cost > 0) ? parseFloat((cost * (1 + profit / 100)).toFixed(2)) : formData.priceBox;
                              setFormData({ 
                                ...formData, 
                                profitMarginPercent: profit, 
                                profitMarginUnitPercent: profit, 
                                priceBox: pu, 
                                priceUnit: pu 
                              });
                            }} 
                          />
                          <InputGroup 
                            label={`Precio Venta x 1 Ud (${currencySymbol})`} 
                            type="number" 
                            step="0.01" 
                            value={formData.priceBox !== undefined && formData.priceBox !== null ? formData.priceBox.toString() : ''} 
                            onChange={v => {
                              const pu = v === '' ? '' : parseFloat(v);
                              const cost = typeof formData.costPriceBox === 'number' ? formData.costPriceBox : 0;
                              const profit = (typeof pu === 'number' && cost > 0) ? parseFloat((((pu - cost) / cost) * 100).toFixed(1)) : 0;
                              setFormData({ 
                                ...formData, 
                                priceBox: pu, 
                                priceUnit: pu, 
                                profitMarginPercent: profit, 
                                profitMarginUnitPercent: profit 
                              });
                            }} 
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <InputGroup 
                            label="Stock Actual (Cajas) *" 
                            type="number" 
                            value={formData.stockBoxes !== undefined && formData.stockBoxes !== null ? formData.stockBoxes.toString() : ''} 
                            onChange={v => {
                              const b = v === '' ? '' : Math.max(0, parseInt(v) || 0);
                              const u = typeof formData.unitsPerBox === 'number' ? formData.unitsPerBox : 1;
                              applyTotalChangeToBranchStock(b, false, u);
                              const remUnits = editingMed ? (editBranchStock.b1Rem + editBranchStock.b2Rem) : 0;
                              setFormData({ ...formData, stockBoxes: b, stockUnits: typeof b === 'number' ? b * u + remUnits : '' });
                            }} 
                          />
                          <InputGroup 
                            label="Uds x Caja *" 
                            type="number" 
                            value={formData.unitsPerBox !== undefined && formData.unitsPerBox !== null ? formData.unitsPerBox.toString() : ''} 
                            onChange={v => {
                              const u = v === '' ? '' : Math.max(1, parseInt(v) || 1);
                              const cost = typeof formData.costPriceBox === 'number' ? formData.costPriceBox : 0;
                              const boxes = typeof formData.stockBoxes === 'number' ? formData.stockBoxes : 0;
                              const newCostUnit = typeof u === 'number' && u > 0 ? parseFloat((cost / u).toFixed(2)) : '';
                              const pctUnit = typeof formData.profitMarginUnitPercent === 'number' ? formData.profitMarginUnitPercent : (typeof formData.profitMarginPercent === 'number' ? formData.profitMarginPercent : 50);
                              const newPriceUnit = typeof newCostUnit === 'number' ? parseFloat((newCostUnit * (1 + pctUnit / 100)).toFixed(2)) : '';
                              let nextTotalUnits: number | '' = typeof u === 'number' ? boxes * u : '';
                              if (editingMed && typeof u === 'number' && u > 0) {
                                const clampedB1Rem = Math.min(editBranchStock.b1Rem, Math.max(0, u - 1));
                                const clampedB2Rem = Math.min(editBranchStock.b2Rem, Math.max(0, u - 1));
                                const b1Main = typeof editBranchStock.b1 === 'number' ? Math.max(0, editBranchStock.b1) : 0;
                                const b2Main = typeof editBranchStock.b2 === 'number' ? Math.max(0, editBranchStock.b2) : 0;
                                setEditBranchStock({ ...editBranchStock, b1Rem: clampedB1Rem, b2Rem: clampedB2Rem });
                                nextTotalUnits = (b1Main + b2Main) * u + clampedB1Rem + clampedB2Rem;
                              }
                              setFormData({ 
                                ...formData, 
                                unitsPerBox: u, 
                                stockUnits: nextTotalUnits, 
                                costPriceUnit: newCostUnit, 
                                priceUnit: newPriceUnit 
                              });
                            }} 
                          />
                          <InputGroup 
                            label="⚠️ Stock Mínimo (Cajas Alarma) *" 
                            type="number" 
                            value={formData.minStock !== undefined && formData.minStock !== null ? formData.minStock.toString() : ''} 
                            onChange={v => {
                              const minVal = v === '' ? '' : Math.max(0, parseInt(v) || 0);
                              setFormData({ ...formData, minStock: minVal });
                            }} 
                          />
                          <InputGroup 
                            label="Stock Máximo (Cajas)" 
                            type="number" 
                            value={formData.maxStock !== undefined && formData.maxStock !== null ? formData.maxStock.toString() : ''} 
                            onChange={v => {
                              const maxVal = v === '' ? '' : Math.max(0, parseInt(v) || 0);
                              setFormData({ ...formData, maxStock: maxVal });
                            }} 
                          />
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-200">
                          <InputGroup 
                            label={`Costo Compra x Caja (${currencySymbol})`} 
                            type="number" 
                            step="0.1" 
                            value={formData.costPriceBox !== undefined && formData.costPriceBox !== null ? formData.costPriceBox.toString() : ''} 
                            onChange={v => {
                              const cost = v === '' ? '' : parseFloat(v);
                              const profitBox = typeof formData.profitMarginPercent === 'number' ? formData.profitMarginPercent : 50;
                              const profitUnit = typeof formData.profitMarginUnitPercent === 'number' ? formData.profitMarginUnitPercent : profitBox;
                              const u = typeof formData.unitsPerBox === 'number' ? formData.unitsPerBox : 1;
                              const newCostUnit = typeof cost === 'number' ? parseFloat((cost / u).toFixed(2)) : '';
                              const pb = typeof cost === 'number' ? parseFloat((cost * (1 + profitBox / 100)).toFixed(2)) : '';
                              const pu = typeof newCostUnit === 'number' ? parseFloat((newCostUnit * (1 + profitUnit / 100)).toFixed(2)) : '';
                              setFormData({ 
                                ...formData, 
                                costPriceBox: cost, 
                                costPriceUnit: newCostUnit, 
                                priceBox: pb, 
                                priceUnit: pu 
                              });
                            }} 
                          />
                          <InputGroup 
                            label={`Costo Compra x 1 Ud (${currencySymbol})`} 
                            type="number" 
                            step="0.05" 
                            value={formData.costPriceUnit !== undefined && formData.costPriceUnit !== null ? formData.costPriceUnit.toString() : ''} 
                            onChange={v => {
                              const costUnit = v === '' ? '' : parseFloat(v);
                              const u = typeof formData.unitsPerBox === 'number' ? formData.unitsPerBox : 1;
                              const newCostBox = typeof costUnit === 'number' ? parseFloat((costUnit * u).toFixed(2)) : '';
                              const profitBox = typeof formData.profitMarginPercent === 'number' ? formData.profitMarginPercent : 50;
                              const profitUnit = typeof formData.profitMarginUnitPercent === 'number' ? formData.profitMarginUnitPercent : profitBox;
                              const pb = typeof newCostBox === 'number' ? parseFloat((newCostBox * (1 + profitBox / 100)).toFixed(2)) : '';
                              const pu = typeof costUnit === 'number' ? parseFloat((costUnit * (1 + profitUnit / 100)).toFixed(2)) : '';
                              setFormData({ 
                                ...formData, 
                                costPriceUnit: costUnit, 
                                costPriceBox: newCostBox, 
                                priceBox: pb, 
                                priceUnit: pu 
                              });
                            }} 
                          />
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-200">
                          <InputGroup 
                            label="% Ganancia Caja" 
                            type="number" 
                            step="0.5" 
                            value={formData.profitMarginPercent !== undefined && formData.profitMarginPercent !== null ? formData.profitMarginPercent.toString() : ''} 
                            onChange={v => {
                              const profit = v === '' ? '' : parseFloat(v);
                              const cost = typeof formData.costPriceBox === 'number' ? formData.costPriceBox : 0;
                              const pb = (typeof profit === 'number' && cost > 0) ? parseFloat((cost * (1 + profit / 100)).toFixed(2)) : formData.priceBox;
                              setFormData({ 
                                ...formData, 
                                profitMarginPercent: profit, 
                                priceBox: pb 
                              });
                            }} 
                          />
                          <InputGroup 
                            label={`P. Venta x Caja (${currencySymbol})`} 
                            type="number" 
                            step="0.01" 
                            value={formData.priceBox !== undefined && formData.priceBox !== null ? formData.priceBox.toString() : ''} 
                            onChange={v => {
                              const pb = v === '' ? '' : parseFloat(v);
                              const cost = typeof formData.costPriceBox === 'number' ? formData.costPriceBox : 0;
                              const profit = (typeof pb === 'number' && cost > 0) ? parseFloat((((pb - cost) / cost) * 100).toFixed(1)) : 0;
                              setFormData({ 
                                ...formData, 
                                priceBox: pb, 
                                profitMarginPercent: profit 
                              });
                            }} 
                          />
                          <InputGroup 
                            label="% Ganancia x Ud" 
                            type="number" 
                            step="0.5" 
                            value={formData.profitMarginUnitPercent !== undefined && formData.profitMarginUnitPercent !== null ? formData.profitMarginUnitPercent.toString() : (formData.profitMarginPercent !== undefined && formData.profitMarginPercent !== null ? formData.profitMarginPercent.toString() : '')} 
                            onChange={v => {
                              const profitUnit = v === '' ? '' : parseFloat(v);
                              const u = typeof formData.unitsPerBox === 'number' ? formData.unitsPerBox : 1;
                              const costUnit = typeof formData.costPriceUnit === 'number' ? formData.costPriceUnit : ((typeof formData.costPriceBox === 'number' ? formData.costPriceBox : 0) / u);
                              const pu = (typeof profitUnit === 'number' && costUnit > 0) ? parseFloat((costUnit * (1 + profitUnit / 100)).toFixed(2)) : formData.priceUnit;
                              setFormData({ 
                                ...formData, 
                                profitMarginUnitPercent: profitUnit, 
                                priceUnit: pu 
                              });
                            }} 
                          />
                          <InputGroup 
                            label={`P. Venta x Ud (${currencySymbol})`} 
                            type="number" 
                            step="0.01" 
                            value={formData.priceUnit !== undefined && formData.priceUnit !== null ? formData.priceUnit.toString() : ''} 
                            onChange={v => {
                              const pu = v === '' ? '' : parseFloat(v);
                              const u = typeof formData.unitsPerBox === 'number' ? formData.unitsPerBox : 1;
                              const costUnit = typeof formData.costPriceUnit === 'number' ? formData.costPriceUnit : ((typeof formData.costPriceBox === 'number' ? formData.costPriceBox : 0) / u);
                              const profitUnit = (typeof pu === 'number' && costUnit > 0) ? parseFloat((((pu - costUnit) / costUnit) * 100).toFixed(1)) : 0;
                              setFormData({ 
                                ...formData, 
                                priceUnit: pu, 
                                profitMarginUnitPercent: profitUnit 
                              });
                            }} 
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex items-center gap-3 p-3 bg-amber-50 rounded-xl border border-amber-200">
                      <input 
                        type="checkbox" 
                        id="isControlledModal"
                        checked={formData.isControlled}
                        onChange={e => setFormData({...formData, isControlled: e.target.checked})}
                        className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                      />
                      <label htmlFor="isControlledModal" className="text-xs font-bold text-amber-900 cursor-pointer">
                        Medicamento Controlado / Psicotrópico (Requiere receta médica para la venta)
                      </label>
                    </div>

                    {/* Lotes in Detailed Mode */}
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">
                        Lote, Fecha de Emisión y Vencimiento
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                        <InputGroup 
                          label="N° Lote *" 
                          value={formData.batches?.[0]?.lotNumber} 
                          onChange={v => {
                            const b = [...(formData.batches || [{ lotNumber: '', issueDate: getTodayISO(), expiryDate: '', quantity: 0 }])];
                            b[0] = { ...b[0], lotNumber: v };
                            setFormData({ ...formData, batches: b });
                          }} 
                        />
                        <InputGroup 
                          label="Fecha de Emisión" 
                          type="date"
                          value={formData.batches?.[0]?.issueDate || ''} 
                          onChange={v => {
                            const b = [...(formData.batches || [{ lotNumber: '', issueDate: '', expiryDate: '', quantity: 0 }])];
                            b[0] = { ...b[0], issueDate: v };
                            setFormData({ ...formData, batches: b });
                          }} 
                        />
                        <InputGroup 
                          label="Fecha de Vencimiento *" 
                          type="date"
                          value={formData.batches?.[0]?.expiryDate} 
                          onChange={v => {
                            const b = [...(formData.batches || [{ lotNumber: '', issueDate: getTodayISO(), expiryDate: '', quantity: 0 }])];
                            b[0] = { ...b[0], expiryDate: v };
                            setFormData({ ...formData, batches: b });
                          }} 
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Modal Actions */}
              <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-end gap-2.5 shrink-0">
                <button 
                  type="button" 
                  onClick={() => setIsModalOpen(false)} 
                  className="w-full sm:w-auto px-4 py-2.5 text-xs font-bold text-slate-500 hover:text-slate-800 transition-colors"
                >
                  Cancelar
                </button>

                {!editingMed && (
                  <button
                    type="button"
                    onClick={() => handleSaveModal(true)}
                    className="w-full sm:w-auto px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl border border-slate-300 transition-all flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Guardar y Agregar Siguiente (+)</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleSaveModal(false)}
                  className="w-full sm:w-auto px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-xl shadow-lg shadow-emerald-600/20 transition-all active:scale-95"
                >
                  {editingMed ? 'Actualizar Producto' : 'Guardar Medicamento'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL DE REABASTECIMIENTO RÁPIDO PARA PRODUCTO EXISTENTE */}
        {restockMed && (
          <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in duration-200">
            <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden border border-slate-100 flex flex-col max-h-[92dvh] animate-in zoom-in-95 duration-200">
              <div className="p-4 bg-emerald-600 text-white flex justify-between items-center shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-1.5 bg-white/20 rounded-lg shrink-0">
                    <Plus className="w-4 h-4 text-white" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-black">Entrada Rápida de Stock</h3>
                    <p className="text-[10px] text-emerald-100 font-bold truncate max-w-[240px]">
                      {restockMed.name}
                    </p>
                  </div>
                </div>
                <button onClick={() => setRestockMed(null)} className="text-white/80 hover:text-white p-1">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
                {(() => {
                  const s1 = getMedBranchStock(restockMed, 1);
                  const s2 = getMedBranchStock(restockMed, 2);
                  const isUnit = Boolean(restockMed.isUnitOnly || restockMed.unitsPerBox === 1);
                  return (
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-2">
                      <div className="flex justify-between">
                        <span className="text-slate-500 font-bold">Stock Total Actual:</span>
                        <span className="font-black text-slate-800">
                          {isUnit
                            ? `${restockMed.stockUnits} unidades`
                            : `${restockMed.stockBoxes} cajas (${restockMed.stockUnits} uds)`}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-200">
                        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                          <span className="text-[9px] font-black text-emerald-700 uppercase block">{WAREHOUSE_SUCURSAL_1}</span>
                          <span className="text-xs font-black text-emerald-900">
                            {isUnit ? `${s1.units} uds` : `${s1.boxes} cajas (${s1.units}u)`}
                          </span>
                        </div>
                        <div className="bg-purple-50 border border-purple-200 rounded-lg px-2.5 py-1.5">
                          <span className="text-[9px] font-black text-purple-700 uppercase block">{WAREHOUSE_SUCURSAL_2}</span>
                          <span className="text-xs font-black text-purple-900">
                            {isUnit ? `${s2.units} uds` : `${s2.boxes} cajas (${s2.units}u)`}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Selector de Almacén de Destino */}
                <div>
                  <label className="text-xs font-black text-slate-700 uppercase tracking-wider block mb-1.5">
                    Almacén de Destino:
                  </label>
                  <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setRestockWarehouse(WAREHOUSE_SUCURSAL_1)}
                      className={`py-2 px-2 rounded-lg text-[11px] font-black transition-all flex items-center justify-center gap-1 ${
                        restockWarehouse === WAREHOUSE_SUCURSAL_1
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Warehouse className="w-3.5 h-3.5" />
                      <span>Alm. Sucursal 1</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRestockWarehouse(WAREHOUSE_SUCURSAL_2)}
                      className={`py-2 px-2 rounded-lg text-[11px] font-black transition-all flex items-center justify-center gap-1 ${
                        restockWarehouse === WAREHOUSE_SUCURSAL_2
                          ? 'bg-purple-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Warehouse className="w-3.5 h-3.5" />
                      <span>Alm. Sucursal 2</span>
                    </button>
                  </div>
                </div>

                {/* Selector: Ingresar por Cajas vs Ingresar por Unidades Sueltas */}
                {!(restockMed.isUnitOnly || restockMed.unitsPerBox === 1) && (
                  <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setRestockByUnit(false)}
                      className={`py-1.5 rounded-lg text-xs font-black transition-all ${
                        !restockByUnit ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      📦 Por Cajas
                    </button>
                    <button
                      type="button"
                      onClick={() => setRestockByUnit(true)}
                      className={`py-1.5 rounded-lg text-xs font-black transition-all ${
                        restockByUnit ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      🧪 Solo Unidades
                    </button>
                  </div>
                )}

                <div>
                  <label className="text-xs font-black text-slate-700 uppercase tracking-wider block mb-1">
                    {restockByUnit ? 'Unidades Nuevas a Ingresar:' : 'Cajas Nuevas a Ingresar:'}
                  </label>
                  <DecimalInput
                    allowDecimal={false}
                    min={0}
                    value={restockBoxes !== undefined && restockBoxes !== null ? restockBoxes : ''}
                    onChangeValue={(val) => setRestockBoxes(val)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="1"
                  />
                  <span className="text-[10px] text-emerald-600 font-bold mt-1 block">
                    {restockByUnit
                      ? `Se sumarán +${Number(restockBoxes) || 0} unidades individuales.`
                      : `Equivale a +${(Number(restockBoxes) || 0) * restockMed.unitsPerBox} unidades.`}
                  </span>
                </div>

                <div>
                  <label className="text-xs font-black text-slate-700 uppercase tracking-wider block mb-1">
                    Número de Lote:
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={restockLot}
                      onChange={(e) => setRestockLot(e.target.value)}
                      className="w-full pl-3 pr-8 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setRestockLot(generateAutoLot())}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-emerald-600"
                      title="Generar lote"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-black text-slate-700 uppercase tracking-wider block mb-1">
                      Fecha de Emisión:
                    </label>
                    <input
                      type="date"
                      value={restockIssueDate}
                      onChange={(e) => setRestockIssueDate(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-black text-slate-700 uppercase tracking-wider block mb-1">
                      Fecha de Vencimiento:
                    </label>
                    <input
                      type="date"
                      value={restockExpiry}
                      onChange={(e) => setRestockExpiry(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <div className="flex gap-1.5 mt-1.5">
                      <button
                        type="button"
                        onClick={() => setRestockExpiry(getDatePlusYears(1))}
                        className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[10px] font-bold"
                      >
                        +1 Año
                      </button>
                      <button
                        type="button"
                        onClick={() => setRestockExpiry(getDatePlusYears(2))}
                        className="px-2 py-0.5 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 rounded text-[10px] font-bold"
                      >
                        +2 Años
                      </button>
                    </div>
                  </div>
                </div>

                <div className="pt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setRestockMed(null)}
                    className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmRestock}
                    className="flex-[2] py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-xl shadow-lg shadow-emerald-600/20 active:scale-95"
                  >
                    Confirmar Entrada
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VADEMÉCUM FARMACÉUTICO MODAL (+300 MEDICAMENTOS) */}
        {isVademecumModalOpen && (
          <div className="fixed inset-0 z-[160] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-white w-full max-w-4xl rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] animate-in zoom-in-95 duration-200">
              {/* Modal Header */}
              <div className="p-4 sm:p-5 bg-gradient-to-r from-purple-900 via-indigo-900 to-slate-900 text-white flex justify-between items-center shrink-0">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-purple-500 rounded-2xl shadow-lg shadow-purple-500/30">
                    <BookOpen className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-black tracking-tight">
                      Vademécum Farmacéutico (+300 Medicamentos)
                    </h2>
                    <p className="text-purple-300 text-[10px] font-bold">
                      Catálogo oficial de medicamentos listos para incorporar a tu inventario con precios y lotes sugeridos
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsVademecumModalOpen(false)} 
                  className="p-1.5 hover:bg-white/10 rounded-xl text-slate-300 hover:text-white transition-colors cursor-pointer"
                  title="Cerrar"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-4 sm:p-5 flex-1 overflow-hidden flex flex-col gap-3.5 bg-slate-50">
                {/* Stats Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
                  <div className="p-2.5 bg-white border border-slate-200 rounded-xl">
                    <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 block">Total en Catálogo</span>
                    <span className="text-base sm:text-lg font-black text-purple-700 font-mono">{VADEMECUM_RAW_CATALOG.length}</span>
                    <span className="text-[10px] text-slate-500 font-medium ml-1">medicamentos</span>
                  </div>
                  <div className="p-2.5 bg-white border border-slate-200 rounded-xl">
                    <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 block">Laboratorios</span>
                    <span className="text-base sm:text-lg font-black text-indigo-700 font-mono">{vademecumLabs.length}</span>
                    <span className="text-[10px] text-slate-500 font-medium ml-1">marcas</span>
                  </div>
                  <div className="p-2.5 bg-white border border-slate-200 rounded-xl">
                    <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 block">Stock Inicial</span>
                    <span className="text-xs font-black text-emerald-700 block mt-1">Listo (2 Sucursales)</span>
                    <span className="text-[9px] text-slate-400 font-medium">Lotes y Vto. 2028</span>
                  </div>
                  <div className="p-2.5 bg-white border border-slate-200 rounded-xl">
                    <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 block">En Inventario Actual</span>
                    <span className="text-base sm:text-lg font-black text-slate-800 font-mono">{medications.length}</span>
                    <span className="text-[10px] text-slate-500 font-medium ml-1">existentes</span>
                  </div>
                </div>

                {/* Filter and Search Bar */}
                <div className="space-y-2 shrink-0">
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="Buscar por nombre, principio activo o laboratorio en el catálogo..."
                      value={vademecumSearch}
                      onChange={(e) => setVademecumSearch(e.target.value)}
                      className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-purple-500 shadow-2xs"
                    />
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    {vademecumSearch && (
                      <button 
                        onClick={() => setVademecumSearch('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                      >
                        ×
                      </button>
                    )}
                  </div>

                  {/* Laboratory Pills */}
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
                    <button
                      type="button"
                      onClick={() => setVademecumLabFilter('ALL')}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition-all shrink-0 cursor-pointer ${
                        vademecumLabFilter === 'ALL'
                          ? 'bg-purple-600 text-white shadow-xs'
                          : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                      }`}
                    >
                      Todos ({VADEMECUM_RAW_CATALOG.length})
                    </button>
                    {vademecumLabs.map(lab => {
                      const count = VADEMECUM_RAW_CATALOG.filter(it => it.laboratory === lab).length;
                      return (
                        <button
                          key={lab}
                          type="button"
                          onClick={() => setVademecumLabFilter(lab)}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                            vademecumLabFilter === lab
                              ? 'bg-purple-600 text-white shadow-xs'
                              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                          }`}
                        >
                          {lab} ({count})
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Products Preview List */}
                <div className="flex-1 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 no-scrollbar">
                  {filteredVademecum.length === 0 ? (
                    <div className="p-8 text-center text-slate-400 text-xs font-bold">
                      No se encontraron medicamentos coincidentes con "{vademecumSearch}"
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {filteredVademecum.map((item, idx) => (
                        <div key={`${item.name}-${idx}`} className="p-2 sm:px-3 sm:py-2 flex items-center justify-between gap-2 hover:bg-purple-50/40 transition-colors rounded-xl">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-black text-slate-900 truncate">{item.name}</span>
                              <span className="px-1.5 py-0.2 rounded text-[8px] font-black uppercase tracking-wider bg-purple-100 text-purple-800 border border-purple-200">
                                {item.laboratory}
                              </span>
                              <span className="px-1.5 py-0.2 rounded text-[8px] font-black uppercase tracking-wider bg-slate-100 text-slate-600">
                                {item.isUnitOnly ? 'Unidad' : `Caja x ${item.unitsPerBox || 20}`}
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-500 font-medium truncate mt-0.5">
                              {item.genericName || item.name} • {item.category || 'Medicamento'}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="text-xs font-black font-mono text-emerald-700 block">
                              {currencySymbol}{(item.priceBox || 30).toFixed(2)}
                            </span>
                            <span className="text-[9px] text-slate-400 font-semibold">
                              {item.isUnitOnly ? 'por unidad' : 'por caja'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Modal Footer with Actions */}
              <div className="p-3.5 sm:p-4 bg-white border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2.5 sm:gap-3 shrink-0">
                <div className="text-xs text-slate-500 font-medium text-center sm:text-left">
                  <span>Mostrando <strong>{filteredVademecum.length}</strong> de <strong>{VADEMECUM_RAW_CATALOG.length}</strong> medicamentos.</span>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
                  <button
                    type="button"
                    onClick={() => setIsVademecumModalOpen(false)}
                    disabled={isImportingVademecum}
                    className="min-h-[42px] px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-all cursor-pointer"
                  >
                    Cerrar
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(`¿Estás seguro de REEMPLAZAR TODO tu inventario actual (${medications.length} productos) con los ${VADEMECUM_RAW_CATALOG.length} medicamentos del vademécum?`)) {
                        handleImportVademecum('REPLACE');
                      }
                    }}
                    disabled={isImportingVademecum}
                    className="min-h-[42px] px-3.5 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-black rounded-xl transition-all cursor-pointer"
                    title="Borra el inventario actual y carga este catálogo limpio"
                  >
                    Reemplazar Todo
                  </button>

                  <button
                    type="button"
                    onClick={() => handleImportVademecum('APPEND')}
                    disabled={isImportingVademecum}
                    className="col-span-2 sm:col-span-1 min-h-[44px] px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white text-xs font-black rounded-xl shadow-lg shadow-purple-600/30 transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Incorporar al Inventario (+{VADEMECUM_RAW_CATALOG.length} Meds)</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SMART EXCEL IMPORT WIZARD MODAL (2-Column / Custom 2,000+ Products) */}
        {smartExcelWizard.isOpen && (
          <ExcelImportModal
            isOpen={smartExcelWizard.isOpen}
            fileName={smartExcelWizard.fileName}
            sheets={smartExcelWizard.sheets}
            existingCount={medications.length}
            currencySymbol={currencySymbol}
            primaryBranchName={pharmacyInfo?.commercialName || 'Sucursal Central (Principal)'}
            secondaryBranchName="Sucursal 2 (Norte)"
            onClose={() => setSmartExcelWizard({ isOpen: false, fileName: '', sheets: [] })}
            onConfirmImport={handleConfirmSmartExcelImport}
          />
        )}
      </div>
    </div>
  );
};

interface InputGroupProps {
  label: string;
  value: string | undefined;
  onChange: (val: string) => void;
  type?: string;
  step?: string;
  placeholder?: string;
}

const InputGroup: React.FC<InputGroupProps> = ({ label, value, onChange, type = "text", step, placeholder }) => {
  const isNumber = type === 'number';
  const allowDec = step ? step.includes('.') : false;
  return (
    <div className="flex flex-col gap-1">
      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">{label}</label>
      {isNumber ? (
        <DecimalInput
          allowDecimal={allowDec}
          min={label.includes('%') ? -100 : 0}
          value={value !== undefined && value !== null && value !== '' ? Number(String(value).replace(',', '.')) : ''}
          placeholder={placeholder}
          onChangeValue={(val) => onChange(val === '' ? '' : String(val))}
          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 text-xs font-bold text-slate-700 transition-all placeholder:text-slate-300"
        />
      ) : (
        <input 
          type={type} 
          step={step}
          value={value !== undefined && value !== null ? value : ''} 
          placeholder={placeholder}
          onChange={e => onChange(e.target.value)}
          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 text-xs font-bold text-slate-700 transition-all placeholder:text-slate-300" 
        />
      )}
    </div>
  );
};

export default InventoryManager;
