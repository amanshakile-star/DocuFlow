import {
  FileText,
  History,
  Home,
  Image,
  Presentation,
  Settings,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  label: string;
  shortLabel: string;
  to: string;
  icon: LucideIcon;
  phaseBadge?: string;
}

export const PRIMARY_NAV_ITEMS: NavItem[] = [
  {
    label: 'Home',
    shortLabel: 'Home',
    to: '/',
    icon: Home,
  },
  {
    label: 'Image to Text',
    shortLabel: 'Image OCR',
    to: '/image-to-text',
    icon: Image,
  },
  {
    label: 'PDF to Text',
    shortLabel: 'PDF Text',
    to: '/pdf-to-text',
    icon: FileText,
  },
  {
    label: 'PowerPoint to PDF',
    shortLabel: 'PPTX',
    to: '/pptx-to-pdf',
    icon: Presentation,
  },
  {
    label: 'PDF Tools',
    shortLabel: 'Tools',
    to: '/pdf-tools',
    icon: Wrench,
  },
  {
    label: 'Recent Activity',
    shortLabel: 'Activity',
    to: '/recent-activity',
    icon: History,
  },
  {
    label: 'Settings',
    shortLabel: 'Settings',
    to: '/settings',
    icon: Settings,
  },
];

