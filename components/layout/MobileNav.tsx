import React, { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { LayoutDashboard, ShoppingCart, Pill, BarChart3, Users, Truck, UserCog, ShoppingBag, Database } from 'lucide-react';
import { User, canUserAccessSection } from '@/types';

interface MobileNavProps {
  activeTab: string;
  currentUser: User;
}

const MobileNav: React.FC<MobileNavProps> = ({ activeTab, currentUser }) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const location = useLocation();

  // Automatically scroll the active item into view on route change
  useEffect(() => {
    if (!scrollContainerRef.current) return;
    
    setTimeout(() => {
      const activeElement = scrollContainerRef.current?.querySelector('.active-mobile-tab');
      if (activeElement) {
        activeElement.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
          inline: 'center'
        });
      }
    }, 100);
  }, [location.pathname]);

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 min-h-[60px] pb-[env(safe-area-inset-bottom,0px)] bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-t border-slate-200/80 dark:border-white/5 shadow-[0_-8px_30px_rgb(0,0,0,0.06)] dark:shadow-[0_-8px_30px_rgb(0,0,0,0.4)] z-[90] flex items-center">
      <div 
        ref={scrollContainerRef}
        className="flex items-center gap-1 w-full py-1.5 px-2.5 overflow-x-auto no-scrollbar select-none scroll-smooth"
      >
        {canUserAccessSection(currentUser, 'DASHBOARD') && (
          <MobileTabButton to="/dashboard" icon={<LayoutDashboard />} label="Dashboard" />
        )}
        {canUserAccessSection(currentUser, 'POS') && (
          <MobileTabButton to="/pos" icon={<ShoppingCart />} label="POS" />
        )}
        {canUserAccessSection(currentUser, 'INVENTORY') && (
          <MobileTabButton to="/inventory" icon={<Pill />} label="Inventario" />
        )}
        {canUserAccessSection(currentUser, 'REPORTS') && (
          <MobileTabButton to="/reports" icon={<BarChart3 />} label="Reportes" />
        )}
        {canUserAccessSection(currentUser, 'CUSTOMERS') && (
          <MobileTabButton to="/customers" icon={<Users />} label="Pacientes" />
        )}
        {canUserAccessSection(currentUser, 'SUPPLIERS') && (
          <MobileTabButton to="/suppliers" icon={<Truck />} label="Provs" />
        )}
        {canUserAccessSection(currentUser, 'PURCHASES') && (
          <MobileTabButton to="/purchases" icon={<ShoppingBag />} label="Compras" />
        )}
        {canUserAccessSection(currentUser, 'STAFF') && (
          <MobileTabButton to="/staff" icon={<UserCog />} label="Personal" />
        )}
        {canUserAccessSection(currentUser, 'BACKUP') && (
          <MobileTabButton to="/backup" icon={<Database />} label="Respaldo" />
        )}
      </div>
    </nav>
  );
};

const MobileTabButton = ({ to, icon, label }: { to: string, icon: any, label: string }) => (
  <NavLink 
    to={to}
    className={({ isActive }) => 
      `flex flex-col items-center justify-center min-h-[44px] py-1.5 px-2.5 rounded-xl transition-all duration-200 min-w-[66px] shrink-0 gap-0.5 select-none ${
        isActive 
          ? 'active-mobile-tab text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 font-bold border border-emerald-100/50 dark:border-emerald-500/15' 
          : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-amber-500 border border-transparent'
      }`
    }
  >
    {React.cloneElement(icon, { className: 'w-[18px] h-[18px]' })}
    <span className="text-[10px] leading-none tracking-tight">{label}</span>
  </NavLink>
);

export default MobileNav;
