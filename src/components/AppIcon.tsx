import React from 'react';
import {
  Bell,
  Calendar,
  Cpu,
  GitBranch,
  Globe,
  Hash,
  Layers,
  Mail,
  MessageSquare,
  Send,
  Table2,
  Webhook,
  Zap,
} from 'lucide-react';
import { AppId, ConnectionProvider } from '../types/workflow';

const APP_STYLES: Record<AppId, { bg: string; fg: string; border: string; Icon: React.FC<{ className?: string }> }> = {
  trigger: { bg: 'bg-[#EFF6FF]', fg: 'text-[#1D4ED8]', border: 'border-[#BFDBFE]', Icon: Zap },
  ai: { bg: 'bg-[#F1F5F9]', fg: 'text-[#0F172A]', border: 'border-[#CBD5E1]', Icon: Cpu },
  http: { bg: 'bg-[#F8FAFC]', fg: 'text-[#334155]', border: 'border-[#CBD5E1]', Icon: Globe },
  logic: { bg: 'bg-[#FFFBEB]', fg: 'text-[#B45309]', border: 'border-[#FDE68A]', Icon: GitBranch },
  gmail: { bg: 'bg-[#FEF2F2]', fg: 'text-[#B91C1C]', border: 'border-[#FECACA]', Icon: Mail },
  sheets: { bg: 'bg-[#F0FDF4]', fg: 'text-[#15803D]', border: 'border-[#BBF7D0]', Icon: Table2 },
  calendar: { bg: 'bg-[#EFF6FF]', fg: 'text-[#2563EB]', border: 'border-[#BFDBFE]', Icon: Calendar },
  github: { bg: 'bg-[#F1F5F9]', fg: 'text-[#0F172A]', border: 'border-[#CBD5E1]', Icon: Webhook },
  notion: { bg: 'bg-[#F8FAFC]', fg: 'text-[#1E293B]', border: 'border-[#CBD5E1]', Icon: Layers },
  linear: { bg: 'bg-[#EEF2FF]', fg: 'text-[#4338CA]', border: 'border-[#C7D2FE]', Icon: Bell },
  slack: { bg: 'bg-[#F0FDF4]', fg: 'text-[#166534]', border: 'border-[#BBF7D0]', Icon: Hash },
  discord: { bg: 'bg-[#EEF2FF]', fg: 'text-[#3730A3]', border: 'border-[#C7D2FE]', Icon: MessageSquare },
  email: { bg: 'bg-[#FFF7ED]', fg: 'text-[#C2410C]', border: 'border-[#FED7AA]', Icon: Send },
};

export function AppIcon({ app, size = 'md' }: { app: AppId | ConnectionProvider; size?: 'sm' | 'md' | 'lg' }) {
  const style = APP_STYLES[app as AppId] || APP_STYLES.http;
  const { Icon } = style;
  const boxClass = size === 'sm' ? 'h-7 w-7 rounded-md' : size === 'lg' ? 'h-10 w-10 rounded-lg' : 'h-8 w-8 rounded-md';
  const iconClass = size === 'sm' ? 'h-3.5 w-3.5' : size === 'lg' ? 'h-5 w-5' : 'h-4 w-4';
  return (
    <span className={`inline-flex items-center justify-center shrink-0 border ${style.bg} ${style.fg} ${style.border} ${boxClass}`}>
      <Icon className={iconClass} />
    </span>
  );
}

export function GoogleLogoSvg({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}
