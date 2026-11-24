'use client';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { FormDialog, Section } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { useCountdown } from '@/hooks/useCountdown';
import { useLoad } from '@/hooks/useLoad';
import { ApiError } from '@/lib/apiClient';
import { useEntitlements } from '@/lib/entitlements';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { securityService } from '@/services/security.service';
import type { GuardDevice, PairingCode } from '@/types/security';
import { LoadState, Table, td, tr } from '@/components/visitors/common';
import { age, fieldErrorsOf, gateError } from '@/components/visitors/format';
import { DEVICE_LABEL, DEVICE_TONE, mmss } from './format';
import { GateSelect, useGuards, usePlaces } from './pickers';

/** The pairing code in large letters with the 30-minute countdown (spec 11.3). */
export function PairingCodeModal({
  deviceName,
  code,
  onClose,
}: {
  deviceName: string;
  code: PairingCode;
  onClose: () => void;
}) {
  const left = useCountdown(code.pairingCodeExpiresAt);
  return (
    <Modal
      open
      onClose={onClose}
      title={`Pair ${deviceName}`}
      description="Open the gate console on the tablet and type this code. It works once."
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <p
        data-testid="pairing-code"
        className="my-4 text-center font-mono text-[40px] font-bold tracking-[0.2em] max-[500px]:text-[30px]"
      >
        {code.pairingCode}
      </p>
      <p className="text-center text-[14px] text-muted" aria-live="polite">
        {left > 0 ? `Expires in ${mmss(left)}` : 'This code has expired. Get a new one.'}
      </p>
      {code.pairUrl && (
        <p className="mt-2 text-center text-[13px] text-muted">Pairing page: {code.pairUrl}</p>
      )}
    </Modal>
  );
}

function AddDeviceDialog({
  onClose,
  onCreated,
  onNoDevicesInPlan,
}: {
  onClose: () => void;
  onCreated: (name: string, code: PairingCode) => void;
  onNoDevicesInPlan: () => void;
}) {
  const { gates } = usePlaces();
  const [name, setName] = useState('');
  const [deviceType, setDeviceType] = useState<'TABLET' | 'PHONE'>('TABLET');
  const [gate, setGate] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <FormDialog
      title="Add gate device"
      description="Each paired tablet or phone counts towards the guard devices of your plan."
      submitLabel="Add device"
      onClose={onClose}
      onDone={() => undefined}
      onSubmit={async () => {
        const n = name.trim();
        if (n.length < 2 || n.length > 60) {
          setErrors({ name: 'Name: 2 to 60 characters.' });
          return { error: '' };
        }
        try {
          const d = await securityService.createDevice({
            name: n,
            deviceType,
            ...(gate ? { gateNodeId: Number(gate) } : {}),
          });
          onCreated(d.name || n, d);
          return {};
        } catch (e) {
          if (isZeroDeviceLimit(e)) {
            onNoDevicesInPlan();
            return {};
          }
          setErrors(fieldErrorsOf(e));
          return { error: gateError(e) };
        }
      }}
    >
      <Input
        label="Name"
        placeholder="Main Gate tablet"
        value={name}
        onChange={e => setName(e.target.value)}
        error={errors.name}
        required
      />
      <Select
        label="Device type"
        value={deviceType}
        onChange={e => setDeviceType(e.target.value as 'TABLET' | 'PHONE')}
        options={[
          { value: 'TABLET', label: 'Tablet' },
          { value: 'PHONE', label: 'Phone' },
        ]}
      />
      <GateSelect gates={gates} value={gate} onChange={setGate} error={errors.gateNodeId} />
    </FormDialog>
  );
}

const DEVICE_LIMIT = 'limit.guard_devices';

/** A 402 `USAGE_LIMIT_EXCEEDED` for guard devices on a plan that allows none (BR-17-2: "0 of 0"). */
function isZeroDeviceLimit(e: unknown): boolean {
  if (!(e instanceof ApiError) || e.status !== 402 || e.code !== 'USAGE_LIMIT_EXCEEDED') return false;
  const detail = e.errors?.find(x => x.message === DEVICE_LIMIT) as { limit?: number | null } | undefined;
  return detail?.limit === 0;
}

