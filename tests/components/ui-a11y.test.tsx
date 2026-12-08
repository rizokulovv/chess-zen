// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/i18n/I18nProvider';
import { messages } from '@/i18n';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Segmented } from '@/components/ui/Segmented';
import { Switch } from '@/components/ui/Switch';
import { Button } from '@/components/ui/Button';
import { buttonClasses } from '@/components/ui/button-styles';
import { GameResultDialog } from '@/components/board/GameResultDialog';
import { PIECE_SETS } from '@/lib/chess/pieces';
import { PIECE_SET_IDS } from '@/features/settings/preferences';

function ModalHarness({ dismissible = true }: { dismissible?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <I18nProvider>
      <button type="button" onClick={() => setOpen(true)}>
        open dialog
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Zen dialog" description="Calm" dismissible={dismissible}>
        <button type="button">inside</button>
      </Modal>
    </I18nProvider>
  );
}

describe('Modal', () => {
  it('moves focus inside, closes on Escape and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    render(<ModalHarness />);
    const trigger = screen.getByRole('button', { name: 'open dialog' });
    await user.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'Zen dialog' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleDescription('Calm');
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expect(document.body.style.overflow).toBe('hidden');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(document.body.style.overflow).toBe('');
  });

  it('ignores Escape and hides the close button while not dismissible', async () => {
    const user = userEvent.setup();
    render(<ModalHarness dismissible={false} />);
    await user.click(screen.getByRole('button', { name: 'open dialog' }));
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.close })).not.toBeInTheDocument();
  });
});

describe('ConfirmDialog', () => {
  it('focuses Cancel first so Enter never confirms a destructive action by accident', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <I18nProvider>
        <ConfirmDialog open title="Taslim bo‘lasizmi?" confirmLabel="Taslim" tone="danger" onConfirm={onConfirm} onCancel={onCancel} />
      </I18nProvider>,
    );
    expect(screen.getByRole('button', { name: messages.common.cancel })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onConfirm).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Taslim' }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it('cannot be dismissed while the action is running', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    render(
      <I18nProvider>
        <ConfirmDialog open busy title="Kuting" confirmLabel="OK" onConfirm={vi.fn()} onCancel={onCancel} />
      </I18nProvider>,
    );
    await user.keyboard('{Escape}');
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: messages.common.cancel })).toBeDisabled();
  });
});

function SegmentedHarness({ onChange }: { onChange: (value: string) => void }) {
  const [value, setValue] = useState<'w' | 'r' | 'b'>('w');
  return (
    <Segmented
      label="Rang"
      value={value}
      options={[
        { value: 'w', label: 'Oq' },
        { value: 'r', label: 'Tasodifiy' },
        { value: 'b', label: 'Qora' },
      ]}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

describe('Segmented radio group', () => {
  it('follows the WAI-ARIA radio pattern: roving tabindex and wrapping arrow keys', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<SegmentedHarness onChange={onChange} />);

    const group = screen.getByRole('radiogroup', { name: 'Rang' });
    const [white, random, black] = screen.getAllByRole('radio');
    expect(group).toBeInTheDocument();
    expect(white).toHaveAttribute('aria-checked', 'true');
    expect(white).toHaveAttribute('tabindex', '0');
    expect(random).toHaveAttribute('tabindex', '-1');

    await user.tab();
    expect(white).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(random).toHaveFocus();
    expect(random).toHaveAttribute('aria-checked', 'true');
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(black).toHaveFocus();
    expect(black).toHaveAttribute('aria-checked', 'true');
    expect(onChange.mock.calls.map(([value]) => value)).toEqual(['r', 'w', 'b']);
  });
});

describe('Switch', () => {
  it('exposes its state and toggles from the keyboard', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Switch label="Ovoz" checked={false} onChange={onChange} />);
    const toggle = screen.getByRole('switch', { name: 'Ovoz' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    toggle.focus();
    await user.keyboard(' ');
    expect(onChange).toHaveBeenCalledWith(true);
  });
});

describe('buttonClasses positioning', () => {
  it('is relative by default but lets callers position the button themselves', () => {
    const classes = (extra?: string) => buttonClasses('ghost', 'icon-sm', extra).split(' ');
    expect(classes()).toContain('relative');
    expect(classes('absolute top-3.5 right-3.5')).toContain('absolute');
    expect(classes('absolute top-3.5 right-3.5')).not.toContain('relative');
    expect(classes('sticky top-0')).not.toContain('relative');
  });
});

