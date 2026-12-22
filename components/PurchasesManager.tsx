import React, { useState, useMemo } from 'react';
import {
  ShoppingBag, Plus, Search, Filter,
  Warehouse, CheckCircle2, Clock, Ban, FileText,
  Eye, Download, X, Trash2, Pill, User as UserIcon, Building2, PackageCheck, Pencil, Calendar
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { Purchase, Supplier, Medication, PurchaseItem, PurchaseStatus } from '@/types';
import {
  WAREHOUSE_SUCURSAL_1,
  WAREHOUSE_SUCURSAL_2,
  WAREHOUSE_OPTIONS,
  isBranch2Name,
  normalizeWarehouseLabel,
  getMedBranchStock
} from '@/constants';
import DecimalInput from '@/components/ui/DecimalInput';
import { motion, AnimatePresence } from 'motion/react';

interface PurchasesManagerProps {
  purchases: Purchase[];
  suppliers: Supplier[];
  medications: Medication[];
  onRegister: (purchase: Purchase) => void;
  onUpdatePurchase?: (purchase: Purchase) => void;
  onDeletePurchase?: (purchaseId: string) => void;
  onUpdateStatus?: (purchaseId: string, status: PurchaseStatus) => void;
  currencySymbol: string;
}

interface PurchaseItemDraft {
  medicationId: string;
  quantity: number | '';
  costPrice: number | '';
  lotNumber: string;
  issueDate: string;
  expiryDate: string;
  isUnitPurchase: boolean;
}

const getTodayISO = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const toInputDateValue = (raw?: string): string => {
  if (!raw) return getTodayISO();
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) return trimmed.slice(0, 10);
  // Handle DD/MM/YYYY or D/M/YYYY
  const slashMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    const day = slashMatch[1].padStart(2, '0');
    const month = slashMatch[2].padStart(2, '0');
    const year = slashMatch[3];
    return `${year}-${month}-${day}`;
  }
  return getTodayISO();
};

const formatMoney = (value?: number | null): string => {
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(2) : '0.00';
};

const formatBranchStockFull = (med: Medication, branchNum: 1 | 2): string => {
  const stock = getMedBranchStock(med, branchNum);
  const isUnitOnly = Boolean(med.isUnitOnly || med.unitsPerBox === 1);
  if (isUnitOnly) {
    return `${stock.units} ${stock.units === 1 ? 'unidad' : 'unidades'}`;
  }
  return `${stock.boxes} ${stock.boxes === 1 ? 'caja' : 'cajas'} (${stock.units} uds.)`;
};

const formatBranchStockCompact = (med: Medication, branchNum: 1 | 2): string => {
  const stock = getMedBranchStock(med, branchNum);
  const isUnitOnly = Boolean(med.isUnitOnly || med.unitsPerBox === 1);
  if (isUnitOnly) {
    return `${stock.units}u`;
  }
  return `${stock.boxes}c (${stock.units}u)`;
};

