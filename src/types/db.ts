/** Tipi dei dati restituiti dal database (vedi supabase/migrations). */

export type Role = 'student' | 'representative' | 'admin';
export type AccountStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type AssignmentKind = 'homework' | 'test' | 'oral';
export type EventKind = 'event' | 'deadline';
export type Priority = 'low' | 'normal' | 'high';
export type AnnouncementPriority = 'normal' | 'important' | 'urgent';
export type FileCategory = 'notes' | 'exercises' | 'slides' | 'tests' | 'other';
export type DeliveryStatus = 'queued' | 'sent' | 'failed' | 'skipped';
/** Categorie mostrate nel calendario */
export type CalendarCategory = AssignmentKind | EventKind | 'announcement';

export interface Profile {
  id: string;
  full_name: string;
  role: Role;
  status: AccountStatus;
  email_verified: boolean;
  status_reason: string | null;
  status_changed_at: string | null;
  avatar_path: string | null;
  avatar_blocked: boolean;
  created_at: string;
  updated_at: string;
}

/** Compagno di classe, come mostrato nella pagina "Classe". */
export type ClassMember = Pick<Profile, 'id' | 'full_name' | 'role' | 'avatar_path' | 'avatar_blocked' | 'created_at'>;

export interface MemberRow {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  status: AccountStatus;
  email_verified: boolean;
  status_reason: string | null;
  status_changed_at: string | null;
  created_at: string;
}

export interface ClassSettings {
  app_name: string;
  class_name: string;
  school_name: string | null;
  school_year: string | null;
  registrations_open: boolean;
  email_notifications_enabled: boolean;
  max_upload_mb: number;
  updated_at: string;
}

export interface Subject {
  id: string;
  name: string;
  color: string;
  sort_order: number;
  archived: boolean;
}

export type SubjectRef = Pick<Subject, 'id' | 'name' | 'color'>;
export interface AuthorRef {
  full_name: string;
}

interface Authored {
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  author?: AuthorRef | null;
  editor?: AuthorRef | null;
}

export interface Assignment extends Authored {
  id: string;
  kind: AssignmentKind;
  title: string;
  description: string;
  subject_id: string | null;
  subject?: SubjectRef | null;
  assigned_on: string;
  due_at: string;
  all_day: boolean;
  priority: Priority;
}

export interface ClassEvent extends Authored {
  id: string;
  kind: EventKind;
  title: string;
  description: string;
  subject_id: string | null;
  subject?: SubjectRef | null;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  location: string | null;
  priority: Priority;
}

export interface Announcement extends Authored {
  id: string;
  title: string;
  body: string;
  priority: AnnouncementPriority;
  event_date: string | null;
}

export interface Poll extends Authored {
  id: string;
  title: string;
  description: string;
  allow_multiple: boolean;
  max_choices: number | null;
  anonymous: boolean;
  closes_at: string | null;
  voters_count: number;
  options?: PollOption[];
}

export interface PollOption {
  id: string;
  poll_id: string;
  label: string;
  position: number;
  vote_count: number;
}

export interface ClassFile {
  id: string;
  name: string;
  description: string;
  subject_id: string | null;
  subject?: SubjectRef | null;
  category: FileCategory;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  assignment_id: string | null;
  event_id: string | null;
  announcement_id: string | null;
  uploaded_by: string | null;
  uploader?: AuthorRef | null;
  created_at: string;
}

export interface NotificationPreferences {
  user_id: string;
  in_app_enabled: boolean;
  push_enabled: boolean;
  email_enabled: boolean;
  notify_homework: boolean;
  notify_tests: boolean;
  notify_orals: boolean;
  notify_events: boolean;
  notify_deadlines: boolean;
  notify_announcements: boolean;
  notify_polls: boolean;
  notify_immediately: boolean;
  notify_changes: boolean;
  reminder_offsets: number[];
  window_start: string;
  window_end: string;
}

export interface AppNotification {
  id: string;
  kind: string;
  category: string | null;
  title: string;
  body: string;
  url: string | null;
  priority: 'normal' | 'high' | 'urgent';
  entity_type: string | null;
  entity_id: string | null;
  read_at: string | null;
  created_at: string;
  push_status: DeliveryStatus;
  push_sent_at: string | null;
  email_status: DeliveryStatus;
  email_sent_at: string | null;
}

export interface AuditLog {
  id: number;
  actor_id: string | null;
  actor?: AuthorRef | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface SearchResult {
  item_type: 'assignment' | 'event' | 'announcement' | 'file';
  id: string;
  title: string;
  snippet: string | null;
  subject_id: string | null;
  item_date: string;
  category: string;
}

export type FeedbackKind = 'suggestion' | 'report';
export type FeedbackStatus = 'new' | 'in_review' | 'accepted' | 'rejected';

export interface Feedback {
  id: string;
  kind: FeedbackKind;
  author_id: string;
  title: string;
  body: string;
  status: FeedbackStatus;
  response: string | null;
  responded_by: string | null;
  responded_at: string | null;
  created_at: string;
  updated_at: string;
  author?: AuthorRef | null;
  responder?: AuthorRef | null;
}

export type ExtraRole = 'chat_moderator' | 'material_moderator' | 'green_manager';

export interface ExtraRoleGrant {
  user_id: string;
  role: ExtraRole;
}

export type ChatKind = 'class' | 'direct';

export interface ChatConversation {
  id: string;
  kind: ChatKind;
  user_a: string | null;
  user_b: string | null;
  last_message_at: string | null;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  sender?: { full_name: string; avatar_path: string | null } | null;
}