describe('GameResultDialog', () => {
  function renderResult(primaryDisabled = false) {
    return render(
      <I18nProvider>
        <GameResultDialog
          open
          onClose={vi.fn()}
          result="0-1"
          termination="checkmate"
          perspective="w"
          primaryAction={
            <Button data-autofocus disabled={primaryDisabled}>
              {messages.game.newGame}
            </Button>
          }
          secondaryActions={
            <>
              <Button variant="secondary">{messages.game.review}</Button>
              <Button variant="secondary">{messages.ai.changeSetup}</Button>
            </>
          }
        />
      </I18nProvider>,
    );
  }

  it('summarises a loss and focuses the main action', () => {
    renderResult();
    const dialog = screen.getByRole('dialog', { name: messages.game.resultLoss });
    expect(dialog).toHaveAccessibleDescription(`0-1, ${messages.game.reasons.checkmate}`);
    expect(screen.getByRole('button', { name: messages.game.newGame })).toHaveFocus();
    expect(screen.getByRole('button', { name: messages.game.review })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: messages.ai.changeSetup })).toBeInTheDocument();
  });

  it('keeps the close button out of the layout flow (top-right corner)', () => {
    renderResult();
    const close = screen.getByRole('button', { name: messages.common.close });
    expect(close.className.split(' ')).toContain('absolute');
    expect(close.className.split(' ')).not.toContain('relative');
  });

  it('falls back to the first focusable control when the main action is disabled', () => {
    renderResult(true);
    expect(screen.getByRole('button', { name: messages.common.close })).toHaveFocus();
  });
});

describe('piece sets', () => {
  const keys = ['wP', 'wN', 'wB', 'wR', 'wQ', 'wK', 'bP', 'bN', 'bB', 'bR', 'bQ', 'bK'];

  it('offers every selectable set with all twelve pieces and a Uzbek label', () => {
    for (const id of PIECE_SET_IDS) {
      expect(Object.keys(PIECE_SETS[id]).sort()).toEqual([...keys].sort());
      expect(messages.pieceSets[id]).toBeTruthy();
    }
  });

  it('gives every "Hajmli" piece its own gradient ids when called as a plain function', () => {
    // PlayerStrip and the promotion dialog call renderers directly, so the same piece repeats on one page.
    const set = PIECE_SETS.volume;
    const { container } = render(
      <div>
        {keys.map((key) => (
          <span key={key}>{set[key]?.()}</span>
        ))}
        <span>{set.wK?.()}</span>
      </div>,
    );
    const svgs = [...container.querySelectorAll('svg')];
    expect(svgs).toHaveLength(13);
    const ids = [...container.querySelectorAll('[id]')].map((node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const svg of svgs) {
      const own = new Set([...svg.querySelectorAll('[id]')].map((node) => node.id));
      const refs = [...svg.innerHTML.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]);
      expect(refs.length).toBeGreaterThan(0);
      for (const ref of refs) expect(own.has(ref)).toBe(true);
    }
  });

  it('passes the board\'s svgStyle through to the "Hajmli" pieces', () => {
    const { container } = render(<>{PIECE_SETS.volume.bQ?.({ svgStyle: { opacity: 0.5 } })}</>);
    const svg = container.querySelector('svg');
    expect(svg?.style.opacity).toBe('0.5');
    expect(svg?.style.filter).toContain('drop-shadow');
  });

  it('draws the "Nafis" set as twelve distinct decorative images that leave dragging to the board', () => {
    const set = PIECE_SETS.staunton;
    const { container } = render(
      <div>
        {keys.map((key) => (
          <span key={key}>{set[key]?.({ svgStyle: { opacity: 0.5 } })}</span>
        ))}
      </div>,
    );
    const images = [...container.querySelectorAll('img')];
    expect(images).toHaveLength(12);
    expect(new Set(images.map((img) => img.getAttribute('src'))).size).toBe(12);
    for (const img of images) {
      expect(img.getAttribute('src')).toMatch(/\.webp/);
      expect(img).toHaveAttribute('alt', '');
      expect(img).toHaveAttribute('draggable', 'false');
      expect(img.style.pointerEvents).toBe('none');
      expect(img.style.opacity).toBe('0.5');
    }
  });
});
