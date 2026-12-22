
import React, { useState, useMemo, useEffect } from 'react';
import { 
  Search, ShoppingBag, Plus, Minus, Trash2, CheckCircle2, User, 
  FileText, AlertCircle, ShieldCheck, X, ChevronUp, Printer, 
  CreditCard, DollarSign, QrCode, Activity, Receipt, Store, 
  FileSpreadsheet, Clock, AlertTriangle, TrendingUp, Percent, Sparkles, Tag,
  Ban, RotateCcw, Building2, Lock
} from 'lucide-react';
import { Medication, SaleItem, InsurancePlan, PrescriptionData, Customer, SaleRecord, PharmacyInfo, User as UserType, CashRegisterId } from '@/types';
import {
  DEFAULT_DISCOUNT_PLANS,
  BRANCH_1_KEY,
  BRANCH_2_KEY,
  BRANCH_CAJAS,
  getRegisterBranch,
  normalizeCashRegisterDisplay,
  getMedBranchStock,
  isBranch2Name
} from '@/constants';
import DecimalInput from '@/components/ui/DecimalInput';
import { generateBolivianInvoice, generate5x8Invoice, exportSingleInvoiceToExcel } from '../lib/invoiceUtils';

interface PosSystemProps {
  medications: Medication[];
  customers: Customer[];
  onCompleteSale: (
    items: SaleItem[], 
    insurance: InsurancePlan, 
    paymentMethod: any, 
    customer?: Customer, 
    prescription?: PrescriptionData,
    documentType?: 'FACTURA' | 'RECIBO',
    clientNitCi?: string,
    qrVerified?: boolean,
    cashRegisterParam?: CashRegisterId,
    branchNameParam?: string
  ) => SaleRecord;
  onVoidSale?: (saleId: string, reason: string) => { success: boolean; message: string };
  onAddPatient: (patient: Customer) => void;
  currencySymbol: string;
  businessQR: string | null;
  pharmacyInfo?: PharmacyInfo;
  currentUser?: UserType | null;
  activeCashRegister?: CashRegisterId;
  onChangeCashRegister?: (reg: CashRegisterId) => void;
  activeBranch?: string;
  onChangeBranch?: (branch: string) => void;
  discountPlans?: InsurancePlan[];
  onAddDiscountPlan?: (plan: Omit<InsurancePlan, 'id'>) => InsurancePlan;
}

