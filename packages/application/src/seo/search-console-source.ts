export type SearchConsoleRow = Readonly<{
  readonly key: string;
  readonly clicks: number;
  readonly impressions: number;
  readonly ctr: number;
  readonly position: number;
}>;

export type SearchConsoleQuery = Readonly<{
  readonly dimension: "page" | "query";
  readonly startDate: string;
  readonly endDate: string;
  readonly rowLimit: number;
  /** Keeps only pages whose URL contains this text. */
  readonly pageContains?: string;
}>;

export interface SearchConsoleSource {
  query(input: SearchConsoleQuery): Promise<readonly SearchConsoleRow[]>;
}
