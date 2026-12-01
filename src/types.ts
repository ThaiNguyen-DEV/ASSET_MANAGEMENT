export type Asset = {
  id: string; token: string; stt: string; name: string; department: string; location: string;
  userTitle: string; assetCode: string; model: string; quantity: number | string;
  inUseDate: string; invoiceDate: string; value: number | string; warranty: string;
  labelCode: string; labelRequired?: boolean; category: string; categoryGroup?: string; sourceData?: Record<string, unknown>;
  supplier: string; notes?: string; createdAt?: string;
};

export type WarrantyCase = {
  id: string; assetId: string; sentDate: string; returnedDate: string; provider: string;
  issue: string; resolution: string; notes: string; status: 'sent' | 'returned'; createdAt: string;
};

export type WarrantyOverviewCase = WarrantyCase & {
  assetToken: string; assetName: string; assetCode: string;
  department: string; location: string; model: string;
};

export type WarehouseItem = {
  id: string; name: string; category: string; categoryGroup?: string; model: string; supplier: string;
  cabinetName: string; floorName: string; storageSection: string; packName: string;
  specifications: string; notes: string; unitName: string; usageLocation: string; imageData: string;
  quantity: number; value: number | string;
};

export type WarehouseIssue = {
  id: string; warehouseItemId: string; itemName: string; itemDetails: Record<string, string> & { imageData?: string };
  quantity: number; unitName: string; recipientName: string; department: string;
  location: string; inUseDate: string; issuedAt: string;
};
