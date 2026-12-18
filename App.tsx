import React, { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useFarmaData } from '@/hooks/useFarmaData';
import { usePeriodicAlerts } from '@/hooks/usePeriodicAlerts';
import Login from '@/components/Login';
import PosSystem from '@/components/PosSystem';
import InventoryManager from '@/components/InventoryManager';
import Dashboard from '@/components/Dashboard';
import Reports from '@/components/Reports';
import StaffManager from '@/components/StaffManager';
import SuppliersManager from '@/components/SuppliersManager';
import CustomersManager from '@/components/CustomersManager';
import PurchasesManager from '@/components/PurchasesManager';
import BackupManager from '@/components/BackupManager';
import Sidebar from '@/components/layout/Sidebar';
import AppHeader from '@/components/layout/AppHeader';
import MobileNav from '@/components/layout/MobileNav';
import SettingsModal from '@/components/modals/SettingsModal';
import NewPatientModal from '@/components/modals/NewPatientModal';
import SystemNotificationBanner from '@/components/SystemNotificationBanner';
import { SupabaseSetupModal } from '@/components/modals/SupabaseSetupModal';
import { StockTransferModal } from '@/components/modals/StockTransferModal';
import { SalesPulseWidget } from '@/components/widgets/SalesPulseWidget';
import { getStoredSupabaseConfig } from '@/services/supabaseService';
import { canUserAccessSection } from '@/types';
import { Database } from 'lucide-react';

type TabType = 'DASHBOARD' | 'POS' | 'INVENTORY' | 'REPORTS' | 'CUSTOMERS' | 'STAFF' | 'SETTINGS' | 'SUPPLIERS' | 'PURCHASES' | 'BACKUP';

