export interface ExerciseSpecPayload {
  key?: string;
  label?: string;
  name?: string;
  signal: string;
  mode: "reps" | "hold";
  concentric: "ascent" | "descent";
  start_below: number;
  bottom_below: number;
  lockout_above: number;
  min_concentric_s: number;
  camera_hint?: string;
}

export interface FaultEntry {
  key: string;
  label: string;
  priority?: number;
  cue?: string;
  penalty?: number;
  regions?: string[];
}

export interface Totals {
  sessions: number;
  reps: number;
  duration_s: number;
  best_score: number | null;
  hold_s: number;
  volume_kg: number;
  streak: number;
  longest_streak: number;
  last_day: string | null;
  active_days: number;
  recent_avg_score: number | null;
  score_delta: number | null;
  avg_similarity: number | null;
  avg_hr: number | null;
  prs: number;
}

export interface Point {
  label: string;
  value: number;
}

export interface ExerciseAgg {
  sessions: number;
  total_reps: number;
  scores: Point[];
  reps_series: Point[];
  holds: Point[];
  faults: Record<string, number>;
  prs: Record<string, number>;
  similarity: Point[];
  tempo: Point[];
  volume: Point[];
  e1rm: Point[];
  muscles: string[];
  label: string;
  faults_human: Array<{ key: string; label: string; count: number }>;
}

export interface RecoveryRow {
  muscle: string;
  sessions_7d: number;
  days_since: number | null;
  status: "recovering" | "ready" | "detraining";
}

export interface RepRow {
  n: number;
  score: number | null;
  faults: string[];
  fault_keys?: string[];
  eccentric_s: number | null;
  concentric_s: number | null;
  velocity: number | null;
  similarity: number | null;
  min_angle: number | null;
  load_kg: number | null;
}

export interface SessionDetail {
  id: number;
  date: string;
  exercise: string;
  exercise_label: string;
  duration_s: number;
  reps: RepRow[];
  count: number;
  avg_score: number | null;
  best_score: number | null;
  avg_ecc_s: number | null;
  avg_con_s: number | null;
  avg_similarity: number | null;
  velocity_loss_pct: number | null;
  avg_hr: number | null;
  peak_hr: number | null;
  load_kg: number | null;
  volume_kg: number | null;
  e1rm_kg: number | null;
  prs: string[];
  fault_counts: Record<string, number>;
  plank: { total_hold_s: number; best_streak_s: number } | null;
  spec: ExerciseSpecPayload | null;
}

export interface RecentRow {
  id: number;
  date: string;
  exercise: string;
  exercise_label: string;
  reps: number;
  score: number | null;
  hold_s: number | null;
  top_fault: string | null;
  top_fault_label: string | null;
  tempo_s: number | null;
  similarity: number | null;
  velocity_loss_pct: number | null;
  avg_hr: number | null;
  volume_kg: number | null;
  e1rm_kg: number | null;
  prs: string[];
}

export interface FaultAnalysis {
  overall: Array<{ key: string; label: string; count: number }>;
  by_exercise: Record<string, Array<{ key: string; label: string; count: number }>>;
  trend: Array<{ date: string } & Record<string, number | string>>;
  top_this_month: { key: string; label: string; count: number } | null;
}

export interface Insight {
  id: string;
  kind: string;
  exercise?: string;
  fault?: string;
  title: string;
  detail: string;
  prompt: string;
}

export interface Overview {
  demo: boolean;
  filters: { days: number | null; exercise: string | null; day: string | null };
  available_exercises: Array<{ key: string; label: string }>;
  totals: Totals;
  deltas: Partial<Record<keyof Totals | "recent_avg_score", number>>;
  sparklines: {
    score: number[];
    reps: number[];
    volume: number[];
    similarity: number[];
    hr: number[];
  };
  weekly: Array<{ label: string; sessions: number; reps: number; hold_s: number }>;
  exercises: Record<string, ExerciseAgg>;
  recent: RecentRow[];
  day_reps: Record<string, number>;
  last_session: SessionDetail | null;
  recovery: RecoveryRow[];
  fault_analysis: FaultAnalysis;
  insights: Insight[];
  specs: Record<string, ExerciseSpecPayload>;
  fault_catalogue: Record<string, FaultEntry>;
}

export interface SessionListItem extends RecentRow {
  duration_s: number;
  peak_hr: number | null;
}

export interface SessionList {
  total: number;
  page: number;
  page_size: number;
  items: SessionListItem[];
}

export interface ClassificationRow {
  exercise: string;
  label: string;
  support: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1_score: number;
  specificity: number;
  TP: number;
  FP: number;
  FN: number;
  TN: number;
}

export interface ModelPayload {
  manifest: {
    schema_version?: number;
    model_version?: string;
    created_at?: string;
    seed?: number;
    epochs?: number;
    samples_per_class?: number;
    n_collected_train?: number;
    training_data_sha256?: string;
    classes?: string[];
    eval?: {
      overall: number;
      per_class: Record<string, number>;
      n_windows: number;
      n_real: number;
      synth_overall: number;
      real_overall: number;
    };
  };
  classification_report: ClassificationRow[];
  confusion_matrix: { labels: string[]; matrix: number[][] };
  real_evaluation_report: string;
  gate: {
    eval_seed: number;
    abs_overall: number;
    abs_class: number;
    tol_overall: number;
    tol_class: number;
    ndim: number;
    hidden_units: number;
    ml_classes: string[];
    bench_note: string;
  };
}

