export type SearchConsoleRow = Readonly<{
  readonly key: string;
  readonly clicks: number;
  readonly impressions: number;
  readonly ctr: number;
  readonly position: number;
}>;

export type SearchConsoleQuery = Readonly<{
  /** "total" returns a single row for the whole property, without any dimension. */
  readonly dimension: "page" | "query" | "total";
  readonly startDate: string;
  readonly endDate: string;
  readonly rowLimit: number;
  /** Keeps only pages whose URL contains this text. */
  readonly pageContains?: string;
}>;

export interface SearchConsoleSource {
  query(input: SearchConsoleQuery): Promise<readonly SearchConsoleRow[]>;
}
