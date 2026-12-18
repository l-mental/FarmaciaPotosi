import React, { useState } from 'react';
import { 
  BarChart3, Download, FileSpreadsheet, PieChart, TrendingUp, 
  Users, Calendar, ShoppingBag, User, ChevronRight, X, Pill, 
  Clock, CreditCard, Search, ShieldCheck, Printer, Lock, 
  Lightbulb, Store, DollarSign, QrCode, Filter, Receipt, CheckCircle2,
  Ban, RotateCcw, AlertTriangle, AlertCircle
} from 'lucide-react';
import { SaleRecord, PharmacyInfo, User as UserType, CashRegisterId } from '@/types';
import {
  DEFAULT_PHARMACY_INFO,
  getRegisterBranch,
  getSaleBranch,
  normalizeCashRegisterDisplay,
  isBranch2Name
} from '@/constants';
import { generateBolivianInvoice, generate5x8Invoice, exportSingleInvoiceToExcel, exportInvoicesDetailedToExcel } from '@/lib/invoiceUtils';

interface ReportsProps {
  sales: SaleRecord[];
  currencySymbol: string;
  currentUserRole?: string;
  pharmacyInfo?: PharmacyInfo;
  staff?: UserType[];
  onVoidSale?: (saleId: string, reason: string) => { success: boolean; message: string };
}

export type RegisterFilter =
  | 'ALL'
  | 'SUCURSAL_1'
  | 'SUCURSAL_2'
  | 'S1_CAJA_1'
  | 'S1_CAJA_2'
  | 'S2_CAJA_1'
  | 'S2_CAJA_2';

