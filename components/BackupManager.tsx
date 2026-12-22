import React, { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Database,
  Download,
  Upload,
  FileSpreadsheet,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Cloud,
  RefreshCw,
  Pill,
  ShoppingBag,
  Users,
  Truck,
  Receipt,
  UserCog,
  ArrowRightLeft,
  Clock,
  Lock,
  X,
  FileJson
} from 'lucide-react';
import {
  Medication,
  Customer,
  User,
  SaleRecord,
  Supplier,
  Purchase,
  StockTransfer,
  PharmacyInfo,
  InsurancePlan,
  Currency
} from '@/types';

interface BackupExportResult {
  exportedAt: string;
  filename: string;
  counts: {
    medications: number;
    customers: number;
    staff: number;
    sales: number;
    suppliers: number;
    purchases: number;
    stockTransfers: number;
  };
}

interface BackupImportResult {
  success: boolean;
  counts: {
    medications: number;
    customers: number;
    staff: number;
    sales: number;
    suppliers: number;
    purchases: number;
    stockTransfers: number;
  };
}

interface BackupManagerProps {
  medications: Medication[];
  customers: Customer[];
  staff: User[];
  sales: SaleRecord[];
  suppliers: Supplier[];
  purchases: Purchase[];
  stockTransfers: StockTransfer[];
  pharmacyInfo: PharmacyInfo;
  discountPlans: InsurancePlan[];
  currency: Currency;
  businessQR: string | null;
  isCloudConnected: boolean;
  cloudLastSync: string | null;
  isSyncingWithCloud: boolean;
  onExportBackup: () => BackupExportResult | void;
  onImportBackup: (data: any) => BackupImportResult | void;
  onManualCloudSync: () => Promise<{ success: boolean; message: string }>;
  currentUserRole?: string;
}

