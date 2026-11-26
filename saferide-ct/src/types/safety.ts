export type UserRole = 'Visitor' | 'Hotel partner' | 'CCID officer';

export type SupportedLanguage = 'en' | 'de' | 'fr' | 'es' | 'zh' | 'pt' | 'nl' | 'af';

export type CountryCode =
  | 'UK'
  | 'US'
  | 'DE'
  | 'FR'
  | 'NL'
  | 'CN'
  | 'ES'
  | 'PT'
  | 'AU'
  | 'BR'
  | 'ZA'
  | 'OTHER';

export interface CountryInfo {
  code: CountryCode;
  label: string;
  defaultLanguage: SupportedLanguage;
  consulateName: string;
  consulateLocation: string;
  consulatePhone: string;
}

export interface UserAccount {
  id: string;
  fullName: string;
  firstName: string;
  email: string;
  role: UserRole;
  country: CountryCode;
  language: SupportedLanguage;
}

export type IncidentCategory =
  | 'Robbery'
  | 'Theft / Snatching'
  | 'Passport / ID Theft'
  | 'Burglary'
  | 'Card / POS Fraud'
  | 'Fake Official / Impersonation';

export type CaseStage = 'Logged' | 'Caution Active' | 'Officer-Corroborated' | 'Resolved';

export interface CaseTimelineEvent {
  id: string;
  stage: CaseStage;
  note: string;
  timestamp: string;
  actor: string;
}

export interface OfficerDocket {
  docketRef: string;
  badgeId: string;
  corroboratedAt: string;
  gpsSummary: string;
  category: IncidentCategory;
  note: string;
  simulationNotice: string;
}

export interface IncidentCase {
  id: string;
  category: IncidentCategory;
  location: string;
  summary: string;
  stolenItems: string;
  urgency: string;
  stage: CaseStage;
  createdAt: string;
  updatedAt: string;
  reporterName: string;
  reporterCountry: string;
  sapsCasNumber?: string;
  resolutionNote?: string;
  docket?: OfficerDocket;
  timeline: CaseTimelineEvent[];
}

export interface SafePoint {
  id: string;
  name: string;
  zone: 'Airport (CTIA)' | 'City Bowl (CBD)' | 'Atlantic Seaboard' | 'Table Mountain';
  address: string;
  hours: string;
  lat: number;
  lng: number;
  guidance: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imageUrl?: string;
  timestamp: string;
  linkedCaseId?: string;
  intent?:
    | 'report_incident'
    | 'after_incident_steps'
    | 'feel_unsafe'
    | 'case_update'
    | 'card_or_impersonation'
    | 'general_safety';
  showSafeTools?: boolean;
  showAfterIncidentChecklist?: boolean;
}
