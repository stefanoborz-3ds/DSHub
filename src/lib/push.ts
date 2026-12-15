import { config } from '@/config';
import { supabase } from '@/lib/supabase';

/**
 * Gestione delle notifiche push (Web Push API + Service Worker).
 * La sottoscrizione è salvata nel database e usata dalla Edge Function
 * dispatch-notifications per inviare le notifiche.
 */
export function pushSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export function pushConfigured(): boolean {
  return Boolean(config.vapidPublicKey);
}

export function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function permissionState(): NotificationPermission | 'unsupported' {
  return pushSupported() ? Notification.permission : 'unsupported';
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration(config.basePath);
  if (existing) return existing;
  return navigator.serviceWorker.register(`${config.basePath}sw.js`, { scope: config.basePath });
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration(config.basePath);
  return (await reg?.pushManager.getSubscription()) ?? null;
}

/** Chiede il permesso, crea la sottoscrizione e la registra nel database. */
export async function enablePush(): Promise<void> {
  if (!pushSupported()) throw new Error('Questo browser non supporta le notifiche push.');
  if (!pushConfigured()) throw new Error('Le notifiche push non sono state configurate dall\'amministratore.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Hai bloccato le notifiche per questo sito. Riattivale dalle impostazioni del browser.'
        : 'Permesso per le notifiche non concesso.',
    );
  }
  const reg = await registration();
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(config.vapidPublicKey),
    });
  }
  const json = sub.toJSON();
  const { error } = await supabase.rpc('register_push_subscription', {
    p_endpoint: sub.endpoint,
    p_p256dh: json.keys?.p256dh ?? '',
    p_auth: json.keys?.auth ?? '',
    p_user_agent: navigator.userAgent.slice(0, 300),
  });
  if (error) throw error;
}

/** Rimuove la sottoscrizione di QUESTO dispositivo. */
export async function disablePush(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
}
