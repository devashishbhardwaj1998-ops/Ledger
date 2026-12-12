export interface RawEmployeeRow {
  name: string;
  nameKey: string;
  firstName: string;
  lastName: string;
  userId: string | null;
  assetName: string;
  assetKey: string;
  date: string | null;
  minutes: number;
  type: string;
  country?: string; // Column C: titled "Country" / "countryCode"
}

export interface RawEmployerRow {
  assetName: string;
  assetKey: string;
  date: string | null;
  production: string;
  review: string;
  status: string;
  employee?: string;
  week?: string;
  day?: string;
  geography?: string;
  inTheNews?: string;
}

export interface EmployeeInfo {
  firstName: string;
  lastName: string;
  display: string;
}

export interface WeekInfo {
  weekId: string;
  label: string;
  startDate: string;
  endDate: string;
  analystCount: number;
  taskCount: number;
}

export type NoteTagType =
  | 'mismatch'
  | 'country-mismatch'
  | 'status-not-done'
  | 'missing-employer'
  | 'missing-employee'
  | 'unmapped';

export interface FlaggedTask {
  id: string;
  analyst: string;
  country?: string;
  planCountry?: string;
  pullCountry?: string;
  asset: string;
  date: string | null;
  empSide: string;
  erSide: string;
  minutes: number;
  note: string;
  tag: NoteTagType;
}

export interface CleanTask {
  id: string;
  analyst: string;
  country?: string;
  asset: string;
  date: string | null;
  category: string;
  minutes: number;
}

export interface AnalystSummary {
  analystName: string;
  nameKey: string;
  cleanCount: number;
  flaggedCount: number;
  flaggedMinutes: number;
  totalMinutes: number;
  totalTasks: number;
  discrepanciesByType: Record<NoteTagType, number>;
  status: 'clean' | 'has-discrepancies';
}

export interface AuditReportData {
  selectedWeek: string;
  windowStart: string;
  windowEnd: string;
  analysts: AnalystSummary[];
  disabledAnalysts: string[];
  flagged: FlaggedTask[];
  clean: CleanTask[];
  flaggedMinutes: number;
  totalMinutes: number;
  totalLines: number;
  employeeName?: string;
  empFile: string;
  erFile: string;
  trackedRowCount: number;
  ignoredRowCount: number;
  notInPlanningRowCount: number;
  strictLabels: boolean;
  totalRowCount: number;
  runAt: string;
}

export interface NoteTagMeta {
  tag: NoteTagType;
  label: string;
  description: string;
}
