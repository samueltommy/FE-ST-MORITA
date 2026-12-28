export type StockStatus = 'AVAILABLE' | 'HOLD' | 'QUARANTINE' | 'REJECTED';
export type QCType = 'IQC' | 'PQC' | 'OQC';
export type QCVerdict = 'PASSED' | 'FAILED' | 'REWORK' | 'HOLD';
export type WasteType = 'RM_WASTE' | 'PRODUCT_WASTE';
export type WasteSeverity = 'MINOR' | 'MAJOR' | 'CRITICAL';

export interface ProductionQCSummary {
  plansTotal: number;
  plansPlanned: number;
  spkActive: number;
  spkCompleted: number;
  outputsGoodQty: number;
  outputsNgQty: number;
  outputsTotal: number;
  stockAvailableBatches: number;
  stockHoldBatches: number;
  qcTotal: number;
  qcIqcCount: number;
  qcPqcCount: number;
  qcOqcCount: number;
  qcPassRatePct: number;
  reworkOpen: number;
  reworkPassed: number;
  reworkScrapped: number;
  rmWasteQty: number;
  productWasteQty: number;
  productWasteCriticalCount: number;
  rndProjectsTotal: number;
  rndPendingApproval: number;
  rndApproved: number;
}

export interface StockBatch {
  id: string;
  itemId: string;
  itemCode?: string | null;
  itemName?: string | null;
  itemCategory?: string | null;
  unit?: string | null;
  lotNumber: string;
  rackNumber?: string | null;
  qty: number;
  expiredDate?: string | null;
  stockStatus: StockStatus;
  holdReason?: string | null;
  releasedBy?: string | null;
  releasedAt?: string | null;
}

export interface BOMAllocationItem {
  stockInventoryId: string;
  itemId?: string | null;
  lotNumber?: string | null;
  requiredQty: number;
}

export type PlanSourceType = 'IO' | 'SAMPLE_SALES' | 'COA';

export interface PlanSourceOption {
  sourceType: PlanSourceType;
  sourceId: string;
  incomingOrderId?: string | null;
  incomingOrderItemId?: string | null;
  sampleRequestId?: string | null;
  coaInspectionId?: string | null;
  sourceDocNumber: string;
  customerName?: string | null;
  area?: string | null;
  itemId?: string | null;
  itemCode?: string | null;
  itemName?: string | null;
  orderSize?: string | null;
  targetQty: number;
  deliverySchedule?: string | null;
  lotNumber?: string | null;
  status?: string | null;
  label: string;
}

export interface SPKSectionRow {
  no?: number | null;
  nama_proses?: string | null;
  operator_mesin?: string | null;
  mulai?: string | null;
  selesai?: string | null;
  customer?: string | null;
  kode_barang?: string | null;
  lot_number?: string | null;
  stock_inventory_id?: string | null;
  rm_ukuran?: string | null;
  rm_jumlah?: number | null;
  fg_ukuran?: string | null;
  fg_per_rm?: number | null;
  fg_total?: number | null;
  sisa_ukuran?: string | null;
  sisa_ok?: number | null;
  sisa_ng?: number | null;
  actual_fg_ok?: number | null;
  actual_fg_ng?: number | null;
  keterangan?: string | null;
}

export interface SPKProcessStage {
  enabled: boolean;
  process_name?: string | null;
  operator_id?: string | null;
  operator_name?: string | null;
  machine_line?: string | null;
  work_start_time?: string | null;
  work_end_time?: string | null;
  notes?: string | null;
  signatures?: {
    qc_known_by?: string;
    production_received_by?: string;
    leader_checked_by?: string;
    admin_created_by?: string;
  };
  sections: {
    bahan_baku: SPKSectionRow[];
    karton_box: SPKSectionRow[];
    plastik: SPKSectionRow[];
    paper_core: SPKSectionRow[];
  };
}

export interface SPKProcessStagesMap {
  process_1: SPKProcessStage;
  process_2: SPKProcessStage;
  process_3: SPKProcessStage;
}

export interface PlanLineItem {
  no?: number;
  plan_source_type?: PlanSourceType;
  incoming_order_id?: string | null;
  incoming_order_item_id?: string | null;
  sample_request_id?: string | null;
  coa_inspection_id?: string | null;
  source_doc_number?: string | null;
  io_number?: string | null;
  customer_name?: string | null;
  area?: string | null;
  item_id?: string | null;
  item_code?: string | null;
  item_name?: string | null;
  order_size?: string | null;
  target_qty: number;
  delivery_schedule?: string | null;
  lot_number?: string | null;
  rm_requirement?: {
    aktual_produksi?: number | string | null;
    ukuran_qty?: string | null;
    jumbo?: number | string | null;
  };
  notes?: string | null;
  spk_number?: string | null;
}

