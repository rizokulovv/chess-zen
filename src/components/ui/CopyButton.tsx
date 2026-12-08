import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useT } from '@/i18n';
import { Button } from './Button';
import type { ButtonSize, ButtonVariant } from './button-styles';
import { copyText } from '@/utils/clipboard';

export function CopyButton({
  text,
  label,
  copiedLabel,
  variant = 'secondary',
  size = 'sm',
  iconOnly = false,
  className,
  onCopied,
}: {
  text: string;
  label?: string;
  copiedLabel?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconOnly?: boolean;
  className?: string;
  onCopied?: () => void;
}) {
  const t = useT();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);

  const visibleLabel = copied ? (copiedLabel ?? t.common.copied) : (label ?? t.common.copy);
  const icon = copied ? <Check className="size-4 text-accent" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />;

  return (
    <Button
      variant={variant}
      size={iconOnly ? 'icon-sm' : size}
      className={className}
      icon={icon}
      aria-label={iconOnly ? visibleLabel : undefined}
      onClick={async () => {
        if (await copyText(text)) {
          setCopied(true);
          onCopied?.();
        }
      }}
    >
      {iconOnly ? null : visibleLabel}
      <span className="sr-only" aria-live="polite">
        {copied ? (copiedLabel ?? t.common.copied) : ''}
      </span>
    </Button>
  );
}
