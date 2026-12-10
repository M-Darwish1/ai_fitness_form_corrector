import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "./client";
import type {
  AuthStatus,
  CalendarWeek,
  ChatStatus,
  CoachEvalPayload,
  DeviceInfo,
  DevicesPayload,
  DoctorPayload,
  ExerciseDetailPayload,
  ExerciseMeta,
  ExercisePage,
  KnowledgePayload,
  McpPayload,
  ModelPayload,
  Overview,
  PlatePayload,
  ProfilePayload,
  SessionDetail,
  SessionList,
  SettingsPayload,
  ParsedProgram,
} from "../lib/types";

export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined || v === "" || v === false) continue;
    search.set(k, String(v));
  }
  const out = search.toString();
  return out ? `?${out}` : "";
}

export interface OverviewArgs {
  days?: number | null;
  exercise?: string | null;
  day?: string | null;
  demo?: boolean;
}

export function useOverview(args: OverviewArgs) {
  return useQuery({
    queryKey: ["overview", args],
    queryFn: () =>
      apiFetch<Overview>(
        `/api/overview${qs({ days: args.days, exercise: args.exercise, day: args.day, demo: args.demo })}`,
      ),
    staleTime: 15_000,
  });
}

export interface SessionListArgs extends OverviewArgs {
  sort?: string;
  order?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

export function useSessions(args: SessionListArgs) {
  return useQuery({
    queryKey: ["sessions", args],
    queryFn: () =>
      apiFetch<SessionList>(
        `/api/sessions${qs({
          days: args.days,
          exercise: args.exercise,
          day: args.day,
          demo: args.demo,
          sort: args.sort,
          order: args.order,
          page: args.page,
          page_size: args.pageSize,
        })}`,
      ),
    placeholderData: (prev) => prev,
  });
}

export function useSessionDetail(id: number | null, demo = false) {
  return useQuery({
    queryKey: ["session", id, demo],
    queryFn: () => apiFetch<SessionDetail>(`/api/sessions/${id}${qs({ demo })}`),
    enabled: id !== null,
  });
}

export function useModel() {
  return useQuery({
    queryKey: ["model"],
    queryFn: () => apiFetch<ModelPayload>("/api/model"),
    staleTime: Infinity,
  });
}

export function useCoachEval() {
  return useQuery({
    queryKey: ["coach-eval"],
    queryFn: () => apiFetch<CoachEvalPayload>("/api/coach-eval"),
    staleTime: Infinity,
  });
}

export function useMcp() {
  return useQuery({
    queryKey: ["mcp"],
    queryFn: () => apiFetch<McpPayload>("/api/mcp/tools"),
    staleTime: Infinity,
  });
}

export function useKnowledge() {
  return useQuery({
    queryKey: ["knowledge"],
    queryFn: () => apiFetch<KnowledgePayload>("/api/knowledge/notes"),
    staleTime: Infinity,
  });
}

export interface ExerciseArgs {
  q?: string;
  muscle?: string;
  equipment?: string;
  level?: string;
  mechanic?: string;
  page?: number;
  pageSize?: number;
  trackableOnly?: boolean;
}

export function useExerciseMeta() {
  return useQuery({
    queryKey: ["exercise-meta"],
    queryFn: () => apiFetch<ExerciseMeta>("/api/exercises/meta"),
    staleTime: Infinity,
  });
}

export function useExercises(args: ExerciseArgs) {
  return useQuery({
    queryKey: ["exercises", args],
    queryFn: () =>
      apiFetch<ExercisePage>(
        `/api/exercises${qs({
          q: args.q,
          muscle: args.muscle,
          equipment: args.equipment,
          level: args.level,
          mechanic: args.mechanic,
          page: args.page,
          page_size: args.pageSize ?? 24,
          trackable_only: args.trackableOnly,
        })}`,
      ),
    placeholderData: (prev) => prev,
  });
}

export function useExerciseDetail(id: string | null) {
  return useQuery({
    queryKey: ["exercise-detail", id],
    queryFn: () => apiFetch<ExerciseDetailPayload>(`/api/exercises/${encodeURIComponent(id ?? "")}`),
    enabled: Boolean(id),
  });
}

export function useProfile() {
  return useQuery({
    queryKey: ["profile"],
    queryFn: () => apiFetch<ProfilePayload>("/api/profile"),
  });
}

export function useSettings() {
  return useQuery({
    queryKey: ["settings"],
    queryFn: () => apiFetch<SettingsPayload>("/api/settings"),
  });
}

export function useAuthStatus() {
  return useQuery({
    queryKey: ["auth"],
    queryFn: () => apiFetch<AuthStatus>("/api/auth/status"),
    staleTime: 60_000,
  });
}

export function useDevices() {
  return useQuery({
    queryKey: ["devices"],
    queryFn: () => apiFetch<DevicesPayload>("/api/devices"),
    staleTime: 30_000,
  });
}

export function useChatStatus() {
  return useQuery({
    queryKey: ["chat-status"],
    queryFn: () => apiFetch<ChatStatus>("/api/chat/status"),
    staleTime: 15_000,
  });
}

export function useCalendarWeek() {
  return useQuery({
    queryKey: ["calendar"],
    queryFn: () => apiFetch<CalendarWeek>("/api/calendar/week"),
    staleTime: 30_000,
  });
}

export function usePlates(kg: number | null, barKg = 20) {
  return useQuery({
    queryKey: ["plates", kg, barKg],
    queryFn: () => apiFetch<PlatePayload>(`/api/plates${qs({ kg: kg ?? 0, bar_kg: barKg })}`),
    enabled: kg !== null && kg > 0,
  });
}

export function useSaveSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<SessionDetail>("/api/sessions", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["overview"] });
      void qc.invalidateQueries({ queryKey: ["sessions"] });
      void qc.invalidateQueries({ queryKey: ["session"] });
    },
  });
}

