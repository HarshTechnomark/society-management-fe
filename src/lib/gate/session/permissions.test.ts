import { describe, expect, it, vi } from 'vitest';
import {
  askCamera,
  askNotifications,
  askStorage,
  cameraState,
  notificationState,
  storageState,
} from './permissions';

describe('permission steps (BR-27-59)', () => {
  it('camera: reads the state, asks once and stops the stream at once', async () => {
    const stop = vi.fn();
    const env = {
      permissions: { query: vi.fn().mockResolvedValue({ state: 'prompt' }) },
      mediaDevices: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] }) },
    };
    expect(await cameraState(env)).toBe('prompt');
    expect(await askCamera(env)).toBe('granted');
    expect(stop).toHaveBeenCalled();
    env.mediaDevices.getUserMedia.mockRejectedValueOnce(new Error('NotAllowedError'));
    expect(await askCamera(env)).toBe('denied');
    expect(await cameraState({})).toBe('unsupported');
    expect(await askCamera({})).toBe('unsupported');
    expect(await cameraState({ mediaDevices: env.mediaDevices })).toBe('prompt');
  });

  it('notifications', async () => {
    const N = { permission: 'default', requestPermission: vi.fn().mockResolvedValue('granted') };
    expect(await notificationState({ Notification: N })).toBe('prompt');
    expect(await askNotifications({ Notification: N })).toBe('granted');
    expect(await notificationState({})).toBe('unsupported');
    expect(await askNotifications({})).toBe('unsupported');
  });

  it('persistent storage', async () => {
    const storage = { persisted: vi.fn().mockResolvedValue(false), persist: vi.fn().mockResolvedValue(true) };
    expect(await storageState({ storage })).toBe('prompt');
    expect(await askStorage({ storage })).toBe('granted');
    storage.persist.mockResolvedValueOnce(false);
    expect(await askStorage({ storage })).toBe('denied');
    expect(await storageState({})).toBe('unsupported');
  });
});