const BackupManager: React.FC<BackupManagerProps> = ({
  medications,
  customers,
  staff,
  sales,
  suppliers,
  purchases,
  stockTransfers,
  pharmacyInfo,
  discountPlans,
  currency,
  businessQR,
  isCloudConnected,
  cloudLastSync,
  isSyncingWithCloud,
  onExportBackup,
  onImportBackup,
  onManualCloudSync,
  currentUserRole = 'ADMIN'
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => {
    try {
      return localStorage.getItem('FARMA_LAST_BACKUP_AT');
    } catch {
      return null;
    }
  });
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [pendingRestore, setPendingRestore] = useState<{
    fileName: string;
    exportedAt?: string;
    data: any;
  } | null>(null);
  const [isSyncingNow, setIsSyncingNow] = useState(false);

  if (currentUserRole !== 'ADMIN') {
    return (
      <div className="p-6 md:p-10 max-w-3xl mx-auto text-center space-y-6 py-16 pb-28 md:pb-12">
        <div className="inline-flex bg-amber-500/10 text-amber-500 p-5 rounded-full border border-amber-500/20">
          <Lock className="w-12 h-12" />
        </div>
        <div className="space-y-2">
          <h2 className="text-2xl font-black text-slate-800 tracking-tight">Acceso Restringido</h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Solo un usuario con rol de <strong className="text-slate-700">Administrador</strong> puede descargar o restaurar copias de seguridad completas del sistema.
          </p>
        </div>
      </div>
    );
  }

  const totalInventoryBoxes = medications.reduce((sum, m) => sum + (m.stockBoxes || 0), 0);
  const totalSalesRevenue = sales
    .filter((s) => s.status !== 'ANULADA')
    .reduce((sum, s) => sum + (s.total || 0), 0);

  const handleDownloadJsonBackup = () => {
    try {
      const res = onExportBackup();
      const timestamp = (res && 'exportedAt' in res ? res.exportedAt : null) || new Date().toISOString();
      setLastBackupAt(timestamp);
      setStatusMessage({
        type: 'success',
        text: 'Copia de seguridad completa (.json) descargada correctamente con todos tus registros.'
      });
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Error al generar el archivo de respaldo.'
      });
    }
  };

  const handleExportCompleteExcel = () => {
    try {
      const wb = XLSX.utils.book_new();

      const medsSheet = medications.map((m) => ({
        ID: m.id,
        Nombre: m.name,
        PrincipioActivo: m.genericName,
        Laboratorio: m.laboratory,
        Categoria: m.category,
        Tipo: m.isUnitOnly ? 'Solo Unidades' : 'Por Caja',
        UnidadesPorCaja: m.unitsPerBox,
        CostoCaja: m.costPriceBox ?? 0,
        CostoUnidad: m.costPriceUnit ?? 0,
        PrecioCaja: m.priceBox,
        PrecioUnidad: m.priceUnit,
        StockCajas: m.stockBoxes,
        StockUnidades: m.stockUnits,
        StockMinimo: m.minStock,
        Controlado: m.isControlled ? 'SI' : 'NO',
        Lotes: (m.batches || [])
          .map((b) => `${b.lotNumber} (Emis: ${b.issueDate || 'S/F'} | Venc: ${b.expiryDate}: ${b.quantity} uds)`)
          .join(' | ')
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(medsSheet.length ? medsSheet : [{ Info: 'Sin medicamentos' }]),
        'Inventario'
      );

      const salesSheet = sales.map((s) => ({
        ID: s.id,
        Fecha: s.timestamp,
        Estado: s.status || 'COMPLETADA',
        Caja: s.cashRegister || 'Caja 1',
        Cajero: s.cashierName || s.userId,
        Cliente: s.customerName || 'Venta General',
        NIT_CI: s.clientNit || '0',
        Comprobante: s.documentType || 'FACTURA',
        MetodoPago: s.paymentMethod,
        Total: s.total,
        Productos: (s.items || [])
          .map((it) => `${it.medication?.name || 'Item'} x${it.quantity} (${it.isFractional ? 'Ud' : 'Caja'})`)
          .join(' | ')
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(salesSheet.length ? salesSheet : [{ Info: 'Sin ventas' }]),
        'Ventas'
      );

      const customersSheet = customers.map((c) => ({
        ID: c.id,
        Nombre: c.name,
        CI_DNI: c.dni,
        Telefono: c.phone || '',
        Email: c.email || '',
        Direccion: c.address || '',
        PlanDescuento: c.insuranceId,
        ComprasRegistradas: (c.history || []).length
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(customersSheet.length ? customersSheet : [{ Info: 'Sin pacientes' }]),
        'Pacientes'
      );

      const suppliersSheet = suppliers.map((sp) => ({
        ID: sp.id,
        Nombre: sp.name,
        Telefono: sp.phone,
        CI_NIT: sp.ci,
        Direccion: sp.address,
        Estado: sp.status === 'active' ? 'Activo' : 'Inactivo',
        Registro: sp.registrationDate
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(suppliersSheet.length ? suppliersSheet : [{ Info: 'Sin proveedores' }]),
        'Proveedores'
      );

      const purchasesSheet = purchases.map((p) => ({
        ID: p.id,
        Fecha: p.registrationDate,
        Factura: p.invoiceNumber,
        Proveedor: p.supplierName,
        Almacen: p.warehouseName,
        Estado: p.status,
        Total: p.total,
        Items: (p.items || []).map((i) => `${i.medicationName} x${i.quantity}`).join(' | ')
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(purchasesSheet.length ? purchasesSheet : [{ Info: 'Sin compras' }]),
        'Compras'
      );

      const transfersSheet = stockTransfers.map((t) => ({
        ID: t.id,
        Fecha: t.timestamp,
        Medicamento: t.medicationName,
        Origen: t.fromBranch,
        Destino: t.toBranch,
        Cajas: t.quantityBoxes,
        Unidades: t.quantityUnits,
        Lote: t.lotNumber || '',
        Responsable: t.responsibleUser,
        Notas: t.notes || ''
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(transfersSheet.length ? transfersSheet : [{ Info: 'Sin traspasos' }]),
        'Traspasos'
      );

      const staffSheet = staff.map((u) => ({
        ID: u.id,
        Nombre: u.name,
        Usuario: u.username,
        Rol: u.customRoleName || u.role,
        CajaAsignada: u.assignedRegister || 'Caja 1',
        Telefono: u.phone || '',
        Email: u.email || ''
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(staffSheet.length ? staffSheet : [{ Info: 'Sin personal' }]),
        'Personal'
      );

      const configSheet = [
        {
          Farmacia: pharmacyInfo.commercialName,
          RazonSocial: pharmacyInfo.name,
          NIT: pharmacyInfo.nit,
          Ciudad: pharmacyInfo.city,
          Direccion: pharmacyInfo.address,
          Telefono: pharmacyInfo.phone,
          Moneda: `${currency.code} (${currency.symbol})`,
          PlanesDescuento: discountPlans.map((d) => `${d.name} (${d.coveragePercent}%)`).join(', ')
        }
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(configSheet), 'Configuracion');

      const filename = `FarmaPOS_Respaldo_Completo_${new Date().toISOString().slice(0, 10)}.xlsx`;
      XLSX.writeFile(wb, filename);
      const nowIso = new Date().toISOString();
      try { localStorage.setItem('FARMA_LAST_BACKUP_AT', nowIso); } catch {}
      setLastBackupAt(nowIso);
      setStatusMessage({
        type: 'success',
        text: 'Libro de Excel (.xlsx) descargado con todas las hojas de datos.'
      });
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'No se pudo generar el archivo Excel.'
      });
    }
  };

  const handleSelectBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (fileInputRef.current) fileInputRef.current.value = '';

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const parsed = JSON.parse(String(evt.target?.result || ''));
        if (!parsed || typeof parsed !== 'object') {
          throw new Error('Formato de archivo no válido.');
        }
        const hasAny =
          Array.isArray(parsed.medications) ||
          Array.isArray(parsed.sales) ||
          Array.isArray(parsed.customers) ||
          Array.isArray(parsed.staff) ||
          Array.isArray(parsed.suppliers) ||
          Array.isArray(parsed.purchases);

        if (!hasAny) {
          throw new Error('El archivo seleccionado no contiene tablas reconocibles de FarmaPOS.');
        }

        setPendingRestore({
          fileName: file.name,
          exportedAt: parsed.exportedAt,
          data: parsed
        });
        setStatusMessage(null);
      } catch (err: any) {
        setStatusMessage({
          type: 'error',
          text: err?.message || 'Error al leer el archivo de respaldo .json.'
        });
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmRestore = () => {
    if (!pendingRestore) return;
    try {
      const res = onImportBackup(pendingRestore.data);
      const counts = res && 'counts' in res ? res.counts : null;
      setPendingRestore(null);
      setStatusMessage({
        type: 'success',
        text: counts
          ? `¡Restauración completada! Se cargaron ${counts.medications} medicamentos, ${counts.sales} ventas, ${counts.customers} pacientes y ${counts.staff} usuarios.`
          : '¡Copia de seguridad restaurada correctamente en todo el sistema!'
      });
    } catch (err: any) {
      setPendingRestore(null);
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Error al restaurar la copia de seguridad.'
      });
    }
  };

  const handleSyncToCloud = async () => {
    setIsSyncingNow(true);
    try {
      const res = await onManualCloudSync();
      setStatusMessage({
        type: res.success ? 'success' : 'error',
        text: res.message
      });
    } finally {
      setIsSyncingNow(false);
    }
  };

  const summaryItems = [
    {
      label: 'Medicamentos',
      count: medications.length,
      detail: `${totalInventoryBoxes} cajas registradas`,
      icon: Pill,
      accent: 'bg-emerald-50 text-emerald-700 border-emerald-200'
    },
    {
      label: 'Ventas y Facturas',
      count: sales.length,
      detail: `${currency.symbol}${totalSalesRevenue.toFixed(2)} neto`,
      icon: Receipt,
      accent: 'bg-blue-50 text-blue-700 border-blue-200'
    },
    {
      label: 'Pacientes',
      count: customers.length,
      detail: 'Clientes registrados',
      icon: Users,
      accent: 'bg-indigo-50 text-indigo-700 border-indigo-200'
    },
    {
      label: 'Proveedores',
      count: suppliers.length,
      detail: 'Laboratorios y distribuidores',
      icon: Truck,
      accent: 'bg-amber-50 text-amber-700 border-amber-200'
    },
    {
      label: 'Compras',
      count: purchases.length,
      detail: 'Órdenes e ingresos',
      icon: ShoppingBag,
      accent: 'bg-purple-50 text-purple-700 border-purple-200'
    },
    {
      label: 'Personal y Usuarios',
      count: staff.length,
      detail: 'Cuentas y permisos',
      icon: UserCog,
      accent: 'bg-slate-100 text-slate-700 border-slate-200'
    },
    {
      label: 'Traspasos',
      count: stockTransfers.length,
      detail: 'Movimientos entre sucursales',
      icon: ArrowRightLeft,
      accent: 'bg-teal-50 text-teal-700 border-teal-200'
    },
    {
      label: 'Ajustes y QR',
      count: discountPlans.length,
      detail: businessQR ? 'Planes de dto + QR pago' : 'Planes + datos farmacia',
      icon: ShieldCheck,
      accent: 'bg-emerald-50 text-emerald-700 border-emerald-200'
    }
  ];

  return (
    <div className="p-3 sm:p-5 md:p-6 lg:p-8 max-w-6xl mx-auto space-y-5 pb-28 md:pb-12">
      {/* Encabezado */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-slate-900 rounded-xl text-white shadow-sm shrink-0">
            <Database className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-400" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              Copia de Seguridad y Respaldo
            </h1>
            <p className="text-xs text-slate-500">
              Descarga o restaura el 100% de los datos insertados en tu farmacia desde celular o PC.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-600 bg-white border border-slate-200 rounded-xl px-3 py-2 self-start sm:self-auto">
          <Clock className="w-4 h-4 text-emerald-600 shrink-0" />
          <div className="leading-tight">
            <span className="block text-[10px] font-bold uppercase text-slate-400">Último respaldo local</span>
            <span className="font-bold text-slate-800 tabular-nums">
              {lastBackupAt ? new Date(lastBackupAt).toLocaleString('es-BO') : 'Sin descargas recientes'}
            </span>
          </div>
        </div>
      </header>

      {/* Mensaje de estado */}
      {statusMessage && (
        <div
          className={`p-3.5 rounded-2xl border flex items-start justify-between gap-3 text-xs font-bold ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            {statusMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            )}
            <span>{statusMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="p-1 text-slate-400 hover:text-slate-700 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Acciones Principales: Exportar & Restaurar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Tarjeta 1: Crear y Descargar Copia */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-700 shrink-0">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-slate-900">
                Crear Copia de Seguridad
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Guarda una copia exacta de todos tus productos, lotes, ventas, pacientes, proveedores, compras, traspasos, usuarios y QR de pago.
              </p>
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={handleDownloadJsonBackup}
              className="w-full min-h-[48px] px-4 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2.5 shadow-sm active:scale-[0.99] transition-all cursor-pointer"
            >
              <FileJson className="w-4 h-4 shrink-0" />
              <span>Descargar Respaldo Completo (.json)</span>
            </button>

            <button
              type="button"
              onClick={handleExportCompleteExcel}
              className="w-full min-h-[46px] px-4 py-2.5 bg-slate-900 hover:bg-black text-white rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2.5 active:scale-[0.99] transition-all cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Exportar Todo a Excel Multi-Hoja (.xlsx)</span>
            </button>
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed border-t border-slate-100 pt-3">
            Recomendación: Usa el archivo <strong className="text-slate-700">.json</strong> si deseas restaurar los datos en otro equipo o teléfono sin perder lotes, usuarios ni configuraciones. Usa <strong className="text-slate-700">.xlsx</strong> para abrir y revisar todo en Excel.
          </p>
        </section>

        {/* Tarjeta 2: Restaurar o Sincronizar */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4 shadow-xs flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-xl text-blue-700 shrink-0">
                <Upload className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-black text-slate-900">
                  Restaurar desde Archivo
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Carga un archivo <strong className="text-slate-700">.json</strong> guardado previamente para recuperar todos los registros localmente y en Supabase.
                </p>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleSelectBackupFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full min-h-[48px] px-4 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2.5 shadow-sm active:scale-[0.99] transition-all cursor-pointer"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>Seleccionar Archivo de Respaldo (.json)</span>
            </button>
          </div>

          {/* Estado de Nube Supabase */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Cloud
                className={`w-5 h-5 shrink-0 ${
                  isCloudConnected ? 'text-emerald-600' : 'text-slate-400'
                }`}
              />
              <div className="min-w-0">
                <p className="text-xs font-black text-slate-800 truncate">
                  {isCloudConnected ? 'Respaldo en Nube Supabase Activo' : 'Modo Local (Sin nube conectada)'}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {cloudLastSync ? `Última sincronización: ${cloudLastSync}` : 'Sincronización multi-dispositivo'}
                </p>
              </div>
            </div>
            {isCloudConnected && (
              <button
                type="button"
                disabled={isSyncingNow || isSyncingWithCloud}
                onClick={handleSyncToCloud}
                className="min-h-[40px] px-3.5 py-2 bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-slate-800 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-emerald-600 ${
                    isSyncingNow || isSyncingWithCloud ? 'animate-spin' : ''
                  }`}
                />
                <span>Subir a la Nube</span>
              </button>
            )}
          </div>
        </section>
      </div>

      {/* Confirmación previa a restaurar */}
      {pendingRestore && (
        <section className="bg-amber-50 border border-amber-300 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  Vista previa del respaldo: {pendingRestore.fileName}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  {pendingRestore.exportedAt
                    ? `Fecha de creación: ${new Date(pendingRestore.exportedAt).toLocaleString('es-BO')}`
                    : 'Fecha no especificada'}{' '}
                  · Al confirmar se reemplazarán los datos actuales y se sincronizarán con la nube.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPendingRestore(null)}
              className="p-1 text-slate-500 hover:text-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="bg-white border border-amber-200 rounded-xl p-2.5">
              <span className="text-[10px] font-bold text-slate-500 block">Medicamentos</span>
              <span className="text-base font-black text-slate-900 tabular-nums">
                {Array.isArray(pendingRestore.data.medications) ? pendingRestore.data.medications.length : 0}
              </span>
            </div>
            <div className="bg-white border border-amber-200 rounded-xl p-2.5">
              <span className="text-[10px] font-bold text-slate-500 block">Ventas</span>
              <span className="text-base font-black text-slate-900 tabular-nums">
                {Array.isArray(pendingRestore.data.sales) ? pendingRestore.data.sales.length : 0}
              </span>
            </div>
            <div className="bg-white border border-amber-200 rounded-xl p-2.5">
              <span className="text-[10px] font-bold text-slate-500 block">Pacientes / Provs</span>
              <span className="text-base font-black text-slate-900 tabular-nums">
                {(Array.isArray(pendingRestore.data.customers) ? pendingRestore.data.customers.length : 0)} /{' '}
                {(Array.isArray(pendingRestore.data.suppliers) ? pendingRestore.data.suppliers.length : 0)}
              </span>
            </div>
            <div className="bg-white border border-amber-200 rounded-xl p-2.5">
              <span className="text-[10px] font-bold text-slate-500 block">Personal / Compras</span>
              <span className="text-base font-black text-slate-900 tabular-nums">
                {(Array.isArray(pendingRestore.data.staff) ? pendingRestore.data.staff.length : 0)} /{' '}
                {(Array.isArray(pendingRestore.data.purchases) ? pendingRestore.data.purchases.length : 0)}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row justify-end gap-2">
            <button
              type="button"
              onClick={() => setPendingRestore(null)}
              className="min-h-[44px] px-4 py-2 bg-white border border-slate-300 text-slate-700 rounded-xl text-xs font-bold hover:bg-slate-100 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmRestore}
              className="min-h-[44px] px-5 py-2 bg-slate-900 hover:bg-black text-white rounded-xl text-xs font-black flex items-center justify-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>Confirmar y Restaurar Todo</span>
            </button>
          </div>
        </section>
      )}

      {/* Resumen de todos los datos insertados actualmente */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-black text-slate-800 uppercase tracking-wider">
            Datos incluidos en tu Copia de Seguridad
          </h2>
          <span className="text-xs font-bold text-slate-500 tabular-nums">
            Total: {medications.length + sales.length + customers.length + suppliers.length + purchases.length + staff.length + stockTransfers.length} registros
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {summaryItems.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 space-y-2 shadow-2xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-600 truncate">{item.label}</span>
                  <div className={`p-1.5 rounded-lg border shrink-0 ${item.accent}`}>
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                </div>
                <div>
                  <p className="text-2xl font-black text-slate-900 tabular-nums leading-none">
                    {item.count}
                  </p>
                  <p className="text-[11px] text-slate-500 font-medium mt-1 truncate">
                    {item.detail}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

export default BackupManager;
