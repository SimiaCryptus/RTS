import type { CatalogDataset, ObservationQuery, ObservationSource, SeriesFrame, SourceCapabilities } from '@observatory/shared';
export interface UploadedDatasetInput {
    id?: string;
    title: string;
    filename: string;
    text: string;
    tags?: string[];
}
/**
 * Browser-side user upload source supporting CSV, TSV, JSON, and NDJSON files.
 */
export declare class UserUploadSource implements ObservationSource {
    readonly id = "upload";
    readonly kind: "upload";
    private readonly datasets;
    capabilities(): SourceCapabilities;
    ingestText(input: UploadedDatasetInput): CatalogDataset;
    catalog(): Promise<CatalogDataset[]>;
    query(request: ObservationQuery): Promise<SeriesFrame>;
}
//# sourceMappingURL=upload.d.ts.map