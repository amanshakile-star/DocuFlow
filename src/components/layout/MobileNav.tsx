import { NavLink } from 'react-router-dom';
import { FileText, Home, Image, Presentation, Settings } from 'lucide-react';

const MOBILE_ITEMS = [
  { label: 'Home', ariaLabel: 'DocuFlow Home Dashboard', to: '/', icon: Home },
  { label: 'OCR', ariaLabel: 'Image to Text OCR', to: '/image-to-text', icon: Image },
  { label: 'PDF', ariaLabel: 'PDF to Text', to: '/pdf-to-text', icon: FileText },
  { label: 'PPTX', ariaLabel: 'PowerPoint to PDF', to: '/pptx-to-pdf', icon: Presentation },
  { label: 'Settings', ariaLabel: 'Workspace Settings', to: '/settings', icon: Settings },
];

export function MobileNav() {
  return (
    <nav
      aria-label="Mobile quick navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-slate-900/95"
    >
      <div className="grid grid-cols-5">
        {MOBILE_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              aria-label={item.ariaLabel}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium transition-colors ${
                  isActive
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