/** Rename a device or move it to another gate (8.13.2 PATCH; empty gate = roving). */
function EditDeviceDialog({
  device,
  onClose,
  onDone,
}: {
  device: GuardDevice;
  onClose: () => void;
  onDone: () => void;
}) {
  const { gates } = usePlaces();
  const [name, setName] = useState(device.name);
  const [gate, setGate] = useState(device.gate ? String(device.gate.id) : '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <FormDialog
      title={`Edit ${device.name}`}
      submitLabel="Save"
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const n = name.trim();
        if (n.length < 2 || n.length > 60) {
          setErrors({ name: 'Name: 2 to 60 characters.' });
          return { error: '' };
        }
        const gateNodeId = gate ? Number(gate) : null;
        const body: { name?: string; gateNodeId?: number | null; version: number } = {
          version: device.version,
        };
        if (n !== device.name) body.name = n;
        if (gateNodeId !== (device.gate?.id ?? null)) body.gateNodeId = gateNodeId;
        if (Object.keys(body).length === 1) return { error: 'Nothing changed.' };
        try {
          await securityService.updateDevice(device.id, body);
          return { message: 'Device saved' };
        } catch (e) {
          setErrors(fieldErrorsOf(e));
          return { error: gateError(e) };
        }
      }}
    >
      <Input label="Name" value={name} onChange={e => setName(e.target.value)} error={errors.name} required />
      <GateSelect gates={gates} value={gate} onChange={setGate} error={errors.gateNodeId} />
    </FormDialog>
  );
}