export interface CoachEvalPayload {
  baseline: {
    started?: string;
    duration_s?: number;
    prompt_version?: string;
    prompt_fingerprint?: string;
    runs?: number;
    scenarios?: number;
    summary?: {
      pass_rate: number;
      passed: number;
      by_category: Record<string, { n: number; pass_rate: number }>;
      latency_p50_s?: number;
      latency_p95_s?: number;
    };
  };
  current_prompt_version: string;
  current_prompt_fingerprint: string;
}

export interface McpTool {
  name: string;
  description?: string;
  inputSchema?: unknown;
  input_schema?: unknown;
}

export interface McpPayload {
  server_info: Record<string, unknown>;
  protocol_versions: string[];
  tools: McpTool[];
  resources: unknown;
  configs: { claude_desktop: string; claude_code: string };
}

export interface ExerciseListItem {
  id: string;
  name: string;
  level: string | null;
  force: string | null;
  mechanic: string | null;
  equipment: string;
  category: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions: string[];
  trackable_exercise: string | null;
}

export interface ExerciseMeta {
  total: number;
  muscles: string[];
  equipments: string[];
  levels: string[];
  mechanics: string[];
  cat_to_app: Record<string, string>;
}

export interface ExercisePage {
  total: number;
  page: number;
  page_size: number;
  items: ExerciseListItem[];
}

export interface ExerciseDetailPayload extends ExerciseListItem {
  trackable_spec: ExerciseSpecPayload | null;
}

export interface KnowledgeSection {
  id: string;
  title: string;
  body: string;
}

export interface KnowledgeArticle {
  slug: string;
  filename: string;
  title: string;
  sections: KnowledgeSection[];
  markdown: string;
}

export interface KnowledgePayload {
  articles: KnowledgeArticle[];
  faults: Record<string, FaultEntry>;
  specs: Record<string, ExerciseSpecPayload>;
}

export interface ProfileFact {
  category: string;
  key: string;
  value: string;
  updated_at: string;
}

export interface ProfilePayload {
  categories: string[];
  facts: ProfileFact[];
}

export interface CalendarEvent {
  title?: string;
  summary?: string;
  start?: string;
  end?: string;
  [key: string]: unknown;
}

export interface CalendarWeek {
  configured: boolean;
  credentials_present: boolean;
  events: CalendarEvent[];
  agenda: string;
  setup_help: string;
  error?: string;
}

export interface LlmSettings {
  base_url: string;
  model: string;
  api_key: string;
  has_custom_api_key: boolean;
  remote_host: boolean;
  prompt_version: string;
  prompt_fingerprint: string;
}

export interface SettingsPayload {
  llm: LlmSettings;
  storage: Record<string, string>;
  exercises: Record<string, ExerciseSpecPayload>;
}

export interface DoctorPayload {
  prompt_version: string;
  prompt_fingerprint: string;
  base_url: string;
  model: string;
  remote_host: boolean;
  backend_up: boolean;
  models: string[];
  model_present: boolean;
  ping_s: number | null;
  cold_load: boolean;
  ok: boolean;
  error: string | null;
}

export interface ChatStatus {
  llm: LlmSettings;
  calendar_connected: boolean;
  voice_transcribe_available: boolean;
}

export interface AuthStatus {
  auth_required: boolean;
  configured: boolean;
  mode: string;
  providers: Array<{ name: string; label: string }>;
  user: { name?: string; email?: string; provider?: string } | null;
}

export interface DeviceInfo {
  index: number;
  name: string;
  path: string;
  opened: boolean | null;
  width: number;
  height: number;
  fps: number;
}

export interface DevicesPayload {
  cameras: DeviceInfo[];
  microphones: DeviceInfo[];
  speakers: DeviceInfo[];
  [key: string]: unknown;
}

export interface ChatSource {
  kind: string;
  id: string;
  title: string;
  topic?: string;
  snippet?: string;
}

export interface ChatAction {
  do: string;
  [key: string]: unknown;
}

export interface ChatMessage {
  role: "user" | "assistant" | "system";
  text: string;
  sources?: ChatSource[];
  actions?: Array<{ action: ChatAction; ack: string; applied: boolean }>;
  pending?: { action: ChatAction; description: string; prompt: string };
  offline?: {
    message: string;
    detail: string;
    model: string;
    base_url: string;
    steps: string[];
  };
  error?: string;
}

export interface PlatePayload {
  target_kg: number;
  bar_kg: number;
  loaded_kg: number;
  per_side: Array<{ kg: number; count: number }>;
  text: string;
}

export interface ProgramBlock {
  exercise: string;
  sets: number;
  reps?: number;
  hold_s?: number;
  rest_s: number;
}

export interface ParsedProgram {
  ok: boolean;
  blocks: ProgramBlock[];
  overview: string;
}
