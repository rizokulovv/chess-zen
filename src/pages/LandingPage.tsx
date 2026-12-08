import { Bot, ShieldCheck, Users } from 'lucide-react';
import { ZenBoard } from '@/components/board/ZenBoard';
import { ButtonLink } from '@/components/ui/Button';
import { useAuth } from '@/features/auth/auth-context';
import { useT } from '@/i18n';

const HERO_FEN = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R b KQkq - 0 5';
const HERO_LAST_MOVE = { from: 'd2', to: 'd3' };

export function LandingPage() {
  const t = useT();
  const { status } = useAuth();
  const features = [
    { icon: <Bot className="size-4.5" aria-hidden="true" />, ...t.landing.features.ai },
    { icon: <Users className="size-4.5" aria-hidden="true" />, ...t.landing.features.friends },
    { icon: <ShieldCheck className="size-4.5" aria-hidden="true" />, ...t.landing.features.fair },
  ];

  return (
    <div className="overflow-hidden">
      {/* Hero */}
      <section>
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-12 pb-16 sm:px-6 md:pt-20 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:pb-24">
          <div className="animate-fade-up motion-reduce:animate-none">
            <p className="mb-4 text-sm font-medium text-muted">{t.landing.eyebrow}</p>
            <h1 className="text-balance text-[2.6rem] leading-[1.04] font-normal text-ink sm:text-6xl lg:text-[4.1rem]">
              {t.landing.title}
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">{t.landing.subtitle}</p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <ButtonLink to="/play/ai" size="lg">
                {t.landing.ctaAi}
              </ButtonLink>
              <ButtonLink to={status === 'signed-in' ? '/play/friends' : '/auth?next=%2Fplay%2Ffriends'} variant="secondary" size="lg">
                {t.landing.ctaFriend}
              </ButtonLink>
            </div>
            <p className="mt-4 text-sm text-faint">{t.landing.noSignupNeeded}</p>
          </div>

          <figure className="mx-auto w-full max-w-[30rem] animate-fade-up motion-reduce:animate-none lg:max-w-none">
            {/* Frame radius = board radius (14px) + padding (12px). */}
            <div className="rounded-[26px] bg-surface p-3 shadow-lift ring-1 ring-line">
              <ZenBoard fen={HERO_FEN} orientation="w" movableColor={null} interactive={false} lastMove={HERO_LAST_MOVE} />
            </div>
            <figcaption className="mt-4 flex items-center justify-center gap-2 text-sm text-muted">
              <Bot className="size-4 shrink-0" aria-hidden="true" />
              <span className="font-medium text-ink">Stockfish 19</span>
              <span aria-hidden="true">·</span>
              <span>{t.ai.relaxMode}</span>
            </figcaption>
          </figure>
        </div>
      </section>

      {/* Features */}
      <section className="border-y border-line/70 bg-surface/60">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-20">
          <h2 className="max-w-2xl text-balance text-3xl text-ink sm:text-4xl">{t.landing.featuresTitle}</h2>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {features.map((feature) => (
              <article key={feature.title} className="rounded-2xl border border-line bg-surface p-6 shadow-soft">
                <div className="mb-5 flex size-10 items-center justify-center rounded-xl border border-line text-muted">{feature.icon}</div>
                <h3 className="text-xl text-ink">{feature.title}</h3>
                <p className="mt-2 leading-relaxed text-muted">{feature.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-20">
        <h2 className="text-3xl text-ink sm:text-4xl">{t.landing.howTitle}</h2>
        <ol className="mt-10 grid gap-8 md:grid-cols-3">
          {t.landing.steps.map((step, index) => (
            <li key={step.title} className="relative pl-14">
              <span className="absolute top-0 left-0 flex size-10 items-center justify-center rounded-full border border-line bg-surface font-display text-lg text-muted tabular">
                {index + 1}
              </span>
              <h3 className="text-xl text-ink">{step.title}</h3>
              <p className="mt-1.5 leading-relaxed text-muted">{step.body}</p>
            </li>
          ))}
        </ol>
        {/* Deep cherry band on the light page; a raised surface on the dark one, so it
            never turns into a bright slab that outshines the board. */}
        <div className="mt-14 flex flex-col items-start gap-4 rounded-2xl bg-ink p-8 text-bg sm:flex-row sm:items-center sm:justify-between sm:p-10 dark:bg-surface-2 dark:text-ink dark:ring-1 dark:ring-line">
          <p className="max-w-lg font-display text-2xl leading-snug">{t.landing.title}</p>
          <ButtonLink
            to={status === 'signed-in' ? '/dashboard' : status === 'signed-out' ? '/auth' : '/play/ai'}
            variant="accent"
            size="lg"
          >
            {status === 'signed-in' ? t.landing.ctaDashboard : status === 'signed-out' ? t.landing.ctaGoogle : t.landing.ctaAi}
          </ButtonLink>
        </div>
      </section>
    </div>
  );
}
