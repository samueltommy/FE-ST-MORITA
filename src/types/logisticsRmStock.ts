export type ShippingMethod = 'OWN_VEHICLE' | 'CUSTOMER_PICKUP' | 'THIRD_PARTY_FORWARDER';
export type ProductionStatusLabel = 'proses' | 'ready' | 'selesai' | 'waiting_material' | 'sebagian';
export type DeliveryTimeliness = 'ontime' | 'overdue' | 'pending';
export type DeliveryBranch = 'Jakarta' | 'Delta Silikon';

export type DeliveryOrderStatus =
  | 'PREPARING_LOADING'
  | 'ON_THE_WAY'
  | 'DELIVERED_RECEIVED'
  | 'DELIVERY_FAILED_RETURNED';

export interface LogisticsDashboardSummary {
  deliveryPlansTotal: number;
  deliveryPlansActive: number;
  totalPlannedBox: number;
  totalPlannedJumbo: number;
  doTotal: number;
  doPreparing: number;
  doOnTheWay: number;
  doDelivered: number;
  doOntimeCount: number;
  doOverdueCount: number;
  ontimeRatePct: number;
}

export interface DeliveryPlanItem {
  id?: string;
  itemId: string;
  itemCode?: string | null;
  itemName?: string | null;
  unit?: string | null;
  plannedQty: number;
  productionStatus?: ProductionStatusLabel | string;
  boxQty?: number;
  jumboQty?: number;
  lotNumber?: string | null;
  notes?: string | null;
}

export interface DeliveryPlan {
  id: string;
  planNumber: string;
  planDate: string;
  customerId?: string | null;
  customerName?: string | null;
  incomingOrderId?: string | null;
  ioNumber?: string | null;
  vehicleNumber?: string | null;
  driverName?: string | null;
  shippingMethod: ShippingMethod | string;
  destinationAddress?: string | null;
  area?: string | null;
  zoning?: string | null;
  branch?: DeliveryBranch | string | null;
  productionStatus?: ProductionStatusLabel | string;
  spkNumbers?: string[];
  estimatedDepartureTime?: string | null;
  priority: 'NORMAL' | 'URGENT' | string;
  status: string;
  plannedBy?: string | null;
  notes?: string | null;
  totalQty?: number;
  totalBox?: number;
  totalJumbo?: number;
  items: DeliveryPlanItem[];
  createdAt?: string | null;
}

export interface DeliveryOrderItem {
  id?: string;
  itemId: string;
  itemCode?: string | null;
  itemName?: string | null;
  unit?: string | null;
  stockInventoryId?: string | null;
  qtyShipped: number;
  boxQty?: number;
  jumboQty?: number;
  lotNumber?: string;
  notes?: string | null;
}

export interface DeliveryOrderRecord {
  id: string;
  doNumber: string;
  deliveryPlanId?: string | null;
  planNumber?: string | null;
  incomingOrderId?: string | null;
  ioNumber?: string | null;
  customerId?: string | null;
  customerName?: string | null;
  doDate: string;
  plannedDeliveryDate?: string | null;
  actualDeliveryDate?: string | null;
  deliveryTimeliness?: DeliveryTimeliness | string;
  salesPerson?: string | null;
  branch?: DeliveryBranch | string | null;
  deliveryRemarks?: string | null;
  vehicleNumber?: string | null;
  driverName?: string | null;
  shippingMethod?: string | null;
  customsDocType?: string | null;
  customsDocNumber?: string | null;
  deliverTo?: string | null;
  recipientName?: string | null;
  recipientPhone?: string | null;
  coaNumber?: string | null;
  oqcInspectionId?: string | null;
  podFileUrl?: string | null;
  deliveredAt?: string | null;
  issuedBy?: string | null;
  status: DeliveryOrderStatus | string;
  notes?: string | null;
  totalQty?: number;
  totalBox?: number;
  totalJumbo?: number;
  items: DeliveryOrderItem[];
  createdAt?: string | null;
}

export interface DeliveryMonitoringRow {
  no: number;
  incomingOrderId: string;
  deliveryPlanId?: string | null;
  deliveryOrderId?: string | null;
  ioDate: string;
  ioNumber: string;
  customerId?: string | null;
  customerName: string;
  rencKirim?: string | null;
  deliveryDate?: string | null;
  timeliness: DeliveryTimeliness;
  doNumber?: string | null;
  keterangan?: string | null;
  salesPerson?: string | null;
  branch?: DeliveryBranch | string | null;
  deliveryPlanNumber?: string | null;
  productionStatus?: string | null;
  doStatus?: string | null;
}

export interface DeliveryMonitoringResponse {
  summary: {
    totalIo: number;
    ontimeCount: number;
    overdueCount: number;
    pendingCount: number;
    ontimeRatePct: number;
  };
  items: DeliveryMonitoringRow[];
  meta?: {
    totalPages?: number;
    page?: number;
    total?: number;
  };
}