const PosSystem: React.FC<PosSystemProps> = ({ 
  medications, 
  customers, 
  onCompleteSale, 
  onVoidSale,
  onAddPatient, 
  currencySymbol, 
  businessQR, 
  pharmacyInfo, 
  currentUser,
  activeCashRegister = 'Caja 1',
  onChangeCashRegister,
  activeBranch,
  onChangeBranch,
  discountPlans = DEFAULT_DISCOUNT_PLANS,
  onAddDiscountPlan
}) => {
  const [selectedRegister, setSelectedRegister] = useState<'Caja 1' | 'Caja 2'>(() =>
    normalizeCashRegisterDisplay(activeCashRegister)
  );
  const [selectedBranch, setSelectedBranch] = useState<string>(() =>
    getRegisterBranch(activeCashRegister, activeBranch)
  );
  const activeBranchNum: 1 | 2 = isBranch2Name(selectedBranch) ? 2 : 1;

  useEffect(() => {
    setSelectedRegister(normalizeCashRegisterDisplay(activeCashRegister));
  }, [activeCashRegister]);

  useEffect(() => {
    if (activeBranch) {
      setSelectedBranch(getRegisterBranch(activeCashRegister, activeBranch));
    }
  }, [activeBranch, activeCashRegister]);

  // Station (Sucursal + Caja) sale authorization:
  // Admins can sell anywhere. Other roles can VIEW any branch/register,
  // but can only SELL in their assigned branch and register.
  const isAdminUser = !currentUser || currentUser.role === 'ADMIN';
  const userAssignedBranchKey = getRegisterBranch(currentUser?.assignedRegister, currentUser?.assignedBranch);
  const userAssignedBranchNum: 1 | 2 = isBranch2Name(userAssignedBranchKey) ? 2 : 1;
  const userAssignedRegister: 'Caja 1' | 'Caja 2' = normalizeCashRegisterDisplay(currentUser?.assignedRegister);
  const isAuthorizedToSell = isAdminUser || (
    activeBranchNum === userAssignedBranchNum &&
    selectedRegister === userAssignedRegister
  );
  const unauthorizedMessage = `Usted no está habilitado para la venta en Sucursal ${activeBranchNum} — ${selectedRegister}. Su usuario solo está autorizado para vender en Sucursal ${userAssignedBranchNum} — ${userAssignedRegister}.`;

  const handleGoToAssignedStation = () => {
    setSelectedBranch(userAssignedBranchKey);
    onChangeBranch?.(userAssignedBranchKey);
    setSelectedRegister(userAssignedRegister);
    onChangeCashRegister?.(userAssignedRegister);
    setErrorMsg(null);
  };

  const [cart, setCart] = useState<SaleItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedInsurance, setSelectedInsurance] = useState<InsurancePlan>(discountPlans[0] || DEFAULT_DISCOUNT_PLANS[0]);
  const [customDiscountType, setCustomDiscountType] = useState<'PERCENT' | 'FIXED'>('PERCENT');
  const [customDiscountValue, setCustomDiscountValue] = useState<number | ''>('');
  const [isCustomDiscountModalOpen, setIsCustomDiscountModalOpen] = useState(false);
  const [customDiscountName, setCustomDiscountName] = useState('');
  const [customDiscountPercent, setCustomDiscountPercent] = useState<number | ''>(10);
  const [showDiscountOptions, setShowDiscountOptions] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'QR' | 'CARD'>('CASH');
  const [documentType, setDocumentType] = useState<'FACTURA' | 'RECIBO'>('FACTURA');
  const [clientNitCi, setClientNitCi] = useState<string>('');
  const [qrPaymentConfirmed, setQrPaymentConfirmed] = useState<boolean>(false);
  const [isQRModalOpen, setIsQRModalOpen] = useState(false);
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
  const [isConfirmVoidPendingSaleOpen, setIsConfirmVoidPendingSaleOpen] = useState(false);
  const [isConfirmVoidCompletedSaleOpen, setIsConfirmVoidCompletedSaleOpen] = useState(false);
  const [voidCompletedReason, setVoidCompletedReason] = useState('Cancelación en mostrador / Solicitud del cliente');
  const [voidNotification, setVoidNotification] = useState<string | null>(null);
  const [prescription, setPrescription] = useState<PrescriptionData>({ doctorLicense: '', patientName: '', date: new Date().toISOString().split('T')[0] });
  const [isCartMobileOpen, setIsCartMobileOpen] = useState(false);
  const [isCustomerSearchOpen, setIsCustomerSearchOpen] = useState(false);
  const [isNewPatientModalOpen, setIsNewPatientModalOpen] = useState(false);
  const [customerSearchTerm, setCustomerSearchTerm] = useState('');
  const [showSuccess, setShowSuccess] = useState(false);
  const [lastSale, setLastSale] = useState<SaleRecord | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lowStockWarnings, setLowStockWarnings] = useState<{ name: string; remainingBoxes: number; minStock: number }[]>([]);

  const handleRegisterSwitch = (reg: 'Caja 1' | 'Caja 2') => {
    setSelectedRegister(reg);
    onChangeCashRegister?.(reg);
    setErrorMsg(null);
  };

  const handleBranchSwitch = (branchKey: string) => {
    const normalizedBranch = isBranch2Name(branchKey) ? BRANCH_2_KEY : BRANCH_1_KEY;
    const targetBranchNum: 1 | 2 = isBranch2Name(normalizedBranch) ? 2 : 1;
    setSelectedBranch(normalizedBranch);
    onChangeBranch?.(normalizedBranch);
    setErrorMsg(null);

    // Non-admin users peeking at another branch stay in read-only mode without altering their active cart
    if (!isAdminUser) {
      return;
    }

    if (cart.length > 0) {
      const usedUnitsMap = new Map<string, number>();
      const validCart: SaleItem[] = [];
      let adjustedOrRemoved = false;

      for (const item of cart) {
        const liveMed = medications.find(m => m.id === item.medication.id) || item.medication;
        const unitsPerBox = liveMed.unitsPerBox || 1;
        const branchAvailUnits = getMedBranchStock(liveMed, targetBranchNum).units;
        const alreadyUsed = usedUnitsMap.get(liveMed.id) || 0;
        const remainingUnits = Math.max(0, branchAvailUnits - alreadyUsed);
        const unitSize = item.isFractional ? 1 : unitsPerBox;
        const maxPossibleQty = Math.floor(remainingUnits / unitSize);

        if (maxPossibleQty <= 0) {
          adjustedOrRemoved = true;
          continue;
        }
        const finalQty = Math.min(item.quantity, maxPossibleQty);
        if (finalQty !== item.quantity) adjustedOrRemoved = true;
        const unitPrice = item.isFractional ? liveMed.priceUnit : liveMed.priceBox;
        usedUnitsMap.set(liveMed.id, alreadyUsed + finalQty * unitSize);
        validCart.push({
          ...item,
          medication: liveMed,
          quantity: finalQty,
          subtotal: parseFloat((finalQty * unitPrice).toFixed(2))
        });
      }

      setCart(validCart);
      if (adjustedOrRemoved) {
        setErrorMsg(`Sucursal cambiada a Sucursal ${targetBranchNum}: se ajustaron o retiraron productos sin stock suficiente en esta sucursal.`);
      }
    }
  };

  const handleSelectCustomer = (cust: Customer | null) => {
    setSelectedCustomer(cust);
    setIsCustomerSearchOpen(false);
    // Auto-apply discount if customer has an assigned insurance or discount plan
    if (cust?.insuranceId) {
      const matched = discountPlans.find(p => p.id === cust.insuranceId);
      if (matched) {
        setSelectedInsurance(matched);
        setCustomDiscountValue('');
      }
    }
  };

  const applyQuickDiscountPercent = (pct: number) => {
    if (pct === 0) {
      setCustomDiscountValue('');
      setSelectedInsurance(discountPlans[0] || DEFAULT_DISCOUNT_PLANS[0]);
    } else {
      setCustomDiscountType('PERCENT');
      setCustomDiscountValue(pct);
    }
  };

  const handleConfirmVoidPendingSale = () => {
    setCart([]);
    setSelectedCustomer(null);
    setCustomDiscountValue('');
    setSelectedInsurance(discountPlans[0] || DEFAULT_DISCOUNT_PLANS[0]);
    setIsCheckoutModalOpen(false);
    setIsConfirmVoidPendingSaleOpen(false);
    setErrorMsg(null);
    setVoidNotification('Venta en curso anulada. Se canceló la transacción y el carrito se limpió.');
    setTimeout(() => setVoidNotification(null), 4000);
  };

  const handleConfirmVoidCompletedSale = () => {
    if (!lastSale || !onVoidSale) return;
    const res = onVoidSale(lastSale.id, voidCompletedReason);
    if (res.success) {
      setLastSale({ ...lastSale, status: 'ANULADA' });
      setIsConfirmVoidCompletedSaleOpen(false);
      setVoidNotification(`Factura/Venta #${lastSale.invoiceNumber || lastSale.id} anulada exitosamente. El stock fue revertido al inventario.`);
      setTimeout(() => setVoidNotification(null), 5000);
    } else {
      alert(res.message || 'No se pudo anular la venta.');
    }
  };

  const [newPatientData, setNewPatientData] = useState({ name: '', dni: '' });
  const [visibleLimit, setVisibleLimit] = useState(48);

  useEffect(() => {
    setVisibleLimit(48);
  }, [searchTerm]);

  const filteredMeds = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const list = term 
      ? medications.filter(m => 
          m.name.toLowerCase().includes(term) || 
          m.genericName.toLowerCase().includes(term) ||
          m.laboratory.toLowerCase().includes(term)
        )
      : medications;
    return [...list].sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
  }, [medications, searchTerm]);

  const displayedMeds = useMemo(() => {
    return filteredMeds.slice(0, visibleLimit);
  }, [filteredMeds, visibleLimit]);

  const subtotal = useMemo(() => cart.reduce((sum, item) => sum + item.subtotal, 0), [cart]);

  // Descuento automático o manual
  const discount = useMemo(() => {
    if (customDiscountValue !== '' && typeof customDiscountValue === 'number' && customDiscountValue > 0) {
      if (customDiscountType === 'PERCENT') {
        return parseFloat(((subtotal * Math.min(100, customDiscountValue)) / 100).toFixed(2));
      } else {
        return Math.min(subtotal, customDiscountValue);
      }
    }
    return parseFloat((subtotal * (selectedInsurance.coveragePercent / 100)).toFixed(2));
  }, [subtotal, selectedInsurance, customDiscountValue, customDiscountType]);

  const total = Math.max(0, subtotal - discount);

  // Estimación de Costo Total y Ganancia Neta de la Venta (Apartado de Ganancia)
  const totalCost = useMemo(() => {
    return cart.reduce((sum, item) => {
      const med = medications.find(m => m.id === item.medication.id) || item.medication;
      const boxCost = typeof med.costPriceBox === 'number' ? med.costPriceBox : parseFloat(((med.priceBox || 10) * 0.7).toFixed(2));
      const unitCost = typeof med.costPriceUnit === 'number' ? med.costPriceUnit : parseFloat((boxCost / (med.unitsPerBox || 1)).toFixed(2));
      const itemCost = item.isFractional ? unitCost * item.quantity : boxCost * item.quantity;
      return sum + itemCost;
    }, 0);
  }, [cart, medications]);

  const grossProfit = Math.max(0, subtotal - totalCost);
  const netProfitAfterDiscount = total - totalCost;
  const profitMarginPercent = totalCost > 0 ? parseFloat(((netProfitAfterDiscount / totalCost) * 100).toFixed(1)) : 0;

  // Helpers combinados de stock (Caja + Unidad) por sucursal y lote
  const getCartUnitsForMed = (cartItems: SaleItem[], medId: string): number =>
    cartItems.reduce((sum, it) => {
      if (it.medication.id !== medId) return sum;
      const upb = it.medication.unitsPerBox || 1;
      return sum + (it.isFractional ? it.quantity : it.quantity * upb);
    }, 0);

  const getCartUnitsForMedBatch = (cartItems: SaleItem[], medId: string, batchLot: string): number =>
    cartItems.reduce((sum, it) => {
      if (it.medication.id !== medId || it.selectedBatch !== batchLot) return sum;
      const upb = it.medication.unitsPerBox || 1;
      return sum + (it.isFractional ? it.quantity : it.quantity * upb);
    }, 0);

  const getRemainingBranchUnits = (med: Medication, cartItems: SaleItem[], branchNum: 1 | 2): number => {
    const liveMed = medications.find(m => m.id === med.id) || med;
    const branchTotalUnits = getMedBranchStock(liveMed, branchNum).units;
    const inCartUnits = getCartUnitsForMed(cartItems, liveMed.id);
    return Math.max(0, branchTotalUnits - inCartUnits);
  };

  const addToCart = (med: Medication, isFractional: boolean) => {
    if (!isAuthorizedToSell) {
      setErrorMsg(unauthorizedMessage);
      return;
    }
    const liveMed = medications.find(m => m.id === med.id) || med;
    const unitsPerBox = liveMed.unitsPerBox || 1;
    const isUnitOnlyMed = Boolean(liveMed.isUnitOnly || unitsPerBox === 1);
    const effectiveFractional = isUnitOnlyMed ? true : isFractional;
    const neededUnits = effectiveFractional ? 1 : unitsPerBox;

    const remainingBranchUnits = getRemainingBranchUnits(liveMed, cart, activeBranchNum);

    if (remainingBranchUnits < neededUnits) {
      const inCartUnits = getCartUnitsForMed(cart, liveMed.id);
      if (remainingBranchUnits === 0 && inCartUnits > 0) {
        setErrorMsg(`Stock agotado para "${liveMed.name}": ya tienes todo el stock disponible (${inCartUnits} uds) en el carrito. No puedes agregar ${effectiveFractional ? 'unidades' : 'cajas'} adicionales.`);
      } else {
        setErrorMsg(`Stock insuficiente de "${liveMed.name}" en Sucursal ${activeBranchNum}. Disponibles sin asignar: ${remainingBranchUnits} unidades (${effectiveFractional ? 'mínimo 1 unidad' : `se requieren ${unitsPerBox} uds para 1 caja`}).`);
      }
      return;
    }

    // Buscar primer lote con suficientes unidades disponibles después de descontar lo ya agregado al carrito en ese lote
    let selectedBatch = 'N/A';
    if (liveMed.batches && liveMed.batches.length > 0) {
      const suitableBatch = liveMed.batches.find(b => {
        const usedInBatch = getCartUnitsForMedBatch(cart, liveMed.id, b.lotNumber);
        return (b.quantity - usedInBatch) >= neededUnits;
      });
      if (suitableBatch) {
        selectedBatch = suitableBatch.lotNumber;
      } else {
        // Si el stock de la sucursal SÍ alcanza (ej: repartido en varios lotes o lotes desfasados), elegir el lote con mayor disponible
        const sortedByRemaining = [...liveMed.batches].sort((a, b) => {
          const remA = a.quantity - getCartUnitsForMedBatch(cart, liveMed.id, a.lotNumber);
          const remB = b.quantity - getCartUnitsForMedBatch(cart, liveMed.id, b.lotNumber);
          return remB - remA;
        });
        selectedBatch = sortedByRemaining[0].lotNumber || 'N/A';
      }
    }

    setErrorMsg(null);
    const price = effectiveFractional ? liveMed.priceUnit : liveMed.priceBox;

    setCart(prev => {
      // Revalidar usando prev dentro del actualizador contra stock real de la sucursal activa
      const currentRemaining = getRemainingBranchUnits(liveMed, prev, activeBranchNum);
      if (currentRemaining < neededUnits) {
        return prev;
      }

      const existing = prev.find(item =>
        item.medication.id === liveMed.id &&
        item.isFractional === effectiveFractional &&
        item.selectedBatch === selectedBatch
      );
      const nextQuantity = existing ? existing.quantity + 1 : 1;

      if (existing) {
        return prev.map(item =>
          (item.medication.id === liveMed.id && item.isFractional === effectiveFractional && item.selectedBatch === selectedBatch)
            ? { ...item, medication: liveMed, quantity: nextQuantity, subtotal: parseFloat((nextQuantity * price).toFixed(2)) }
            : item
        );
      }
      return [...prev, {
        medication: liveMed,
        quantity: 1,
        isFractional: effectiveFractional,
        selectedBatch,
        subtotal: parseFloat(price.toFixed(2))
      }];
    });
  };

  const removeFromCart = (index: number) => {
    if (!isAuthorizedToSell) {
      setErrorMsg(unauthorizedMessage);
      return;
    }
    setCart(prev => prev.filter((_, i) => i !== index));
    setErrorMsg(null);
  };

  const updateCartQuantity = (index: number, delta: number) => {
    if (!isAuthorizedToSell) {
      setErrorMsg(unauthorizedMessage);
      return;
    }
    if (delta === 0) return;

    const currentItem = cart[index];
    if (!currentItem) return;
    const liveMed = medications.find(m => m.id === currentItem.medication.id) || currentItem.medication;
    const unitsPerBox = liveMed.unitsPerBox || 1;
    const stepUnits = currentItem.isFractional ? 1 : unitsPerBox;

    if (delta > 0) {
      const addUnits = delta * stepUnits;
      const remainingBranchUnits = getRemainingBranchUnits(liveMed, cart, activeBranchNum);
      if (addUnits > remainingBranchUnits) {
        setErrorMsg(`Stock insuficiente de "${liveMed.name}" en Sucursal ${activeBranchNum}. Restan ${remainingBranchUnits} unidades disponibles entre cajas y unidades.`);
        return;
      }
    }

    setErrorMsg(null);
    setCart(prev => {
      const newCart = [...prev];
      const item = newCart[index];
      if (!item) return prev;
      const med = medications.find(m => m.id === item.medication.id) || item.medication;
      const price = item.isFractional ? med.priceUnit : med.priceBox;
      const nextQty = Math.max(1, item.quantity + delta);

      if (delta > 0) {
        const deltaUnits = delta * (item.isFractional ? 1 : (med.unitsPerBox || 1));
        if (deltaUnits > getRemainingBranchUnits(med, prev, activeBranchNum)) return prev;
      }

      newCart[index] = {
        ...item,
        medication: med,
        quantity: nextQty,
        subtotal: parseFloat((nextQty * price).toFixed(2))
      };
      return newCart;
    });
  };

  const updateCartBatch = (index: number, newBatchLot: string) => {
    if (!isAuthorizedToSell) {
      setErrorMsg(unauthorizedMessage);
      return;
    }
    const currentItem = cart[index];
    if (!currentItem) return;
    const liveMed = medications.find(m => m.id === currentItem.medication.id) || currentItem.medication;
    const targetBatch = liveMed.batches.find(b => b.lotNumber === newBatchLot);
    if (!targetBatch) return;

    const itemUnits = currentItem.isFractional ? currentItem.quantity : currentItem.quantity * (liveMed.unitsPerBox || 1);
    const othersInTargetBatchUnits = cart.reduce((sum, it, idx) => {
      if (idx === index || it.medication.id !== liveMed.id || it.selectedBatch !== newBatchLot) return sum;
      return sum + (it.isFractional ? it.quantity : it.quantity * (liveMed.unitsPerBox || 1));
    }, 0);

    if ((othersInTargetBatchUnits + itemUnits) > targetBatch.quantity) {
      setErrorMsg(`No se puede cambiar al lote ${newBatchLot}. Las unidades combinadas (${othersInTargetBatchUnits + itemUnits} uds) superan el stock de ese lote (${targetBatch.quantity} uds).`);
      return;
    }

    setErrorMsg(null);
    setCart(prev => {
      const newCart = [...prev];
      const item = { ...newCart[index] };

      const existingIndex = prev.findIndex((it, idx) =>
        idx !== index &&
        it.medication.id === item.medication.id &&
        it.isFractional === item.isFractional &&
        it.selectedBatch === newBatchLot
      );

      if (existingIndex !== -1) {
        const existingItem = { ...newCart[existingIndex] };
        existingItem.quantity += item.quantity;
        existingItem.subtotal = parseFloat((existingItem.quantity * (item.isFractional ? liveMed.priceUnit : liveMed.priceBox)).toFixed(2));
        newCart[existingIndex] = existingItem;
        return newCart.filter((_, idx) => idx !== index);
      }

      item.selectedBatch = newBatchLot;
      newCart[index] = item;
      return newCart;
    });
  };

  const handleComplete = () => {
    if (!isAuthorizedToSell) {
      setErrorMsg(unauthorizedMessage);
      return;
    }
    const needsPrescription = cart.some(item => item.medication.isControlled);
    if (needsPrescription && (!prescription.doctorLicense || !prescription.patientName)) {
      setErrorMsg("Atención: Venta bloqueada. Se requiere completar los datos de la receta para medicamentos controlados.");
      return;
    }

    if (paymentMethod === 'QR' && !qrPaymentConfirmed) {
      setErrorMsg("Atención: Para pagos por QR, debe verificar y confirmar la recepción del pago antes de emitir la factura o recibo.");
      return;
    }

    // Validación final combinada por medicamento contra stock de sucursal activa
    const medTotalUnitsMap = new Map<string, { name: string; totalUnits: number; available: number }>();
    for (const item of cart) {
      const liveMed = medications.find(m => m.id === item.medication.id) || item.medication;
      const unitsPerBox = liveMed.unitsPerBox || 1;
      const itemUnits = item.isFractional ? item.quantity : item.quantity * unitsPerBox;
      const prevEntry = medTotalUnitsMap.get(liveMed.id) || {
        name: liveMed.name,
        totalUnits: 0,
        available: getMedBranchStock(liveMed, activeBranchNum).units
      };
      prevEntry.totalUnits += itemUnits;
      medTotalUnitsMap.set(liveMed.id, prevEntry);
    }

    for (const entry of medTotalUnitsMap.values()) {
      if (entry.totalUnits > entry.available) {
        setErrorMsg(`Stock insuficiente para "${entry.name}" en Sucursal ${activeBranchNum}: el carrito suma ${entry.totalUnits} unidades y solo hay ${entry.available} disponibles.`);
        return;
      }
    }

    const finalNitCi = clientNitCi.trim() || selectedCustomer?.dni || '0';
    
    // Check if any sold item drops below minimum stock
    const warnings: { name: string; remainingBoxes: number; minStock: number }[] = [];
    medTotalUnitsMap.forEach((entry, medId) => {
      const med = medications.find(m => m.id === medId);
      if (!med) return;
      const unitsPerBox = med.unitsPerBox || 1;
      const isUnitOnlyMed = Boolean(med.isUnitOnly || unitsPerBox === 1);
      const remainingUnits = Math.max(0, entry.available - entry.totalUnits);
      const remainingBoxes = isUnitOnlyMed ? remainingUnits : Math.floor(remainingUnits / unitsPerBox);
      if (remainingBoxes <= med.minStock) {
        warnings.push({
          name: med.name,
          remainingBoxes,
          minStock: med.minStock
        });
      }
    });
    setLowStockWarnings(warnings);

    const effectiveInsurance: InsurancePlan = (customDiscountValue !== '' && typeof customDiscountValue === 'number' && customDiscountValue > 0)
      ? {
          id: 'custom-' + Date.now(),
          name: customDiscountType === 'PERCENT' ? `Dto. ${customDiscountValue}%` : `Dto. ${currencySymbol}${customDiscountValue}`,
          coveragePercent: subtotal > 0 ? parseFloat(((discount / subtotal) * 100).toFixed(1)) : 0
        }
      : selectedInsurance;

    const sale = onCompleteSale(
      cart, 
      effectiveInsurance, 
      paymentMethod, 
      selectedCustomer || undefined, 
      needsPrescription ? prescription : undefined,
      documentType,
      finalNitCi,
      paymentMethod === 'QR' ? true : undefined,
      selectedRegister,
      selectedBranch
    );
    setLastSale(sale);
    
    // Clear state and close modals
    setErrorMsg(null);
    setCart([]);
    setCustomDiscountValue('');
    setPrescription({ doctorLicense: '', patientName: '', date: '' });
    setSelectedCustomer(null);
    setPaymentMethod('CASH');
    setDocumentType('FACTURA');
    setClientNitCi('');
    setQrPaymentConfirmed(false);
    setIsCheckoutModalOpen(false);
    setIsCartMobileOpen(false);
    
    // Show success message
    setShowSuccess(true);
  };

  return (
    <div className="flex flex-col md:flex-row flex-1 min-h-0 overflow-hidden bg-slate-100">
      {/* Area de búsqueda y catálogo */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <div className="p-2.5 sm:p-3 md:p-5 bg-white border-b border-slate-200 sticky top-0 z-10 space-y-2.5 sm:space-y-3 shrink-0">
          {/* Top Branch & Register Selection Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-0.5">
            <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
              {/* Selector de Sucursal / Stock */}
              <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 shadow-inner gap-1 shrink-0">
                <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 px-1.5 hidden sm:inline">
                  Sucursal:
                </span>
                <button
                  type="button"
                  onClick={() => handleBranchSwitch(BRANCH_1_KEY)}
                  className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-black transition-all flex items-center gap-1 whitespace-nowrap ${
                    activeBranchNum === 1
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
                  }`}
                  title={!isAdminUser && userAssignedBranchNum !== 1 ? 'Solo visualización en Sucursal 1' : 'Sucursal 1'}
                >
                  <Building2 className="w-3 h-3" />
                  <span>Sucursal 1</span>
                  {!isAdminUser && userAssignedBranchNum !== 1 && (
                    <Lock className="w-2.5 h-2.5 opacity-80" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleBranchSwitch(BRANCH_2_KEY)}
                  className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-black transition-all flex items-center gap-1 whitespace-nowrap ${
                    activeBranchNum === 2
                      ? 'bg-purple-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
                  }`}
                  title={!isAdminUser && userAssignedBranchNum !== 2 ? 'Solo visualización en Sucursal 2' : 'Sucursal 2'}
                >
                  <Building2 className="w-3 h-3" />
                  <span>Sucursal 2</span>
                  {!isAdminUser && userAssignedBranchNum !== 2 && (
                    <Lock className="w-2.5 h-2.5 opacity-80" />
                  )}
                </button>
              </div>

              {/* Selector de Caja (Caja 1 / Caja 2 en Sucursal activa) */}
              <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 shadow-inner gap-1 shrink-0">
                <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 px-1.5 hidden sm:inline">
                  Caja:
                </span>
                {BRANCH_CAJAS.map((cajaId) => {
                  const isActive = selectedRegister === cajaId;
                  const isStationAllowed = isAdminUser || (
                    activeBranchNum === userAssignedBranchNum &&
                    cajaId === userAssignedRegister
                  );
                  const activeCls = !isStationAllowed
                    ? 'bg-amber-600 text-white shadow-sm'
                    : activeBranchNum === 2
                    ? 'bg-purple-600 text-white shadow-sm'
                    : cajaId === 'Caja 1'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-blue-600 text-white shadow-sm';
                  return (
                    <button
                      key={cajaId}
                      type="button"
                      onClick={() => handleRegisterSwitch(cajaId as 'Caja 1' | 'Caja 2')}
                      className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-black transition-all flex items-center gap-1 whitespace-nowrap ${
                        isActive ? activeCls : 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
                      }`}
                      title={
                        isStationAllowed
                          ? `${cajaId} - Sucursal ${activeBranchNum}`
                          : `${cajaId} - Sucursal ${activeBranchNum} (Solo visualización)`
                      }
                    >
                      <Store className="w-3 h-3" />
                      <span>{cajaId}</span>
                      {!isStationAllowed && <Lock className="w-2.5 h-2.5 opacity-80" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between w-full sm:w-auto gap-2 text-xs">
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl min-w-0">
                <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest hidden sm:inline">Cajero:</span>
                <span className="font-bold text-slate-700 truncate">{currentUser?.name || 'Cajero'}</span>
              </div>

              {/* Botón rápido para abrir carrito en celulares cuando aún no aparece la barra inferior */}
              {cart.length === 0 && (
                <button
                  type="button"
                  onClick={() => setIsCartMobileOpen(true)}
                  className="md:hidden min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white rounded-xl text-xs font-black shadow-sm active:scale-95 shrink-0"
                >
                  <ShoppingBag className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Ver Venta</span>
                </button>
              )}
            </div>
          </div>

          <div className="relative">
            <input 
              type="text" 
              placeholder="Buscar medicamentos por nombre, principio activo o laboratorio..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 md:pl-12 pr-4 py-2.5 md:py-3.5 bg-slate-50 border border-slate-200 rounded-xl md:rounded-2xl focus:ring-4 focus:ring-emerald-500/10 outline-none transition-all text-sm font-medium"
            />
            <Search className="absolute left-3 md:left-4 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
          </div>

          {!isAuthorizedToSell && (
            <div className="bg-amber-50 border-2 border-amber-300 text-amber-950 p-3 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-sm">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="p-2 bg-amber-500 text-white rounded-xl shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-black uppercase tracking-wide text-amber-900">
                    Usted no está habilitado para la venta en esta caja
                  </p>
                  <p className="text-[11px] font-bold text-amber-800 leading-snug mt-0.5">
                    Modo solo visualización: puede consultar los medicamentos y stock de{' '}
                    <strong>Sucursal {activeBranchNum} — {selectedRegister}</strong>, pero solo está habilitado para vender en{' '}
                    <strong>Sucursal {userAssignedBranchNum} — {userAssignedRegister}</strong>.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleGoToAssignedStation}
                className="shrink-0 min-h-[38px] px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-[11px] font-black uppercase tracking-wider shadow-sm transition-all active:scale-95 cursor-pointer"
              >
                Ir a mi caja (Suc. {userAssignedBranchNum} · {userAssignedRegister})
              </button>
            </div>
          )}
        </div>

        <div className={`flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 md:p-6 ${cart.length > 0 ? 'pb-36 md:pb-6' : 'pb-24 md:pb-6'}`}>
          {displayedMeds.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center p-8 bg-white rounded-3xl border border-dashed border-slate-200">
              <div className="w-14 h-14 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center mb-3">
                <Search className="w-7 h-7" />
              </div>
              <h3 className="text-base font-black text-slate-800 mb-1">Catálogo de Venta Vacío</h3>
              <p className="text-xs text-slate-400 max-w-sm mb-4">
                No hay medicamentos registrados o coincidentes. Registra nuevos productos (como Mentisan) en la sección de Inventario para comenzar a facturar.
              </p>
              <a
                href="/inventory"
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition-all shadow-sm"
              >
                Ir a Inventario
              </a>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3 sm:gap-4 md:gap-6">
              {displayedMeds.map(med => {
                const firstBatch = med.batches[0];
                const expTime = firstBatch?.expiryDate ? new Date(firstBatch.expiryDate).getTime() : null;
                const now = Date.now();
                const isExpired = expTime ? expTime < now : false;
                const isNearExpiry = expTime && !isExpired ? (expTime - now < 90 * 86400000) : false;
                const branchStock = getMedBranchStock(med, activeBranchNum);
                const unitsPerBox = med.unitsPerBox || 1;
                const isUnitMed = Boolean(med.isUnitOnly || unitsPerBox === 1);
                const inCartUnits = getCartUnitsForMed(cart, med.id);
                const remainingUnits = Math.max(0, branchStock.units - inCartUnits);
                const remainingBoxes = isUnitMed ? remainingUnits : Math.floor(remainingUnits / unitsPerBox);
                const canAddBox = !isUnitMed && remainingUnits >= unitsPerBox;
                const canAddUnit = remainingUnits >= 1;
                const branchStockValue = isUnitMed ? remainingUnits : remainingBoxes;

                return (
                  <div key={med.id} className="group bg-white rounded-2xl p-4 md:p-5 border border-slate-200/80 shadow-sm hover:shadow-md hover:border-emerald-500/30 transition-all duration-200 flex flex-col h-fit">
                <div className="mb-3">
                  <div className="flex items-center justify-between gap-1.5 mb-1.5 flex-wrap">
                    <span className="px-2.5 py-1 bg-slate-100 rounded-lg text-[9px] font-black text-slate-600 uppercase tracking-wider">{med.laboratory || 'GENÉRICO'}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 bg-slate-100 text-slate-500 rounded-md text-[8px] font-black uppercase">{med.category}</span>
                      {med.isControlled && (
                        <span className="px-2 py-0.5 bg-rose-50 text-rose-600 rounded-md text-[8px] font-black uppercase tracking-widest flex items-center gap-1 animate-pulse">
                          <AlertCircle className="w-2.5 h-2.5"/> CTRL
                        </span>
                      )}
                    </div>
                  </div>
                  <h3 className="text-base font-black text-slate-800 leading-tight group-hover:text-emerald-600 transition-colors line-clamp-2 uppercase">{med.name}</h3>
                  <p className="text-[9px] text-slate-400 font-bold uppercase tracking-tight mt-1 truncate">{med.genericName}</p>
                </div>

                {/* Expiration and Batch Alerts Tag */}
                <div className="mb-3 space-y-1">
                  {isExpired ? (
                    <div className="flex items-center gap-1 px-2 py-1 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-[9px] font-black">
                      <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0" />
                      <span>LOTE VENCIDO: {firstBatch?.expiryDate}</span>
                    </div>
                  ) : isNearExpiry ? (
                    <div className="flex items-center gap-1 px-2 py-1 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-[9px] font-black">
                      <Clock className="w-3 h-3 text-amber-600 shrink-0" />
                      <span>VENCE PRONTO: {firstBatch?.expiryDate}</span>
                    </div>
                  ) : null}
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[8px] font-bold text-slate-400 px-1">
                    <span>Lote: {firstBatch?.lotNumber || 'N/A'}</span>
                    <span>Emis: {firstBatch?.issueDate || 'S/F'}</span>
                    {!isExpired && !isNearExpiry && <span>Venc: {firstBatch?.expiryDate || 'N/A'}</span>}
                  </div>
                </div>
                
                <div className="flex-1 mb-3">
                  <div className="flex items-center gap-2 mb-1.5">
                    <div className="flex-1 h-1 bg-slate-100 rounded-full overflow-hidden">
                      <div 
                        className={`h-full rounded-full ${branchStockValue <= 0 ? 'bg-rose-500' : branchStockValue < 10 ? 'bg-amber-500' : activeBranchNum === 2 ? 'bg-purple-500' : 'bg-emerald-500'}`}
                        style={{ width: `${Math.min(100, (branchStockValue / 50) * 100)}%` }}
                      ></div>
                    </div>
                    <span className={`text-[9px] font-black uppercase ${branchStockValue <= 0 ? 'text-rose-600' : activeBranchNum === 2 ? 'text-purple-700' : 'text-emerald-700'}`}>
                      Suc.{activeBranchNum}: {isUnitMed ? `${remainingUnits} uds` : `${remainingBoxes} cajas (${remainingUnits} u.)`}
                    </span>
                  </div>
                  {remainingUnits === 0 && inCartUnits === 0 && (() => {
                    const otherBranchNum: 1 | 2 = activeBranchNum === 1 ? 2 : 1;
                    const otherBranchStock = getMedBranchStock(med, otherBranchNum);
                    if (otherBranchStock.units <= 0) return null;
                    const canSellOtherBranch = isAdminUser || otherBranchNum === userAssignedBranchNum;
                    return (
                      <button
                        type="button"
                        onClick={() => handleBranchSwitch(otherBranchNum === 2 ? BRANCH_2_KEY : BRANCH_1_KEY)}
                        className="mb-1.5 px-2 py-0.5 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-md text-[9px] font-black text-purple-800 inline-block transition-colors cursor-pointer"
                        title={canSellOtherBranch ? `Cambiar a Sucursal ${otherBranchNum} para vender este stock` : `Ver stock disponible en Sucursal ${otherBranchNum} (solo visualización)`}
                      >
                        Stock en Suc.{otherBranchNum}: {isUnitMed ? `${otherBranchStock.units} uds` : `${otherBranchStock.boxes} cajas`} ({canSellOtherBranch ? 'Ir →' : 'Ver →'})
                      </button>
                    );
                  })()}
                  {inCartUnits > 0 && isAuthorizedToSell && (
                    <div className="mb-1.5 px-2 py-0.5 bg-amber-50 border border-amber-200 rounded-md text-[9px] font-black text-amber-800 inline-block">
                      En carrito: {inCartUnits} {inCartUnits === 1 ? 'ud.' : 'uds.'}
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="text-[9px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.5 rounded-md flex items-center gap-0.5">
                      <TrendingUp className="w-2.5 h-2.5 text-emerald-600" />
                      +{med.profitMarginPercent ?? (med.costPriceBox ? Math.round(((med.priceBox - med.costPriceBox) / med.costPriceBox) * 100) : 38)}% ganancia
                    </span>
                    <span className="text-[9px] font-medium text-slate-400">
                      Costo: {currencySymbol}{(med.costPriceBox || med.priceBox * 0.7).toFixed(1)}
                    </span>
                  </div>
                </div>
                
                {isUnitMed ? (
                  <button 
                    onClick={() => addToCart(med, true)}
                    disabled={!canAddUnit || !isAuthorizedToSell}
                    title={!isAuthorizedToSell ? unauthorizedMessage : undefined}
                    className={`w-full flex items-center justify-between px-4 py-3 border rounded-2xl transition-all group/btn ${
                      canAddUnit && isAuthorizedToSell
                        ? 'bg-blue-50 border-blue-200 hover:bg-blue-600 hover:text-white active:scale-95'
                        : 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed opacity-70'
                    }`}
                  >
                    <span className={`text-[10px] font-black uppercase tracking-widest flex items-center gap-1 ${canAddUnit && isAuthorizedToSell ? 'text-blue-700 group-hover/btn:text-white' : 'text-slate-400'}`}>
                      {!isAuthorizedToSell ? (
                        <>
                          <Lock className="w-3 h-3" />
                          <span>No habilitado</span>
                        </>
                      ) : canAddUnit ? 'Unidad Individual' : 'Sin Stock'}
                    </span>
                    <span className="font-black text-sm">{currencySymbol}{med.priceUnit}</span>
                  </button>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <button 
                      onClick={() => addToCart(med, false)}
                      disabled={!canAddBox || !isAuthorizedToSell}
                      title={!isAuthorizedToSell ? unauthorizedMessage : undefined}
                      className={`flex flex-col items-center justify-center p-3 border rounded-2xl transition-all group/btn ${
                        canAddBox && isAuthorizedToSell
                          ? 'bg-emerald-50 border-emerald-100 hover:bg-emerald-600 hover:text-white active:scale-95'
                          : 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed opacity-70'
                      }`}
                    >
                      <span className="text-[8px] font-black uppercase tracking-widest mb-1 opacity-60 group-hover/btn:opacity-100 flex items-center gap-0.5">
                        {!isAuthorizedToSell && <Lock className="w-2.5 h-2.5" />}
                        Caja
                      </span>
                      <span className="font-black text-sm">{currencySymbol}{med.priceBox}</span>
                    </button>
                    <button 
                      onClick={() => addToCart(med, true)}
                      disabled={!canAddUnit || !isAuthorizedToSell}
                      title={!isAuthorizedToSell ? unauthorizedMessage : undefined}
                      className={`flex flex-col items-center justify-center p-3 border rounded-2xl transition-all group/btn ${
                        canAddUnit && isAuthorizedToSell
                          ? 'bg-blue-50 border-blue-100 hover:bg-blue-600 hover:text-white active:scale-95'
                          : 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed opacity-70'
                      }`}
                    >
                      <span className="text-[8px] font-black uppercase tracking-widest mb-1 opacity-60 group-hover/btn:opacity-100 flex items-center gap-0.5">
                        {!isAuthorizedToSell && <Lock className="w-2.5 h-2.5" />}
                        Unidad
                      </span>
                      <span className="font-black text-sm">{currencySymbol}{med.priceUnit}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
            </div>
          )}

          {filteredMeds.length > visibleLimit && (
            <div className="py-4 text-center">
              <button
                type="button"
                onClick={() => setVisibleLimit(prev => prev + 48)}
                className="px-6 py-3 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-bold text-xs rounded-2xl shadow-sm transition-all active:scale-95"
              >
                Cargar más medicamentos (Mostrando {displayedMeds.length} de {filteredMeds.length})
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Backdrop móvil para cerrar carrito */}
      {isCartMobileOpen && (
        <div
          onClick={() => setIsCartMobileOpen(false)}
          className="md:hidden fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-[105] animate-in fade-in duration-200"
        />
      )}

      {/* Panel de Venta / Resumen - Desktop & Tablet Sidebar / Mobile Drawer */}
      <div className={`
        fixed md:relative inset-x-0 bottom-0 md:inset-auto z-[110] md:z-10
        w-full md:w-[330px] lg:w-[380px] xl:w-[410px] bg-white border-l border-slate-200 flex flex-col shadow-2xl transition-transform duration-300 transform
        rounded-t-3xl md:rounded-none overflow-hidden
        ${isCartMobileOpen ? 'translate-y-0 h-[90dvh]' : 'translate-y-full h-0 md:translate-y-0 md:h-full md:min-h-0 pointer-events-none md:pointer-events-auto'}
      `}>
        {/* Cabecera compacta del Resumen */}
        <div className="px-3.5 py-2.5 bg-slate-900 text-white shrink-0 flex justify-between items-center shadow-sm">
          <div className="flex items-center gap-2">
            <ShoppingBag className="text-emerald-400 w-4 h-4 md:w-5 md:h-5"/> 
            <h2 className="text-sm md:text-base font-black tracking-tight">Resumen de Venta</h2>
            {cart.length > 0 && (
              <span className="bg-emerald-500/20 text-emerald-300 text-[10px] font-black px-2 py-0.5 rounded-full border border-emerald-500/30">
                {cart.reduce((sum, item) => sum + item.quantity, 0)} {cart.reduce((sum, item) => sum + item.quantity, 0) === 1 ? 'ud.' : 'uds.'}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {cart.length > 0 && isAuthorizedToSell && (
              <button
                type="button"
                onClick={() => setIsConfirmVoidPendingSaleOpen(true)}
                className="text-[10px] text-rose-300 hover:text-white bg-rose-950/60 hover:bg-rose-900 border border-rose-800/60 px-2 py-0.5 rounded-lg font-black flex items-center gap-1 transition-all active:scale-95 shadow-sm"
                title="Paso final para anular esta venta"
              >
                <Ban className="w-3 h-3 text-rose-400" />
                <span>Anular Venta</span>
              </button>
            )}
            <button onClick={() => setIsCartMobileOpen(false)} className="md:hidden p-1.5 hover:bg-white/10 rounded-full">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Configuración Compacta: Paciente y Descuentos (Ahorra más de 120px de altura vertical) */}
        <div className="p-2.5 bg-slate-50 border-b border-slate-200 space-y-1.5 shrink-0">
          {/* Fila 1: Selector de Paciente y Acceso a Descuento */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <button 
                type="button"
                onClick={() => setIsCustomerSearchOpen(!isCustomerSearchOpen)}
                className="w-full flex items-center justify-between px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl hover:bg-slate-100 transition-all text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <User className={`w-3.5 h-3.5 shrink-0 ${selectedCustomer ? 'text-emerald-600' : 'text-slate-400'}`} />
                  <div className="text-left min-w-0">
                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-wider leading-none">Paciente</p>
                    <p className="text-xs font-bold text-slate-800 truncate leading-tight">
                      {selectedCustomer ? selectedCustomer.name : 'Venta General'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {selectedCustomer && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />}
                  <span className="text-[10px] text-slate-400">▾</span>
                </div>
              </button>

              {isCustomerSearchOpen && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-2xl shadow-2xl z-[90] overflow-hidden animate-in fade-in slide-in-from-top-2">
                  <div className="p-2.5 border-b border-slate-100 flex gap-2">
                    <input 
                      type="text" 
                      placeholder="Buscar paciente o CI..." 
                      value={customerSearchTerm}
                      onChange={(e) => setCustomerSearchTerm(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-emerald-500/20"
                    />
                    <button 
                      type="button"
                      onClick={() => { setIsNewPatientModalOpen(true); setIsCustomerSearchOpen(false); }}
                      className="p-1.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors shrink-0"
                      title="Registrar nuevo paciente"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="max-h-44 overflow-y-auto">
                    <button 
                      type="button"
                      onClick={() => handleSelectCustomer(null)}
                      className="w-full px-3 py-2 text-left text-xs font-bold text-slate-600 hover:bg-slate-50 border-b border-slate-50"
                    >
                      Venta General (Sin registrar)
                    </button>
                    {customers.filter(c => c.name.toLowerCase().includes(customerSearchTerm.toLowerCase()) || c.dni.includes(customerSearchTerm)).map(c => (
                      <button 
                        key={c.id}
                        type="button"
                        onClick={() => handleSelectCustomer(c)}
                        className="w-full px-3 py-2 text-left hover:bg-emerald-50 transition-colors border-b border-slate-50 flex items-center justify-between"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-800 truncate">{c.name}</p>
                          <p className="text-[10px] text-slate-400">CI/DNI: {c.dni}</p>
                        </div>
                        {c.insuranceId && (
                          <span className="text-[9px] font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded ml-2 shrink-0">
                            Plan activo
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Quick Discount Status / Expand Toggle */}
            <button
              type="button"
              onClick={() => setShowDiscountOptions(!showDiscountOptions)}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-black flex items-center gap-1.5 transition-all shrink-0 ${
                discount > 0 
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' 
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
              title="Ajustar descuento o plan"
            >
              <Percent className="w-3.5 h-3.5" />
              <span>{discount > 0 ? `-${currencySymbol}${discount.toFixed(2)}` : 'Descuento'}</span>
              <span className="text-[10px] opacity-70">{showDiscountOptions ? '▴' : '▾'}</span>
            </button>
          </div>

          {/* Fila 2: Barra compacta de Descuentos Rápidos (Scroll horizontal) */}
          <div className="flex items-center gap-1 overflow-x-auto scrollbar-hide py-0.5">
            {[0, 5, 10, 15, 20, 25, 30].map(pct => (
              <button
                key={pct}
                type="button"
                onClick={() => {
                  applyQuickDiscountPercent(pct);
                  if (pct === 0) setShowDiscountOptions(false);
                }}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-black transition-all shrink-0 ${
                  (customDiscountType === 'PERCENT' && customDiscountValue === pct) || (pct === 0 && customDiscountValue === '' && selectedInsurance.coveragePercent === 0)
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                {pct === 0 ? 'Sin Dto' : `${pct}%`}
              </button>
            ))}

            {/* Planes de descuento registrados (Jubilado, Adulto Mayor, etc.) */}
            {discountPlans.filter(p => p.coveragePercent > 0).map(plan => (
              <button
                key={plan.id}
                type="button"
                onClick={() => {
                  setSelectedInsurance(plan);
                  setCustomDiscountValue('');
                  setShowDiscountOptions(false);
                }}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-all whitespace-nowrap shrink-0 ${
                  selectedInsurance.id === plan.id && customDiscountValue === ''
                    ? 'bg-emerald-700 text-white shadow-sm'
                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                }`}
              >
                {plan.name} ({plan.coveragePercent}%)
              </button>
            ))}

            <button
              type="button"
              onClick={() => setShowDiscountOptions(!showDiscountOptions)}
              className={`px-2 py-0.5 rounded-lg text-[10px] font-black shrink-0 transition-all ${
                showDiscountOptions || customDiscountValue !== ''
                  ? 'bg-slate-800 text-white'
                  : 'bg-slate-200/80 hover:bg-slate-300 text-slate-700'
              }`}
            >
              Otro %/Bs
            </button>
          </div>

          {/* Fila 3: Entrada manual de % o Bs (Sólo visible al pulsar "Otro %/Bs" o si hay valor personalizado) */}
          {(showDiscountOptions || (customDiscountValue !== '' && typeof customDiscountValue === 'number')) && (
            <div className="flex items-center gap-1.5 pt-1 border-t border-slate-200/70 animate-in fade-in duration-200">
              <div className="relative flex-1">
                <DecimalInput
                  min={0}
                  max={customDiscountType === 'PERCENT' ? 100 : undefined}
                  allowDecimal={true}
                  placeholder={customDiscountType === 'PERCENT' ? 'Porcentaje de descuento (%)' : `Monto fijo en ${currencySymbol}`}
                  value={customDiscountValue}
                  onChangeValue={(val) => setCustomDiscountValue(val)}
                  className="w-full pl-2.5 pr-7 py-1 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm"
                  autoFocus
                />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-black text-slate-400">
                  {customDiscountType === 'PERCENT' ? '%' : currencySymbol}
                </span>
              </div>

              {/* Selector % o Monto Fijo */}
              <div className="flex items-center bg-white border border-slate-300 rounded-lg p-0.5 shadow-sm shrink-0">
                <button
                  type="button"
                  onClick={() => setCustomDiscountType('PERCENT')}
                  className={`px-2 py-0.5 rounded text-[10px] font-black transition-all ${
                    customDiscountType === 'PERCENT' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  %
                </button>
                <button
                  type="button"
                  onClick={() => setCustomDiscountType('FIXED')}
                  className={`px-2 py-0.5 rounded text-[10px] font-black transition-all ${
                    customDiscountType === 'FIXED' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {currencySymbol}
                </button>
              </div>

              {customDiscountValue !== '' && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomDiscountValue('');
                    setShowDiscountOptions(false);
                  }}
                  className="text-slate-400 hover:text-rose-600 p-1"
                  title="Quitar descuento personalizado"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Lista de Items: Flex-1 con min-h garantizado y scroll independiente */}
        <div className="flex-1 min-h-[140px] overflow-y-auto p-2 md:p-2.5 space-y-1.5 overscroll-contain">
          {voidNotification && (
            <div className="bg-amber-50 border border-amber-300 text-amber-900 p-2.5 rounded-xl flex items-start gap-2 shadow-sm animate-in fade-in slide-in-from-top-2 duration-300">
              <Ban className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="font-extrabold text-[11px] text-amber-950 uppercase tracking-wider">Venta Anulada</p>
                <p className="text-[11px] font-bold leading-tight mt-0.5">{voidNotification}</p>
              </div>
              <button 
                onClick={() => setVoidNotification(null)} 
                className="text-amber-400 hover:text-amber-600 p-0.5 rounded"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="bg-rose-50 border border-rose-200 text-rose-800 p-2.5 rounded-xl flex items-start gap-2 shadow-sm animate-in fade-in slide-in-from-top-2 duration-300">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="font-extrabold text-[11px] text-rose-900 uppercase tracking-wider">Aviso de Stock</p>
                <p className="text-[11px] font-bold leading-tight mt-0.5">{errorMsg}</p>
              </div>
              <button 
                onClick={() => setErrorMsg(null)} 
                className="text-rose-400 hover:text-rose-600 p-0.5 rounded"
                aria-label="Cerrar advertencia"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center opacity-30 italic py-8 text-center">
              <ShoppingBag className="w-8 h-8 mb-2 text-slate-400"/>
              <p className="text-xs font-bold text-slate-600">Carrito vacío</p>
              <p className="text-[10px] text-slate-400 mt-0.5">Selecciona medicamentos a la izquierda para cobrar</p>
            </div>
          ) : (
            <>
              {cart.map((item, i) => {
                const liveMed = medications.find(m => m.id === item.medication.id) || item.medication;
                const liveUnitPrice = item.isFractional ? liveMed.priceUnit : liveMed.priceBox;
                const liveSubtotal = parseFloat((item.quantity * liveUnitPrice).toFixed(2));
                const itemCost = item.isFractional
                  ? (typeof liveMed.costPriceUnit === 'number' ? liveMed.costPriceUnit : ((liveMed.priceUnit || 1) * 0.7))
                  : (typeof liveMed.costPriceBox === 'number' ? liveMed.costPriceBox : ((liveMed.priceBox || 10) * 0.7));
                const itemGain = Math.max(0, liveSubtotal - (itemCost * item.quantity));

                return (
                  <div 
                    key={i} 
                    className="bg-white rounded-xl p-2 md:p-2.5 border border-slate-200/90 hover:border-slate-300 transition-all shadow-xs space-y-1 group animate-in fade-in slide-in-from-right-2 duration-200"
                  >
                    {/* Fila 1: Nombre + Subtotal + Borrar */}
                    <div className="flex items-start justify-between gap-1.5">
                      <div className="flex-1 min-w-0">
                        <h4 className="font-black text-slate-800 text-xs md:text-[13px] leading-tight truncate uppercase" title={liveMed.name}>
                          {liveMed.name}
                        </h4>
                        <div className="flex items-center gap-1 mt-0.5">
                          <span className={`text-[8px] font-black px-1.5 py-0.2 rounded uppercase tracking-tighter ${item.isFractional ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}`}>
                            {item.isFractional ? 'Unidad' : 'Caja'}
                          </span>
                          <select 
                            value={item.selectedBatch}
                            onChange={(e) => updateCartBatch(i, e.target.value)}
                            disabled={!isAuthorizedToSell}
                            className="text-[9px] text-slate-500 font-bold font-mono bg-slate-50 border border-slate-200 rounded px-1 py-0.5 outline-none cursor-pointer hover:text-emerald-600 transition-colors max-w-[145px] truncate disabled:opacity-60 disabled:cursor-not-allowed"
                            title="Seleccionar Lote"
                          >
                            {liveMed.batches.map((b, bIdx) => (
                              <option key={`${b.lotNumber}-${bIdx}`} value={b.lotNumber}>
                                LOTE: {b.lotNumber} · {b.issueDate ? `E:${b.issueDate} ` : ''}V:{b.expiryDate} ({item.isFractional ? b.quantity : Math.floor(b.quantity / (liveMed.unitsPerBox || 1))} disp.)
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="text-right shrink-0 flex items-center gap-1.5">
                        <div>
                          <span className="block font-black text-slate-900 text-xs md:text-sm font-mono leading-none">
                            {currencySymbol}{liveSubtotal.toFixed(2)}
                          </span>
                          <span className="text-[9px] text-slate-400 font-bold block mt-0.5">
                            {currencySymbol}{liveUnitPrice} c/u
                          </span>
                        </div>
                        <button 
                          onClick={() => removeFromCart(i)} 
                          disabled={!isAuthorizedToSell}
                          className="p-2 md:p-1 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors ml-0.5 disabled:opacity-40 disabled:cursor-not-allowed"
                          title="Eliminar de la venta"
                        >
                          <Trash2 className="w-4 h-4 md:w-3.5 md:h-3.5"/>
                        </button>
                      </div>
                    </div>

                    {/* Fila 2: Ganancia neta + Stepper [-] [qty] [+] */}
                    <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                      <div className="text-[9px] text-emerald-600 font-extrabold flex items-center gap-1">
                        <TrendingUp className="w-2.5 h-2.5" />
                        <span>+{currencySymbol}{itemGain.toFixed(2)} ganancia</span>
                      </div>

                      <div className="flex items-center bg-slate-100 border border-slate-200 rounded-lg p-0.5">
                        <button 
                          onClick={() => updateCartQuantity(i, -1)}
                          disabled={!isAuthorizedToSell}
                          className="w-8 h-8 md:w-6 md:h-6 flex items-center justify-center bg-white border border-slate-200 rounded text-slate-600 hover:bg-slate-50 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                          title="Restar cantidad"
                        >
                          <Minus className="w-3.5 h-3.5 md:w-2.5 md:h-2.5" />
                        </button>
                        <span className="font-black text-slate-800 text-xs w-7 md:w-6 text-center font-mono">
                          {item.quantity}
                        </span>
                        <button 
                          onClick={() => updateCartQuantity(i, 1)}
                          disabled={!isAuthorizedToSell || (() => {
                            const stepUnits = item.isFractional ? 1 : (liveMed.unitsPerBox || 1);
                            const remBranch = getRemainingBranchUnits(liveMed, cart, activeBranchNum);
                            return remBranch < stepUnits;
                          })()}
                          className="w-8 h-8 md:w-6 md:h-6 flex items-center justify-center bg-white border border-slate-200 rounded text-slate-600 hover:bg-slate-50 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                          title="Sumar cantidad"
                        >
                          <Plus className="w-3.5 h-3.5 md:w-2.5 md:h-2.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>

        {/* Totales y Finalizar Cobro */}
        <div className="p-3 bg-slate-50 border-t border-slate-200 space-y-2 shrink-0 pb-5 md:pb-3 shadow-inner">
          <div className="space-y-1">
            <div className="flex justify-between items-center text-[11px] font-bold text-slate-500">
              <span>Subtotal ({cart.reduce((s, it) => s + it.quantity, 0)} {cart.reduce((s, it) => s + it.quantity, 0) === 1 ? 'unidad' : 'unidades'}):</span>
              <span className="font-mono text-slate-800">{currencySymbol}{subtotal.toFixed(2)}</span>
            </div>

            {discount > 0 && (
              <div className="flex justify-between items-center text-[11px] font-bold text-emerald-700 bg-emerald-100/60 px-2 py-0.5 rounded-lg">
                <span>Descuento aplicado:</span>
                <span className="font-mono font-black">- {currencySymbol}{discount.toFixed(2)}</span>
              </div>
            )}

            {/* Apartado de Ganancia Compacto (1 sola línea) */}
            {cart.length > 0 && (
              <div className="flex items-center justify-between px-2 py-1 bg-emerald-50 border border-emerald-200/80 rounded-xl text-[10px] text-emerald-900 font-bold">
                <span className="flex items-center gap-1 font-extrabold text-emerald-950">
                  <TrendingUp className="w-3 h-3 text-emerald-600 shrink-0" />
                  Ganancia: +{currencySymbol}{netProfitAfterDiscount.toFixed(2)}
                </span>
                <span className="text-emerald-800 bg-emerald-200/70 px-1.5 py-0.2 rounded font-black">
                  +{profitMarginPercent}% margen
                </span>
              </div>
            )}

            {/* Total a cobrar prominente */}
            <div className="flex justify-between items-baseline pt-1 border-t border-slate-200">
              <span className="text-slate-900 font-black text-xs md:text-sm tracking-tight uppercase">TOTAL A COBRAR:</span>
              <span className="text-xl md:text-2xl font-black text-emerald-700 font-mono tracking-tight">
                {currencySymbol}{total.toFixed(2)}
              </span>
            </div>
          </div>

          {/* Botón Principal de Cobro */}
          {!isAuthorizedToSell ? (
            <div className="space-y-1.5">
              <div className="w-full p-2.5 bg-amber-50 border border-amber-300 rounded-xl text-center">
                <p className="text-[11px] font-black text-amber-900 flex items-center justify-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-amber-700" />
                  <span>Usted no está habilitado para la venta</span>
                </p>
                <p className="text-[10px] font-bold text-amber-800 mt-0.5">
                  Solo visualizando Sucursal {activeBranchNum} — {selectedRegister}
                </p>
              </div>
              <button
                type="button"
                onClick={handleGoToAssignedStation}
                className="w-full min-h-[44px] bg-amber-600 hover:bg-amber-700 text-white py-2.5 rounded-xl font-black flex items-center justify-center gap-2 transition-all text-xs shadow-md active:scale-[0.99] cursor-pointer"
              >
                <span>Volver a Suc. {userAssignedBranchNum} · {userAssignedRegister}</span>
              </button>
            </div>
          ) : (
            <button 
              onClick={() => setIsCheckoutModalOpen(true)}
              disabled={cart.length === 0}
              className="w-full min-h-[46px] bg-slate-900 hover:bg-black text-white py-3 rounded-xl font-black flex items-center justify-center gap-2 transition-all disabled:opacity-20 text-xs md:text-sm shadow-md active:scale-[0.99] cursor-pointer"
            >
              <span>Cobrar / Finalizar Venta</span>
              <ChevronUp className="w-4 h-4 text-emerald-400 rotate-90"/>
            </button>
          )}
        </div>
      </div>

      {/* Checkout Modal - Dedicated space for payment and info */}
      {isCheckoutModalOpen && (
        <div className="fixed inset-0 z-[250] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-md p-0 sm:p-2.5 md:p-3.5 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-6xl xl:max-w-7xl 2xl:max-w-[1440px] rounded-t-3xl sm:rounded-2xl md:rounded-3xl shadow-2xl overflow-hidden flex flex-col h-[94dvh] md:h-[92vh] lg:max-h-[820px] animate-in zoom-in-95 duration-200">
            {/* Modal Top Header - Compact */}
            <div className="px-4 py-2 sm:px-5 sm:py-2.5 bg-slate-900 text-white flex justify-between items-center shrink-0 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-emerald-500 rounded-lg shadow-md shadow-emerald-500/20">
                  <CreditCard className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h2 className="text-sm md:text-base font-black">Finalizar Venta</h2>
                  <p className="text-emerald-400 text-[8.5px] font-black uppercase tracking-wider">Configuración de cobro, productos y documentos</p>
                </div>
              </div>
              <button 
                onClick={() => setIsCheckoutModalOpen(false)} 
                className="p-1.5 hover:bg-white/10 rounded-lg transition-colors text-slate-300 hover:text-white cursor-pointer"
                title="Cerrar ventana"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 min-h-0 p-2.5 sm:p-3 md:p-3.5 overflow-y-auto lg:overflow-hidden flex flex-col gap-2">
              {errorMsg && (
                <div className="bg-rose-50 border border-rose-200 text-rose-800 p-2 rounded-xl flex items-start gap-2 shadow-xs shrink-0 animate-in fade-in duration-200">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <p className="font-extrabold text-[10px] text-rose-900 uppercase tracking-wider">Aviso de Validación</p>
                    <p className="text-xs font-bold leading-tight">{errorMsg}</p>
                  </div>
                  <button 
                    onClick={() => setErrorMsg(null)} 
                    className="text-rose-400 hover:text-rose-600 p-0.5 rounded-lg hover:bg-rose-100 transition-colors shrink-0 cursor-pointer"
                    aria-label="Cerrar advertencia"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Grid de 3 Columnas: apilado scrollable en móvil, una sola pantalla en escritorio */}
              <div className="lg:flex-1 lg:min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
                
                {/* COLUMNA 1: LISTA ULTRA COMPACTA DE PRODUCTOS */}
                <div className="lg:col-span-6 flex flex-col max-h-[38vh] lg:max-h-none lg:min-h-0 bg-slate-50/70 border border-slate-200/90 rounded-2xl p-2.5">
                  <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-slate-200/80 shrink-0">
                    <h3 className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
                      <span>Productos en esta Venta</span>
                      <span className="text-[10px] font-black text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-200">
                        {cart.length} {cart.length === 1 ? 'ítem' : 'ítems'}
                      </span>
                    </h3>
                    <span className="text-[10px] font-semibold text-slate-400 hidden sm:inline">
                      Modifica o quita si hay error
                    </span>
                  </div>

                  {cart.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center p-6 text-center border-2 border-dashed border-slate-200 rounded-xl space-y-2">
                      <div className="w-10 h-10 bg-amber-100 text-amber-600 rounded-xl flex items-center justify-center mx-auto">
                        <ShoppingBag className="w-5 h-5" />
                      </div>
                      <p className="text-xs font-black text-slate-800">No quedan productos en esta venta</p>
                      <p className="text-[10px] text-slate-400">Se han retirado todos los productos del carrito.</p>
                      <button
                        type="button"
                        onClick={() => setIsCheckoutModalOpen(false)}
                        className="px-3.5 py-1.5 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-all shadow-sm active:scale-95 cursor-pointer"
                      >
                        Volver a Seleccionar Productos
                      </button>
                    </div>
                  ) : (
                    <div className={`flex-1 min-h-0 overflow-y-auto pr-1 no-scrollbar grid ${cart.length > 3 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'} gap-1.5 content-start`}>
                      {cart.map((item, index) => {
                        const med = medications.find(m => m.id === item.medication.id) || item.medication;
                        const unitsPerBox = med.unitsPerBox || 1;
                        const stepUnits = item.isFractional ? 1 : unitsPerBox;
                        const remBranchUnits = getRemainingBranchUnits(med, cart, activeBranchNum);
                        const canIncrement = remBranchUnits >= stepUnits;
                        const unitPrice = item.isFractional ? med.priceUnit : med.priceBox;
                        const effectiveRemUnits = remBranchUnits;

                        return (
                          <div 
                            key={`${item.medication.id}-${item.isFractional}-${item.selectedBatch}-${index}`}
                            className="p-1.5 px-2 bg-white hover:bg-emerald-50/40 border border-slate-200/90 hover:border-emerald-300 rounded-xl transition-all shadow-2xs flex items-center justify-between gap-1.5 group"
                          >
                            {/* Info del producto: Nombre, Tipo, Lote y Precio */}
                            <div className="min-w-0 flex-1 flex flex-col justify-center">
                              <div className="flex items-center gap-1 min-w-0">
                                <h4 className="font-extrabold text-[11px] text-slate-900 truncate leading-tight" title={med.name}>
                                  {med.name}
                                </h4>
                                <span className={`px-1 py-0.2 rounded text-[7.5px] font-black uppercase tracking-wider shrink-0 ${
                                  item.isFractional 
                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' 
                                    : 'bg-blue-100 text-blue-800 border border-blue-200'
                                }`}>
                                  {item.isFractional ? 'U' : 'C'}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 text-[8.5px] text-slate-500 font-semibold truncate mt-0.5">
                                <span className="bg-slate-100 px-1 py-0.2 rounded border border-slate-200 text-slate-700 font-mono text-[7.5px]">
                                  {item.selectedBatch}
                                </span>
                                <span>•</span>
                                <span>{currencySymbol}{unitPrice.toFixed(2)} c/u</span>
                                <span>•</span>
                                <span className="text-slate-400">({effectiveRemUnits} uds libres)</span>
                              </div>
                            </div>

                            {/* Stepper interactivo de Cantidad */}
                            <div className="flex items-center bg-slate-100 border border-slate-200 rounded-lg p-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  if (item.quantity > 1) {
                                    updateCartQuantity(index, -1);
                                  } else {
                                    removeFromCart(index);
                                  }
                                }}
                                className="w-7 h-7 sm:w-5 sm:h-5 flex items-center justify-center rounded hover:bg-white text-slate-600 hover:text-rose-600 transition-colors active:scale-95 cursor-pointer"
                                title={item.quantity === 1 ? 'Eliminar ítem' : 'Restar 1'}
                              >
                                {item.quantity === 1 ? (
                                  <Trash2 className="w-3 h-3 sm:w-2.5 sm:h-2.5 text-rose-500" />
                                ) : (
                                  <Minus className="w-3 h-3 sm:w-2.5 sm:h-2.5 font-bold" />
                                )}
                              </button>

                              <span className="w-6 sm:w-5 text-center font-black text-xs sm:text-[11px] text-slate-900 font-mono">
                                {item.quantity}
                              </span>

                              <button
                                type="button"
                                onClick={() => updateCartQuantity(index, 1)}
                                disabled={!canIncrement}
                                className={`w-7 h-7 sm:w-5 sm:h-5 flex items-center justify-center rounded transition-colors active:scale-95 cursor-pointer ${
                                  !canIncrement
                                    ? 'text-slate-300 cursor-not-allowed'
                                    : 'hover:bg-white text-slate-700 hover:text-emerald-700'
                                }`}
                                title={!canIncrement ? 'Stock máximo alcanzado entre cajas y unidades' : 'Sumar 1'}
                              >
                                <Plus className="w-3 h-3 sm:w-2.5 sm:h-2.5 font-bold" />
                              </button>
                            </div>

                            {/* Subtotal y Botón Quitar */}
                            <div className="flex items-center gap-1 shrink-0">
                              <div className="text-right min-w-[46px]">
                                <span className="text-[11px] font-black font-mono text-slate-900 block leading-tight">
                                  {currencySymbol}{item.subtotal.toFixed(2)}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => removeFromCart(index)}
                                className="p-1.5 sm:p-0.5 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                                title="Quitar de la venta"
                              >
                                <Trash2 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* COLUMNA 2: TIPO DE COMPROBANTE Y MÉTODO DE PAGO */}
                <div className="lg:col-span-3 flex flex-col justify-between overflow-y-auto no-scrollbar space-y-2.5 bg-slate-50/40 border border-slate-200/70 rounded-2xl p-2.5">
                  <div className="space-y-2.5">
                    {/* Tipo de Comprobante: Factura vs Recibo */}
                    <div className="space-y-1.5">
                      <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                        <div className="w-1.5 h-1.5 bg-blue-500 rounded-full" /> 1. Tipo de Comprobante
                      </h3>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDocumentType('FACTURA')}
                          className={`min-h-[42px] p-2 rounded-xl border-2 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                            documentType === 'FACTURA'
                              ? 'bg-slate-900 border-slate-900 text-white shadow-md'
                              : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                          }`}
                        >
                          <FileText className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Factura Oficial</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setDocumentType('RECIBO')}
                          className={`min-h-[42px] p-2 rounded-xl border-2 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                            documentType === 'RECIBO'
                              ? 'bg-slate-900 border-slate-900 text-white shadow-md'
                              : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                          }`}
                        >
                          <Receipt className="w-3.5 h-3.5 text-amber-400" />
                          <span>Solo Recibo</span>
                        </button>
                      </div>

                      {/* NIT o CI del Cliente */}
                      <div className="flex flex-col gap-0.5 mt-1">
                        <label className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest ml-1">
                          {documentType === 'FACTURA' ? 'NIT o CI para la Factura' : 'CI o Doc. para el Recibo'}
                        </label>
                        <input
                          type="text"
                          placeholder="Ej: 8492019 o 0 para Sin NIT"
                          value={clientNitCi}
                          onChange={(e) => setClientNitCi(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 text-xs font-semibold"
                        />
                      </div>
                    </div>

                    {/* Método de Pago */}
                    <div className="space-y-1.5">
                      <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                        <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full" /> 2. Método de Pago
                      </h3>
                      <div className="grid grid-cols-3 gap-1.5">
                        <PaymentMethodBtn 
                          active={paymentMethod === 'CASH'} 
                          onClick={() => { setPaymentMethod('CASH'); setQrPaymentConfirmed(false); }} 
                          label="Efectivo" 
                          icon={<DollarSign className="w-4 h-4" />}
                        />
                        <PaymentMethodBtn 
                          active={paymentMethod === 'QR'} 
                          onClick={() => { setPaymentMethod('QR'); setQrPaymentConfirmed(false); }} 
                          label="Pago QR" 
                          icon={<QrCode className="w-4 h-4" />}
                        />
                        <PaymentMethodBtn 
                          active={paymentMethod === 'CARD'} 
                          onClick={() => { setPaymentMethod('CARD'); setQrPaymentConfirmed(false); }} 
                          label="Tarjeta" 
                          icon={<CreditCard className="w-4 h-4" />}
                        />
                      </div>
                    </div>

                    {/* Sección de Receta (Solo si hay medicamentos controlados) */}
                    {cart.some(item => item.medication.isControlled) && (
                      <div className="space-y-1.5 animate-in fade-in slide-in-from-left-4">
                        <h3 className="text-[9.5px] font-black text-rose-500 uppercase tracking-wider flex items-center gap-1.5">
                          <div className="w-1.5 h-1.5 bg-rose-500 rounded-full" /> 3. Datos de Receta (Controlados)
                        </h3>
                        <div className="bg-rose-50/50 p-2 rounded-xl border border-rose-100 space-y-1.5">
                          <div className="flex flex-col gap-0.5">
                            <label className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest ml-1">Médico / Matrícula</label>
                            <input 
                              type="text" 
                              placeholder="Ej: Dr. Juan Pérez - MP 12345"
                              value={prescription.doctorLicense}
                              onChange={(e) => setPrescription({...prescription, doctorLicense: e.target.value})}
                              className="w-full px-2 py-1 bg-white border border-rose-200 rounded-lg outline-none focus:ring-2 focus:ring-rose-500/10 text-xs font-medium"
                            />
                          </div>
                          <div className="flex flex-col gap-0.5">
                            <label className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest ml-1">Nombre del Paciente</label>
                            <input 
                              type="text" 
                              placeholder="Nombre completo según receta"
                              value={prescription.patientName}
                              onChange={(e) => setPrescription({...prescription, patientName: e.target.value})}
                              className="w-full px-2 py-1 bg-white border border-rose-200 rounded-lg outline-none focus:ring-2 focus:ring-rose-500/10 text-xs font-medium"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* QR de Pago con Confirmación Obligatoria */}
                    {paymentMethod === 'QR' && (
                      <div className="space-y-1.5 animate-in zoom-in-95 duration-200">
                        <h3 className="text-[9.5px] font-black text-emerald-600 uppercase tracking-wider flex items-center gap-1.5">
                          <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full" /> Pago QR (Verificación)
                        </h3>
                        <div className="bg-white p-2 rounded-xl border border-slate-200/80 flex flex-col items-center">
                          <div className="text-center mb-1">
                            <p className="text-[9px] font-extrabold text-slate-600">Monto exacto a transferir:</p>
                            <p className="text-base font-black text-emerald-600">{currencySymbol}{total.toFixed(2)}</p>
                          </div>

                          {businessQR ? (
                            <div className="bg-white p-1 rounded-lg shadow-xs border border-slate-100 mb-1.5">
                              <img src={businessQR} alt="QR de Pago" className="w-24 h-24 object-contain" />
                            </div>
                          ) : (
                            <div className="w-24 h-24 bg-white border-2 border-dashed border-slate-200 rounded-lg flex flex-col items-center justify-center text-slate-400 gap-1 mb-1.5">
                              <AlertCircle className="w-4 h-4 opacity-30" />
                              <p className="text-[8px] font-black uppercase text-center px-2">QR no configurado</p>
                            </div>
                          )}

                          {!qrPaymentConfirmed ? (
                            <button
                              type="button"
                              onClick={() => {
                                setQrPaymentConfirmed(true);
                                setErrorMsg(null);
                              }}
                              className="w-full py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-[11px] uppercase tracking-wider shadow-sm transition-all flex items-center justify-center gap-1 active:scale-95 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Confirmar Pago QR
                            </button>
                          ) : (
                            <div className="w-full p-1.5 bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-lg flex items-center justify-center gap-1.5 text-[11px] font-black">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> 
                              <span>Pago QR Verificado</span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* COLUMNA 3: RESUMEN DE COBRO Y EMISIÓN (SIEMPRE VISIBLE EN PANTALLA) */}
                <div className="lg:col-span-3 flex flex-col justify-between space-y-2">
                  <div className="space-y-2">
                    <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                      <div className="w-1.5 h-1.5 bg-slate-400 rounded-full" /> Resumen de Cobro
                    </h3>

                    {/* Tarjeta Oscura de Resumen */}
                    <div className="bg-slate-900 rounded-2xl p-3 text-white shadow-xl shadow-slate-900/30 space-y-2">
                      <div className="space-y-1">
                        <div className="flex justify-between items-center opacity-60 text-[10px]">
                          <span className="font-bold uppercase tracking-wider">Subtotal</span>
                          <span className="font-mono font-bold text-xs">{currencySymbol}{subtotal.toFixed(2)}</span>
                        </div>
                        {discount > 0 && (
                          <div className="flex justify-between items-center text-emerald-400 text-[10px]">
                            <span className="font-bold uppercase tracking-wider truncate max-w-[130px]">
                              Descuento {customDiscountValue !== '' ? `(${customDiscountType === 'PERCENT' ? `${customDiscountValue}%` : `${currencySymbol}${customDiscountValue}`})` : `(${selectedInsurance.name})`}
                            </span>
                            <span className="font-mono font-bold text-xs">- {currencySymbol}{discount.toFixed(2)}</span>
                          </div>
                        )}
                        <div className="h-px bg-white/10 my-1.5" />
                        <div className="flex justify-between items-baseline">
                          <span className="text-[10px] font-black uppercase tracking-wider text-slate-300">Total a Pagar</span>
                          <span className="text-xl sm:text-2xl font-black text-emerald-400 font-mono">{currencySymbol}{total.toFixed(2)}</span>
                        </div>

                        {/* Apartado de Ganancia Neta */}
                        <div className="mt-1.5 p-1.5 bg-white/10 rounded-lg border border-white/10 flex items-center justify-between text-[11px]">
                          <span className="text-emerald-300 font-bold flex items-center gap-1 text-[9.5px]">
                            <TrendingUp className="w-3 h-3 text-emerald-400 shrink-0" />
                            Ganancia Neta:
                          </span>
                          <span className="font-black text-white text-[11px] font-mono">
                            +{currencySymbol}{netProfitAfterDiscount.toFixed(2)} ({profitMarginPercent}%)
                          </span>
                        </div>
                      </div>

                      {/* Mini etiquetas del cliente y documento para ahorrar altura */}
                      <div className="pt-1.5 border-t border-white/10 space-y-1 text-[10px]">
                        <div className="px-2 py-1 bg-white/5 rounded-lg border border-white/5 flex items-center justify-between text-white/80">
                          <span className="text-[8.5px] uppercase tracking-wider text-white/40">Cliente:</span>
                          <span className="font-bold truncate max-w-[125px]">{selectedCustomer ? selectedCustomer.name : 'Venta General'}</span>
                        </div>
                        <div className="px-2 py-1 bg-white/5 rounded-lg border border-white/5 flex items-center justify-between text-white/80">
                          <span className="text-[8.5px] uppercase tracking-wider text-white/40">Doc / Plan:</span>
                          <span className="font-bold truncate max-w-[125px]">{documentType === 'FACTURA' ? 'Factura' : 'Recibo'} • {selectedInsurance.name}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Acciones Finales: Siempre visibles en el viewport */}
                  <div className="space-y-1.5 pt-1 pb-2 sm:pb-0">
                    <button 
                      onClick={handleComplete}
                      disabled={!isAuthorizedToSell || cart.length === 0 || (paymentMethod === 'QR' && !qrPaymentConfirmed)}
                      className={`w-full min-h-[46px] py-3 rounded-xl font-black text-xs uppercase tracking-wider shadow-lg transition-all flex items-center justify-center gap-2 active:scale-[0.98] cursor-pointer ${
                        !isAuthorizedToSell || cart.length === 0 || (paymentMethod === 'QR' && !qrPaymentConfirmed)
                          ? 'bg-slate-300 text-slate-500 cursor-not-allowed shadow-none'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/30'
                      }`}
                    >
                      {!isAuthorizedToSell
                        ? 'No Habilitado para Vender en esta Caja'
                        : cart.length === 0
                        ? 'Sin Productos para Facturar'
                        : paymentMethod === 'QR' && !qrPaymentConfirmed
                        ? 'Confirme Pago QR para Emitir'
                        : documentType === 'FACTURA'
                        ? 'Confirmar y Emitir Factura'
                        : 'Confirmar y Emitir Recibo'}
                      {!isAuthorizedToSell ? <Lock className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsConfirmVoidPendingSaleOpen(true)}
                      className="w-full min-h-[40px] py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl font-bold text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer"
                      title="Paso final para anular esta posible venta"
                    >
                      <Ban className="w-3.5 h-3.5 text-rose-600" />
                      <span>Paso Final: Anular / Descartar Venta</span>
                    </button>

                    <p className="text-[8.5px] text-slate-400 text-center font-bold italic">
                      Al confirmar se descontará el stock y se emitirá {documentType === 'FACTURA' ? 'la factura oficial' : 'el recibo'}.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Cart Trigger */}
      {!isCartMobileOpen && cart.length > 0 && isAuthorizedToSell && (
        <button 
          type="button"
          onClick={() => setIsCartMobileOpen(true)}
          className="md:hidden fixed bottom-[calc(68px+env(safe-area-inset-bottom,0px))] inset-x-3 min-h-[48px] z-[85] bg-slate-900 hover:bg-black text-white px-4 py-3 rounded-2xl shadow-2xl border border-emerald-500/30 flex items-center justify-between gap-3 animate-in slide-in-from-bottom-6 active:scale-[0.99]"
        >
          <div className="flex items-center gap-2.5">
            <div className="bg-emerald-500 text-white text-xs font-black w-6 h-6 rounded-lg flex items-center justify-center tabular-nums">
              {cart.reduce((s, it) => s + it.quantity, 0)}
            </div>
            <span className="text-xs font-black uppercase tracking-wider">Ver Carrito y Cobrar</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-emerald-400 font-black font-mono tabular-nums text-base">{currencySymbol}{total.toFixed(2)}</span>
            <ChevronUp className="w-4 h-4 text-emerald-400" />
          </div>
        </button>
      )}

      {/* Quick New Patient Modal */}
      {isNewPatientModalOpen && (
        <div className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-sm rounded-t-3xl sm:rounded-[2rem] shadow-2xl overflow-hidden max-h-[92dvh] overflow-y-auto animate-in zoom-in-95 duration-200">
            <div className="p-6 bg-emerald-600 text-white flex justify-between items-center">
              <h2 className="text-xl font-black">Rápido: Nuevo Paciente</h2>
              <button onClick={() => setIsNewPatientModalOpen(false)} className="p-2 hover:bg-white/10 rounded-full">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form 
              onSubmit={(e) => {
                e.preventDefault();
                const patient: Customer = {
                  id: `C${Date.now()}`,
                  name: newPatientData.name,
                  dni: newPatientData.dni,
                  insuranceId: 'NONE',
                  history: []
                };
                onAddPatient(patient);
                setSelectedCustomer(patient);
                setIsNewPatientModalOpen(false);
                setNewPatientData({ name: '', dni: '' });
              }}
              className="p-6 space-y-4"
            >
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Nombre</label>
                <input 
                  type="text" required
                  value={newPatientData.name}
                  onChange={e => setNewPatientData({...newPatientData, name: e.target.value})}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none text-sm font-medium"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">DNI</label>
                <input 
                  type="text" required
                  value={newPatientData.dni}
                  onChange={e => setNewPatientData({...newPatientData, dni: e.target.value})}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none text-sm font-medium"
                />
              </div>
              <button type="submit" className="w-full py-3.5 bg-emerald-600 text-white font-black rounded-xl shadow-lg shadow-emerald-600/30 text-sm uppercase tracking-wider">
                Registrar y Seleccionar
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Quick Custom Discount Modal */}
      {isCustomDiscountModalOpen && (
        <div className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-sm rounded-t-3xl sm:rounded-[2rem] shadow-2xl overflow-hidden max-h-[92dvh] overflow-y-auto animate-in zoom-in-95 duration-200">
            <div className="p-5 sm:p-6 bg-slate-900 text-white flex justify-between items-center">
              <div>
                <h2 className="text-lg font-black">Crear Descuento Personalizado</h2>
                <p className="text-xs text-slate-400">Para aplicar en caja y ventas</p>
              </div>
              <button onClick={() => setIsCustomDiscountModalOpen(false)} className="p-2 hover:bg-white/10 rounded-full">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form 
              onSubmit={(e) => {
                e.preventDefault();
                if (!customDiscountName.trim()) {
                  alert('Por favor escribe un nombre para el descuento.');
                  return;
                }
                const pct = Number(customDiscountPercent) || 0;
                if (pct < 0 || pct > 100) {
                  alert('El porcentaje debe estar entre 0% y 100%.');
                  return;
                }
                const newPlanData = {
                  name: `${customDiscountName.trim()} (${pct}%)`,
                  coveragePercent: pct
                };
                if (onAddDiscountPlan) {
                  const created = onAddDiscountPlan(newPlanData);
                  setSelectedInsurance(created);
                } else {
                  const created: InsurancePlan = { id: 'DSC_' + Date.now().toString(36), ...newPlanData };
                  setSelectedInsurance(created);
                }
                setIsCustomDiscountModalOpen(false);
                setCustomDiscountName('');
                setCustomDiscountPercent(10);
              }}
              className="p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">
                  Nombre del Descuento
                </label>
                <input 
                  type="text" required
                  placeholder="Ej: Descuento Vecinal, Promo Primavera"
                  value={customDiscountName}
                  onChange={e => setCustomDiscountName(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none text-xs font-bold"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">
                  Porcentaje de Descuento (%)
                </label>
                <div className="relative">
                  <DecimalInput
                    required
                    min={0}
                    max={100}
                    allowDecimal={true}
                    placeholder="10"
                    value={customDiscountPercent}
                    onChangeValue={val => setCustomDiscountPercent(val)}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none text-xs font-bold"
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 font-black text-slate-400 text-sm">%</span>
                </div>
              </div>
              <button 
                type="submit" 
                className="w-full min-h-[46px] py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl shadow-lg shadow-emerald-600/30 text-xs uppercase tracking-wider transition-all"
              >
                Guardar y Aplicar Descuento
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Success Notification */}
      {showSuccess && (
        <div className="fixed inset-0 z-[300] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden max-h-[92dvh] overflow-y-auto animate-in zoom-in-95 duration-300">
            <div className="p-5 sm:p-8 text-center">
              <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-5">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <h3 className="text-xl font-black text-slate-800 mb-1">¡Venta Exitosa!</h3>
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 rounded-lg text-[11px] font-black uppercase tracking-wider text-slate-700 mb-3">
                {lastSale?.documentType === 'RECIBO' ? (
                  <>
                    <Receipt className="w-3.5 h-3.5 text-amber-600" />
                    <span>Recibo de Venta Emitido</span>
                  </>
                ) : (
                  <>
                    <FileText className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Factura Oficial Emitida</span>
                  </>
                )}
              </div>
              <p className="text-slate-500 text-xs mb-3">
                La transacción se ha registrado en <strong>{lastSale?.branchName || selectedBranch} ({lastSale?.cashRegister || selectedRegister})</strong> y el stock ha sido descontado correctamente.
              </p>
              
              {/* Notificación de Stock Mínimo Alcanzado */}
              {lowStockWarnings.length > 0 && (
                <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-left space-y-1.5 mb-4 animate-in fade-in">
                  <div className="flex items-center gap-1.5 text-amber-900 font-black text-xs">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>⚠️ Alerta: Stock Mínimo Alcanzado</span>
                  </div>
                  <div className="space-y-1">
                    {lowStockWarnings.map((w, idx) => (
                      <p key={idx} className="text-[11px] text-amber-950 font-bold pl-5 leading-tight">
                        • <strong>{w.name}</strong>: quedan solo <span className="underline font-black">{w.remainingBoxes} cajas</span> (Mínimo: {w.minStock} cajas).
                      </p>
                    ))}
                  </div>
                  <p className="text-[10px] text-amber-700 italic pl-5 font-semibold">
                    Notificación registrada. Reponga inventario para evitar quiebre de stock.
                  </p>
                </div>
              )}

              <div className="space-y-2.5">
                {/* 5x8 Invoice Button */}
                <button 
                  onClick={() => {
                    if (lastSale) generate5x8Invoice(lastSale, currencySymbol, pharmacyInfo);
                  }}
                  className="w-full py-3 bg-emerald-600 text-white font-black rounded-xl shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2 hover:bg-emerald-700 transition-all text-xs uppercase tracking-wider group"
                >
                  <Printer className="w-4 h-4" />
                  <span>Imprimir Formato 5x8 (Media Carta)</span>
                  <span className="px-1.5 py-0.5 bg-emerald-800 text-[9px] rounded text-emerald-100">5x8 pulg</span>
                </button>

                {/* Excel Download Button */}
                <button 
                  onClick={() => {
                    if (lastSale) exportSingleInvoiceToExcel(lastSale, pharmacyInfo, currencySymbol);
                  }}
                  className="w-full py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 font-black rounded-xl hover:bg-emerald-100 transition-all text-xs uppercase tracking-wider flex items-center justify-center gap-2"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  <span>Descargar Factura en Excel (.xlsx)</span>
                </button>

                {/* 80mm Thermal Ticket Button */}
                <button 
                  onClick={() => {
                    if (lastSale) generateBolivianInvoice(lastSale, currencySymbol, pharmacyInfo);
                  }}
                  className="w-full py-2 bg-slate-50 text-slate-700 font-bold rounded-xl border border-slate-200 hover:bg-slate-100 transition-all text-xs flex items-center justify-center gap-2"
                >
                  <Receipt className="w-3.5 h-3.5 text-slate-400" />
                  <span>Imprimir Ticket Térmico (80mm)</span>
                </button>

                {lastSale?.status === 'ANULADA' ? (
                  <div className="p-2.5 bg-rose-50 border border-rose-300 rounded-xl text-center space-y-1 animate-in fade-in">
                    <div className="flex items-center justify-center gap-1.5 text-rose-700 font-black text-xs uppercase tracking-wider">
                      <Ban className="w-4 h-4 text-rose-600" />
                      <span>Esta Venta Ha Sido Anulada</span>
                    </div>
                    <p className="text-[10px] text-rose-800 font-bold">El stock ha sido devuelto al inventario correctamente.</p>
                  </div>
                ) : (
                  onVoidSale && (
                    <button 
                      type="button"
                      onClick={() => setIsConfirmVoidCompletedSaleOpen(true)}
                      className="w-full py-2 bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 font-black rounded-xl transition-all text-xs flex items-center justify-center gap-1.5 active:scale-95"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-rose-600" />
                      <span>Anular esta Factura/Venta recién emitida</span>
                    </button>
                  )
                )}

                <button 
                  onClick={() => setShowSuccess(false)}
                  className="w-full py-2.5 bg-slate-900 text-white font-bold rounded-xl hover:bg-black transition-all text-xs mt-2"
                >
                  Continuar Nueva Venta
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PASO FINAL: CONFIRMAR ANULACIÓN DE VENTA PENDIENTE / EN CURSO */}
      {isConfirmVoidPendingSaleOpen && (
        <div className="fixed inset-0 z-[350] flex items-center justify-center p-3 sm:p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden max-h-[92dvh] overflow-y-auto border border-rose-100 animate-in zoom-in-95 duration-200">
            <div className="p-4 bg-rose-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-rose-700/80 rounded-xl">
                  <Ban className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="text-base font-black">Paso Final: Anular Venta</h3>
                  <p className="text-rose-100 text-[10px] font-bold">Confirmación segura antes de descartar</p>
                </div>
              </div>
              <button 
                onClick={() => setIsConfirmVoidPendingSaleOpen(false)} 
                className="p-1 hover:bg-white/20 rounded-lg text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl space-y-1">
                <p className="text-xs font-black text-rose-900">
                  ¿Estás seguro de que deseas anular esta venta en curso?
                </p>
                <p className="text-[11px] text-rose-700 font-medium leading-relaxed">
                  Esta acción cancelará la transacción, liberará el carrito y no se descontará ningún producto del inventario ni se emitirá factura.
                </p>
              </div>

              {/* Resumen de lo que se va a anular */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-black text-slate-700 border-b border-slate-200 pb-2">
                  <span>Productos en carrito:</span>
                  <span className="text-rose-600 font-mono">
                    {cart.reduce((sum, item) => sum + item.quantity, 0)} uds • {currencySymbol}{total.toFixed(2)}
                  </span>
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1 text-xs">
                  {cart.map((it, idx) => (
                    <div key={idx} className="flex justify-between items-center text-slate-600 text-[11px] font-bold">
                      <span className="truncate pr-2">{it.medication.name}</span>
                      <span className="text-slate-800 shrink-0 font-mono">{it.quantity} x {currencySymbol}{(it.subtotal / (it.quantity || 1)).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsConfirmVoidPendingSaleOpen(false)}
                  className="min-h-[44px] py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black rounded-xl text-xs transition-all active:scale-95 text-center"
                >
                  Continuar con la Venta
                </button>
                <button
                  type="button"
                  onClick={handleConfirmVoidPendingSale}
                  className="min-h-[44px] py-2.5 px-3 bg-rose-600 hover:bg-rose-700 text-white font-black rounded-xl text-xs transition-all shadow-md shadow-rose-600/30 active:scale-95 flex items-center justify-center gap-1.5 text-center"
                >
                  <Ban className="w-4 h-4" />
                  <span>Sí, Anular Venta</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CONFIRMAR ANULACIÓN DE VENTA RECIÉN EMITIDA */}
      {isConfirmVoidCompletedSaleOpen && lastSale && (
        <div className="fixed inset-0 z-[350] flex items-center justify-center p-3 sm:p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden max-h-[92dvh] overflow-y-auto border border-rose-100 animate-in zoom-in-95 duration-200">
            <div className="p-4 bg-rose-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-rose-800 rounded-xl">
                  <RotateCcw className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="text-base font-black">Anular Factura / Venta Reciente</h3>
                  <p className="text-rose-200 text-[10px] font-bold">Revertir stock al inventario</p>
                </div>
              </div>
              <button 
                onClick={() => setIsConfirmVoidCompletedSaleOpen(false)} 
                className="p-1 hover:bg-white/20 rounded-lg text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl space-y-1">
                <p className="text-xs font-black text-rose-900">
                  ¿Confirmas anular la transacción #{lastSale.invoiceNumber || lastSale.id}?
                </p>
                <p className="text-[11px] text-rose-700 font-medium leading-relaxed">
                  Todas las unidades vendidas se devolverán inmediatamente al inventario y el estado pasará a <strong>ANULADA</strong>.
                </p>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest block mb-1">
                  Motivo de la Anulación:
                </label>
                <input
                  type="text"
                  value={voidCompletedReason}
                  onChange={(e) => setVoidCompletedReason(e.target.value)}
                  placeholder="Ej: Error de digitación, desistimiento del cliente..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsConfirmVoidCompletedSaleOpen(false)}
                  className="py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black rounded-xl text-xs transition-all active:scale-95 text-center"
                >
                  Conservar Venta
                </button>
                <button
                  type="button"
                  onClick={handleConfirmVoidCompletedSale}
                  className="py-2.5 px-3 bg-rose-700 hover:bg-rose-800 text-white font-black rounded-xl text-xs transition-all shadow-md shadow-rose-700/30 active:scale-95 flex items-center justify-center gap-1.5 text-center"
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

const PaymentMethodBtn = ({ active, onClick, label, icon }: any) => (
  <button 
    onClick={onClick}
    className={`min-h-[44px] flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl border-2 transition-all cursor-pointer ${active ? 'bg-emerald-600 border-emerald-600 text-white shadow-md shadow-emerald-600/30 scale-[1.02]' : 'bg-white border-slate-200 text-slate-400 hover:border-slate-300 hover:text-slate-600'}`}
  >
    {icon}
    <span className="text-[9px] font-black uppercase tracking-wider">{label}</span>
  </button>
);

export default PosSystem;
