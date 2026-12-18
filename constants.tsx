import { Medication, Category, InsurancePlan, Customer, SaleRecord, Currency, User, Supplier, Purchase, PharmacyInfo, CashRegisterId } from './types';

export const DEFAULT_PHARMACY_INFO: PharmacyInfo = {
  name: 'FARMA',
  commercialName: 'FARMA',
  nit: '1020304050',
  address: 'Av. Principal #100',
  phone: '71523456',
  city: 'La Paz - Bolivia',
  authorizationNumber: '29040011007'
};

export const DEFAULT_DISCOUNT_PLANS: InsurancePlan[] = [
  { id: 'NONE', name: 'Sin Descuento (0%)', coveragePercent: 0 },
  { id: 'CLI_FREQ', name: 'Cliente Frecuente (5%)', coveragePercent: 5 },
  { id: 'AMAYOR', name: 'Adulto Mayor (10%)', coveragePercent: 10 },
  { id: 'PROM', name: 'Promoción Especial (15%)', coveragePercent: 15 }
];

export const INSURANCE_PLANS: InsurancePlan[] = DEFAULT_DISCOUNT_PLANS;

export const SUPPORTED_CURRENCIES: Currency[] = [
  { code: 'BOB', symbol: 'Bs', name: 'Boliviano' },
  { code: 'USD', symbol: '$', name: 'Dólar Estadounidense' },
  { code: 'ARS', symbol: 'ARS$', name: 'Peso Argentino' },
  { code: 'MXN', symbol: 'MXN$', name: 'Peso Mexicano' },
  { code: 'PEN', symbol: 'S/', name: 'Sol Peruano' },
  { code: 'CLP', symbol: 'CLP$', name: 'Peso Chileno' },
  { code: 'COP', symbol: 'COP$', name: 'Peso Colombiano' }
];

// Datos demo eliminados para operación real limpia
export const MOCK_CUSTOMERS: Customer[] = [];

export const MOCK_MEDICATIONS: Medication[] = [];

export const MOCK_STAFF: User[] = [
  {
    id: '1',
    name: 'Administrador Principal',
    username: 'admin',
    password: 'admin123',
    role: 'ADMIN',
    originalRole: 'ADMIN',
    assignedRegister: 'Caja 1',
    permissions: {
      allowedSections: ['DASHBOARD', 'POS', 'INVENTORY', 'REPORTS', 'CUSTOMERS', 'SUPPLIERS', 'PURCHASES', 'STAFF'],
      canEditInventory: true
    }
  },
  {
    id: 'U_JOSUE_BALBOA',
    name: 'Josue Balboa',
    username: 'josue',
    password: '123',
    role: 'EMPLOYEE',
    originalRole: 'EMPLOYEE',
    customRoleName: 'Cajero / Ventas',
    assignedRegister: 'Caja 1',
    permissions: {
      allowedSections: ['POS', 'INVENTORY', 'CUSTOMERS'],
      canEditInventory: false
    }
  }
];

export const MOCK_SUPPLIERS: Supplier[] = [];

export const MOCK_SALES: SaleRecord[] = [];

export const MOCK_PURCHASES: Purchase[] = [];

export const BRANCH_1_KEY = 'Sucursal Central (Principal)';
export const BRANCH_2_KEY = 'Sucursal 2 (Norte)';
export const BRANCH_3_KEY = 'Sucursal 3 (Sur)';

export const WAREHOUSE_SUCURSAL_1 = 'Almacén Sucursal 1';
export const WAREHOUSE_SUCURSAL_2 = 'Almacén Sucursal 2';

export const WAREHOUSE_OPTIONS: { value: string; label: string; branchKey: string }[] = [
  { value: WAREHOUSE_SUCURSAL_1, label: 'Almacén Sucursal 1 (Central)', branchKey: BRANCH_1_KEY },
  { value: WAREHOUSE_SUCURSAL_2, label: 'Almacén Sucursal 2 (Norte)', branchKey: BRANCH_2_KEY }
];

export const DEFAULT_BRANCHES: string[] = [
  BRANCH_1_KEY,
  BRANCH_2_KEY,
  BRANCH_3_KEY
];

export const isBranch2Name = (name?: string): boolean => {
  if (!name) return false;
  return /sucursal\s*2|norte|secundario|\bs2\b/i.test(name);
};

export const isBranch3Name = (name?: string): boolean => {
  if (!name) return false;
  return /sucursal\s*3|\bsur\b|\bs3\b/i.test(name);
};

export const getWarehouseBranchNumber = (warehouseOrBranch?: string): 1 | 2 => {
  return isBranch2Name(warehouseOrBranch) ? 2 : 1;
};

