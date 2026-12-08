import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { LogOut } from 'lucide-react';
import { ZenBoard } from '@/components/board/ZenBoard';
import { Avatar } from '@/components/ui/Avatar';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CopyButton } from '@/components/ui/CopyButton';
import { Segmented } from '@/components/ui/Segmented';
import { Switch } from '@/components/ui/Switch';
import { useToast } from '@/components/ui/toast-context';
import { useAuth } from '@/features/auth/auth-context';
import { BOARD_THEME_IDS, PIECE_SET_IDS } from '@/features/settings/preferences';
import { usePreferences } from '@/features/settings/preferences-context';
import { BOARD_THEMES } from '@/lib/chess/board-themes';
import { PIECE_SETS } from '@/lib/chess/pieces';
import { useT } from '@/i18n';
import { isValidUsername, USERNAME_MAX } from '@/services/profile';
import { cn } from '@/utils/cn';

const PREVIEW_FEN = 'r1bqkbnr/pppp1ppp/2n5/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq - 0 3';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="text-xl text-ink">{title}</h2>
      <div className="mt-4">{children}</div>
    </Card>
  );
}

function ProfileSection() {
  const t = useT();
  const toast = useToast();
  const { profile, updateUsername, signOut } = useAuth();
  const inputId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  if (!profile) return null;

  const value = draft ?? profile.username;
  const valid = isValidUsername(value);
  const dirty = value.trim() !== profile.username;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid || !dirty) return;
    setSaving(true);
    try {
      await updateUsername(value);
      setDraft(null);
      toast.success(t.common.saved);
    } catch (error) {
      console.error(error);
      toast.error(t.common.somethingWrong, t.common.networkError);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Section title={t.settings.profile}>
        <div className="flex items-center gap-4">
          <Avatar src={profile.avatarUrl} name={profile.username} size="lg" />
          <div className="min-w-0">
            <p className="text-sm text-muted">{t.dashboard.yourId}</p>
            <p className="flex items-center gap-2 font-display text-xl text-ink tabular">
              {profile.chessId}
              <CopyButton text={profile.chessId} iconOnly variant="ghost" />
            </p>
          </div>
        </div>
        <form onSubmit={save} className="mt-5" noValidate>
          <label htmlFor={inputId} className="text-sm font-medium text-ink">
            {t.settings.displayName}
          </label>
          <div className="mt-2 flex flex-col gap-2.5 sm:flex-row">
            <input
              id={inputId}
              value={value}
              maxLength={USERNAME_MAX}
              onChange={(event) => setDraft(event.target.value)}
              aria-invalid={!valid || undefined}
              aria-describedby={`${inputId}-hint`}
              autoComplete="nickname"
              className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3.5 text-ink focus:border-accent focus:outline-none"
            />
            <Button type="submit" loading={saving} disabled={!valid || !dirty}>
              {t.common.save}
            </Button>
          </div>
          <p id={`${inputId}-hint`} className={cn('mt-2 text-sm', valid ? 'text-faint' : 'text-danger')}>
            {valid ? t.settings.displayNameHint : t.settings.nameInvalid}
          </p>
        </form>
      </Section>

      <Section title={t.settings.account}>
        <Button variant="danger" icon={<LogOut className="size-4" aria-hidden="true" />} onClick={() => setConfirmSignOut(true)}>
          {t.settings.signOut}
        </Button>
      </Section>

      <ConfirmDialog
        open={confirmSignOut}
        title={t.settings.signOut}
        confirmLabel={t.nav.signOut}
        tone="danger"
        busy={signingOut}
        onCancel={() => setConfirmSignOut(false)}
        onConfirm={async () => {
          setSigningOut(true);
          try {
            await signOut();
            setConfirmSignOut(false);
          } catch {
            toast.error(t.common.somethingWrong);
          } finally {
            setSigningOut(false);
          }
        }}
      />
    </>
  );
}