export interface ProductionPlan {
  id: string;
  planNumber?: string | null;
  planSourceType: PlanSourceType;
  items: PlanLineItem[];
  totalRows: number;
  ioNumbers: string[];
  totalQty: number;
  totalJumbo: number;
  incomingOrderId?: string | null;
  incomingOrderItemId?: string | null;
  sampleRequestId?: string | null;
  coaInspectionId?: string | null;
  sourceDocNumber?: string | null;
  spkNumber: string;
  spkDate?: string | null;
  spkRevision?: string | null;
  itemId?: string | null;
  itemCode?: string | null;
  itemName?: string | null;
  targetQty: number;
  accumulatedGoodQty: number;
  accumulatedNgQty: number;
  planDate: string;
  scheduledEndDate?: string | null;
  machineLine?: string | null;
  operatorId?: string | null;
  operatorName?: string | null;
  bomAllocations: BOMAllocationItem[];
  spkIssued: boolean;
  spkIssuedBy?: string | null;
  spkIssuedAt?: string | null;
  status: string;
  productionStatusLabel?: string | null;
  ppicPreparedBy?: string | null;
  productionReceivedBy?: string | null;
  periodLabel?: string | null;
  ioNumber?: string | null;
  customerName?: string | null;
  area?: string | null;
  orderSize?: string | null;
  deliverySchedule?: string | null;
  lotNumber?: string | null;
  rmRequirement?: {
    aktual_produksi?: number | string | null;
    ukuran_qty?: string | null;
    jumbo?: number | string | null;
  };
  processName?: string | null;
  workStartTime?: string | null;
  workEndTime?: string | null;
  spkSections?: Record<string, SPKSectionRow[]>;
  spkProcessStages?: SPKProcessStagesMap;
  notes?: string | null;
  createdAt?: string | null;
}

export interface RMConsumptionItem {
  stockInventoryId: string;
  lotNumber?: string;
  qtyUsed: number;
  notes?: string;
}

export interface HandoverProcessResult {
  ok?: number | null;
  ng?: number | null;
  sisa_potongan?: number | null;
  diserahkan_by?: string | null;
  diterima_by?: string | null;
}

export interface HandoverLineItem {
  no?: number;
  production_plan_id: string;
  spk_number?: string | null;
  item_id?: string | null;
  item_code?: string | null;
  item_name?: string | null;
  lot_number?: string | null;
  product_size?: string | null;
  process_1_data: HandoverProcessResult;
  process_2_data: HandoverProcessResult;
  customer_name?: string | null;
}

export interface ProductionOutputRecord {
  id: string;
  handoverNumber?: string | null;
  issueDate?: string | null;
  process1Name?: string | null;
  process2Name?: string | null;
  items: HandoverLineItem[];
  totalSpk: number;
  spkNumbers: string[];
  totalOk: number;
  totalNg: number;
  totalSisaPotongan: number;
  notes?: string | null;
  handedOverBy?: string | null;
  receivedBy?: string | null;
  acknowledgedBy?: string | null;
  completedAt?: string | null;
  // Ringkasan baris pertama (backward-compatible)
  productionPlanId: string;
  spkNumber?: string | null;
  itemId: string;
  itemCode?: string | null;
  itemName?: string | null;
  lotNumber: string;
  productSize?: string | null;
  customerName?: string | null;
  process1Data: HandoverProcessResult;
  process2Data: HandoverProcessResult;
  goodQty: number;
  ngQty: number;
  wasteQty: number;
}

export interface ProductDevelopment {
  id: string;
  projectCode: string;
  category: string;
  productName: string;
  sizeSpec?: string | null;
  targetPrice: number;
  monthlyQtyEstimate: number;
  customerId?: string | null;
  customerName?: string | null;
  requestedById?: string | null;
  requestedByName?: string | null;
  specDocumentUrl?: string | null;
  specVersion: string;
  specNotes?: string | null;
  trialNotes?: string | null;
  status: string;
  approvedBy?: string | null;
  approvedAt?: string | null;
  approvalNotes?: string | null;
  createdAt?: string | null;
}

