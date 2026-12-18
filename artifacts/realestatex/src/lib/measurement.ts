import { useSyncExternalStore } from 'react';
import { customFetch } from '@workspace/api-client-react';

const CONSENT_KEY = 'realestatex_measurement_consent_v1';
const SESSION_KEY = 'realestatex_visit_session';
const CONSENT_EVENT = 'realestatex-measurement-consent';

export type MeasurementConsent = 'granted' | 'denied' | 'unset';

export function readMeasurementConsent(): MeasurementConsent {
  try {
    const value = window.localStorage.getItem(CONSENT_KEY);
    return value === 'granted' || value === 'denied' ? value : 'unset';
  } catch {
    return 'unset';
  }
}

export function setMeasurementConsent(value: 'granted' | 'denied'): void {
  try {
    window.localStorage.setItem(CONSENT_KEY, value);
    if (value === 'denied') window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Without storage the choice only applies to this page view.
  }
  window.dispatchEvent(new Event(CONSENT_EVENT));
}

function subscribe(callback: () => void): () => void {
  window.addEventListener(CONSENT_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(CONSENT_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}

export function useMeasurementConsent(): MeasurementConsent {
  return useSyncExternalStore(subscribe, readMeasurementConsent, () => 'unset' as const);
}

function visitSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const id = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    window.sessionStorage.setItem(SESSION_KEY, id);
    return id;
  } catch {
    return '';
  }
}

export function trackPageView(path: string): void {
  trackEvent('page_view', undefined, path);
}

export function createPageViewReporter(
  sendPageView: (path: string) => void = trackPageView,
): (path: string, consent: MeasurementConsent) => void {
  let lastReportedPath: string | undefined;
  return (path, consent) => {
    if (consent !== 'granted') {
      lastReportedPath = undefined;
      return;
    }
    if (path === lastReportedPath) return;
    lastReportedPath = path;
    if (path.startsWith('/sign-')) return;
    sendPageView(path);
  };
}

export type MeasuredEvent =
  | 'page_view'
  | 'calculator_completed'
  | 'coach_opened'
  | 'coach_message'
  | 'contribution_click';

export function trackEvent(
  eventType: MeasuredEvent,
  platform?: 'realestatex',
  page = window.location.pathname,
): void {
  if (readMeasurementConsent() !== 'granted') return;
  const sessionId = visitSessionId();
  if (!sessionId) return;
  void customFetch('/api/public/traffic', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      consent: true,
      sessionId,
      eventType,
      pageUrl: page,
      ...(platform ? { platform } : {}),
      ...(eventType === 'page_view' && document.referrer ? { referrer: document.referrer } : {}),
    }),
    responseType: 'text',
  }).catch((error: unknown) => {
    const status =
      error !== null &&
      typeof error === 'object' &&
      'status' in error &&
      typeof error.status === 'number'
        ? error.status
        : undefined;
    console.warn('Consent-based measurement event was not delivered.', {
      eventType,
      ...(status === undefined ? {} : { status }),
    });
  });
}