export function SettingsPage() {
  const t = useT();
  const { prefs, setPref } = usePreferences();
  const { status } = useAuth();

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 md:py-14">
      <h1 className="text-4xl text-ink sm:text-5xl">{t.settings.title}</h1>
      <p className="mt-3 max-w-xl text-lg text-muted">{t.settings.subtitle}</p>

      <div className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-6">
          <Section title={t.settings.appearance}>
            <div className="flex flex-col gap-6">
              <Segmented
                label={t.settings.theme}
                value={prefs.theme}
                onChange={(theme) => setPref('theme', theme)}
                options={[
                  { value: 'light', label: t.settings.themeLight },
                  { value: 'dark', label: t.settings.themeDark },
                  { value: 'system', label: t.settings.themeSystem },
                ]}
              />

              <fieldset>
                <legend className="mb-2 text-sm font-medium text-ink">{t.settings.boardTheme}</legend>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {BOARD_THEME_IDS.map((id) => {
                    const theme = BOARD_THEMES[id];
                    const checked = prefs.boardTheme === id;
                    return (
                      <label
                        key={id}
                        className={cn(
                          'flex cursor-pointer flex-col items-center gap-2 rounded-2xl border p-3 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent',
                          checked ? 'border-accent bg-accent-soft/50' : 'border-line hover:border-faint/60',
                        )}
                      >
                        <input type="radio" name="board-theme" className="sr-only" checked={checked} onChange={() => setPref('boardTheme', id)} />
                        <span className="grid size-12 grid-cols-2 overflow-hidden rounded-lg ring-1 ring-black/5" aria-hidden="true">
                          <span style={{ background: theme.light }} />
                          <span style={{ background: theme.dark }} />
                          <span style={{ background: theme.dark }} />
                          <span style={{ background: theme.light }} />
                        </span>
                        <span className="text-sm font-medium text-ink">{t.boardThemes[id]}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <fieldset>
                <legend className="mb-2 text-sm font-medium text-ink">{t.settings.pieceSet}</legend>
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
                  {PIECE_SET_IDS.map((id) => {
                    const set = PIECE_SETS[id];
                    const board = BOARD_THEMES[prefs.boardTheme];
                    const checked = prefs.pieceSet === id;
                    return (
                      <label
                        key={id}
                        className={cn(
                          'flex cursor-pointer flex-col items-center gap-2 rounded-2xl border px-1.5 py-3 text-center transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent',
                          checked ? 'border-accent bg-accent-soft/50' : 'border-line hover:border-faint/60',
                        )}
                      >
                        <input type="radio" name="piece-set" className="sr-only" checked={checked} onChange={() => setPref('pieceSet', id)} />
                        <span className="grid h-9 w-[4.5rem] grid-cols-2 overflow-hidden rounded-lg ring-1 ring-black/5" aria-hidden="true">
                          <span className="p-0.5" style={{ background: board.light }}>
                            {set.wN?.()}
                          </span>
                          <span className="p-0.5" style={{ background: board.dark }}>
                            {set.bN?.()}
                          </span>
                        </span>
                        <span className="text-sm leading-tight font-medium text-ink">{t.pieceSets[id]}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <Segmented
                label={t.settings.orientation}
                value={prefs.orientation}
                onChange={(orientation) => setPref('orientation', orientation)}
                options={[
                  { value: 'player', label: t.settings.orientationPlayer },
                  { value: 'white', label: t.settings.orientationWhite },
                ]}
              />
            </div>
          </Section>

          <Section title={t.settings.gameplay}>
            <div className="divide-y divide-line">
              <Switch label={t.settings.sound} checked={prefs.sound} onChange={(v) => setPref('sound', v)} />
              <Switch label={t.settings.showLegalMoves} checked={prefs.showLegalMoves} onChange={(v) => setPref('showLegalMoves', v)} />
              <Switch label={t.settings.showCoordinates} checked={prefs.showCoordinates} onChange={(v) => setPref('showCoordinates', v)} />
              <Switch label={t.settings.autoQueen} checked={prefs.autoQueen} onChange={(v) => setPref('autoQueen', v)} />
              <Switch label={t.settings.animations} checked={prefs.animations} onChange={(v) => setPref('animations', v)} />
            </div>
          </Section>

          {status === 'signed-in' && <ProfileSection />}
          {status === 'signed-out' && (
            <Section title={t.settings.account}>
              <ButtonLink to="/auth?next=%2Fsettings" variant="secondary">
                {t.nav.signIn}
              </ButtonLink>
            </Section>
          )}
        </div>

        <div className="lg:sticky lg:top-24 lg:self-start">
          <Card className="p-4">
            <p className="mb-3 text-sm font-medium text-muted">{t.settings.preview}</p>
            <ZenBoard
              fen={PREVIEW_FEN}
              orientation="w"
              movableColor={null}
              interactive={false}
              lastMove={{ from: 'd2', to: 'd4' }}
            />
          </Card>
          <ButtonLink to="/licenses" variant="ghost" className="mt-3 w-full">
            {t.nav.licenses}
          </ButtonLink>
        </div>
      </div>
    </div>
  );
}