const PurchasesManager: React.FC<PurchasesManagerProps> = ({
  purchases,
  suppliers,
  medications,
  onRegister,
  onUpdatePurchase,
  onDeletePurchase,
  onUpdateStatus,
  currencySymbol
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState<'ALL' | 'SUCURSAL_1' | 'SUCURSAL_2'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | PurchaseStatus>('ALL');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingPurchaseId, setEditingPurchaseId] = useState<string | null>(null);
  const [selectedPurchase, setSelectedPurchase] = useState<Purchase | null>(null);

  const createEmptyPurchase = (): Partial<Purchase> => ({
    invoiceNumber: '',
    supplierId: '',
    warehouseName: WAREHOUSE_SUCURSAL_1,
    status: 'Completado',
    items: [],
    total: 0,
    registrationDate: getTodayISO(),
    invoiceDate: getTodayISO()
  });

  const createEmptyItemDraft = (defaultIssueDate?: string): PurchaseItemDraft => ({
    medicationId: '',
    quantity: 1,
    costPrice: '',
    lotNumber: '',
    issueDate: defaultIssueDate || getTodayISO(),
    expiryDate: '',
    isUnitPurchase: true
  });

  const [newPurchase, setNewPurchase] = useState<Partial<Purchase>>(createEmptyPurchase);
  const [newItem, setNewItem] = useState<PurchaseItemDraft>(createEmptyItemDraft);

  const selectedMedForItem = useMemo(
    () => medications.find(m => m.id === newItem.medicationId) || null,
    [medications, newItem.medicationId]
  );

  const selectedTargetBranchNum: 1 | 2 = isBranch2Name(newPurchase.warehouseName) ? 2 : 1;

  const openCreateModal = () => {
    setEditingPurchaseId(null);
    setNewPurchase(createEmptyPurchase());
    setNewItem(createEmptyItemDraft());
    setIsFormOpen(true);
  };

  const openEditModal = (purchase: Purchase) => {
    setEditingPurchaseId(purchase.id);
    setNewPurchase({
      ...purchase,
      warehouseName: normalizeWarehouseLabel(purchase.warehouseName),
      registrationDate: toInputDateValue(purchase.registrationDate || purchase.timestamp),
      invoiceDate: toInputDateValue(purchase.invoiceDate || purchase.registrationDate || purchase.timestamp),
      items: (purchase.items || []).map(it => ({ ...it }))
    });
    setNewItem(createEmptyItemDraft(toInputDateValue(purchase.invoiceDate || purchase.registrationDate || purchase.timestamp)));
    setSelectedPurchase(null);
    setIsFormOpen(true);
  };

  const closeFormModal = () => {
    setIsFormOpen(false);
    setEditingPurchaseId(null);
  };

  const handleAddItem = () => {
    const qtyNum = Number(newItem.quantity);
    const costNum = Number(newItem.costPrice);

    if (
      !newItem.medicationId ||
      newItem.quantity === '' ||
      !Number.isFinite(qtyNum) ||
      qtyNum <= 0 ||
      newItem.costPrice === '' ||
      !Number.isFinite(costNum) ||
      costNum <= 0 ||
      !newItem.lotNumber.trim() ||
      !newItem.expiryDate
    ) {
      alert('Por favor complete todos los campos del producto (cantidad y costo mayores a 0, lote y vencimiento).');
      return;
    }

    const medication = medications.find(m => m.id === newItem.medicationId);
    if (!medication) return;

    const resolvedIssueDate = newItem.issueDate || newPurchase.invoiceDate || getTodayISO();
    if (resolvedIssueDate && newItem.expiryDate && resolvedIssueDate > newItem.expiryDate) {
      alert('La Fecha de Emisión del lote no puede ser posterior a la Fecha de Vencimiento.');
      return;
    }

    const subtotal = parseFloat((qtyNum * costNum).toFixed(2));
    const item: PurchaseItem = {
      medicationId: medication.id,
      medicationName: medication.name,
      quantity: qtyNum,
      costPrice: parseFloat(costNum.toFixed(2)),
      lotNumber: newItem.lotNumber.trim(),
      issueDate: resolvedIssueDate,
      expiryDate: newItem.expiryDate,
      subtotal,
      isUnitPurchase: Boolean(newItem.isUnitPurchase || medication.isUnitOnly || medication.unitsPerBox === 1)
    };

    setNewPurchase(prev => {
      const updatedItems = [...(prev.items || []), item];
      const updatedTotal = parseFloat(
        updatedItems.reduce((sum, it) => sum + (Number(it.subtotal) || 0), 0).toFixed(2)
      );
      return {
        ...prev,
        items: updatedItems,
        total: updatedTotal
      };
    });

    setNewItem(createEmptyItemDraft(newPurchase.invoiceDate || getTodayISO()));
  };

  const handleUpdateDraftItemField = (
    index: number,
    field: 'quantity' | 'costPrice',
    val: number | ''
  ) => {
    setNewPurchase(prev => {
      const items = [...(prev.items || [])];
      const current = items[index];
      if (!current) return prev;
      const numericVal = val === '' ? 0 : Number(val);
      const nextQty = field === 'quantity' ? numericVal : current.quantity;
      const nextCost = field === 'costPrice' ? numericVal : current.costPrice;
      const nextSubtotal = parseFloat(((Number(nextQty) || 0) * (Number(nextCost) || 0)).toFixed(2));
      items[index] = {
        ...current,
        quantity: nextQty,
        costPrice: nextCost,
        subtotal: nextSubtotal
      };
      const updatedTotal = parseFloat(
        items.reduce((sum, it) => sum + (Number(it.subtotal) || 0), 0).toFixed(2)
      );
      return { ...prev, items, total: updatedTotal };
    });
  };

  const handleRemoveItem = (index: number) => {
    setNewPurchase(prev => {
      const updatedItems = (prev.items || []).filter((_, i) => i !== index);
      const updatedTotal = parseFloat(
        updatedItems.reduce((sum, it) => sum + (Number(it.subtotal) || 0), 0).toFixed(2)
      );
      return {
        ...prev,
        items: updatedItems,
        total: updatedTotal
      };
    });
  };

  const handleSubmitPurchase = () => {
    if (!newPurchase.invoiceNumber?.trim() || !newPurchase.supplierId || !newPurchase.items?.length) {
      alert('Por favor complete Nº de factura, proveedor y añada al menos un producto.');
      return;
    }

    const hasInvalidItem = newPurchase.items.some(
      it => !it.quantity || it.quantity <= 0 || !it.costPrice || it.costPrice <= 0
    );
    if (hasInvalidItem) {
      alert('Todos los productos deben tener cantidad y costo mayores a 0.');
      return;
    }

    const supplier = suppliers.find(s => s.id === newPurchase.supplierId);
    const chosenWarehouse = normalizeWarehouseLabel(newPurchase.warehouseName);
    const regDate = newPurchase.registrationDate || getTodayISO();
    const invDate = newPurchase.invoiceDate || regDate;
    const computedTotal = parseFloat(
      newPurchase.items.reduce((sum, it) => sum + (Number(it.subtotal) || 0), 0).toFixed(2)
    );

    if (editingPurchaseId) {
      const existing = purchases.find(p => p.id === editingPurchaseId);
      const updatedPurchase: Purchase = {
        id: editingPurchaseId,
        timestamp: existing?.timestamp || new Date().toISOString(),
        invoiceNumber: newPurchase.invoiceNumber.trim(),
        supplierId: newPurchase.supplierId,
        supplierName: supplier?.name || existing?.supplierName || 'Desconocido',
        warehouseName: chosenWarehouse,
        total: computedTotal,
        status: (newPurchase.status as PurchaseStatus) || 'Completado',
        items: newPurchase.items,
        registrationDate: regDate,
        invoiceDate: invDate
      };
      onUpdatePurchase?.(updatedPurchase);
      closeFormModal();
      return;
    }

    const completedPurchase: Purchase = {
      id: `C-${Date.now().toString().slice(-6)}`,
      timestamp: new Date().toISOString(),
      invoiceNumber: newPurchase.invoiceNumber.trim(),
      supplierId: newPurchase.supplierId,
      supplierName: supplier?.name || 'Desconocido',
      warehouseName: chosenWarehouse,
      total: computedTotal,
      status: (newPurchase.status as PurchaseStatus) || 'Completado',
      items: newPurchase.items,
      registrationDate: regDate,
      invoiceDate: invDate
    };

    onRegister(completedPurchase);
    closeFormModal();
    setNewPurchase(createEmptyPurchase());
    setNewItem(createEmptyItemDraft());
  };

  const handleDeleteClick = (purchase: Purchase) => {
    if (!onDeletePurchase) return;
    const whLabel = normalizeWarehouseLabel(purchase.warehouseName);
    const stockNote =
      purchase.status === 'Completado'
        ? `\n\nComo esta compra estaba Completada, se descontará automáticamente el stock ingresado en ${whLabel}.`
        : '';
    if (confirm(`¿Eliminar la compra #${purchase.invoiceNumber} (${purchase.supplierName})?${stockNote}`)) {
      onDeletePurchase(purchase.id);
      if (selectedPurchase?.id === purchase.id) {
        setSelectedPurchase(null);
      }
    }
  };

  const filteredPurchases = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return purchases.filter(p => {
      const normalizedWh = normalizeWarehouseLabel(p.warehouseName);
      const isSuc2 = isBranch2Name(p.warehouseName);

      if (warehouseFilter === 'SUCURSAL_1' && isSuc2) return false;
      if (warehouseFilter === 'SUCURSAL_2' && !isSuc2) return false;
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;

      if (!q) return true;
      return (
        p.invoiceNumber.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q) ||
        normalizedWh.toLowerCase().includes(q)
      );
    });
  }, [purchases, searchTerm, warehouseFilter, statusFilter]);

  const stats = useMemo(() => {
    const suc1Purchases = purchases.filter(p => !isBranch2Name(p.warehouseName));
    const suc2Purchases = purchases.filter(p => isBranch2Name(p.warehouseName));
    return {
      total: purchases.length,
      completed: purchases.filter(p => p.status === 'Completado').length,
      pending: purchases.filter(p => p.status === 'Pendiente').length,
      canceled: purchases.filter(p => p.status === 'Cancelado').length,
      suc1Count: suc1Purchases.length,
      suc1Total: suc1Purchases
        .filter(p => p.status !== 'Cancelado')
        .reduce((sum, p) => sum + (p.total || 0), 0),
      suc2Count: suc2Purchases.length,
      suc2Total: suc2Purchases
        .filter(p => p.status !== 'Cancelado')
        .reduce((sum, p) => sum + (p.total || 0), 0)
    };
  }, [purchases]);

  const handleExportExcel = () => {
    const rows = filteredPurchases.map(p => ({
      ID: p.id,
      Fecha_Registro: p.registrationDate,
      Fecha_Emision_Factura: p.invoiceDate || p.registrationDate,
      Factura: p.invoiceNumber,
      Proveedor: p.supplierName,
      Almacen: normalizeWarehouseLabel(p.warehouseName),
      Items: p.items.length,
      Total: formatMoney(p.total),
      Estado: p.status
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Compras');
    XLSX.writeFile(wb, `Compras_Almacenes_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleReceivePendingPurchase = (purchase: Purchase) => {
    if (!onUpdateStatus) return;
    const whLabel = normalizeWarehouseLabel(purchase.warehouseName);
    if (confirm(`¿Confirmar recepción de la compra #${purchase.invoiceNumber} e ingresar el stock a ${whLabel}?`)) {
      onUpdateStatus(purchase.id, 'Completado');
      if (selectedPurchase?.id === purchase.id) {
        setSelectedPurchase({ ...purchase, status: 'Completado' });
      }
    }
  };

  const renderWarehouseBadge = (warehouseName?: string) => {
    const isSuc2 = isBranch2Name(warehouseName);
    const label = normalizeWarehouseLabel(warehouseName);
    return (
      <span
        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-wide border ${
          isSuc2
            ? 'bg-purple-50 text-purple-700 border-purple-200'
            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
        }`}
      >
        <Warehouse className="w-2.5 h-2.5 shrink-0" />
        {label}
      </span>
    );
  };

  const renderStatusBadge = (status: PurchaseStatus) => {
    if (status === 'Completado') {
      return (
        <span className="px-2.5 py-0.5 bg-emerald-600 text-white rounded-md text-[9px] font-black inline-flex items-center gap-1 shadow-sm">
          <CheckCircle2 className="w-2.5 h-2.5" /> Completado
        </span>
      );
    }
    if (status === 'Pendiente') {
      return (
        <span className="px-2.5 py-0.5 bg-amber-500 text-white rounded-md text-[9px] font-black inline-flex items-center gap-1 shadow-sm">
          <Clock className="w-2.5 h-2.5" /> Pendiente
        </span>
      );
    }
    return (
      <span className="px-2.5 py-0.5 bg-rose-500 text-white rounded-md text-[9px] font-black inline-flex items-center gap-1 shadow-sm">
        <Ban className="w-2.5 h-2.5" /> Cancelado
      </span>
    );
  };

  return (
    <div className="p-3 md:p-4 space-y-4 pb-28 md:pb-12">
      {/* Header Section */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-blue-600/20">
            <ShoppingBag className="text-white w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl font-black text-slate-800 tracking-tight">Compras y Recepción en Almacén</h2>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
              Control de ingresos para Almacén Sucursal 1 y Almacén Sucursal 2
            </p>
          </div>
        </div>
        <button
          onClick={openCreateModal}
          className="w-full sm:w-auto min-h-[44px] bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 transition-all shadow-lg shadow-blue-600/20 active:scale-95"
        >
          <Plus className="w-3.5 h-3.5" /> Nueva Compra
        </button>
      </div>

      {/* 2-Warehouse Control Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setWarehouseFilter(prev => prev === 'SUCURSAL_1' ? 'ALL' : 'SUCURSAL_1')}
          className={`text-left p-3.5 sm:p-4 rounded-2xl border transition-all flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-3 ${
            warehouseFilter === 'SUCURSAL_1'
              ? 'bg-emerald-50 border-emerald-400 ring-2 ring-emerald-500/20 shadow-sm'
              : 'bg-white border-slate-200 hover:border-emerald-300 shadow-sm'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-xs font-black text-slate-800 uppercase">{WAREHOUSE_SUCURSAL_1}</p>
                {warehouseFilter === 'SUCURSAL_1' && (
                  <span className="text-[9px] font-black bg-emerald-600 text-white px-1.5 py-0.5 rounded">Filtrado</span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 font-bold">
                {stats.suc1Count} {stats.suc1Count === 1 ? 'compra registrada' : 'compras registradas'}
              </p>
            </div>
          </div>
          <div className="text-right shrink-0">
            <span className="text-[9px] font-black text-slate-400 uppercase block">Invertido</span>
            <span className="text-base font-black text-emerald-700 font-mono">
              {currencySymbol} {formatMoney(stats.suc1Total)}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setWarehouseFilter(prev => prev === 'SUCURSAL_2' ? 'ALL' : 'SUCURSAL_2')}
          className={`text-left p-3.5 sm:p-4 rounded-2xl border transition-all flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-3 ${
            warehouseFilter === 'SUCURSAL_2'
              ? 'bg-purple-50 border-purple-400 ring-2 ring-purple-500/20 shadow-sm'
              : 'bg-white border-slate-200 hover:border-purple-300 shadow-sm'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
              <Warehouse className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-xs font-black text-slate-800 uppercase">{WAREHOUSE_SUCURSAL_2}</p>
                {warehouseFilter === 'SUCURSAL_2' && (
                  <span className="text-[9px] font-black bg-purple-600 text-white px-1.5 py-0.5 rounded">Filtrado</span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 font-bold">
                {stats.suc2Count} {stats.suc2Count === 1 ? 'compra registrada' : 'compras registradas'}
              </p>
            </div>
          </div>
          <div className="text-right shrink-0">
            <span className="text-[9px] font-black text-slate-400 uppercase block">Invertido</span>
            <span className="text-base font-black text-purple-700 font-mono">
              {currencySymbol} {formatMoney(stats.suc2Total)}
            </span>
          </div>
        </button>
      </div>

      {/* Filters Card */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="bg-blue-700 px-4 py-2 flex justify-between items-center text-white">
          <div className="flex items-center gap-2">
            <Filter className="w-3.5 h-3.5" />
            <span className="text-[10px] font-black uppercase tracking-widest">Filtros por Almacén y Búsqueda</span>
          </div>
          {(warehouseFilter !== 'ALL' || statusFilter !== 'ALL' || searchTerm) && (
            <button
              type="button"
              onClick={() => {
                setWarehouseFilter('ALL');
                setStatusFilter('ALL');
                setSearchTerm('');
              }}
              className="text-[10px] font-black uppercase tracking-wider bg-white/15 hover:bg-white/25 px-2.5 py-0.5 rounded transition-colors"
            >
              Limpiar
            </button>
          )}
        </div>
        <div className="p-3 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="relative md:col-span-5">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-3.5 h-3.5" />
            <input
              type="text"
              placeholder="Buscar Nº de factura, proveedor o almacén..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold focus:ring-2 focus:ring-blue-500/20 outline-none transition-all"
            />
          </div>

          <div className="md:col-span-4 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setWarehouseFilter('ALL')}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider whitespace-nowrap transition-all ${
                warehouseFilter === 'ALL'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Todos ({stats.total})
            </button>
            <button
              type="button"
              onClick={() => setWarehouseFilter('SUCURSAL_1')}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider whitespace-nowrap transition-all ${
                warehouseFilter === 'SUCURSAL_1'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
              }`}
            >
              Sucursal 1 ({stats.suc1Count})
            </button>
            <button
              type="button"
              onClick={() => setWarehouseFilter('SUCURSAL_2')}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider whitespace-nowrap transition-all ${
                warehouseFilter === 'SUCURSAL_2'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100'
              }`}
            >
              Sucursal 2 ({stats.suc2Count})
            </button>
          </div>

          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value as any)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 outline-none"
            >
              <option value="ALL">Estado: Todos</option>
              <option value="Completado">Completados ({stats.completed})</option>
              <option value="Pendiente">Pendientes ({stats.pending})</option>
              <option value="Cancelado">Cancelados ({stats.canceled})</option>
            </select>
          </div>
        </div>
      </div>

      {/* Stats and Action Row */}
      <div className="flex flex-col lg:flex-row justify-between items-center gap-4">
        <div className="flex flex-wrap gap-4">
          <div className="flex items-center gap-2">
            <div className="w-5 h-5 bg-blue-600 rounded-full flex items-center justify-center">
              <span className="text-[10px] text-white font-bold">i</span>
            </div>
            <span className="text-xs font-bold text-slate-600">Mostrando: <span className="font-black text-slate-800">{filteredPurchases.length} compras</span></span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-5 h-5 bg-emerald-500 rounded-full flex items-center justify-center">
              <CheckCircle2 className="w-3.5 h-3.5 text-white" />
            </div>
            <span className="text-xs font-bold text-slate-600">Completadas: <span className="font-black text-slate-800">{stats.completed}</span></span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-5 h-5 bg-amber-500 rounded-full flex items-center justify-center">
              <Clock className="w-3.5 h-3.5 text-white" />
            </div>
            <span className="text-xs font-bold text-slate-600">Pendientes: <span className="font-black text-slate-800">{stats.pending}</span></span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-5 h-5 bg-rose-400 rounded-full flex items-center justify-center">
              <Ban className="w-3.5 h-3.5 text-white" />
            </div>
            <span className="text-xs font-bold text-slate-600">Canceladas: <span className="font-black text-slate-800">{stats.canceled}</span></span>
          </div>
        </div>
        <div className="flex gap-2 w-full lg:w-auto">
          <button
            type="button"
            onClick={handleExportExcel}
            className="flex-1 lg:flex-none min-h-[42px] flex items-center justify-center gap-2 px-4 py-2 border border-slate-200 bg-white text-emerald-600 rounded-lg text-[9px] font-black uppercase tracking-widest hover:bg-slate-50 transition-all shadow-sm"
          >
            <Download className="w-3 h-3" /> Exportar Excel
          </button>
        </div>
      </div>

      {/* Mobile Purchase Cards (< md) */}
      <div className="md:hidden space-y-2.5">
        {filteredPurchases.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-400 text-xs font-bold">
            No se encontraron compras registradas
          </div>
        ) : (
          filteredPurchases.map((purchase) => (
            <div
              key={`mob-p-${purchase.id}`}
              onClick={() => setSelectedPurchase(purchase)}
              className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5 active:bg-slate-50 cursor-pointer"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <span className="text-[10px] font-black text-blue-700 uppercase">Fact. #{purchase.invoiceNumber}</span>
                  <p className="text-sm font-black text-slate-800 uppercase truncate">{purchase.supplierName}</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {renderWarehouseBadge(purchase.warehouseName)}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-slate-500 font-bold">
                    <span>Reg: {purchase.registrationDate}</span>
                    {purchase.invoiceDate && <span>Fact: {purchase.invoiceDate}</span>}
                  </div>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <span className="text-sm font-black text-blue-700 font-mono tabular-nums block">
                    {currencySymbol} {formatMoney(purchase.total)}
                  </span>
                  {renderStatusBadge(purchase.status)}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                {purchase.status === 'Pendiente' && onUpdateStatus && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleReceivePendingPurchase(purchase);
                    }}
                    className="flex-1 min-h-[38px] px-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1"
                  >
                    <PackageCheck className="w-3.5 h-3.5" />
                    Recibir
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedPurchase(purchase);
                  }}
                  className="flex-1 min-h-[38px] px-2.5 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-[10px] font-black uppercase flex items-center justify-center gap-1"
                >
                  <Eye className="w-3.5 h-3.5" /> Ver
                </button>
                {onUpdatePurchase && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openEditModal(purchase);
                    }}
                    className="flex-1 min-h-[38px] px-2.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-[10px] font-black uppercase flex items-center justify-center gap-1"
                  >
                    <Pencil className="w-3.5 h-3.5" /> Editar
                  </button>
                )}
                {onDeletePurchase && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteClick(purchase);
                    }}
                    className="min-h-[38px] px-3 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-[10px] font-black uppercase flex items-center justify-center gap-1"
                    title="Eliminar compra"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Table Section (>= md) */}
      <div className="hidden md:block bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden mb-10">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="px-4 py-2 text-[10px] font-black text-blue-700 uppercase tracking-widest text-center">ID</th>
                <th className="px-4 py-2 text-[10px] font-black text-blue-700 uppercase tracking-widest text-center">Fechas (Reg. / Fact.)</th>
                <th className="px-4 py-2 text-[10px] font-black text-blue-700 uppercase tracking-widest text-center">Número</th>
                <th className="px-4 py-2 text-[10px] font-black text-blue-700 uppercase tracking-widest">Proveedor</th>
                <th className="px-4 py-2 text-[10px] font-black text-blue-700 uppercase tracking-widest">Almacén</th>
                <th className="px-4 py-2 text-[10px] font-black text-blue-700 uppercase tracking-widest text-right">Total</th>
                <th className="px-4 py-2 text-[10px] font-black text-blue-700 uppercase tracking-widest text-center">Estado</th>
                <th className="px-4 py-2 text-[10px] font-black text-blue-700 uppercase tracking-widest text-center">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-bold">
              {filteredPurchases.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400 text-xs font-bold">
                    No se encontraron compras registradas con los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                filteredPurchases.map((purchase) => (
                  <tr key={purchase.id} className="hover:bg-slate-50/50 transition-all group">
                    <td className="px-4 py-2.5 text-[10px] text-center text-slate-600">{purchase.id}</td>
                    <td className="px-4 py-2.5 text-center">
                      <div className="flex flex-col items-center leading-tight">
                        <span className="text-[10px] font-black text-slate-700">
                          Reg: {purchase.registrationDate}
                        </span>
                        <span className="text-[9px] font-bold text-slate-400">
                          Fact: {purchase.invoiceDate || purchase.registrationDate}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-[10px] font-bold text-slate-700 text-center">{purchase.invoiceNumber}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
                          <UserIcon className="w-3 h-3 text-blue-500" />
                        </div>
                        <p className="text-[10px] font-black text-slate-800 leading-tight uppercase truncate max-w-[140px]">{purchase.supplierName}</p>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      {renderWarehouseBadge(purchase.warehouseName)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <span className="text-[11px] text-blue-800 font-black font-mono tabular-nums">
                        {currencySymbol} {formatMoney(purchase.total)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {renderStatusBadge(purchase.status)}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-center gap-1">
                        {purchase.status === 'Pendiente' && onUpdateStatus && (
                          <button
                            type="button"
                            onClick={() => handleReceivePendingPurchase(purchase)}
                            className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-[9px] font-black uppercase flex items-center gap-1 transition-all"
                            title="Confirmar recepción e ingresar stock al almacén"
                          >
                            <PackageCheck className="w-3 h-3" /> Recibir
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedPurchase(purchase)}
                          className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all"
                          title="Ver detalle de compra"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {onUpdatePurchase && (
                          <button
                            type="button"
                            onClick={() => openEditModal(purchase)}
                            className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all"
                            title="Editar compra"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {onDeletePurchase && (
                          <button
                            type="button"
                            onClick={() => handleDeleteClick(purchase)}
                            className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all"
                            title="Eliminar compra"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Register / Edit Purchase Modal */}
      <AnimatePresence>
        {isFormOpen && (
          <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeFormModal}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white w-full max-w-4xl rounded-t-3xl sm:rounded-3xl shadow-2xl relative z-10 overflow-hidden flex flex-col max-h-[92dvh]"
            >
              <div className={`p-4 sm:p-6 ${editingPurchaseId ? 'bg-indigo-600' : 'bg-blue-600'} text-white flex justify-between items-center gap-2 shrink-0`}>
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 bg-white/20 rounded-xl flex items-center justify-center shrink-0">
                    {editingPurchaseId ? <Pencil className="w-5 h-5" /> : <Plus className="w-5 h-5 sm:w-6 sm:h-6" />}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base sm:text-xl font-black truncate">
                      {editingPurchaseId ? `Editar Compra #${newPurchase.invoiceNumber || ''}` : 'Registrar Nueva Compra'}
                    </h3>
                    <p className="text-[10px] font-bold uppercase tracking-widest opacity-80 truncate">
                      {editingPurchaseId
                        ? 'Actualiza fechas, almacén, costos o ítems (ajusta stock automáticamente)'
                        : 'Elige si el ingreso va a Almacén Sucursal 1 o Almacén Sucursal 2'}
                    </p>
                  </div>
                </div>
                <button onClick={closeFormModal} className="p-2 hover:bg-white/10 rounded-full transition-all">
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
                {/* 2-Button Direct Warehouse Selection Banner */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">
                    1. Seleccionar Almacén de Destino *
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {WAREHOUSE_OPTIONS.map((opt) => {
                      const isSelected = normalizeWarehouseLabel(newPurchase.warehouseName) === opt.value;
                      const isSuc2 = opt.value === WAREHOUSE_SUCURSAL_2;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setNewPurchase({ ...newPurchase, warehouseName: opt.value })}
                          className={`p-3 rounded-2xl border-2 text-left transition-all flex items-center gap-3 ${
                            isSelected
                              ? isSuc2
                                ? 'bg-purple-600 border-purple-400 text-white shadow-md'
                                : 'bg-emerald-600 border-emerald-400 text-white shadow-md'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <div className={`p-2 rounded-xl ${isSelected ? 'bg-white/20 text-white' : isSuc2 ? 'bg-purple-100 text-purple-700' : 'bg-emerald-100 text-emerald-700'}`}>
                            <Warehouse className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="text-xs font-black uppercase">{opt.value}</div>
                            <div className={`text-[10px] font-bold ${isSelected ? 'text-white/85' : 'text-slate-400'}`}>
                              {isSuc2 ? 'Suma stock a Sucursal 2 (Norte)' : 'Suma stock a Sucursal 1 (Central)'}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Supplier, Invoice Number, Status */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="space-y-1 md:col-span-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Proveedor *</label>
                    <select
                      value={newPurchase.supplierId}
                      onChange={e => setNewPurchase({ ...newPurchase, supplierId: e.target.value })}
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none"
                    >
                      <option value="">Seleccionar Proveedor</option>
                      {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Nº Factura / Documento *</label>
                    <input
                      type="text"
                      value={newPurchase.invoiceNumber}
                      onChange={e => setNewPurchase({ ...newPurchase, invoiceNumber: e.target.value })}
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none"
                      placeholder="Ej: FAC-12345"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Estado del Ingreso</label>
                    <select
                      value={newPurchase.status}
                      onChange={e => setNewPurchase({ ...newPurchase, status: e.target.value as PurchaseStatus })}
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none"
                    >
                      <option value="Completado">Completado (Suma stock ahora)</option>
                      <option value="Pendiente">Pendiente (Por recibir)</option>
                      {editingPurchaseId && <option value="Cancelado">Cancelado</option>}
                    </select>
                  </div>
                </div>

                {/* Dual Dates: Fecha de Registro + Fecha de Emisión de Factura */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-blue-50/60 border border-blue-100 rounded-2xl p-3.5">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-blue-800 uppercase tracking-widest ml-1 flex items-center gap-1.5">
                      <Calendar className="w-3 h-3" /> Fecha de Registro de Compra *
                    </label>
                    <input
                      type="date"
                      value={toInputDateValue(newPurchase.registrationDate)}
                      onChange={e => setNewPurchase({ ...newPurchase, registrationDate: e.target.value })}
                      className="w-full px-4 py-2.5 bg-white border border-blue-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-blue-800 uppercase tracking-widest ml-1 flex items-center gap-1.5">
                      <FileText className="w-3 h-3" /> Fecha de Emisión de Factura *
                    </label>
                    <input
                      type="date"
                      value={toInputDateValue(newPurchase.invoiceDate)}
                      onChange={e => setNewPurchase({ ...newPurchase, invoiceDate: e.target.value })}
                      className="w-full px-4 py-2.5 bg-white border border-blue-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                </div>

                {/* Products Selector */}
                <div className="bg-slate-50 p-4 sm:p-6 rounded-2xl border border-slate-200 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Añadir Productos</h4>
                    <div className="flex items-center bg-white border border-slate-200 rounded-xl p-0.5 shadow-sm">
                      <button
                        type="button"
                        onClick={() => {
                          const suggested = selectedMedForItem
                            ? (selectedMedForItem.costPriceUnit || selectedMedForItem.costPriceBox || '')
                            : newItem.costPrice;
                          setNewItem({ ...newItem, isUnitPurchase: true, costPrice: suggested });
                        }}
                        className={`px-3 py-1.5 rounded-lg text-[10px] font-black transition-all ${
                          newItem.isUnitPurchase ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        🧪 Solo Unidades
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedMedForItem?.isUnitOnly || selectedMedForItem?.unitsPerBox === 1) return;
                          const suggested = selectedMedForItem
                            ? (selectedMedForItem.costPriceBox || '')
                            : newItem.costPrice;
                          setNewItem({ ...newItem, isUnitPurchase: false, costPrice: suggested });
                        }}
                        disabled={Boolean(selectedMedForItem?.isUnitOnly || selectedMedForItem?.unitsPerBox === 1)}
                        className={`px-3 py-1.5 rounded-lg text-[10px] font-black transition-all disabled:opacity-40 ${
                          !newItem.isUnitPurchase ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        📦 Compra por Cajas
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                    <div className="col-span-1 md:col-span-2 space-y-1">
                      <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">Medicamento</label>
                      <select
                        value={newItem.medicationId}
                        onChange={e => {
                          const medId = e.target.value;
                          const med = medications.find(m => m.id === medId);
                          const forcedUnit = Boolean(med?.isUnitOnly || med?.unitsPerBox === 1);
                          const useUnit = forcedUnit ? true : newItem.isUnitPurchase;
                          const rawCost = useUnit
                            ? (med?.costPriceUnit || med?.costPriceBox || 0)
                            : (med?.costPriceBox || 0);
                          setNewItem({
                            ...newItem,
                            medicationId: medId,
                            isUnitPurchase: useUnit,
                            costPrice: rawCost > 0 ? rawCost : ''
                          });
                        }}
                        className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none"
                      >
                        <option value="">Seleccionar Medicamento</option>
                        {medications.map(m => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.isUnitOnly || m.unitsPerBox === 1 ? 'Solo Uds.' : `${m.unitsPerBox} uds/caja`}) — Alm.1: {formatBranchStockCompact(m, 1)} | Alm.2: {formatBranchStockCompact(m, 2)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">
                        {newItem.isUnitPurchase ? 'Cantidad (Unidades)' : 'Cantidad (Cajas)'}
                      </label>
                      <DecimalInput
                        value={newItem.quantity}
                        onChangeValue={val => setNewItem({ ...newItem, quantity: val })}
                        allowDecimal={false}
                        min={0}
                        placeholder="Ej: 10"
                        className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">
                        {newItem.isUnitPurchase ? 'Costo por Unidad' : 'Costo por Caja'}
                      </label>
                      <DecimalInput
                        value={newItem.costPrice}
                        onChangeValue={val => setNewItem({ ...newItem, costPrice: val })}
                        allowDecimal={true}
                        min={0}
                        placeholder="Ej: 1.50"
                        className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleAddItem}
                      className="min-h-[42px] bg-emerald-600 hover:bg-emerald-700 text-white p-2.5 rounded-xl transition-all shadow-lg shadow-emerald-600/20 active:scale-95 flex items-center justify-center gap-2"
                    >
                      <Plus className="w-4 h-4 md:hidden" />
                      <span className="text-[10px] font-black uppercase tracking-widest">Añadir</span>
                    </button>
                  </div>

                  {selectedMedForItem && (() => {
                    const s1 = getMedBranchStock(selectedMedForItem, 1);
                    const s2 = getMedBranchStock(selectedMedForItem, 2);
                    const unitsPerBox = selectedMedForItem.unitsPerBox || 1;
                    const isUnitOnly = Boolean(selectedMedForItem.isUnitOnly || unitsPerBox === 1);
                    const qtyNum = Number(newItem.quantity) > 0 ? Number(newItem.quantity) : 0;
                    const addingUnits = (newItem.isUnitPurchase || isUnitOnly) ? qtyNum : qtyNum * unitsPerBox;
                    const queuedUnits = (newPurchase.items || []).reduce((sum, it) => {
                      if (it.medicationId !== selectedMedForItem.id) return sum;
                      const itUnits = (it.isUnitPurchase || isUnitOnly) ? (Number(it.quantity) || 0) : (Number(it.quantity) || 0) * unitsPerBox;
                      return sum + itUnits;
                    }, 0);
                    const totalIncomingUnits = addingUnits + queuedUnits;
                    const targetCurrentUnits = selectedTargetBranchNum === 2 ? s2.units : s1.units;
                    const projectedUnits = targetCurrentUnits + totalIncomingUnits;
                    const projectedText = isUnitOnly
                      ? `${projectedUnits} ${projectedUnits === 1 ? 'unidad' : 'unidades'}`
                      : `${Math.floor(projectedUnits / unitsPerBox)} ${Math.floor(projectedUnits / unitsPerBox) === 1 ? 'caja' : 'cajas'} (${projectedUnits} uds.)`;

                    return (
                      <div className="space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div className={`px-3 py-2.5 rounded-xl border-2 flex items-center justify-between gap-2 bg-white ${
                            selectedTargetBranchNum === 1 ? 'border-emerald-500 shadow-sm' : 'border-emerald-200'
                          }`}>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-black text-emerald-700 uppercase tracking-wider">
                                  {WAREHOUSE_SUCURSAL_1}
                                </span>
                                {selectedTargetBranchNum === 1 && (
                                  <span className="px-1.5 py-0.5 bg-emerald-600 text-white rounded text-[8px] font-black uppercase">
                                    Destino
                                  </span>
                                )}
                              </div>
                              <p className="text-xs font-black text-emerald-950 mt-0.5">
                                {formatBranchStockFull(selectedMedForItem, 1)}
                              </p>
                            </div>
                            {selectedTargetBranchNum === 1 && totalIncomingUnits > 0 && (
                              <div className="text-right shrink-0">
                                <span className="text-[9px] font-bold text-emerald-600 uppercase block">Quedará</span>
                                <span className="text-[11px] font-black text-emerald-800">{projectedText}</span>
                              </div>
                            )}
                          </div>

                          <div className={`px-3 py-2.5 rounded-xl border-2 flex items-center justify-between gap-2 bg-white ${
                            selectedTargetBranchNum === 2 ? 'border-purple-500 shadow-sm' : 'border-purple-200'
                          }`}>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-black text-purple-700 uppercase tracking-wider">
                                  {WAREHOUSE_SUCURSAL_2}
                                </span>
                                {selectedTargetBranchNum === 2 && (
                                  <span className="px-1.5 py-0.5 bg-purple-600 text-white rounded text-[8px] font-black uppercase">
                                    Destino
                                  </span>
                                )}
                              </div>
                              <p className="text-xs font-black text-purple-950 mt-0.5">
                                {formatBranchStockFull(selectedMedForItem, 2)}
                              </p>
                            </div>
                            {selectedTargetBranchNum === 2 && totalIncomingUnits > 0 && (
                              <div className="text-right shrink-0">
                                <span className="text-[9px] font-bold text-purple-600 uppercase block">Quedará</span>
                                <span className="text-[11px] font-black text-purple-800">{projectedText}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4">
                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">Nº Lote</label>
                      <input
                        type="text"
                        placeholder="Ej: LOTE-882"
                        value={newItem.lotNumber}
                        onChange={e => setNewItem({ ...newItem, lotNumber: e.target.value })}
                        className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">Fecha de Emisión</label>
                      <input
                        type="date"
                        value={newItem.issueDate}
                        onChange={e => setNewItem({ ...newItem, issueDate: e.target.value })}
                        className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">Fecha Vencimiento</label>
                      <input
                        type="date"
                        value={newItem.expiryDate}
                        onChange={e => setNewItem({ ...newItem, expiryDate: e.target.value })}
                        className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Items List */}
                <div className="border border-slate-200 rounded-2xl overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-100">
                      <tr>
                        <th className="px-4 py-2 text-[10px] font-black text-slate-500 uppercase tracking-widest">Producto</th>
                        <th className="px-4 py-2 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center">Stock Actual (A1 / A2)</th>
                        <th className="px-4 py-2 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center">Cant.</th>
                        <th className="px-4 py-2 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">Costo</th>
                        <th className="px-4 py-2 text-[10px] font-black text-slate-500 uppercase tracking-widest">Lote / Emisión / Venc.</th>
                        <th className="px-4 py-2 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">Subtotal</th>
                        <th className="px-4 py-2 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-bold">
                      {newPurchase.items?.map((item, idx) => {
                        const liveMed = medications.find(m => m.id === item.medicationId);
                        return (
                          <tr key={idx}>
                            <td className="px-4 py-3 text-xs">{item.medicationName}</td>
                            <td className="px-4 py-3 text-center whitespace-nowrap">
                              {liveMed ? (
                                <div className="inline-flex flex-wrap items-center justify-center gap-1">
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-black border ${
                                      selectedTargetBranchNum === 1
                                        ? 'bg-emerald-100 text-emerald-900 border-emerald-400'
                                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    }`}
                                    title={WAREHOUSE_SUCURSAL_1}
                                  >
                                    A1: {formatBranchStockCompact(liveMed, 1)}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-black border ${
                                      selectedTargetBranchNum === 2
                                        ? 'bg-purple-100 text-purple-900 border-purple-400'
                                        : 'bg-purple-50 text-purple-700 border-purple-200'
                                    }`}
                                    title={WAREHOUSE_SUCURSAL_2}
                                  >
                                    A2: {formatBranchStockCompact(liveMed, 2)}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-[10px] text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs text-center">
                              <div className="inline-flex items-center gap-1">
                                <DecimalInput
                                  value={item.quantity === 0 ? '' : item.quantity}
                                  onChangeValue={val => handleUpdateDraftItemField(idx, 'quantity', val)}
                                  allowDecimal={false}
                                  min={0}
                                  className="w-16 px-2 py-1 text-center bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold outline-none"
                                />
                                <span className="text-[10px] text-slate-500">{item.isUnitPurchase ? 'uds' : 'cajas'}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-xs text-right">
                              <div className="inline-flex items-center gap-1 justify-end">
                                <span className="text-[10px] text-slate-400">{currencySymbol}</span>
                                <DecimalInput
                                  value={item.costPrice === 0 ? '' : item.costPrice}
                                  onChangeValue={val => handleUpdateDraftItemField(idx, 'costPrice', val)}
                                  allowDecimal={true}
                                  min={0}
                                  className="w-20 px-2 py-1 text-right bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold outline-none"
                                />
                              </div>
                            </td>
                            <td className="px-4 py-3 text-[10px] text-slate-500 leading-tight">
                              <div className="font-black text-slate-700">{item.lotNumber}</div>
                              <div>Emis: {item.issueDate || 'S/F'}</div>
                              <div>Venc: {item.expiryDate}</div>
                            </td>
                            <td className="px-4 py-3 text-xs text-right text-blue-600 font-mono tabular-nums">
                              {currencySymbol} {formatMoney(item.subtotal)}
                            </td>
                            <td className="px-4 py-3 text-center">
                              <button type="button" onClick={() => handleRemoveItem(idx)} className="text-rose-500 hover:scale-110 transition-all">
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {(!newPurchase.items || newPurchase.items.length === 0) && (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-slate-400 text-xs font-bold">No se han añadido productos aún</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap justify-between items-center gap-2 p-4 bg-blue-50 rounded-xl border border-blue-100">
                  <div>
                    <span className="text-xs font-black text-blue-800 uppercase tracking-widest block">Inversión Total Estimada</span>
                    <span className="text-[10px] font-bold text-blue-600">
                      Destino: {normalizeWarehouseLabel(newPurchase.warehouseName)} · Estado: {newPurchase.status}
                    </span>
                  </div>
                  <span className="text-xl font-black text-blue-600 font-mono tabular-nums">
                    {currencySymbol} {formatMoney(newPurchase.total)}
                  </span>
                </div>
              </div>

              <div className="p-4 sm:p-6 bg-slate-50 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 mt-auto shrink-0">
                <button
                  type="button"
                  onClick={closeFormModal}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest text-slate-600 bg-slate-200/70 sm:bg-transparent hover:bg-slate-200 transition-all"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSubmitPurchase}
                  className={`min-h-[44px] ${editingPurchaseId ? 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-600/20' : 'bg-blue-600 hover:bg-blue-700 shadow-blue-600/20'} text-white px-8 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all shadow-lg active:scale-95`}
                >
                  {editingPurchaseId ? 'Actualizar Compra' : 'Guardar Compra'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Details View Modal */}
      <AnimatePresence>
        {selectedPurchase && (
          <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedPurchase(null)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white w-full max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl relative z-10 overflow-hidden flex flex-col max-h-[92dvh]"
            >
              <div className="p-4 sm:p-6 bg-emerald-600 text-white flex justify-between items-center shrink-0">
                <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 bg-white/20 rounded-xl flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5 sm:w-6 sm:h-6" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-lg sm:text-xl font-black italic uppercase truncate">Detalle de Compra</h3>
                    <p className="text-[10px] font-bold uppercase tracking-widest opacity-80 truncate">Nº {selectedPurchase.invoiceNumber}</p>
                  </div>
                </div>
                <button onClick={() => setSelectedPurchase(null)} className="p-2 hover:bg-white/10 rounded-lg transition-all shrink-0">
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="p-4 sm:p-8 space-y-5 overflow-y-auto flex-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div className="space-y-4">
                    <div>
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">PROVEEDOR</p>
                      <p className="text-sm font-black text-slate-800 uppercase">{selectedPurchase.supplierName}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">FECHA DE REGISTRO</p>
                      <p className="text-sm font-black text-slate-800">{selectedPurchase.registrationDate}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">FECHA DE EMISIÓN DE FACTURA</p>
                      <p className="text-sm font-black text-slate-800">{selectedPurchase.invoiceDate || selectedPurchase.registrationDate}</p>
                    </div>
                  </div>
                  <div className="space-y-4">
                    <div>
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">ALMACÉN DE DESTINO</p>
                      <div>{renderWarehouseBadge(selectedPurchase.warehouseName)}</div>
                    </div>
                    <div>
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">ESTADO</p>
                      <div>{renderStatusBadge(selectedPurchase.status)}</div>
                    </div>
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-6">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">PRODUCTOS RECIBIDOS</p>
                  <div className="space-y-3">
                    {selectedPurchase.items.map((item, i) => {
                      const liveMed = medications.find(m => m.id === item.medicationId);
                      return (
                        <div key={i} className="flex flex-wrap justify-between items-center gap-2 p-3 bg-slate-50 rounded-xl border border-slate-100">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center shrink-0">
                              <Pill className="w-4 h-4 text-blue-600" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-black text-slate-800">{item.medicationName}</p>
                              <p className="text-[10px] text-slate-400 font-bold">
                                Cant: {item.quantity} {item.isUnitPurchase ? 'unidades' : 'cajas'} · Costo: {currencySymbol} {formatMoney(item.costPrice)} | Lote: {item.lotNumber} | Emis: {item.issueDate || 'S/F'} | Venc: {item.expiryDate}
                              </p>
                              {liveMed && (
                                <div className="flex flex-wrap items-center gap-1 mt-1">
                                  <span className="px-1.5 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded text-[9px] font-black">
                                    Alm. 1: {formatBranchStockCompact(liveMed, 1)}
                                  </span>
                                  <span className="px-1.5 py-0.5 bg-purple-50 text-purple-700 border border-purple-200 rounded text-[9px] font-black">
                                    Alm. 2: {formatBranchStockCompact(liveMed, 2)}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                          <p className="text-xs font-black text-blue-600 font-mono tabular-nums shrink-0">
                            {currencySymbol} {formatMoney(item.subtotal)}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-6 border-t border-slate-100 flex justify-between items-center">
                  <span className="text-xs font-black text-slate-400 uppercase tracking-widest">TOTAL DE COMPRA</span>
                  <span className="text-2xl font-black text-blue-600 italic tracking-tighter font-mono tabular-nums">
                    {currencySymbol} {formatMoney(selectedPurchase.total)}
                  </span>
                </div>
              </div>

              <div className="p-4 sm:p-6 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:justify-between gap-2.5 shrink-0">
                <div className="flex flex-wrap gap-2">
                  {onUpdatePurchase && (
                    <button
                      type="button"
                      onClick={() => openEditModal(selectedPurchase)}
                      className="min-h-[44px] px-4 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-1.5"
                    >
                      <Pencil className="w-3.5 h-3.5" /> Editar
                    </button>
                  )}
                  {onDeletePurchase && (
                    <button
                      type="button"
                      onClick={() => handleDeleteClick(selectedPurchase)}
                      className="min-h-[44px] px-4 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Eliminar
                    </button>
                  )}
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  {selectedPurchase.status === 'Pendiente' && onUpdateStatus && (
                    <button
                      type="button"
                      onClick={() => handleReceivePendingPurchase(selectedPurchase)}
                      className="min-h-[44px] px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all shadow-lg shadow-emerald-600/20 active:scale-95 flex items-center justify-center gap-2"
                    >
                      <PackageCheck className="w-4 h-4" />
                      Recibir en Almacén
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedPurchase(null)}
                    className="min-h-[44px] px-8 py-3 bg-slate-800 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all shadow-lg shadow-slate-800/20 active:scale-95"
                  >
                    Cerrar Detalle
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default PurchasesManager;