export function useParseProgram() {
  return useMutation({
    mutationFn: (plan: string) =>
      apiFetch<ParsedProgram>("/api/programs/parse", {
        method: "POST",
        body: JSON.stringify({ plan }),
      }),
  });
}

export function useSaveLlm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { base_url?: string; model?: string; api_key?: string }) =>
      apiFetch<{ llm: SettingsPayload["llm"] }>("/api/settings/llm", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["settings"] });
      void qc.invalidateQueries({ queryKey: ["chat-status"] });
    },
  });
}

export function useDoctor() {
  return useMutation({
    mutationFn: () => apiFetch<DoctorPayload>("/api/doctor", { method: "POST" }),
  });
}

export function useRememberFact() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { category: string; key: string; value: string }) =>
      apiFetch<ProfilePayload>("/api/profile", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (data) => qc.setQueryData(["profile"], data),
  });
}

export function useForgetFact() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (key: string) =>
      apiFetch<ProfilePayload & { removed: number }>(`/api/profile/${encodeURIComponent(key)}`, {
        method: "DELETE",
      }),
    onSuccess: (data) => {
      qc.setQueryData(["profile"], { categories: data.categories, facts: data.facts });
    },
  });
}

export function useBookSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { title: string; start: string; minutes: number; description?: string }) =>
      apiFetch<{ ok: boolean; booked: string; title: string }>("/api/calendar/book", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["calendar"] }),
  });
}

export function useImportCsv() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.append("file", file);
      return apiFetch<{ added: number; skipped: number }>("/api/import-csv", {
        method: "POST",
        body,
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["overview"] });
      void qc.invalidateQueries({ queryKey: ["sessions"] });
    },
  });
}

export function useDeleteData() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiFetch<{ ok: boolean }>("/api/data?include_profile=true", { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["overview"] });
      void qc.invalidateQueries({ queryKey: ["sessions"] });
      void qc.invalidateQueries({ queryKey: ["profile"] });
    },
  });
}

export type BrowserDevice = MediaDeviceInfo;
export type { DeviceInfo };