export const normalizeWarehouseLabel = (warehouseName?: string): string => {
  if (!warehouseName) return WAREHOUSE_SUCURSAL_1;
  return isBranch2Name(warehouseName) ? WAREHOUSE_SUCURSAL_2 : WAREHOUSE_SUCURSAL_1;
};

export const getExistingBranchKeys = (
  branchStock?: Record<string, { boxes: number; units: number }>
): { branch1Key: string; branch2Key: string } => {
  const keys = branchStock && typeof branchStock === 'object' ? Object.keys(branchStock) : [];
  const branch2Key = keys.find(k => isBranch2Name(k)) || BRANCH_2_KEY;
  const branch1Key =
    keys.find(k => !isBranch2Name(k) && !isBranch3Name(k)) ||
    BRANCH_1_KEY;
  return { branch1Key, branch2Key };
};

export const resolveWarehouseToBranchKey = (
  warehouseOrBranch?: string,
  branchStock?: Record<string, { boxes: number; units: number }>
): string => {
  const { branch1Key, branch2Key } = getExistingBranchKeys(branchStock);
  if (isBranch3Name(warehouseOrBranch)) {
    const keys = branchStock ? Object.keys(branchStock) : [];
    return keys.find(k => isBranch3Name(k)) || BRANCH_3_KEY;
  }
  return isBranch2Name(warehouseOrBranch) ? branch2Key : branch1Key;
};

export const getMedBranchStock = (
  med: Medication,
  branchNum: 1 | 2
): { boxes: number; units: number } => {
  const unitsPerBox = med.unitsPerBox || 1;
  const isUnitOnly = Boolean(med.isUnitOnly || unitsPerBox === 1);
  if (!med.branchStock || typeof med.branchStock !== 'object' || Object.keys(med.branchStock).length === 0) {
    if (branchNum === 1) {
      return {
        boxes: isUnitOnly ? (med.stockUnits ?? 0) : (med.stockBoxes ?? 0),
        units: med.stockUnits ?? 0
      };
    }
    return { boxes: 0, units: 0 };
  }

  const { branch1Key, branch2Key } = getExistingBranchKeys(med.branchStock);
  const targetKey = branchNum === 2 ? branch2Key : branch1Key;
  const entry = med.branchStock[targetKey];
  if (entry && typeof entry.units === 'number') {
    const u = Math.max(0, entry.units);
    const b = typeof entry.boxes === 'number'
      ? Math.max(0, entry.boxes)
      : (isUnitOnly ? u : Math.floor(u / unitsPerBox));
    return { boxes: b, units: u };
  }

  if (branchNum === 1 && !med.branchStock[branch1Key]) {
    const b2Units = med.branchStock[branch2Key]?.units ?? 0;
    const remUnits = Math.max(0, (med.stockUnits ?? 0) - b2Units);
    return {
      boxes: isUnitOnly ? remUnits : Math.floor(remUnits / unitsPerBox),
      units: remUnits
    };
  }

  return { boxes: 0, units: 0 };
};

export interface CashRegisterInfo {
  id: CashRegisterId;
  name: string;
  number: number;
  branch: string;
  branchShort: string;
  color: 'emerald' | 'blue' | 'purple' | 'amber';
}

export const BRANCH_CAJAS: CashRegisterId[] = ['Caja 1', 'Caja 2'];

export const CASH_REGISTERS: CashRegisterInfo[] = [
  { id: 'Caja 1', name: 'Caja 1', number: 1, branch: BRANCH_1_KEY, branchShort: 'Sucursal 1 (Central)', color: 'emerald' },
  { id: 'Caja 2', name: 'Caja 2', number: 2, branch: BRANCH_1_KEY, branchShort: 'Sucursal 1 (Central)', color: 'blue' },
  { id: 'Caja 3', name: 'Caja 1', number: 1, branch: BRANCH_2_KEY, branchShort: 'Sucursal 2 (Norte)', color: 'purple' },
  { id: 'Caja 4', name: 'Caja 2', number: 2, branch: BRANCH_2_KEY, branchShort: 'Sucursal 2 (Norte)', color: 'amber' },
];

export const getRegisterBranch = (registerId?: string, explicitBranch?: string): string => {
  if (explicitBranch) {
    return isBranch2Name(explicitBranch) ? BRANCH_2_KEY : BRANCH_1_KEY;
  }
  if (registerId === 'Caja 3' || registerId === 'Caja 4') {
    return BRANCH_2_KEY;
  }
  return BRANCH_1_KEY;
};

export const normalizeCashRegisterDisplay = (registerId?: string): 'Caja 1' | 'Caja 2' => {
  if (registerId === 'Caja 2' || registerId === 'Caja 4') return 'Caja 2';
  return 'Caja 1';
};

export const getSaleBranch = (sale: { branchName?: string; cashRegister?: string }): string => {
  return getRegisterBranch(sale.cashRegister, sale.branchName);
};