const AppContent: React.FC = () => {
  const {
    currentUser,
    pharmacyInfo,
    medications,
    customers,
    staff,
    sales,
    suppliers,
    purchases,
    currency,
    activeCashRegister,
    activeBranch,
    businessQR,
    isOnline,
    darkMode,
    discountPlans,
    setPharmacyInfo,
    setMedications,
    setCustomers,
    setStaff,
    setSales,
    setSuppliers,
    setPurchases,
    setCurrency,
    setActiveCashRegister,
    setActiveBranch,
    setBusinessQR,
    setDarkMode,
    handleLogin,
    handleLogout,
    handleSwitchRole,
    handleAddPatient,
    handleAddStaff,
    handleUpdateStaff,
    handleDeleteStaff,
    syncStaffFromCloud,
    handleCompleteSale,
    handleRegisterPurchase,
    handleUpdatePurchaseStatus,
    handleUpdatePurchase,
    handleDeletePurchase,
    handleAddMedication,
    handleUpdateMedication,
    handleDeleteMedication,
    handleBatchAddMeds,
    handleReplaceMeds,
    handleClearDemoData,
    handleGenerateFullDemoData,
    handleClearAllInventory,
    handleExportFullBackup,
    handleImportFullBackup,
    handleAddDiscountPlan,
    handleDeleteDiscountPlan,
    isCloudConnected,
    isCloudTableReady,
    checkSupabaseTableReady,
    cloudLastSync,
    isSyncingWithCloud,
    handleConnectCloud,
    handleDisconnectCloud,
    handleManualCloudSync,
    handleTestCloudConnection,
    handleVoidSale,
    handleTransferStock,
    stockTransfers,
    resetToMockData
  } = useFarmaData();

  // Periodic System Alerts Hook (Native OS Notifications, Audio Chime, Vibration every 5 mins)
  const {
    settings: notificationSettings,
    updateSettings: updateNotificationSettings,
    activeAlert,
    dismissAlert,
    triggerTestAlert,
    permissionStatus,
    requestPermission
  } = usePeriodicAlerts(medications);

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isSupabaseSetupOpen, setIsSupabaseSetupOpen] = useState(false);
  const [isNewPatientModalOpen, setIsNewPatientModalOpen] = useState(false);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [transferMedId, setTransferMedId] = useState<string | undefined>();
  const location = useLocation();

  // Apply dark mode class
  React.useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  if (!currentUser) {
    return (
      <Login 
        onLogin={handleLogin} 
        staff={staff} 
        onRefreshStaff={syncStaffFromCloud}
      />
    );
  }

  const activeTab = (location.pathname.split('/')[1]?.toUpperCase() || 'DASHBOARD') as TabType;

  // Determine user's primary allowed route based on their permissions
  const defaultPath = canUserAccessSection(currentUser, 'DASHBOARD') 
    ? '/dashboard' 
    : canUserAccessSection(currentUser, 'POS') 
    ? '/pos' 
    : canUserAccessSection(currentUser, 'INVENTORY') 
    ? '/inventory' 
    : canUserAccessSection(currentUser, 'CUSTOMERS')
    ? '/customers'
    : '/pos';

  return (
    <div className="h-[100dvh] bg-slate-50 flex flex-col md:flex-row relative overflow-hidden">
      {/* Floating System Alert Banner (Low battery / urgent alert style) */}
      <SystemNotificationBanner 
        alert={activeAlert}
        onDismiss={dismissAlert}
        permissionStatus={permissionStatus}
        onRequestPermission={requestPermission}
        intervalMinutes={notificationSettings.intervalMinutes}
        medications={medications}
        pharmacyInfo={pharmacyInfo}
      />

      <Sidebar 
        activeTab={activeTab} 
        currentUser={currentUser} 
        onLogout={handleLogout} 
      />

      <main className="flex-1 flex flex-col min-w-0 min-h-0 h-full overflow-hidden pb-[calc(60px+env(safe-area-inset-bottom,0px))] md:pb-0">
        {isCloudConnected && isCloudTableReady === false && (
          <div className="bg-amber-400 text-slate-950 px-3 sm:px-4 py-2 text-xs font-black flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 shadow-md z-30 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Database className="w-4 h-4 text-slate-950 shrink-0" />
              <span className="text-[11px] sm:text-xs leading-tight">Supabase conectado. Falta crear la tabla farma_sync.</span>
            </div>
            <button
              type="button"
              onClick={() => setIsSupabaseSetupOpen(true)}
              className="self-start sm:self-auto sm:ml-3 px-3 py-1.5 bg-slate-900 hover:bg-black text-white rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer shrink-0"
            >
              Copiar SQL (1 Clic)
            </button>
          </div>
        )}

        <AppHeader 
          activeTab={activeTab}
          isOnline={isOnline}
          currency={currency}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode(!darkMode)}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onLogout={handleLogout}
          currentUserRole={currentUser.role}
          currentUserOriginalRole={currentUser.originalRole}
          onSwitchRole={handleSwitchRole}
          medications={medications}
          pharmacyInfo={pharmacyInfo}
          sales={sales}
          notificationSettings={notificationSettings}
          onUpdateNotificationSettings={updateNotificationSettings}
          onTriggerTestAlert={triggerTestAlert}
          permissionStatus={permissionStatus}
          onRequestPermission={requestPermission}
          isCloudConnected={isCloudConnected}
          cloudLastSync={cloudLastSync}
          isSyncingWithCloud={isSyncingWithCloud}
        />

        <div className={`flex-1 min-h-0 ${activeTab === 'POS' ? 'overflow-hidden flex flex-col' : 'overflow-y-auto'}`}>
          <Routes>
            <Route path="/" element={<Navigate to={defaultPath} replace />} />

            <Route path="/dashboard" element={
              canUserAccessSection(currentUser, 'DASHBOARD') ? (
                <Dashboard medications={medications} sales={sales} currencySymbol={currency.symbol} />
              ) : <Navigate to={defaultPath} replace />
            } />

            <Route path="/pos" element={
              canUserAccessSection(currentUser, 'POS') ? (
                <PosSystem 
                  medications={medications} 
                  customers={customers} 
                  onCompleteSale={handleCompleteSale} 
                  onVoidSale={handleVoidSale}
                  onAddPatient={handleAddPatient} 
                  currencySymbol={currency.symbol}
                  businessQR={businessQR}
                  pharmacyInfo={pharmacyInfo}
                  currentUser={currentUser}
                  activeCashRegister={activeCashRegister}
                  onChangeCashRegister={setActiveCashRegister}
                  activeBranch={activeBranch}
                  onChangeBranch={setActiveBranch}
                  discountPlans={discountPlans}
                  onAddDiscountPlan={handleAddDiscountPlan}
                />
              ) : <Navigate to={defaultPath} replace />
            } />

            <Route path="/inventory" element={
              canUserAccessSection(currentUser, 'INVENTORY') ? (
                <InventoryManager 
                  medications={medications} 
                  onAdd={handleAddMedication} 
                  onBatchAdd={handleBatchAddMeds}
                  onReplaceAll={handleReplaceMeds}
                  onClearInventory={handleClearAllInventory}
                  onUpdate={handleUpdateMedication} 
                  onDelete={handleDeleteMedication}
                  currencySymbol={currency.symbol}
                  currentUser={currentUser}
                  currentUserRole={currentUser.role}
                  pharmacyInfo={pharmacyInfo}
                  onOpenTransferModal={(id) => {
                    setTransferMedId(id);
                    setIsTransferModalOpen(true);
                  }}
                />
              ) : <Navigate to={defaultPath} replace />
            } />

            <Route path="/reports" element={
              canUserAccessSection(currentUser, 'REPORTS') ? (
                <Reports 
                  sales={sales} 
                  currencySymbol={currency.symbol} 
                  currentUserRole={currentUser.role}
                  pharmacyInfo={pharmacyInfo}
                  staff={staff}
                  onVoidSale={handleVoidSale}
                />
              ) : <Navigate to={defaultPath} replace />
            } />

            <Route path="/suppliers" element={
              canUserAccessSection(currentUser, 'SUPPLIERS') ? (
                <SuppliersManager 
                  suppliers={suppliers}
                  onAdd={(s) => setSuppliers(prev => [...prev, s])}
                  onUpdate={(s) => setSuppliers(prev => prev.map(x => x.id === s.id ? s : x))}
                  onDelete={(id) => setSuppliers(prev => prev.filter(x => x.id !== id))}
                />
              ) : <Navigate to={defaultPath} replace />
            } />

            <Route path="/purchases" element={
              canUserAccessSection(currentUser, 'PURCHASES') ? (
                <PurchasesManager 
                  purchases={purchases}
                  suppliers={suppliers}
                  medications={medications}
                  onRegister={handleRegisterPurchase}
                  onUpdateStatus={handleUpdatePurchaseStatus}
                  onUpdatePurchase={handleUpdatePurchase}
                  onDeletePurchase={handleDeletePurchase}
                  currencySymbol={currency.symbol}
                />
              ) : <Navigate to={defaultPath} replace />
            } />

            <Route path="/customers" element={
              canUserAccessSection(currentUser, 'CUSTOMERS') ? (
                <CustomersManager 
                  customers={customers}
                  sales={sales}
                  currency={currency}
                  onOpenAddModal={() => setIsNewPatientModalOpen(true)}
                />
              ) : <Navigate to={defaultPath} replace />
            } />

            <Route path="/staff" element={
              canUserAccessSection(currentUser, 'STAFF') ? (
                <StaffManager 
                  staff={staff} 
                  onAdd={handleAddStaff} 
                  onUpdate={handleUpdateStaff} 
                  onDelete={handleDeleteStaff}
                  sales={sales}
                  currentUserRole={currentUser.role}
                />
              ) : <Navigate to={defaultPath} replace />
            } />

            <Route path="/backup" element={
              canUserAccessSection(currentUser, 'BACKUP') ? (
                <BackupManager
                  medications={medications}
                  customers={customers}
                  staff={staff}
                  sales={sales}
                  suppliers={suppliers}
                  purchases={purchases}
                  stockTransfers={stockTransfers}
                  pharmacyInfo={pharmacyInfo}
                  discountPlans={discountPlans}
                  currency={currency}
                  businessQR={businessQR}
                  isCloudConnected={isCloudConnected}
                  cloudLastSync={cloudLastSync}
                  isSyncingWithCloud={isSyncingWithCloud}
                  onExportBackup={handleExportFullBackup}
                  onImportBackup={handleImportFullBackup}
                  onManualCloudSync={handleManualCloudSync}
                  currentUserRole={currentUser.role}
                />
              ) : <Navigate to={defaultPath} replace />
            } />

            <Route path="*" element={<Navigate to={defaultPath} replace />} />
          </Routes>
        </div>
      </main>

      <MobileNav 
        activeTab={activeTab} 
        currentUser={currentUser} 
      />

      <StockTransferModal
        isOpen={isTransferModalOpen}
        onClose={() => {
          setIsTransferModalOpen(false);
          setTransferMedId(undefined);
        }}
        medications={medications}
        transfers={stockTransfers}
        onTransfer={handleTransferStock}
        currencySymbol={currency.symbol}
        currentUserRole={currentUser.role}
        initialMedicationId={transferMedId}
      />

      <SettingsModal 
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        currency={currency}
        setCurrency={setCurrency}
        businessQR={businessQR}
        setBusinessQR={setBusinessQR}
        pharmacyInfo={pharmacyInfo}
        setPharmacyInfo={setPharmacyInfo}
        discountPlans={discountPlans}
        onAddDiscountPlan={handleAddDiscountPlan}
        onDeleteDiscountPlan={handleDeleteDiscountPlan}
        onClearDemoData={handleClearDemoData}
        onGenerateDemoData={handleGenerateFullDemoData}
        onExportBackup={handleExportFullBackup}
        onImportBackup={handleImportFullBackup}
        currentUserRole={currentUser.role}
        notificationSettings={notificationSettings}
        onUpdateNotificationSettings={updateNotificationSettings}
        onTriggerTestAlert={triggerTestAlert}
        permissionStatus={permissionStatus}
        onRequestPermission={requestPermission}
        isCloudConnected={isCloudConnected}
        cloudLastSync={cloudLastSync}
        isSyncingWithCloud={isSyncingWithCloud}
        onConnectCloud={handleConnectCloud}
        onDisconnectCloud={handleDisconnectCloud}
        onManualCloudSync={handleManualCloudSync}
        onTestCloudConnection={handleTestCloudConnection}
      />

      <NewPatientModal 
        isOpen={isNewPatientModalOpen}
        onClose={() => setIsNewPatientModalOpen(false)}
        onAdd={handleAddPatient}
      />

      <SupabaseSetupModal 
        isOpen={isSupabaseSetupOpen}
        onClose={() => setIsSupabaseSetupOpen(false)}
        onVerify={async () => {
          const res = await checkSupabaseTableReady();
          return res.ready;
        }}
        supabaseUrl={getStoredSupabaseConfig().url}
      />
    </div>
  );
};

const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  );
};

export default App;
