import { env } from "./env.mjs";

const DAY_SECONDS = 86400;
const REQUEST_TIMEOUT_MS = 8000;

export const YANDEX_ORG_ID = env("YANDEX_ORG_ID", "119213912740");
export const YANDEX_REVIEWS_URL = `https://yandex.ru/maps/org/${YANDEX_ORG_ID}/reviews/`;
export const YANDEX_WIDGET_URL = `https://yandex.ru/maps-reviews-widget/${YANDEX_ORG_ID}?comments`;
export const GOOGLE_PLACE_ID = env("GOOGLE_PLACE_ID", undefined) ?? null;

export interface RatingSummary {
  rating: number;
  count: number;
  url: string;
}

export interface GoogleReview {
  author: string;
  authorUrl: string | null;
  rating: number;
  text: string;
  when: string;
}

export interface GoogleReviews extends RatingSummary {
  reviews: GoogleReview[];
}

interface PlaceDetails {
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  reviews?: Array<{
    rating?: number;
    relativePublishTimeDescription?: string;
    text?: { text?: string };
    originalText?: { text?: string };
    authorAttribution?: { displayName?: string; uri?: string };
  }>;
}

function parseDecimal(value: string | undefined): number {
  return Number((value ?? "").replace(",", "."));
}

export async function yandexRating(): Promise<RatingSummary | null> {
  try {
    const response = await fetch(YANDEX_WIDGET_URL, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; vdf.by reviews)" },
      next: { revalidate: DAY_SECONDS },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const html = await response.text();
    const rating = parseDecimal(html.match(/mini-badge__stars-count[^>]*>\s*([\d,.]+)/)?.[1]);
    const count = Number(html.match(/mini-badge__rating[^>]*>\s*(\d+)\s*отзыв/)?.[1]);
    if (!(rating > 0) || !(count > 0)) return null;
    return { rating, count, url: YANDEX_REVIEWS_URL };
  } catch {
    return null;
  }
}

export async function googleReviews(): Promise<GoogleReviews | null> {
  const key = env("GOOGLE_PLACES_API_KEY", undefined);
  if (!key || !GOOGLE_PLACE_ID) return null;
  try {
    const response = await fetch(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(GOOGLE_PLACE_ID)}?languageCode=ru`,
      {
        headers: {
          "X-Goog-Api-Key": key,
          "X-Goog-FieldMask": "rating,userRatingCount,googleMapsUri,reviews",
        },
        next: { revalidate: DAY_SECONDS },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (!response.ok) {
      console.warn(`[reviews] Google Places ${response.status} ${response.statusText}`);
      return null;
    }
    const place = (await response.json()) as PlaceDetails;
    if (!place.rating || !place.userRatingCount || !place.googleMapsUri) return null;
    const reviews = (place.reviews ?? [])
      .map((review) => ({
        author: review.authorAttribution?.displayName ?? "",
        authorUrl: review.authorAttribution?.uri ?? null,
        rating: review.rating ?? 0,
        text: (review.originalText?.text ?? review.text?.text ?? "").trim(),
        when: review.relativePublishTimeDescription ?? "",
      }))
      .filter((review) => review.author && review.text);
    return { rating: place.rating, count: place.userRatingCount, url: place.googleMapsUri, reviews };
  } catch (error) {
    console.warn("[reviews] Google Places недоступен:", error);
    return null;
  }
}
