/** Module 19 part B fixtures: raw API shapes of the backend RESPONSE CONTRACT (8.11, 8.13, 8.12, 8.23). */
export const VEHICLE_FEATURES = [
  'parking.vehicle_registry',
  'parking.stickers_rfid_tags',
  'parking.sticker_renewal_cycle',
  'parking.guard_vehicle_lookup',
  'parking.parking_charges',
  'parking.vehicle_limits',
];
export const VEHICLES_ALL = [
  'parking.vehicles.view',
  'parking.vehicles.create',
  'parking.vehicles.edit',
  'parking.vehicles.delete',
  'parking.vehicles.export',
];
export const VEHICLES_VIEW = ['parking.vehicles.view'];
export const GUARD = ['gate.vehicles.view', 'gate.vehicles.create'];

export const vehicleRaw = (over: object = {}) => ({
  id: 3301,
  unit: { id: 101, label: 'A-1203' },
  owner: { residentId: 5101, name: 'Riya Shah' },
  regNo: 'MH12AB1234',
  regNoDisplay: 'MH 12 AB 1234',
  plateFormat: 'STANDARD',
  vehicleClass: 'FOUR_WHEELER',
  fuelType: 'PETROL',
  make: 'Hyundai',
  model: 'Creta',
  colour: 'White',
  status: 'ACTIVE',
  isOverLimit: false,
  insuranceValidTo: '2027-03-10',
  pucValidTo: null,
  documents: { RC: true, INSURANCE: true, PUC: false },
  stickers: [{ id: 801, stickerNo: 'PKS/2026-27/000045', tagType: 'STICKER', status: 'ISSUED' }],
  version: 4,
  ...over,
});
export const stickerRaw = (over: object = {}) => ({
  id: 801,
  vehicleId: 3301,
  regNo: 'MH12AB1234',
  unitLabel: 'A-1203',
  tagType: 'STICKER',
  stickerNo: 'PKS/2026-27/000045',
  rfidUid: null,
  fastagId: null,
  status: 'ISSUED',
  issuedOn: '2026-11-02',
  validTo: '2027-11-01',
  feePaise: 0,
  feeInvoiceId: null,
  version: 1,
  ...over,
});
export const lookupRaw = (over: object = {}) => ({
  kind: 'RESIDENT',
  regNo: 'MH12AB1234',
  vehicleClass: 'FOUR_WHEELER',
  make: 'Hyundai',
  model: 'Creta',
  colour: 'White',
  status: 'ACTIVE',
  unitLabel: 'A-1203',
  slots: ['B1-045'],
  ownerFirstName: 'Riya',
  stickers: ['PKS/2026-27/000045'],
  vehicleId: 3301,
  unitId: 101,
  ...over,
});
export const cacheItemRaw = (over: object = {}) => ({
  regNo: 'MH12AB1234',
  vehicleClass: 'FOUR_WHEELER',
  make: 'Hyundai',
  colour: 'White',
  unitLabel: 'A-1203',
  slots: ['B1-045'],
  ownerFirstName: 'Riya',
  status: 'ACTIVE',
  deleted: false,
  ...over,
});
export const pageOf = (total: number, totalPages = 1) => ({
  pagination: { page: 1, limit: 20, total, totalPages },
});
