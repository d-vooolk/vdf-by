import { plural } from "@/lib/format";
import {
  YANDEX_WIDGET_URL,
  type GoogleReviews,
  type RatingSummary,
} from "@/lib/reviews";

export const REVIEWS_ANCHOR = "otzyvy";

const STAR = "#f4b400";
const EMPTY_STAR = "color-mix(in srgb, currentColor 25%, transparent)";

const LINK =
  "font-medium text-brand-900 underline decoration-accent-400 decoration-2 underline-offset-4 hover:decoration-accent-600";

function formatRating(rating: number): string {
  return rating.toLocaleString("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function reviewsCount(count: number): string {
  return `${count} ${plural(count, "отзыв", "отзыва", "отзывов")}`;
}

function Stars({ rating, className = "" }: { rating: number; className?: string }) {
  const percent = Math.max(0, Math.min(100, (rating / 5) * 100));
  return (
    <span
      className={`relative inline-block leading-none tracking-[0.08em] ${className}`}
      style={{ color: EMPTY_STAR }}
      aria-label={`Оценка ${formatRating(rating)} из 5`}
      role="img"
    >
      ★★★★★
      <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${percent}%`, color: STAR }}>
        ★★★★★
      </span>
    </span>
  );
}

interface RatingsProps {
  yandex: RatingSummary | null;
  google: GoogleReviews | null;
}

export function ReviewRatings({ yandex, google }: RatingsProps) {
  const sources = [
    yandex && { name: "Яндекс Карты", summary: yandex },
    google && { name: "Google", summary: google },
  ].filter((source): source is { name: string; summary: RatingSummary } => Boolean(source));
  if (!sources.length) return null;
  return (
    <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
      {sources.map(({ name, summary }) => (
        <li key={name}>
          <a href={`#${REVIEWS_ANCHOR}`} className="group inline-flex items-center gap-2 text-brand-600 hover:text-brand-900">
            <span className="text-[15px] font-semibold text-brand-900 tnum">{formatRating(summary.rating)}</span>
            <Stars rating={summary.rating} className="text-[13px]" />
            <span>
              {name} · <span className="underline decoration-brand-200 underline-offset-2 group-hover:decoration-brand-500">{reviewsCount(summary.count)}</span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function SourceHeading({ name, summary }: { name: string; summary: RatingSummary }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 className="text-lg font-semibold text-brand-900">{name}</h3>
      <a href={summary.url} target="_blank" rel="noopener" className="inline-flex items-center gap-2 text-sm text-brand-600 hover:text-brand-900">
        <span className="font-semibold text-brand-900 tnum">{formatRating(summary.rating)}</span>
        <Stars rating={summary.rating} className="text-[13px]" />
        <span className="underline decoration-brand-200 underline-offset-2">{reviewsCount(summary.count)}</span>
      </a>
    </div>
  );
}

function GoogleColumn({ google, placeId }: { google: GoogleReviews; placeId: string | null }) {
  return (
    <div>
      <SourceHeading name="Google" summary={google} />
      <ul className="space-y-3">
        {google.reviews.map((review) => (
          <li key={`${review.author}-${review.when}`} className="card p-4">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              {review.authorUrl ? (
                <a href={review.authorUrl} target="_blank" rel="noopener nofollow" className="text-sm font-semibold text-brand-900 hover:underline">
                  {review.author}
                </a>
              ) : (
                <span className="text-sm font-semibold text-brand-900">{review.author}</span>
              )}
              <span className="flex items-center gap-2 text-xs text-brand-400">
                <Stars rating={review.rating} className="text-[12px]" />
                {review.when}
              </span>
            </div>
            <p className="mt-2 line-clamp-6 text-sm leading-relaxed whitespace-pre-line text-brand-600">{review.text}</p>
          </li>
        ))}
      </ul>
      <p className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <a href={google.url} target="_blank" rel="noopener" className={LINK}>
          Все отзывы в Google
        </a>
        {placeId && (
          <a href={`https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}`} target="_blank" rel="noopener" className={LINK}>
            Оставить отзыв
          </a>
        )}
      </p>
      <p className="mt-2 text-xs text-brand-400">Отзывы и оценка — из Google Карт.</p>
    </div>
  );
}

interface SectionProps {
  google: GoogleReviews | null;
  googlePlaceId: string | null;
}

export function ReviewsSection({ google, googlePlaceId }: SectionProps) {
  const showGoogle = Boolean(google?.reviews.length);
  return (
    <section id={REVIEWS_ANCHOR} className="scroll-mt-20 border-t border-brand-100 py-20">
      <div className="container-page">
        <div className="reveal mb-10">
          <p className="eyebrow">Отзывы</p>
          <h2 className="mt-3 text-3xl font-semibold text-brand-900 sm:text-4xl">Что говорят покупатели</h2>
        </div>
        <div className={`grid gap-10 ${showGoogle ? "lg:grid-cols-2" : "max-w-2xl"}`}>
          <div>
            <iframe
              src={YANDEX_WIDGET_URL}
              title="Отзывы о VDF.BY на Яндекс Картах"
              loading="lazy"
              className="h-[640px] w-full rounded-card border border-brand-100"
            />
          </div>
          {showGoogle && google && <GoogleColumn google={google} placeId={googlePlaceId} />}
        </div>
      </div>
    </section>
  );
}