export interface PQCRSampleRow {
  sampleNo: number; // 1, 2, 3
  customerName?: string | null;
  productNoPo?: string | null;
  sizePo?: string | null;
  rmProductCode?: string | null;
  lotNumber?: string | null;
  fgYellowLabelBarcode?: string | null;
  widthMm?: string | number | null;
  lengthM?: string | number | null;
  diameterMm?: string | number | null;
  color?: 'OK' | 'NG' | string;
  noTelescoping?: 'OK' | 'NG' | string;
  noDirty?: 'OK' | 'NG' | string;
  noDent?: 'OK' | 'NG' | string;
  noHollow?: 'OK' | 'NG' | string;
  noWrinkle?: 'OK' | 'NG' | string;
  noSplice?: 'OK' | 'NG' | string;
  listColor?: 'OK' | 'NG' | string;
  packaging?: 'OK' | 'NG' | string;
  judgment?: 'OK' | 'REWORK' | 'NG' | string;
}

export interface PQCREntry {
  no?: number;
  productionPlanId?: string | null;
  spkNumber?: string | null;
  customerName?: string | null;
  itemId?: string | null;
  productNoPo?: string | null;
  sizePo?: string | null;
  rmProductCode?: string | null;
  lotNumber?: string | null;
  fgYellowLabelBarcode?: string | null;
  routeToRework?: boolean;
  reworkInstruction?: string | null;
  samples: PQCRSampleRow[];
}

export interface OQCREntry {
  no?: number;
  doNumber?: string | null;
  customerName?: string | null;
  salesPersonName?: string | null;
  stockInventoryId?: string | null;
  itemId?: string | null;
  productCode?: string | null;
  productName?: string | null;
  lotNumber?: string | null;
  quantity: number;
  box: 'OK' | 'NG' | string;
  goods: 'OK' | 'NG' | string;
  packing: 'OK' | 'NG' | string;
  label: 'OK' | 'NG' | string;
  qcPass: 'OK' | 'NG' | string;
  rohs: 'OK' | 'NG' | string;
  colour: 'OK' | 'NG' | string;
  judgement?: 'OK' | 'NG' | 'HOLD' | string;
}

export interface QCInspectionRecord {
  id: string;
  inspectionNumber?: string | null;
  qcType: QCType;
  referenceType: string;
  referenceId: string;
  itemId?: string | null;
  itemCode?: string | null;
  itemName?: string | null;
  stockInventoryId?: string | null;
  productionPlanId?: string | null;
  spkNumber?: string | null;
  pqcrEntries?: PQCREntry[];
  totalSpk?: number;
  spkNumbers?: string[];
  oqcrEntries?: OQCREntry[];
  totalRows?: number;
  doNumbers?: string[];
  totalQuantity?: number;
  lotNumber?: string | null;
  checkedBy: string;
  inspectorName?: string | null;
  sampleSizeQty: number;
  passQty: number;
  failQty: number;
  status: QCVerdict | string;
  coaNumber?: string | null;
  tdsStandard?: string | null;
  customerName?: string | null;
  routedToRework: boolean;
  inspectionData: Record<string, any>;
  notes?: string | null;
  createdAt?: string | null;
}

export interface ReworkOrder {
  id: string;
  reworkNumber: string;
  qualityControlId?: string | null;
  productionPlanId?: string | null;
  spkNumber?: string | null;
  itemId?: string | null;
  itemCode?: string | null;
  itemName?: string | null;
  lotNumber?: string | null;
  reworkQty: number;
  goodAfterReworkQty: number;
  scrapAfterReworkQty: number;
  defectDescription: string;
  repairInstruction?: string | null;
  assignedOperatorId?: string | null;
  assignedOperatorName?: string | null;
  status: 'OPEN' | 'IN_REWORK' | 'PASSED' | 'SCRAPPED' | 'CANCELLED' | string;
  reinspectedBy?: string | null;
  reinspectedAt?: string | null;
  reinspectionNotes?: string | null;
  createdAt?: string | null;
}

export interface WasteRecord {
  id: string;
  wasteCode: string;
  type: WasteType;
  itemId: string;
  itemCode?: string | null;
  itemName?: string | null;
  unit?: string | null;
  productionPlanId?: string | null;
  stockInventoryId?: string | null;
  wasteDate?: string | null;
  lotNumber?: string | null;
  qty: number;
  severity?: WasteSeverity | null;
  reason?: string | null;
  rootCause?: string | null;
  correctiveAction?: string | null;
  preventiveAction?: string | null;
  reportedBy: string;
  reportedByName?: string | null;
  createdAt?: string | null;
}
