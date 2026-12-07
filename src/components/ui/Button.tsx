import React, { type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Check } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'outlined' | 'tertiary' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  success?: boolean;
  loadingLabel?: string;
  successLabel?: string;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#FFC20E] text-[#0A0A0A] hover:bg-[#E8AE00] shadow-[0_2px_10px_rgba(255,194,14,0.28)] hover:shadow-[0_4px_14px_rgba(255,194,14,0.36)] disabled:bg-[#EFEFEA] disabled:text-[#5C5C5C] disabled:shadow-none',
  secondary:
    'bg-[#0A0A0A] text-white hover:bg-[#222222] shadow-[0_2px_10px_rgba(10,10,10,0.16)] disabled:bg-[#D4D4CE] disabled:text-[#5C5C5C] disabled:shadow-none',
  outlined:
    'bg-white text-[#0A0A0A] border border-[#0A0A0A]/15 hover:bg-[#FAFAF7] hover:border-[#0A0A0A]/30 disabled:opacity-50',
  tertiary:
    'bg-transparent text-[#0A0A0A] hover:bg-[#0A0A0A]/5 px-3 disabled:opacity-50',
  danger:
    'bg-white text-[#DC2626] border border-[#DC2626]/25 hover:bg-[#FEF2F2] hover:border-[#DC2626]/45 disabled:opacity-50',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] px-4 py-2 text-xs gap-1.5',
  md: 'min-h-[44px] px-5 py-2.5 text-sm gap-2',
  lg: 'min-h-[48px] px-6 py-3 text-sm gap-2.5',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  success = false,
  loadingLabel,
  successLabel,
  leftIcon,
  rightIcon,
  fullWidth = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  const isDisabled = disabled || loading;

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center rounded-full font-semibold whitespace-nowrap transition-all duration-200 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] ${
        VARIANT_CLASSES[variant]
      } ${SIZE_CLASSES[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...props}
    >
      {loading ? (
        <>
          <span
            aria-hidden="true"
            className="inline-flex items-center gap-1"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-current opacity-80 animate-pulse" />
            <span className="w-1.5 h-1.5 rounded-full bg-current opacity-60 animate-pulse [animation-delay:150ms]" />
            <span className="w-1.5 h-1.5 rounded-full bg-current opacity-40 animate-pulse [animation-delay:300ms]" />
          </span>
          <span>{loadingLabel ?? children}</span>
        </>
      ) : success ? (
        <>
          <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{successLabel ?? children}</span>
        </>
      ) : (
        <>
          {leftIcon && <span className="shrink-0 inline-flex">{leftIcon}</span>}
          <span>{children}</span>
          {rightIcon && <span className="shrink-0 inline-flex">{rightIcon}</span>}
        </>
      )}
    </button>
  );
}
