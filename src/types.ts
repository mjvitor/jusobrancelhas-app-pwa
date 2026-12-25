export type ThemeId =
  | 'rose-gold'
  | 'nude-elegante'
  | 'terracota'
  | 'minimal-claro'
  | 'minimal-escuro';

export type AnamnesisQuestionType = 'boolean_detail' | 'text' | 'select';

export interface AnamnesisQuestion {
  id: string;
  label: string;
  type: AnamnesisQuestionType;
  detailPlaceholder?: string;
  options?: string[]; // Used when type === 'select'
}

export interface AnamnesisAnswer {
  value: 'yes' | 'no' | string;
  detail?: string;
  answeredAt: string;
}

export interface BeforeAfterPhoto {
  id: string;
  appointmentId?: string;
  date: string;
  serviceName?: string;
  beforeUrl?: string;
  afterUrl?: string;
  notes?: string;
}

export interface ClientPackage {
  id: string;
  name: string;
  totalSessions: number;
  usedSessions: number;
  pricePaid: number;
  paymentMethod: string;
  purchasedAt: string; // YYYY-MM-DD
  notes?: string;
}

export interface Client {
  id: string;
  name: string;
  phone: string;
  instagram?: string;
  address?: string;
  photoUrl?: string;
  /**
   * 'yes' = primeiro agendamento (ficha técnica fica em branco para conclusão)
   * 'no' = não é o primeiro agendamento (sistema nunca mais pergunta)
   * null = ainda não respondido
   */
  firstBookingAnswer: 'yes' | 'no' | null;
  anamnesis: Record<string, AnamnesisAnswer>;
  gallery: BeforeAfterPhoto[];
  packages: ClientPackage[];
  loyaltyRedemptions: number;
  notes?: string;
  createdAt: string;
}

export interface ServiceItem {
  id: string;
  name: string;
  durationMinutes: number;
  price: number;
}

export interface PackageTemplate {
  id: string;
  name: string;
  totalSessions: number;
  price: number;
}

export interface WhatsAppTemplate {
  id: string;
  name: string;
  body: string;
}

export type RequesterType = 'client' | 'professional';

export interface RescheduleRecord {
  id: string;
  fromDate: string;
  fromTime: string;
  toDate: string;
  toTime: string;
  requestedBy: RequesterType;
  reason?: string;
  timestamp: string;
}

export interface CancellationRecord {
  requestedBy: RequesterType;
  reason?: string;
  timestamp: string;
}

export interface AppointmentCompletion {
  remainingPaid: number;
  paymentMethod: string;
  tipAmount: number;
  rating: number;
  notes?: string;
  completedAt: string;
}

export type AppointmentStatus = 'scheduled' | 'completed' | 'cancelled';

export interface Appointment {
  id: string;
  clientId: string;
  serviceIds: string[];
  serviceNames: string[];
  durationMinutes: number;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  locationType: 'salon' | 'home';
  locationAddress: string;
  totalPrice: number;
  depositPaid: boolean;
  depositAmount: number;
  depositPaymentMethod?: string;
  depositPaidAt?: string;
  packageId?: string;
  packageName?: string;
  status: AppointmentStatus;
  rescheduleHistory: RescheduleRecord[];
  cancellation?: CancellationRecord;
  completion?: AppointmentCompletion;
  notes?: string;
  googleCalendarEventId?: string;
  googleCalendarEventLink?: string;
  createdAt: string;
}

export interface GoogleCalendarUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
}

export interface Expense {
  id: string;
  description: string;
  category: string;
  amount: number;
  date: string; // YYYY-MM-DD
  paymentMethod: string;
  notes?: string;
  createdAt: string;
}

export interface WorkingHoursRange {
  id: string;
  start: string; // HH:mm
  end: string; // HH:mm
}

export interface StudioSettings {
  studioName: string;
  professionalName: string;
  defaultAddress: string;
  profilePhotoUrl: string;
  bannerPhotoUrl: string;
  backgroundPhotoUrl?: string;
  theme: ThemeId;
  services: ServiceItem[];
  packagesEnabled: boolean;
  packageTemplates: PackageTemplate[];
  scheduleEnabled: boolean;
  workingDays: number[]; // 0 = Dom, 1 = Seg, ..., 6 = Sáb
  workingHours: WorkingHoursRange[]; // Faixas padrão de funcionamento (ex: 14:00 às 17:00)
  workingHoursByDay?: Record<number, WorkingHoursRange[]>; // Turnos personalizados por dia (ex: Sábado)
  bufferMinutes: number; // Intervalo entre clientes (0, 5, 10, 15...)
  fixedSlots?: string[]; // Legado mantido apenas para compatibilidade de backup
  paymentMethods: string[];
  expenseCategories: string[];
  loyaltyEnabled: boolean;
  loyaltyGoal: number;
  loyaltyRewardLabel: string;
  anamnesisQuestions: AnamnesisQuestion[];
  whatsappTemplates: WhatsAppTemplate[];
}

export interface StudioState {
  version: string;
  clients: Client[];
  appointments: Appointment[];
  expenses: Expense[];
  settings: StudioSettings;
}

export type AppTab = 'agenda' | 'clientes' | 'financeiro' | 'config';
export type SettingsSection = 'visual' | 'services' | 'anamnesis' | 'whatsapp' | 'data';
