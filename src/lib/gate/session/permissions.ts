/**
 * Device permissions for the pairing checklist and Settings (spec 27 BR-27-59): camera (asked on first use, offered
 * here as a step), notifications and persistent storage (asked at first pairing). Each reads a state without a
 * prompt and has an `ask` that prompts. Location and NFC are asked on first patrol scan / SOS (not here).
 */
export type PermState = 'granted' | 'denied' | 'prompt' | 'unsupported';

export interface PermEnv {
  permissions?: { query(d: { name: string }): Promise<{ state: string }> };
  mediaDevices?: { getUserMedia?(c: MediaStreamConstraints): Promise<MediaStream> };
  Notification?: { permission: string; requestPermission(): Promise<string> };
  storage?: { persisted?(): Promise<boolean>; persist?(): Promise<boolean> };
}

const env0 = (): PermEnv => {
  if (typeof navigator === 'undefined') return {};
  return {
    permissions: navigator.permissions as PermEnv['permissions'],
    mediaDevices: navigator.mediaDevices,
    Notification:
      typeof window !== 'undefined' && 'Notification' in window
        ? (window.Notification as unknown as PermEnv['Notification'])
        : undefined,
    storage: navigator.storage,
  };
};

const asState = (s: string | undefined): PermState =>
  s === 'granted' || s === 'denied' || s === 'prompt' ? s : s === 'default' ? 'prompt' : 'unsupported';

export async function cameraState(env: PermEnv = env0()): Promise<PermState> {
  if (!env.mediaDevices?.getUserMedia) return 'unsupported';
  try {
    return asState((await env.permissions!.query({ name: 'camera' })).state);
  } catch {
    return 'prompt';
  }
}

/** Opens the camera once and stops it at once (BR-27-59: never kept on). */
export async function askCamera(env: PermEnv = env0()): Promise<PermState> {
  if (!env.mediaDevices?.getUserMedia) return 'unsupported';
  try {
    const stream = await env.mediaDevices.getUserMedia({ video: true });
    stream.getTracks().forEach(t => t.stop());
    return 'granted';
  } catch {
    return 'denied';
  }
}

export async function notificationState(env: PermEnv = env0()): Promise<PermState> {
  return env.Notification ? asState(env.Notification.permission) : 'unsupported';
}
export async function askNotifications(env: PermEnv = env0()): Promise<PermState> {
  if (!env.Notification) return 'unsupported';
  try {
    return asState(await env.Notification.requestPermission());
  } catch {
    return 'denied';
  }
}

export async function storageState(env: PermEnv = env0()): Promise<PermState> {
  if (!env.storage?.persisted) return 'unsupported';
  try {
    return (await env.storage.persisted()) ? 'granted' : 'prompt';
  } catch {
    return 'prompt';
  }
}
export async function askStorage(env: PermEnv = env0()): Promise<PermState> {
  if (!env.storage?.persist) return 'unsupported';
  try {
    return (await env.storage.persist()) ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}