const Reports: React.FC<ReportsProps> = ({ 
  sales, 
  currencySymbol, 
  currentUserRole = 'ADMIN',
  pharmacyInfo = DEFAULT_PHARMACY_INFO,
  staff = [],
  onVoidSale
}) => {
  const [filterPatient, setFilterPatient] = useState('');
  const [selectedRegister, setSelectedRegister] = useState<RegisterFilter>('ALL');
  const [selectedCashier, setSelectedCashier] = useState<string>('ALL');
  const [selectedPayment, setSelectedPayment] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<'ALL' | 'ACTIVE' | 'ANULADA'>('ALL');
  const [selectedSale, setSelectedSale] = useState<SaleRecord | null>(null);
  const [voidModalSale, setVoidModalSale] = useState<SaleRecord | null>(null);
  const [voidReason, setVoidReason] = useState('Error de digitación / Solicitud del cliente');
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  if (currentUserRole !== 'ADMIN') {
    return (
      <div className="p-6 md:p-10 max-w-4xl mx-auto text-center space-y-8 py-16 animate-in fade-in duration-500">
        <div className="inline-flex bg-amber-500/10 text-amber-500 p-6 rounded-full border border-amber-500/10 shadow-lg shadow-amber-500/5 animate-bounce-subtle">
          <Lock className="w-14 h-14" />
        </div>
        <div className="space-y-3">
          <h2 className="text-3xl font-black text-slate-800 tracking-tight">Acceso Restringido: <span className="text-emerald-600">Reportes Financieros</span></h2>
          <p className="text-slate-500 max-w-lg mx-auto leading-relaxed text-sm">
            Tu usuario actual posee privilegios de <strong className="text-slate-700">Empleado / Cajero</strong>. La consulta de balances consolidados, facturación por cajas y exportación general a Excel está reservada para la gerencia.
          </p>
        </div>
        
        <div className="bg-white border border-slate-100 rounded-2xl p-8 max-w-md mx-auto text-left space-y-4 shadow-sm">
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Protección de Datos & Seguridad:</p>
          <ul className="space-y-3 text-xs text-slate-600 font-bold">
            <li className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 bg-rose-500 rounded-full shrink-0" />
              <span>Arqueo y Cierre comparativo de Caja 1 y Caja 2 en Sucursal 1 y Sucursal 2</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 bg-rose-500 rounded-full shrink-0" />
              <span>Exportación completa de facturas y libros de ventas a Excel (.xlsx)</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 bg-rose-500 rounded-full shrink-0" />
              <span>Auditoría de cajeros, usuarios y métodos de cobro</span>
            </li>
          </ul>
        </div>

        <p className="text-xs text-slate-400 italic flex items-center justify-center gap-1.5">
          <Lightbulb className="w-4 h-4 text-amber-500 shrink-0" />
          <span>Sugerencia: Puedes usar el selector interactivo de la barra superior para cambiar temporalmente a "Admin" y evaluar este módulo.</span>
        </p>
      </div>
    );
  }

  // Multi-criteria filtering: Register, Cashier, Payment, Status, Search
  const filteredSales = sales.filter(sale => {
    // Filter by Status
    if (selectedStatus === 'ACTIVE' && sale.status === 'ANULADA') return false;
    if (selectedStatus === 'ANULADA' && sale.status !== 'ANULADA') return false;

    // Filter by Branch & Register (Caja 1 y Caja 2 en Sucursal 1; Caja 1 y Caja 2 en Sucursal 2)
    const isSuc2 = isBranch2Name(getSaleBranch(sale));
    const normCaja = normalizeCashRegisterDisplay(sale.cashRegister);
    if (selectedRegister === 'SUCURSAL_1' && isSuc2) return false;
    if (selectedRegister === 'SUCURSAL_2' && !isSuc2) return false;
    if (selectedRegister === 'S1_CAJA_1' && (isSuc2 || normCaja !== 'Caja 1')) return false;
    if (selectedRegister === 'S1_CAJA_2' && (isSuc2 || normCaja !== 'Caja 2')) return false;
    if (selectedRegister === 'S2_CAJA_1' && (!isSuc2 || normCaja !== 'Caja 1')) return false;
    if (selectedRegister === 'S2_CAJA_2' && (!isSuc2 || normCaja !== 'Caja 2')) return false;

    // Filter by Cashier
    if (selectedCashier !== 'ALL') {
      const matchUser = sale.userId === selectedCashier || sale.cashierName?.toLowerCase() === selectedCashier.toLowerCase();
      if (!matchUser) return false;
    }

    // Filter by Payment
    if (selectedPayment !== 'ALL' && sale.paymentMethod !== selectedPayment) {
      return false;
    }

    // Search query
    const query = filterPatient.toLowerCase().trim();
    if (!query) return true;

    return (
      sale.customerName?.toLowerCase().includes(query) ||
      sale.clientNit?.toLowerCase().includes(query) ||
      sale.id.toLowerCase().includes(query) ||
      (sale.cashierName && sale.cashierName.toLowerCase().includes(query))
    );
  });

  // Calculate totals (Net Revenue only sums valid, non-voided sales)
  const activeFilteredSales = filteredSales.filter(s => s.status !== 'ANULADA');
  const voidedFilteredSales = filteredSales.filter(s => s.status === 'ANULADA');
  const totalRevenue = activeFilteredSales.reduce((sum, s) => sum + s.total, 0);
  const totalVoidedRevenue = voidedFilteredSales.reduce((sum, s) => sum + s.total, 0);

  // Helper function to calculate register metrics per branch
  const getBranchRegisterMetrics = (branchNum: 1 | 2, caja: 'Caja 1' | 'Caja 2') => {
    const matchingAll = sales.filter(s => {
      const isSuc2 = isBranch2Name(getSaleBranch(s));
      const normCaja = normalizeCashRegisterDisplay(s.cashRegister);
      return (branchNum === 2 ? isSuc2 : !isSuc2) && normCaja === caja;
    });
    const regSales = matchingAll.filter(s => s.status !== 'ANULADA');
    const total = regSales.reduce((sum, s) => sum + s.total, 0);
    const cash = regSales.filter(s => s.paymentMethod === 'CASH').reduce((sum, s) => sum + s.total, 0);
    const qr = regSales.filter(s => s.paymentMethod === 'QR').reduce((sum, s) => sum + s.total, 0);
    const card = regSales.filter(s => s.paymentMethod === 'CARD').reduce((sum, s) => sum + s.total, 0);
    const cashiers = Array.from(new Set(matchingAll.map(s => s.cashierName || s.userId).filter(Boolean)));
    return { sales: regSales, total, cash, qr, card, cashiers };
  };

  const reg1 = getBranchRegisterMetrics(1, 'Caja 1');
  const reg2 = getBranchRegisterMetrics(1, 'Caja 2');
  const reg3 = getBranchRegisterMetrics(2, 'Caja 1');
  const reg4 = getBranchRegisterMetrics(2, 'Caja 2');

  // Totales por Sucursal
  const sucursal1SalesCount = reg1.sales.length + reg2.sales.length;
  const sucursal1Total = reg1.total + reg2.total;
  const sucursal2SalesCount = reg3.sales.length + reg4.sales.length;
  const sucursal2Total = reg3.total + reg4.total;

  // Unique Cashiers for filter
  const allCashiers = Array.from(new Set(sales.map(s => s.cashierName || s.userId).filter(Boolean)));

  const handleExportAllToExcel = () => {
    const filterTag = selectedRegister === 'ALL' 
      ? 'General_Todas_las_Cajas' 
      : selectedRegister.replace(/\s+/g, '_');
    exportInvoicesDetailedToExcel(filteredSales, pharmacyInfo, filterTag);
  };

  const handleConfirmVoid = () => {
    if (!voidModalSale || !onVoidSale) return;
    const res = onVoidSale(voidModalSale.id, voidReason);
    if (res.success) {
      setFeedbackMsg({ type: 'success', text: res.message });
      setVoidModalSale(null);
      // update selectedSale if open
      if (selectedSale?.id === voidModalSale.id) {
        setSelectedSale({
          ...selectedSale,
          status: 'ANULADA',
          cancelledAt: new Date().toISOString(),
          cancellationReason: voidReason
        });
      }
    } else {
      setFeedbackMsg({ type: 'error', text: res.message });
    }
  };

  return (
    <div className="p-3 sm:p-4 md:p-8 space-y-5 md:space-y-8 animate-in slide-in-from-right-4 duration-500 pb-24 md:pb-12">
      {/* Header and Actions */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 md:gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-600 rounded-xl text-white shadow-md shadow-emerald-200 shrink-0">
              <FileSpreadsheet className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl md:text-3xl font-black text-slate-800 tracking-tight">Centro de Facturas y Reportes</h1>
              <p className="text-xs text-slate-500">Gestión de facturación por Caja 1 y Caja 2, usuarios, ventas y exportación en Excel.</p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
          {/* Main Excel Export Button requested by user */}
          <button 
            onClick={handleExportAllToExcel}
            className="flex-1 sm:flex-none min-h-[44px] flex items-center justify-center gap-2 px-5 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-xs uppercase tracking-wider transition-all shadow-lg shadow-emerald-600/25 active:scale-95 group"
            title="Exportar todas las facturas y detalles a archivo Excel .xlsx"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-100 group-hover:scale-110 transition-transform" />
            <span>Exportar Facturas en Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Cajas 1, 2, 3 y 4 Divididas por Sucursal */}
      <div className="space-y-6">
        
        {/* SUCURSAL 1 (Central / Principal) */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-xs shrink-0" />
              <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider">
                Sucursal Central (Principal)
              </h3>
              <span className="text-[10px] font-black text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full">
                Cajas 1 y 2
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
              <span className="text-xs font-bold text-slate-500">
                Total Facturado: <strong className="text-slate-900 font-mono">{currencySymbol}{sucursal1Total.toFixed(2)}</strong> ({sucursal1SalesCount} ventas)
              </span>
              <button
                onClick={() => setSelectedRegister(selectedRegister === 'SUCURSAL_1' ? 'ALL' : 'SUCURSAL_1')}
                className={`min-h-[34px] px-2.5 py-1 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all ${
                  selectedRegister === 'SUCURSAL_1' 
                    ? 'bg-slate-900 text-white shadow-sm' 
                    : 'bg-slate-200/80 hover:bg-slate-300 text-slate-700'
                }`}
              >
                {selectedRegister === 'SUCURSAL_1' ? 'Filtrando Sucursal 1' : 'Filtrar Sucursal 1'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
            {/* Sucursal 1 - Caja 1 Card */}
            <div className={`p-5 md:p-6 rounded-2xl border-2 transition-all relative overflow-hidden bg-white ${selectedRegister === 'S1_CAJA_1' ? 'border-emerald-500 shadow-md ring-4 ring-emerald-500/10' : 'border-slate-200/90 shadow-sm'}`}>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl">
                    <Store className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-emerald-600 uppercase tracking-widest">Sucursal 1 · Cobro #1</span>
                    <h3 className="text-lg font-black text-slate-900">Caja 1</h3>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedRegister(selectedRegister === 'S1_CAJA_1' ? 'ALL' : 'S1_CAJA_1')}
                  className={`px-3 py-1 rounded-xl text-xs font-black uppercase tracking-wider transition-colors ${selectedRegister === 'S1_CAJA_1' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                >
                  {selectedRegister === 'S1_CAJA_1' ? 'Filtrando Caja 1' : 'Filtrar Caja 1'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4 mb-4">
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block mb-0.5">Total Facturado</span>
                  <span className="text-xl md:text-2xl font-black text-slate-900">{currencySymbol}{reg1.total.toFixed(2)}</span>
                </div>
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block mb-0.5">Ventas Realizadas</span>
                  <span className="text-xl md:text-2xl font-black text-emerald-700">{reg1.sales.length} trans.</span>
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs">
                <div className="flex justify-between items-center text-slate-500">
                  <span className="font-semibold flex items-center gap-1"><DollarSign className="w-3.5 h-3.5 text-emerald-600" /> Efectivo:</span>
                  <span className="font-bold text-slate-800">{currencySymbol}{reg1.cash.toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center text-slate-500">
                  <span className="font-semibold flex items-center gap-1"><QrCode className="w-3.5 h-3.5 text-blue-600" /> Pago QR:</span>
                  <span className="font-bold text-slate-800">{currencySymbol}{reg1.qr.toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center text-slate-500">
                  <span className="font-semibold flex items-center gap-1"><CreditCard className="w-3.5 h-3.5 text-purple-600" /> Tarjeta:</span>
                  <span className="font-bold text-slate-800">{currencySymbol}{reg1.card.toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center text-slate-400 text-[10px] pt-1">
                  <span className="font-bold uppercase tracking-wider">Cajeros / Usuarios:</span>
                  <span className="font-bold text-slate-700 truncate max-w-[180px]">{reg1.cashiers.join(', ') || 'N/A'}</span>
                </div>
              </div>
            </div>

            {/* Sucursal 1 - Caja 2 Card */}
            <div className={`p-5 md:p-6 rounded-2xl border-2 transition-all relative overflow-hidden bg-white ${selectedRegister === 'S1_CAJA_2' ? 'border-blue-500 shadow-md ring-4 ring-blue-500/10' : 'border-slate-200/90 shadow-sm'}`}>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl">
                    <Store className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-blue-600 uppercase tracking-widest">Sucursal 1 · Cobro #2</span>
                    <h3 className="text-lg font-black text-slate-900">Caja 2</h3>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedRegister(selectedRegister === 'S1_CAJA_2' ? 'ALL' : 'S1_CAJA_2')}
                  className={`px-3 py-1 rounded-xl text-xs font-black uppercase tracking-wider transition-colors ${selectedRegister === 'S1_CAJA_2' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                >
                  {selectedRegister === 'S1_CAJA_2' ? 'Filtrando Caja 2' : 'Filtrar Caja 2'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4 mb-4">
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block mb-0.5">Total Facturado</span>
                  <span className="text-xl md:text-2xl font-black text-slate-900">{currencySymbol}{reg2.total.toFixed(2)}</span>
                </div>
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block mb-0.5">Ventas Realizadas</span>
                  <span className="text-xl md:text-2xl font-black text-blue-700">{reg2.sales.length} trans.</span>
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs">
                <div className="flex justify-between items-center text-slate-500">
                  <span className="font-semibold flex items-center gap-1"><DollarSign className="w-3.5 h-3.5 text-emerald-600" /> Efectivo:</span>
                  <span className="font-bold text-slate-800">{currencySymbol}{reg2.cash.toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center text-slate-500">
                  <span className="font-semibold flex items-center gap-1"><QrCode className="w-3.5 h-3.5 text-blue-600" /> Pago QR:</span>
                  <span className="font-bold text-slate-800">{currencySymbol}{reg2.qr.toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center text-slate-500">
                  <span className="font-semibold flex items-center gap-1"><CreditCard className="w-3.5 h-3.5 text-purple-600" /> Tarjeta:</span>
                  <span className="font-bold text-slate-800">{currencySymbol}{reg2.card.toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center text-slate-400 text-[10px] pt-1">
                  <span className="font-bold uppercase tracking-wider">Cajeros / Usuarios:</span>
                  <span className="font-bold text-slate-700 truncate max-w-[180px]">{reg2.cashiers.join(', ') || 'N/A'}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* SUCURSAL 2 (Norte) */}
        <div className="space-y-3 pt-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-purple-500 shadow-xs shrink-0" />
              <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider">
                Sucursal 2 (Norte)
              </h3>
              <span className="text-[10px] font-black text-purple-800 bg-purple-100 px-2 py-0.5 rounded-full">
                Caja 1 y Caja 2
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
              <span className="text-xs font-bold text-slate-500">
                Total Facturado: <strong className="text-slate-900 font-mono">{currencySymbol}{sucursal2Total.toFixed(2)}</strong> ({sucursal2SalesCount} ventas)
              </span>
              <button
                onClick={() => setSelectedRegister(selectedRegister === 'SUCURSAL_2' ? 'ALL' : 'SUCURSAL_2')}
                className={`min-h-[34px] px-2.5 py-1 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all ${
                  selectedRegister === 'SUCURSAL_2' 
                    ? 'bg-slate-900 text-white shadow-sm' 
                    : 'bg-slate-200/80 hover:bg-slate-300 text-slate-700'
                }`}
              >
                {selectedRegister === 'SUCURSAL_2' ? 'Filtrando Sucursal 2' : 'Filtrar Sucursal 2'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
            {/* Sucursal 2 - Caja 1 Card */}
            <div className={`p-5 md:p-6 rounded-2xl border-2 transition-all relative overflow-hidden bg-white ${selectedRegister === 'S2_CAJA_1' ? 'border-purple-500 shadow-md ring-4 ring-purple-500/10' : 'border-slate-200/90 shadow-sm'}`}>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-purple-50 text-purple-600 rounded-xl">
                    <Store className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-purple-600 uppercase tracking-widest">Sucursal 2 · Cobro #1</span>
                    <h3 className="text-lg font-black text-slate-900">Caja 1</h3>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedRegister(selectedRegister === 'S2_CAJA_1' ? 'ALL' : 'S2_CAJA_1')}
                  className={`px-3 py-1 rounded-xl text-xs font-black uppercase tracking-wider transition-colors ${selectedRegister === 'S2_CAJA_1' ? 'bg-purple-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                >
                  {selectedRegister === 'S2_CAJA_1' ? 'Filtrando Caja 1' : 'Filtrar Caja 1'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4 mb-4">
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block mb-0.5">Total Facturado</span>
                  <span className="text-xl md:text-2xl font-black text-slate-900">{currencySymbol}{reg3.total.toFixed(2)}</span>
                </div>
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block mb-0.5">Ventas Realizadas</span>
                  <span className="text-xl md:text-2xl font-black text-purple-700">{reg3.sales.length} trans.</span>
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs">
                <div className="flex justify-between items-center text-slate-500">
                  <span className="font-semibold flex items-center gap-1"><DollarSign className="w-3.5 h-3.5 text-emerald-600" /> Efectivo:</span>
                  <span className="font-bold text-slate-800">{currencySymbol}{reg3.cash.toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center text-slate-500">
                  <span className="font-semibold flex items-center gap-1"><QrCode className="w-3.5 h-3.5 text-blue-600" /> Pago QR:</span>
                  <span className="font-bold text-slate-800">{currencySymbol}{reg3.qr.toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center text-slate-500">
                  <span className="font-semibold flex items-center gap-1"><CreditCard className="w-3.5 h-3.5 text-purple-600" /> Tarjeta:</span>
                  <span className="font-bold text-slate-800">{currencySymbol}{reg3.card.toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center text-slate-400 text-[10px] pt-1">
                  <span className="font-bold uppercase tracking-wider">Cajeros / Usuarios:</span>
                  <span className="font-bold text-slate-700 truncate max-w-[180px]">{reg3.cashiers.join(', ') || 'N/A'}</span>
                </div>
              </div>
            </div>

            {/* Sucursal 2 - Caja 2 Card */}
            <div className={`p-5 md:p-6 rounded-2xl border-2 transition-all relative overflow-hidden bg-white ${selectedRegister === 'S2_CAJA_2' ? 'border-amber-500 shadow-md ring-4 ring-amber-500/10' : 'border-slate-200/90 shadow-sm'}`}>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-amber-50 text-amber-600 rounded-xl">
                    <Store className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-amber-600 uppercase tracking-widest">Sucursal 2 · Cobro #2</span>
                    <h3 className="text-lg font-black text-slate-900">Caja 2</h3>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedRegister(selectedRegister === 'S2_CAJA_2' ? 'ALL' : 'S2_CAJA_2')}
                  className={`px-3 py-1 rounded-xl text-xs font-black uppercase tracking-wider transition-colors ${selectedRegister === 'S2_CAJA_2' ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                >
                  {selectedRegister === 'S2_CAJA_2' ? 'Filtrando Caja 2' : 'Filtrar Caja 2'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4 mb-4">
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block mb-0.5">Total Facturado</span>
                  <span className="text-xl md:text-2xl font-black text-slate-900">{currencySymbol}{reg4.total.toFixed(2)}</span>
                </div>
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block mb-0.5">Ventas Realizadas</span>
                  <span className="text-xl md:text-2xl font-black text-amber-700">{reg4.sales.length} trans.</span>
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs">
                <div className="flex justify-between items-center text-slate-500">
                  <span className="font-semibold flex items-center gap-1"><DollarSign className="w-3.5 h-3.5 text-emerald-600" /> Efectivo:</span>
                  <span className="font-bold text-slate-800">{currencySymbol}{reg4.cash.toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center text-slate-500">
                  <span className="font-semibold flex items-center gap-1"><QrCode className="w-3.5 h-3.5 text-blue-600" /> Pago QR:</span>
                  <span className="font-bold text-slate-800">{currencySymbol}{reg4.qr.toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center text-slate-500">
                  <span className="font-semibold flex items-center gap-1"><CreditCard className="w-3.5 h-3.5 text-purple-600" /> Tarjeta:</span>
                  <span className="font-bold text-slate-800">{currencySymbol}{reg4.card.toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center text-slate-400 text-[10px] pt-1">
                  <span className="font-bold uppercase tracking-wider">Cajeros / Usuarios:</span>
                  <span className="font-bold text-slate-700 truncate max-w-[180px]">{reg4.cashiers.join(', ') || 'N/A'}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Filter and History Table Container */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
        {/* Interactive Filters Bar */}
        <div className="p-4 md:p-6 border-b border-slate-100 bg-slate-50/70 space-y-4">
          <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
            <div>
              <h3 className="font-black text-slate-800 flex items-center gap-2 text-base">
                <Calendar className="text-emerald-600 w-5 h-5" /> 
                Historial de Facturas y Ventas Realizadas
              </h3>
              <p className="text-xs text-slate-400 font-semibold mt-0.5">
                Mostrando {filteredSales.length} comprobantes {
                  selectedRegister === 'ALL' ? 'de todas las cajas y sucursales' : 
                  selectedRegister === 'SUCURSAL_1' ? 'de Sucursal 1 (Cajas 1 y 2)' :
                  selectedRegister === 'SUCURSAL_2' ? 'de Sucursal 2 (Cajas 1 y 2)' :
                  selectedRegister === 'S1_CAJA_1' ? 'de Sucursal 1 · Caja 1' :
                  selectedRegister === 'S1_CAJA_2' ? 'de Sucursal 1 · Caja 2' :
                  selectedRegister === 'S2_CAJA_1' ? 'de Sucursal 2 · Caja 1' :
                  'de Sucursal 2 · Caja 2'
                }
              </p>
            </div>

            {/* Register and Status Toggle Controls */}
            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
              <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 shadow-sm overflow-x-auto no-scrollbar max-w-full">
                <button
                  onClick={() => setSelectedRegister('ALL')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-black transition-all whitespace-nowrap ${selectedRegister === 'ALL' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'}`}
                >
                  Todas ({sales.length})
                </button>

                <button
                  onClick={() => setSelectedRegister('SUCURSAL_1')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-black transition-all whitespace-nowrap ${selectedRegister === 'SUCURSAL_1' ? 'bg-emerald-700 text-white' : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'}`}
                  title="Filtrar Sucursal 1 (Cajas 1 y 2)"
                >
                  Sucursal 1 ({sucursal1SalesCount})
                </button>
                <button
                  onClick={() => setSelectedRegister('S1_CAJA_1')}
                  className={`px-2 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${selectedRegister === 'S1_CAJA_1' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:text-slate-900'}`}
                >
                  Caja 1 ({reg1.sales.length})
                </button>
                <button
                  onClick={() => setSelectedRegister('S1_CAJA_2')}
                  className={`px-2 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${selectedRegister === 'S1_CAJA_2' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'}`}
                >
                  Caja 2 ({reg2.sales.length})
                </button>

                <span className="w-px h-4 bg-slate-300 mx-0.5 shrink-0" />

                <button
                  onClick={() => setSelectedRegister('SUCURSAL_2')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-black transition-all whitespace-nowrap ${selectedRegister === 'SUCURSAL_2' ? 'bg-purple-700 text-white' : 'text-purple-700 bg-purple-50 hover:bg-purple-100'}`}
                  title="Filtrar Sucursal 2 (Cajas 1 y 2)"
                >
                  Sucursal 2 ({sucursal2SalesCount})
                </button>
                <button
                  onClick={() => setSelectedRegister('S2_CAJA_1')}
                  className={`px-2 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${selectedRegister === 'S2_CAJA_1' ? 'bg-purple-600 text-white' : 'text-slate-600 hover:text-slate-900'}`}
                >
                  Caja 1 ({reg3.sales.length})
                </button>
                <button
                  onClick={() => setSelectedRegister('S2_CAJA_2')}
                  className={`px-2 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${selectedRegister === 'S2_CAJA_2' ? 'bg-amber-600 text-white' : 'text-slate-600 hover:text-slate-900'}`}
                >
                  Caja 2 ({reg4.sales.length})
                </button>
              </div>

              {/* Status Filter */}
              <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 shadow-sm">
                <button
                  onClick={() => setSelectedStatus('ALL')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-black transition-all ${selectedStatus === 'ALL' ? 'bg-slate-800 text-white' : 'text-slate-600 hover:text-slate-900'}`}
                >
                  Todas
                </button>
                <button
                  onClick={() => setSelectedStatus('ACTIVE')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-black transition-all ${selectedStatus === 'ACTIVE' ? 'bg-emerald-600 text-white' : 'text-emerald-700 hover:bg-emerald-50'}`}
                >
                  Válidas ({sales.filter(s => s.status !== 'ANULADA').length})
                </button>
                <button
                  onClick={() => setSelectedStatus('ANULADA')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-black transition-all ${selectedStatus === 'ANULADA' ? 'bg-rose-600 text-white' : 'text-rose-600 hover:bg-rose-50'}`}
                >
                  Anuladas ({sales.filter(s => s.status === 'ANULADA').length})
                </button>
              </div>
            </div>
          </div>

          {feedbackMsg && (
            <div className={`p-3.5 rounded-2xl flex items-center justify-between text-xs font-bold animate-in slide-in-from-top-2 duration-200 ${
              feedbackMsg.type === 'success' 
                ? 'bg-emerald-50 text-emerald-900 border border-emerald-300' 
                : 'bg-rose-50 text-rose-900 border border-rose-300'
            }`}>
              <div className="flex items-center gap-2">
                {feedbackMsg.type === 'success' ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertCircle className="w-4 h-4 text-rose-600" />}
                <span>{feedbackMsg.text}</span>
              </div>
              <button onClick={() => setFeedbackMsg(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Search Input */}
            <div className="relative">
              <input 
                type="text" 
                placeholder="Buscar por cliente, NIT/CI o N°..." 
                value={filterPatient}
                onChange={(e) => setFilterPatient(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-3.5 h-3.5" />
            </div>

            {/* Cashier / User Filter */}
            <div className="flex items-center gap-1.5 bg-white px-3 py-1.5 border border-slate-200 rounded-xl">
              <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <select
                value={selectedCashier}
                onChange={e => setSelectedCashier(e.target.value)}
                className="w-full text-xs font-bold text-slate-700 bg-transparent outline-none cursor-pointer"
              >
                <option value="ALL">Todos los Usuarios / Cajeros</option>
                {allCashiers.map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            {/* Payment Method Filter */}
            <div className="flex items-center gap-1.5 bg-white px-3 py-1.5 border border-slate-200 rounded-xl">
              <CreditCard className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <select
                value={selectedPayment}
                onChange={e => setSelectedPayment(e.target.value)}
                className="w-full text-xs font-bold text-slate-700 bg-transparent outline-none cursor-pointer"
              >
                <option value="ALL">Todos los Métodos de Pago</option>
                <option value="CASH">Solo Efectivo</option>
                <option value="QR">Solo Pago QR</option>
                <option value="CARD">Solo Tarjeta</option>
              </select>
            </div>
          </div>
        </div>

        {/* Mobile Cards View (< md) */}
        <div className="md:hidden divide-y divide-slate-100">
          {filteredSales.length === 0 ? (
            <div className="px-6 py-12 text-center text-slate-400 italic text-xs font-bold">
              No se encontraron registros de ventas con los filtros seleccionados.
            </div>
          ) : (
            filteredSales.map((sale) => {
              const caja = normalizeCashRegisterDisplay(sale.cashRegister);
              const saleBranch = getSaleBranch(sale);
              const isSuc2 = isBranch2Name(saleBranch);
              const isVoided = sale.status === 'ANULADA';
              return (
                <div
                  key={`mob-${sale.id}`}
                  onClick={() => setSelectedSale(sale)}
                  className={`p-3.5 space-y-2.5 active:bg-slate-50 cursor-pointer ${
                    isVoided ? 'bg-rose-50/40' : 'bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-xs font-black text-slate-900">
                          #{sale.id.replace(/\D/g, '').substring(0, 7) || sale.id}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                          isSuc2
                            ? (caja === 'Caja 1' ? 'bg-purple-50 text-purple-700' : 'bg-amber-50 text-amber-700')
                            : (caja === 'Caja 1' ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700')
                        }`}>
                          Suc. {isSuc2 ? 2 : 1} · {caja}
                        </span>
                        {isVoided && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-rose-100 text-rose-700">
                            ANULADA
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-black text-slate-800 truncate mt-0.5">
                        {sale.customerName || 'Venta General'}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {new Date(sale.timestamp).toLocaleDateString('es-BO')} · {new Date(sale.timestamp).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })} · {sale.paymentMethod}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className={`text-base font-black font-mono tabular-nums ${isVoided ? 'line-through text-slate-400' : 'text-emerald-700'}`}>
                        {currencySymbol}{sale.total.toFixed(2)}
                      </span>
                      <span className="block text-[10px] font-bold text-slate-400">
                        {sale.cashierName || sale.userId}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <span className="text-[10px] font-bold text-slate-500">
                      {sale.documentType === 'RECIBO' ? 'Recibo' : 'Factura'} · NIT: {sale.clientNit || '0'}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          generate5x8Invoice(sale, currencySymbol, pharmacyInfo);
                        }}
                        className="p-2 text-slate-500 hover:text-emerald-600 bg-slate-50 rounded-lg"
                        title="Imprimir Factura 5x8"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          exportSingleInvoiceToExcel(sale, pharmacyInfo, currencySymbol);
                        }}
                        className="p-2 text-slate-500 hover:text-emerald-600 bg-slate-50 rounded-lg"
                        title="Descargar Factura en Excel"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                      </button>
                      {!isVoided && onVoidSale && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setVoidModalSale(sale);
                          }}
                          className="p-2 text-slate-500 hover:text-rose-600 bg-slate-50 rounded-lg"
                          title="Anular Factura"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table (>= md) */}
        <div className="hidden md:block overflow-x-auto no-scrollbar">
          <table className="w-full text-left min-w-[850px]">
            <thead className="bg-slate-100 text-[9px] font-black text-slate-500 uppercase tracking-widest">
              <tr>
                <th className="px-4 py-3.5">N° Factura</th>
                <th className="px-4 py-3.5">Fecha y Hora</th>
                <th className="px-4 py-3.5">Estado</th>
                <th className="px-4 py-3.5">Caja</th>
                <th className="px-4 py-3.5">Cajero / Usuario</th>
                <th className="px-4 py-3.5">Cliente / Paciente</th>
                <th className="px-4 py-3.5">NIT / CI</th>
                <th className="px-4 py-3.5">Comprobante</th>
                <th className="px-4 py-3.5">Pago</th>
                <th className="px-4 py-3.5 text-right">Total Factura</th>
                <th className="px-4 py-3.5 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSales.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-8 py-16 text-center text-slate-400 italic font-bold">
                    No se encontraron registros de ventas con los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                filteredSales.map(sale => {
                  const caja = normalizeCashRegisterDisplay(sale.cashRegister);
                  const saleBranch = getSaleBranch(sale);
                  const isSuc2 = isBranch2Name(saleBranch);
                  const isVoided = sale.status === 'ANULADA';

                  return (
                    <tr 
                      key={sale.id} 
                      onClick={() => setSelectedSale(sale)}
                      className={`hover:bg-slate-50 transition-colors cursor-pointer group text-xs font-medium ${
                        isVoided ? 'bg-rose-50/40 text-slate-500' : 'text-slate-700'
                      }`}
                    >
                      <td className="px-4 py-3.5 font-mono text-[11px] font-bold text-slate-900">
                        {sale.id.replace(/\D/g, '').substring(0, 7) || sale.id}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">
                        <div className="flex flex-col">
                          <span className="font-bold">{new Date(sale.timestamp).toLocaleDateString('es-BO')}</span>
                          <span className="text-[10px] text-slate-400">{new Date(sale.timestamp).toLocaleTimeString('es-BO')}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        {isVoided ? (
                          <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-rose-100 text-rose-700 border border-rose-300">
                            ANULADA
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-200">
                            VÁLIDA
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-col">
                          <span className={`inline-block px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider w-fit ${
                            isSuc2
                              ? (caja === 'Caja 1' ? 'bg-purple-50 text-purple-700 border border-purple-200' : 'bg-amber-50 text-amber-700 border border-amber-200')
                              : (caja === 'Caja 1' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-blue-50 text-blue-700 border border-blue-200')
                          }`}>
                            {caja}
                          </span>
                          <span className="text-[8px] font-bold text-slate-400 mt-0.5">
                            {saleBranch.split('(')[0].trim()}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-bold text-slate-800">
                        {sale.cashierName || sale.userId}
                      </td>
                      <td className="px-4 py-3.5 font-black text-slate-800">
                        {sale.customerName}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[11px] text-slate-500">
                        {sale.clientNit || '0'}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider ${sale.documentType === 'RECIBO' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'}`}>
                          {sale.documentType === 'RECIBO' ? 'Recibo' : 'Factura'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider ${
                          sale.paymentMethod === 'QR' ? 'bg-emerald-100 text-emerald-800' : 
                          sale.paymentMethod === 'CARD' ? 'bg-purple-100 text-purple-800' : 
                          'bg-slate-100 text-slate-700'
                        }`}>
                          {sale.paymentMethod}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right font-black text-sm">
                        {isVoided ? (
                          <span className="line-through text-slate-400">{currencySymbol}{sale.total.toFixed(2)}</span>
                        ) : (
                          <span className="text-emerald-700">{currencySymbol}{sale.total.toFixed(2)}</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              generate5x8Invoice(sale, currencySymbol, pharmacyInfo);
                            }}
                            className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
                            title="Imprimir Factura 5x8"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              exportSingleInvoiceToExcel(sale, pharmacyInfo, currencySymbol);
                            }}
                            className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
                            title="Descargar Factura en Excel"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5" />
                          </button>

                          {/* Void Invoice Button */}
                          {!isVoided && onVoidSale && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setVoidModalSale(sale);
                              }}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                              title="Anular Factura y Devolver Stock al Inventario"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-emerald-500 transition-colors" />
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sale Detail Modal with 5x8 Printing, Excel Download, and Void Button */}
      {selectedSale && (
        <div className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[92dvh]">
            <div className={`p-4 sm:p-6 text-white flex justify-between items-center gap-2 shrink-0 ${
              selectedSale.status === 'ANULADA' ? 'bg-rose-950' : 'bg-slate-900'
            }`}>
              <div className="flex items-center gap-3">
                <div className={`p-2.5 rounded-xl ${
                  selectedSale.status === 'ANULADA' ? 'bg-rose-600' : 'bg-emerald-500'
                }`}>
                  <ShoppingBag className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h2 className="text-lg md:text-xl font-black">
                    {selectedSale.status === 'ANULADA' ? 'Comprobante ANULADO' : 'Detalle de Comprobante de Venta'}
                  </h2>
                  <p className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">
                    {selectedSale.documentType === 'RECIBO' ? 'Recibo' : 'Factura'} • {getSaleBranch(selectedSale).split('(')[0].trim()} ({normalizeCashRegisterDisplay(selectedSale.cashRegister)}) • ID: {selectedSale.id}
                  </p>
                </div>
              </div>
              <button onClick={() => setSelectedSale(null)} className="p-2 hover:bg-white/10 rounded-lg transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-5 md:p-7 overflow-y-auto flex-1 no-scrollbar space-y-6">
              
              {/* If voided, prominent alert banner */}
              {selectedSale.status === 'ANULADA' && (
                <div className="p-4 bg-rose-50 border-2 border-rose-300 rounded-2xl flex items-center justify-between animate-in fade-in">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 bg-rose-600 text-white rounded-xl">
                      <Ban className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-xs font-black text-rose-950 uppercase">FACTURA ANULADA - SIN VALOR FISCAL</h4>
                      <p className="text-[11px] text-rose-800 font-bold">
                        Motivo: "{selectedSale.cancellationReason || 'Anulada'}"
                      </p>
                      <p className="text-[10px] text-rose-600">
                        Anulada el: {new Date(selectedSale.cancelledAt || Date.now()).toLocaleString('es-BO')} por {selectedSale.cancelledBy || 'Administrador'}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-black bg-rose-200 text-rose-900 px-2.5 py-1 rounded-xl">
                    Stock Reintegrado
                  </span>
                </div>
              )}

              {/* Top metadata grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-100 text-xs">
                <div>
                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Estado</p>
                  <p className={`font-black ${selectedSale.status === 'ANULADA' ? 'text-rose-600' : 'text-emerald-700'}`}>
                    {selectedSale.status === 'ANULADA' ? 'ANULADA' : 'VÁLIDA'}
                  </p>
                </div>
                <div>
                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Sucursal y Caja</p>
                  <p className="font-black text-emerald-700">
                    {getSaleBranch(selectedSale).split('(')[0].trim()} · {normalizeCashRegisterDisplay(selectedSale.cashRegister)}
                  </p>
                </div>
                <div>
                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Cajero / Usuario</p>
                  <p className="font-bold text-slate-800">{selectedSale.cashierName || selectedSale.userId}</p>
                </div>
                <div>
                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Fecha y Hora</p>
                  <p className="font-bold text-slate-800">{new Date(selectedSale.timestamp).toLocaleString('es-BO')}</p>
                </div>
                <div>
                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Cliente / Paciente</p>
                  <p className="font-bold text-slate-800">{selectedSale.customerName}</p>
                </div>
                <div>
                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">NIT / CI Cliente</p>
                  <p className="font-mono font-bold text-slate-800">{selectedSale.clientNit || '0'}</p>
                </div>
                <div>
                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Método de Pago</p>
                  <p className="font-bold text-slate-800">{selectedSale.paymentMethod}</p>
                </div>
              </div>

              {/* Items Sold */}
              <div className="space-y-3">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Medicamentos Facturados</p>
                <div className="space-y-2">
                  {selectedSale.items.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-100">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 bg-white rounded-lg flex items-center justify-center border border-slate-100">
                          <Pill className="w-4 h-4 text-emerald-500" />
                        </div>
                        <div>
                          <p className="text-xs font-black text-slate-800 uppercase">{item.medication.name}</p>
                          <p className="text-[10px] text-slate-400 font-bold">
                            {item.quantity} {item.isFractional ? 'unidades' : 'cajas'} • Lote: <span className="text-emerald-700">{item.selectedBatch}</span>
                          </p>
                        </div>
                      </div>
                      <p className="font-black text-slate-900 text-sm">{currencySymbol}{item.subtotal.toFixed(2)}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Totals */}
              <div className="pt-4 border-t border-slate-100 flex justify-between items-end">
                <div>
                  <p className="text-xs font-bold text-slate-400">Total Liquidado</p>
                  <p className="text-[11px] text-slate-500 font-medium">
                    {selectedSale.status === 'ANULADA' ? 'Comprobante ANULADO - Stock restaurado' : 'Comprobante emitido satisfactoriamente'}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Total</p>
                  <p className={`text-2xl font-black ${selectedSale.status === 'ANULADA' ? 'line-through text-slate-400' : 'text-emerald-600'}`}>
                    {currencySymbol}{selectedSale.total.toFixed(2)}
                  </p>
                </div>
              </div>
            </div>
            
            {/* Modal Action Footer with Requested Print & Export Features & Void Button */}
            <div className="p-3.5 sm:p-6 bg-slate-50 border-t border-slate-100 flex flex-wrap gap-2 shrink-0">
              {/* Void Button inside modal */}
              {selectedSale.status !== 'ANULADA' && onVoidSale && (
                <button
                  type="button"
                  onClick={() => setVoidModalSale(selectedSale)}
                  className="min-h-[44px] py-2.5 px-4 bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-700 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all active:scale-95"
                >
                  <Ban className="w-4 h-4 text-rose-600" />
                  <span>Anular Factura</span>
                </button>
              )}

              {/* 5x8 Printing Button */}
              <button 
                onClick={() => generate5x8Invoice(selectedSale, currencySymbol, pharmacyInfo)}
                className="flex-1 min-w-[140px] min-h-[44px] py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 transition-all"
              >
                <Printer className="w-4 h-4" />
                <span>Imprimir 5x8</span>
              </button>

              {/* Single Excel Invoice Button */}
              <button 
                onClick={() => exportSingleInvoiceToExcel(selectedSale, pharmacyInfo, currencySymbol)}
                className="min-h-[44px] py-2.5 px-4 bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                <span>Excel</span>
              </button>

              {/* 80mm Ticket Print */}
              <button 
                onClick={() => generateBolivianInvoice(selectedSale, currencySymbol, pharmacyInfo)}
                className="min-h-[44px] py-2.5 px-3 bg-white border border-slate-200 text-slate-500 hover:bg-slate-100 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-all"
                title="Imprimir formato ticket térmico 80mm"
              >
                <Receipt className="w-4 h-4" />
                <span>80mm</span>
              </button>

              <button 
                onClick={() => setSelectedSale(null)}
                className="min-h-[44px] py-2.5 px-4 bg-slate-900 hover:bg-black text-white rounded-xl font-bold text-xs uppercase tracking-wider transition-all"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal to Void Sale */}
      {voidModalSale && (
        <div className="fixed inset-0 z-[250] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden border border-slate-200 animate-in zoom-in-95 duration-200 max-h-[92dvh] flex flex-col">
            <div className="p-5 bg-rose-600 text-white flex justify-between items-center">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-white/20 rounded-xl">
                  <Ban className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="text-base font-black">¿Anular esta Factura / Venta?</h3>
                  <p className="text-[11px] text-rose-100 font-bold">Comprobante ID: {voidModalSale.id}</p>
                </div>
              </div>
              <button onClick={() => setVoidModalSale(null)} className="text-white/80 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto">
              <div className="bg-rose-50 border border-rose-200 p-3.5 rounded-2xl text-xs text-rose-900 space-y-1">
                <p className="font-black flex items-center gap-1.5 text-rose-950">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  Efecto inmediato en inventario y caja:
                </p>
                <p className="text-slate-700">
                  1. Todos los medicamentos ({voidModalSale.items.length} productos) serán <strong>restituidos al inventario</strong> automáticamente.
                </p>
                <p className="text-slate-700">
                  2. El monto de <strong>{currencySymbol}{voidModalSale.total.toFixed(2)}</strong> se deducirá de los ingresos netos.
                </p>
              </div>

              <div>
                <label className="text-[11px] font-black text-slate-700 uppercase tracking-wider block mb-1">
                  Motivo de la Anulación *
                </label>
                <input
                  type="text"
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  placeholder="Ej: Devolución de cliente, error en precio, cambio de medicamento..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-rose-500"
                  required
                />
              </div>

              <div className="pt-2 flex flex-col-reverse sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={() => setVoidModalSale(null)}
                  className="min-h-[44px] flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-2xl transition-all"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmVoid}
                  className="min-h-[44px] flex-[2] py-3 bg-rose-600 hover:bg-rose-700 text-white text-xs font-black rounded-2xl shadow-lg shadow-rose-600/25 transition-all flex items-center justify-center gap-2 active:scale-95"
                >
                  <Ban className="w-4 h-4" />
                  <span>Confirmar Anulación</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

export default Reports;