/** Guards and devices tab (spec 11.3, 8.13.1, 8.13.2). */
export function DevicesTab({
  canCreate,
  canEdit,
  canDelete,
}: {
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const toast = useToast();
  const load = useLoad(() => securityService.devices(), 'devices');
  const guards = useGuards();
  const [adding, setAdding] = useState(false);
  const [code, setCode] = useState<{ name: string; code: PairingCode } | null>(null);
  const [revoking, setRevoking] = useState<GuardDevice | null>(null);
  const [editing, setEditing] = useState<GuardDevice | null>(null);
  const [resetting, setResetting] = useState<{ device: GuardDevice; userId: number; name: string } | null>(
    null,
  );
  const [busy, setBusy] = useState<number | null>(null);
  // The plan's guard-device limit (module 04 entitlements, for holders of settings.subscription.view), or learnt from
  // the 402 of Add device. 0 means the plan has no gate devices: show the upgrade card, not "Add device".
  const entitlements = useEntitlements();
  const [refusedByPlan, setRefusedByPlan] = useState(false);
  const noDevicesInPlan = refusedByPlan || entitlements?.limits?.[DEVICE_LIMIT]?.limit === 0;
  const canAdd = canCreate && !noDevicesInPlan;

  const newCode = async (d: GuardDevice) => {
    setBusy(d.id);
    try {
      const c = await securityService.pairingCode(d.id, { version: d.version });
      setCode({ name: d.name, code: c });
      load.reload();
    } catch (e) {
      toast.show(gateError(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <Section
        title="Gate devices"
        action={canAdd ? <Button onClick={() => setAdding(true)}>Add device</Button> : undefined}
      >
        {noDevicesInPlan && load.data?.length === 0 ? (
          <PlanLocked title="Guard devices" />
        ) : (
          <LoadState
            load={load}
            feature="Guard devices"
            isEmpty={d => d.length === 0}
            empty={{
              title: 'No gate devices',
              text: 'Add the gate tablet, then pair it with the code shown.',
              action: canAdd ? <Button onClick={() => setAdding(true)}>Add device</Button> : undefined,
            }}
          >
            {devices => (
              <Table
                caption="Gate devices"
                head={['Device', 'Gate', 'Status', 'Last seen', 'Guards with a PIN', '']}
              >
                {devices.map(d => (
                  <tr key={d.id} className={tr}>
                    <td className={td}>
                      <span className="flex items-center gap-2 font-semibold">
                        <span
                          aria-label={d.online ? 'Online' : 'Offline'}
                          role="img"
                          className={`h-2.5 w-2.5 rounded-full ${d.online ? 'bg-[#1f8a5b]' : 'bg-black/25'}`}
                        />
                        {d.name}
                      </span>
                      <span className="block text-[12.5px] text-muted">
                        {[
                          d.deviceType === 'PHONE' ? 'Phone' : 'Tablet',
                          d.appVersion ? `v${d.appVersion}` : null,
                          d.pendingQueueSize > 0 ? `${d.pendingQueueSize} waiting to sync` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </td>
                    <td className={td}>{d.gate?.name ?? 'Roving'}</td>
                    <td className={td}>
                      <Chip tone={DEVICE_TONE[d.status]}>{DEVICE_LABEL[d.status]}</Chip>
                    </td>
                    <td className={td}>{d.lastSeenAt ? `${age(d.lastSeenAt)} ago` : 'Never'}</td>
                    <td className={td}>
                      {d.enrolledGuards.length === 0 ? (
                        '-'
                      ) : (
                        <ul className="flex flex-col gap-1">
                          {d.enrolledGuards.map(g => (
                            <li key={g.userId} className="flex flex-wrap items-center gap-1.5 text-[13px]">
                              {g.name}
                              {g.pinLocked && <Chip tone="bad">Locked</Chip>}
                              {canEdit && d.status !== 'REVOKED' && (
                                <Button
                                  size="xs"
                                  variant="ghost"
                                  onClick={() => setResetting({ device: d, userId: g.userId, name: g.name })}
                                >
                                  Reset PIN
                                </Button>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className={`${td} whitespace-nowrap text-right`}>
                      {d.status !== 'REVOKED' && canEdit && (
                        <>
                          <Button size="xs" variant="ghost" onClick={() => setEditing(d)}>
                            Edit
                          </Button>{' '}
                        </>
                      )}
                      {d.status !== 'REVOKED' && canEdit && (
                        <Button
                          size="xs"
                          variant="glass"
                          loading={busy === d.id}
                          onClick={() => void newCode(d)}
                        >
                          {d.status === 'ACTIVE' ? 'Re-pair' : 'Pairing code'}
                        </Button>
                      )}{' '}
                      {d.status !== 'REVOKED' && canDelete && (
                        <Button size="xs" variant="danger-soft" onClick={() => setRevoking(d)}>
                          Revoke
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </LoadState>
        )}
      </Section>
      <Section title="Guards">
        {guards.loading ? (
          <div className="skeleton h-12 w-full" aria-busy="true" aria-label="Loading" />
        ) : guards.guards.length === 0 ? (
          <p className="text-[14px] text-muted">
            No guard accounts yet. Add guards from Team with the Guard role.
          </p>
        ) : (
          <ul aria-label="Guards" className="flex flex-wrap gap-2">
            {guards.guards.map(g => (
              <li key={g.userId}>
                <Chip>{g.name}</Chip>
              </li>
            ))}
          </ul>
        )}
      </Section>
      {adding && (
        <AddDeviceDialog
          onClose={() => setAdding(false)}
          onNoDevicesInPlan={() => {
            setAdding(false);
            setRefusedByPlan(true);
          }}
          onCreated={(name, c) => {
            setAdding(false);
            setCode({ name, code: c });
            load.reload();
          }}
        />
      )}
      {editing && (
        <EditDeviceDialog
          device={editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            load.reload();
          }}
        />
      )}
      {code && <PairingCodeModal deviceName={code.name} code={code.code} onClose={() => setCode(null)} />}
      <ConfirmReason
        open={revoking != null}
        title="Revoke device"
        description="The device stops working at once, guards on it are signed out and their PINs are removed."
        confirmLabel="Revoke"
        onCancel={() => setRevoking(null)}
        onConfirm={async reason => {
          if (!revoking) return;
          try {
            await securityService.revokeDevice(revoking.id, { reason, version: revoking.version });
            toast.show('Device revoked');
            setRevoking(null);
            load.reload();
          } catch (e) {
            toast.show(gateError(e), 'error');
          }
        }}
      />
      <Modal
        open={resetting != null}
        onClose={() => setResetting(null)}
        title="Reset PIN"
        footer={
          <>
            <Button variant="ghost" onClick={() => setResetting(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                if (!resetting) return;
                try {
                  await securityService.resetPin(resetting.device.id, {
                    userId: resetting.userId,
                    version: resetting.device.version,
                  });
                  toast.show('PIN removed. The guard sets a new one at next sign-in.');
                  setResetting(null);
                  load.reload();
                } catch (e) {
                  toast.show(gateError(e), 'error');
                }
              }}
            >
              Reset PIN
            </Button>
          </>
        }
      >
        {resetting && (
          <Alert tone="warn">
            {resetting.name} must sign in with a mobile OTP on {resetting.device.name} and set a new PIN.
          </Alert>
        )}
      </Modal>
    </div>
  );
}
